import nodemailer, { type Transporter } from 'nodemailer';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { config } from '../config/env.js';
import { logger, maskSensitiveString } from '../utils/logger.js';

export type EmailProviderName = 'smtp' | 'ses' | 'test';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailDispatchResult {
  sent: boolean;
  provider: EmailProviderName;
  messageId?: string;
  previewToken?: string;
  attempts: number;
  error?: string;
}

export interface EmailConfigValidationResult {
  provider: EmailProviderName;
  valid: boolean;
  configured: boolean;
  errors: string[];
  warnings: string[];
}

export interface EmailRuntimeSettings {
  nodeEnv: 'development' | 'test' | 'production';
  provider: EmailProviderName;
  from?: string;
  smtpHost?: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser?: string;
  smtpPassword?: string;
  sesRegion?: string;
  sesAccessKeyId?: string;
  sesSecretAccessKey?: string;
  timeoutMs: number;
  maxRetries: number;
  frontendUrl?: string;
  corsOrigin: string;
}

export interface EmailTransportProvider {
  readonly name: EmailProviderName;
  send(message: EmailMessage): Promise<{ messageId: string }>;
  verify?(): Promise<void>;
}

const TRANSIENT_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ESOCKETTIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EAI_AGAIN',
  'EPIPE',
  'Throttling',
  'ThrottlingException',
  'TooManyRequestsException',
  'ServiceUnavailable',
  'ServiceUnavailableException',
]);

function isTransientEmailError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const errObj = err as {
    code?: unknown;
    name?: unknown;
    responseCode?: unknown;
    $metadata?: { httpStatusCode?: number };
    message?: unknown;
  };

  if (typeof errObj.code === 'string' && TRANSIENT_ERROR_CODES.has(errObj.code)) {
    return true;
  }
  if (typeof errObj.name === 'string' && TRANSIENT_ERROR_CODES.has(errObj.name)) {
    return true;
  }
  if (
    typeof errObj.responseCode === 'number' &&
    errObj.responseCode >= 400 &&
    errObj.responseCode < 500 &&
    [421, 429, 450, 451].includes(errObj.responseCode)
  ) {
    return true;
  }
  const statusCode = errObj.$metadata?.httpStatusCode;
  if (typeof statusCode === 'number' && (statusCode === 429 || statusCode >= 500)) {
    return true;
  }
  if (
    typeof errObj.message === 'string' &&
    /timeout|timed out|temporarily unavailable|try again later|rate limit/i.test(errObj.message)
  ) {
    return true;
  }
  return false;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${timeoutMs}ms`);
      (err as Error & { code: string }).code = 'ETIMEDOUT';
      reject(err);
    }, timeoutMs);

    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function getDefaultSettings(): EmailRuntimeSettings {
  return {
    nodeEnv: config.NODE_ENV,
    provider: config.EMAIL_PROVIDER,
    from: config.EMAIL_FROM,
    smtpHost: config.SMTP_HOST,
    smtpPort: config.SMTP_PORT,
    smtpSecure: config.SMTP_SECURE,
    smtpUser: config.SMTP_USER,
    smtpPassword: config.SMTP_PASSWORD,
    sesRegion: config.AWS_SES_REGION,
    sesAccessKeyId: config.AWS_SES_ACCESS_KEY_ID,
    sesSecretAccessKey: config.AWS_SES_SECRET_ACCESS_KEY,
    timeoutMs: config.EMAIL_TIMEOUT_MS,
    maxRetries: config.EMAIL_MAX_RETRIES,
    frontendUrl: config.FRONTEND_URL,
    corsOrigin: config.CORS_ORIGIN,
  };
}

export function validateEmailSettings(settings: EmailRuntimeSettings): EmailConfigValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const provider = settings.provider;

  if (!['smtp', 'ses', 'test'].includes(provider)) {
    errors.push(`Unsupported EMAIL_PROVIDER "${String(provider)}".`);
  }

  if (settings.nodeEnv === 'production' && provider === 'test') {
    errors.push('Development/test email adapter cannot be used in production.');
  }

  if (provider === 'smtp') {
    if (!settings.smtpHost?.trim()) {
      errors.push('SMTP_HOST is required for SMTP email provider.');
    }
    if (!settings.from?.trim()) {
      errors.push('EMAIL_FROM is required for SMTP email provider.');
    }
    if (settings.nodeEnv === 'production') {
      if (!settings.smtpUser?.trim()) {
        errors.push('SMTP_USER is required in production.');
      }
      if (!settings.smtpPassword) {
        errors.push('SMTP_PASSWORD is required in production.');
      }
    } else if (!settings.smtpUser?.trim() || !settings.smtpPassword) {
      warnings.push('SMTP credentials omitted in non-production environment.');
    }
  } else if (provider === 'ses') {
    if (!settings.sesRegion?.trim()) {
      errors.push('AWS_SES_REGION is required for AWS SES email provider.');
    }
    if (!settings.from?.trim()) {
      errors.push('EMAIL_FROM is required for AWS SES email provider.');
    }
  } else if (provider === 'test') {
    if (settings.nodeEnv === 'development') {
      warnings.push('Using local in-memory test email adapter; real emails will not be sent.');
    }
  }

  return {
    provider,
    valid: errors.length === 0,
    configured:
      provider === 'test'
        ? settings.nodeEnv !== 'production'
        : errors.length === 0 && Boolean(settings.from?.trim()),
    errors,
    warnings,
  };
}

export class SmtpEmailAdapter implements EmailTransportProvider {
  public readonly name: EmailProviderName = 'smtp';
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly timeoutMs: number;

  constructor(settings: EmailRuntimeSettings, transporterOverride?: Transporter) {
    if (!settings.smtpHost?.trim() || !settings.from?.trim()) {
      throw new Error('Incomplete SMTP configuration: SMTP_HOST and EMAIL_FROM are required.');
    }
    this.from = settings.from.trim();
    this.timeoutMs = settings.timeoutMs;
    this.transporter =
      transporterOverride ||
      nodemailer.createTransport({
        host: settings.smtpHost.trim(),
        port: settings.smtpPort,
        secure: settings.smtpSecure,
        ...(settings.smtpUser
          ? {
              auth: {
                user: settings.smtpUser,
                pass: settings.smtpPassword || '',
              },
            }
          : {}),
        connectionTimeout: settings.timeoutMs,
        greetingTimeout: settings.timeoutMs,
        socketTimeout: settings.timeoutMs,
      });
  }

  public async verify(): Promise<void> {
    await withTimeout(this.transporter.verify(), this.timeoutMs, 'SMTP verify');
  }

  public async send(message: EmailMessage): Promise<{ messageId: string }> {
    const info = await withTimeout(
      this.transporter.sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      this.timeoutMs,
      'SMTP sendMail',
    );
    return { messageId: info?.messageId || `smtp-${Date.now()}` };
  }
}

export class SesEmailAdapter implements EmailTransportProvider {
  public readonly name: EmailProviderName = 'ses';
  private readonly client: Pick<SESv2Client, 'send'>;
  private readonly from: string;
  private readonly timeoutMs: number;

  constructor(settings: EmailRuntimeSettings, clientOverride?: Pick<SESv2Client, 'send'>) {
    if (!settings.sesRegion?.trim() || !settings.from?.trim()) {
      throw new Error('Incomplete AWS SES configuration: AWS_SES_REGION and EMAIL_FROM required.');
    }
    this.from = settings.from.trim();
    this.timeoutMs = settings.timeoutMs;

    this.client =
      clientOverride ||
      new SESv2Client({
        region: settings.sesRegion.trim(),
        ...(settings.sesAccessKeyId && settings.sesSecretAccessKey
          ? {
              credentials: {
                accessKeyId: settings.sesAccessKeyId,
                secretAccessKey: settings.sesSecretAccessKey,
              },
            }
          : {}),
      });
  }

  public async send(message: EmailMessage): Promise<{ messageId: string }> {
    const command = new SendEmailCommand({
      FromEmailAddress: this.from,
      Destination: {
        ToAddresses: [message.to],
      },
      Content: {
        Simple: {
          Subject: {
            Data: message.subject,
            Charset: 'UTF-8',
          },
          Body: {
            Html: {
              Data: message.html,
              Charset: 'UTF-8',
            },
            Text: {
              Data: message.text,
              Charset: 'UTF-8',
            },
          },
        },
      },
    });

    const response = await withTimeout(
      this.client.send(command, { abortSignal: AbortSignal.timeout(this.timeoutMs) }),
      this.timeoutMs,
      'AWS SES SendEmail',
    );

    return { messageId: response.MessageId || `ses-${Date.now()}` };
  }
}

export interface MockOutboxEntry {
  to: string;
  subject: string;
  resetToken: string;
  timestamp: Date;
}

export class TestEmailAdapter implements EmailTransportProvider {
  public readonly name: EmailProviderName = 'test';

  constructor(
    private readonly outbox: MockOutboxEntry[],
    private readonly nodeEnv: EmailRuntimeSettings['nodeEnv'],
    private readonly currentResetToken?: string,
  ) {}

  public async send(message: EmailMessage): Promise<{ messageId: string }> {
    if (this.nodeEnv === 'production') {
      throw new Error('Test email adapter is strictly disabled in production.');
    }

    this.outbox.push({
      to: message.to,
      subject: message.subject,
      resetToken: this.currentResetToken || '',
      timestamp: new Date(),
    });

    return { messageId: `dev-mock-${Date.now()}` };
  }
}

export class EmailProviderClient {
  private readonly settings: EmailRuntimeSettings;
  private readonly customAdapter?: EmailTransportProvider;

  constructor(
    settingsOverride?: Partial<EmailRuntimeSettings>,
    customAdapter?: EmailTransportProvider,
  ) {
    this.settings = {
      ...getDefaultSettings(),
      ...settingsOverride,
    };
    this.customAdapter = customAdapter;
  }

  public validateConfiguration(): EmailConfigValidationResult {
    return validateEmailSettings(this.settings);
  }

  public resolveFrontendBaseUrl(): string {
    const configured = this.settings.frontendUrl?.trim();
    if (configured) return configured.replace(/\/+$/, '');
    const firstOrigin = this.settings.corsOrigin.split(',')[0]?.trim();
    if (firstOrigin && firstOrigin !== '*') {
      return firstOrigin.replace(/\/+$/, '');
    }
    return 'http://localhost:5173';
  }

  private createAdapter(resetToken?: string): EmailTransportProvider {
    if (this.customAdapter) {
      return this.customAdapter;
    }

    const validation = this.validateConfiguration();
    if (!validation.valid) {
      throw new Error(`Invalid email provider configuration: ${validation.errors.join(' ')}`);
    }

    if (this.settings.provider === 'smtp') {
      return new SmtpEmailAdapter(this.settings);
    }
    if (this.settings.provider === 'ses') {
      return new SesEmailAdapter(this.settings);
    }
    return new TestEmailAdapter(EmailService.mockOutbox, this.settings.nodeEnv, resetToken);
  }

  public async sendMail(
    message: EmailMessage,
    options?: { resetToken?: string },
  ): Promise<EmailDispatchResult> {
    const validation = this.validateConfiguration();
    if (!validation.valid) {
      const errorMsg = validation.errors.join(' ');
      logger.error('Email dispatch aborted due to invalid configuration', {
        provider: this.settings.provider,
        error: errorMsg,
      });
      return {
        sent: false,
        provider: this.settings.provider,
        attempts: 0,
        error: errorMsg,
      };
    }

    let adapter: EmailTransportProvider;
    try {
      adapter = this.createAdapter(options?.resetToken);
    } catch (initErr) {
      const errorMsg = maskSensitiveString(
        initErr instanceof Error ? initErr.message : String(initErr),
      );
      logger.error('Email adapter initialization failed', {
        provider: this.settings.provider,
        error: errorMsg,
      });
      return {
        sent: false,
        provider: this.settings.provider,
        attempts: 0,
        error: errorMsg,
      };
    }

    const maxAttempts = 1 + Math.max(0, this.settings.maxRetries);
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await withTimeout(
          adapter.send(message),
          this.settings.timeoutMs,
          `Email delivery (${adapter.name})`,
        );

        logger.info('Transactional email dispatched successfully', {
          provider: adapter.name,
          messageId: res.messageId,
          attempts: attempt,
          subject: message.subject,
        });

        return {
          sent: true,
          provider: adapter.name,
          messageId: res.messageId,
          attempts: attempt,
          ...(adapter.name === 'test' &&
          this.settings.nodeEnv !== 'production' &&
          options?.resetToken
            ? { previewToken: options.resetToken }
            : {}),
        };
      } catch (err) {
        lastError = err;
        const canRetry = isTransientEmailError(err) && attempt < maxAttempts;
        const maskedErr = maskSensitiveString(err instanceof Error ? err.message : String(err));

        logger.warn('Email dispatch attempt failed', {
          provider: adapter.name,
          attempt,
          maxAttempts,
          willRetry: canRetry,
          error: maskedErr,
        });

        if (!canRetry) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, Math.min(200 * attempt, 1000)));
      }
    }

    const finalError = maskSensitiveString(
      lastError instanceof Error ? lastError.message : String(lastError || 'Email delivery failed'),
    );
    logger.error('Email dispatch permanently failed after retries', {
      provider: adapter.name,
      attempts: maxAttempts,
      error: finalError,
    });

    return {
      sent: false,
      provider: adapter.name,
      attempts: maxAttempts,
      error: finalError,
    };
  }

  public async sendPasswordResetEmail(
    to: string,
    resetToken: string,
    userName: string,
  ): Promise<EmailDispatchResult> {
    const resetUrl = `${this.resolveFrontendBaseUrl()}/?view=reset-password&token=${encodeURIComponent(resetToken)}`;
    const safeName = escapeHtml(userName);

    const subject = 'AutoDesk DMS — Password Reset Instructions';
    const text = [
      `Hello ${userName},`,
      '',
      'We received a request to reset your AutoDesk Dealership Management System password.',
      'Use the single-use verification link below within 15 minutes:',
      resetUrl,
      '',
      'If you did not request this reset, you can safely ignore this message.',
      'All active sessions will be terminated once your password is updated.',
      '',
      '— AutoDesk DMS Security (Sultanpur Branch)',
    ].join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 560px; margin: 0 auto;">
        <h2 style="color: #0284c7; margin-bottom: 12px;">AutoDesk DMS — Password Reset</h2>
        <p>Hello ${safeName},</p>
        <p>We received a request to reset your password for the AutoDesk Dealership Management System (Sultanpur Branch).</p>
        <p style="margin: 20px 0;">
          <a href="${escapeHtml(resetUrl)}" style="background-color: #0284c7; color: #ffffff; padding: 10px 18px; text-decoration: none; border-radius: 6px; font-weight: 600; display: inline-block;">
            Reset Your Password
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">This single-use link expires in <strong>15 minutes</strong>. If you did not request a reset, you can safely ignore this email.</p>
        <p style="font-size: 12px; color: #64748b;">Or copy and paste this URL into your browser:<br/><span style="word-break: break-all;">${escapeHtml(resetUrl)}</span></p>
      </div>
    `.trim();

    return this.sendMail(
      {
        to,
        subject,
        text,
        html,
      },
      { resetToken },
    );
  }
}

export class EmailService {
  public static mockOutbox: MockOutboxEntry[] = [];

  public static validateConfiguration(): EmailConfigValidationResult {
    return new EmailProviderClient().validateConfiguration();
  }

  public static async sendPasswordResetEmail(
    to: string,
    resetToken: string,
    userName: string,
  ): Promise<EmailDispatchResult> {
    return new EmailProviderClient().sendPasswordResetEmail(to, resetToken, userName);
  }

  public static getMockOutbox(): MockOutboxEntry[] {
    return [...this.mockOutbox];
  }

  public static clearMockOutbox(): void {
    this.mockOutbox = [];
  }
}
