import mongoose from 'mongoose';
import { isTlsSecureMongoUri } from '@autodesk/validation';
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
    return {
      ...DEFAULT_POOL_AND_TIMEOUTS,
      tlsRequired: config.NODE_ENV === 'production' || config.APP_ENV === 'staging',
      appEnv: config.APP_ENV || config.NODE_ENV,
    };
  }

  public async connect(uri: string, options: ConnectOptions = {}): Promise<void> {
    const enforceTls =
      options.enforceTls ?? (config.NODE_ENV === 'production' || config.APP_ENV === 'staging');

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
      });

      await mongoose.connect(uri, {
        ...DEFAULT_POOL_AND_TIMEOUTS,
        ...(enforceTls ? { tls: true, tlsAllowInvalidCertificates: false } : {}),
      });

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
