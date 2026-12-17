import mongoose from 'mongoose';
import { isTlsSecureMongoUri, type EnvConfig } from '@autodesk/validation';
import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';

export interface DatabaseStatus {
  state: 'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'uninitialized';
  readyStateCode: number;
  host?: string;
  name?: string;
  responseTimeMs?: number;
  transactionsSupported?: boolean;
  replicaSet?: string;
  error?: string;
}

export interface ConnectOptions {
  enforceTls?: boolean;
  ipv4Only?: boolean;
}

export interface SocketEndpointDiagnostic {
  serverAddress: string;
  remoteAddress: string | null;
  remoteFamily: string | null;
}

/**
 * Resolves Mongoose/MongoDB driver connection options without weakening TLS or
 * altering default production networking. `family: 4` and `autoSelectFamily: false`
 * are permitted strictly when `APP_ENV=staging` (and never in production or test).
 */
export function resolveMongoConnectOptions(
  cfg: Pick<EnvConfig, 'NODE_ENV' | 'APP_ENV' | 'STAGING_MONGO_IPV4_ONLY'>,
  options: ConnectOptions = {},
): mongoose.ConnectOptions {
  const effectiveAppEnv =
    cfg.APP_ENV || (cfg.NODE_ENV === 'production' ? 'production' : cfg.NODE_ENV);
  const enforceTls =
    options.enforceTls ?? (cfg.NODE_ENV === 'production' || effectiveAppEnv === 'staging');
  const useIpv4Only = options.ipv4Only ?? Boolean(cfg.STAGING_MONGO_IPV4_ONLY);

  if (useIpv4Only && (effectiveAppEnv !== 'staging' || cfg.NODE_ENV === 'test')) {
    throw new Error(
      'Refusing IPv4-only MongoDB mode: STAGING_MONGO_IPV4_ONLY is permitted only when APP_ENV=staging and never in production or test.',
    );
  }

  return {
    ...DEFAULT_POOL_AND_TIMEOUTS,
    ...(enforceTls ? { tls: true, tlsAllowInvalidCertificates: false } : {}),
    ...(useIpv4Only ? { family: 4, autoSelectFamily: false } : {}),
  };
}

const DEFAULT_POOL_AND_TIMEOUTS = {
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 10000,
  socketTimeoutMS: 45000,
  maxPoolSize: 10,
  minPoolSize: 2,
} as const;

class DatabaseConnectionManager {
  private isConnecting = false;

  constructor() {
    this.registerEventListeners();
  }

  private registerEventListeners(): void {
    mongoose.connection.on('connected', () => {
      logger.info('MongoDB connection established successfully', {
        host: mongoose.connection.host,
        name: mongoose.connection.name,
      });
    });

    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB connection error encountered', { error: err.message });
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB connection disconnected');
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('MongoDB connection re-established');
    });
  }

  public getConnectionPolicySummary() {
    const effectiveAppEnv =
      config.APP_ENV || (config.NODE_ENV === 'production' ? 'production' : config.NODE_ENV);
    const ipv4Only = Boolean(
      config.STAGING_MONGO_IPV4_ONLY && effectiveAppEnv === 'staging' && config.NODE_ENV !== 'test',
    );
    return {
      ...DEFAULT_POOL_AND_TIMEOUTS,
      tlsRequired: config.NODE_ENV === 'production' || effectiveAppEnv === 'staging',
      appEnv: effectiveAppEnv,
      ipv4Only,
      family: ipv4Only ? (4 as const) : ('auto' as const),
      ipv6FallbackPrevented: ipv4Only,
    };
  }

  /**
   * Inspects active MongoDB driver socket endpoints safely (remote IP + family only).
   */
  public getSocketEndpointDiagnostics(): SocketEndpointDiagnostic[] {
    if (mongoose.connection.readyState !== 1) {
      return [];
    }
    const endpoints: SocketEndpointDiagnostic[] = [];
    try {
      const client = mongoose.connection.getClient() as unknown as {
        topology?: {
          s?: {
            servers?: Map<
              string,
              {
                s?: {
                  pool?: {
                    connections?: Iterable<{
                      stream?: { remoteAddress?: string; remoteFamily?: string };
                    }>;
                  };
                  monitor?: {
                    connection?: {
                      stream?: { remoteAddress?: string; remoteFamily?: string };
                    };
                  };
                };
              }
            >;
          };
        };
      };
      const servers = client.topology?.s?.servers;
      if (!servers) {
        return endpoints;
      }
      for (const [serverAddress, server] of servers.entries()) {
        let remoteAddress: string | null = null;
        let remoteFamily: string | null = null;
        const poolConns = server.s?.pool?.connections;
        if (poolConns) {
          for (const conn of poolConns) {
            if (conn.stream?.remoteAddress) {
              remoteAddress = conn.stream.remoteAddress;
              remoteFamily = conn.stream.remoteFamily ?? null;
              break;
            }
          }
        }
        if (!remoteAddress && server.s?.monitor?.connection?.stream?.remoteAddress) {
          remoteAddress = server.s.monitor.connection.stream.remoteAddress;
          remoteFamily = server.s.monitor.connection.stream.remoteFamily ?? null;
        }
        endpoints.push({ serverAddress, remoteAddress, remoteFamily });
      }
    } catch {
      // Never fail health/diagnostics on driver internal shape differences
    }
    return endpoints;
  }

  public async connect(uri: string, options: ConnectOptions = {}): Promise<void> {
    const connectOptions = resolveMongoConnectOptions(config, options);
    const effectiveAppEnv =
      config.APP_ENV || (config.NODE_ENV === 'production' ? 'production' : config.NODE_ENV);
    const enforceTls =
      options.enforceTls ?? (config.NODE_ENV === 'production' || effectiveAppEnv === 'staging');

    if (enforceTls && !isTlsSecureMongoUri(uri)) {
      throw new Error(
        'Refusing MongoDB connection: TLS must remain enabled without certificate verification bypass in staging/production.',
      );
    }

    if (mongoose.connection.readyState === 1) {
      logger.debug('MongoDB already connected');
      return;
    }

    if (this.isConnecting) {
      logger.debug('MongoDB connection attempt already in progress');
      return;
    }

    try {
      this.isConnecting = true;
      logger.info('Connecting to MongoDB Atlas / Database...', {
        // Safe host logging without credentials
        host: uri.replace(/\/\/.*@/, '//<credentials>@').split('?')[0],
        ipv4OnlyMode: connectOptions.family === 4,
        addressFamily: connectOptions.family ?? 'auto',
      });

      await mongoose.connect(uri, connectOptions);

      this.isConnecting = false;
    } catch (error) {
      this.isConnecting = false;
      const message = error instanceof Error ? error.message : 'Unknown connection error';
      logger.error('Failed to connect to MongoDB', { error: message });
      throw error;
    }
  }

  public async disconnect(): Promise<void> {
    if (mongoose.connection.readyState === 0) {
      return;
    }

    try {
      logger.info('Closing MongoDB connection...');
      await mongoose.disconnect();
      logger.info('MongoDB connection closed cleanly');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown disconnection error';
      logger.error('Error during MongoDB disconnection', { error: message });
      throw error;
    }
  }

  public async getHealth(): Promise<DatabaseStatus> {
    const stateMap: Record<number, DatabaseStatus['state']> = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting',
    };

    const readyState = mongoose.connection.readyState;
    const state = stateMap[readyState] || 'uninitialized';

    const status: DatabaseStatus = {
      state,
      readyStateCode: readyState,
      host: mongoose.connection.host || undefined,
      name: mongoose.connection.name || undefined,
    };

    if (readyState === 1 && mongoose.connection.db) {
      try {
        const start = Date.now();
        await mongoose.connection.db.admin().ping();
        status.responseTimeMs = Date.now() - start;

        const topology = await this.verifyReplicaSetSupport();
        status.transactionsSupported = topology.supported;
        if (topology.replicaSet) {
          status.replicaSet = topology.replicaSet;
        }
      } catch (err) {
        status.error = err instanceof Error ? err.message : 'Ping failed';
      }
    }

    return status;
  }

  /**
   * Verifies whether the active MongoDB deployment supports multi-document transactions
   * (replica set member or sharded mongos).
   */
  public async verifyReplicaSetSupport(): Promise<{
    supported: boolean;
    replicaSet?: string;
    topology: 'replica_set' | 'sharded' | 'standalone' | 'unknown';
  }> {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return { supported: false, topology: 'unknown' };
    }

    const admin = mongoose.connection.db.admin();
    let info: Record<string, unknown>;
    try {
      info = await admin.command({ hello: 1 });
    } catch {
      info = await admin.command({ isMaster: 1 });
    }

    const setName = typeof info.setName === 'string' && info.setName ? info.setName : undefined;
    const isMongos = info.msg === 'isdbgrid';
    const supported = Boolean(setName || isMongos);

    return {
      supported,
      replicaSet: setName,
      topology: isMongos ? 'sharded' : setName ? 'replica_set' : 'standalone',
    };
  }
}

export const dbConnection = new DatabaseConnectionManager();
