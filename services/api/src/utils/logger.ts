type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /passwd/i,
  /secret/i,
  /token/i,
  /auth/i,
  /bearer/i,
  /aadhaar/i,
  /aadhar/i,
  /uid/i,
  /pan/i,
  /pancard/i,
  /documentcontent/i,
  /doccontent/i,
  /filecontent/i,
  /base64/i,
  /cookie/i,
  /csrf/i,
  /apikey/i,
  /accesskey/i,
  /secretkey/i,
  /kmskey/i,
  /signedurl/i,
  /downloadurl/i,
  /presigned/i,
  /x-amz-/i,
  /cvv/i,
  /creditcard/i,
  /cardnumber/i,
  /reseturl/i,
  /resetlink/i,
  /mongodb_uri/i,
];

// Regex for Aadhaar: 12 consecutive digits or 4-4-4 format
const AADHAAR_REGEX = /\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g;

// Regex for Indian PAN Card: 5 letters, 4 digits, 1 letter
const PAN_REGEX = /\b[A-Z]{5}[0-9]{4}[A-Z]{1}\b/gi;

// Regex for Bearer tokens
const BEARER_TOKEN_REGEX = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi;

// Regex for S3 presigned URL signatures / credentials in query strings
const S3_SIGNATURE_REGEX =
  /(X-Amz-(?:Signature|Credential|Security-Token)|AWSAccessKeyId|Signature)=[^&\s]+/gi;

// Regex for reset tokens inside URL query parameters
const RESET_TOKEN_QUERY_REGEX = /([?&](?:token|resetToken|code)=)[^&\s]+/gi;

// Regex for inline key=value secret leaks in error/debug strings
const INLINE_KEY_SECRET_REGEX =
  /\b(token|password|passwd|secret|api_?key|access_?key|secret_?key)=([^\s&;,"']+)/gi;

/**
 * Mask string values if they match sensitive patterns
 */
export function maskSensitiveString(input: string): string {
  if (!input || typeof input !== 'string') return input;

  return input
    .replace(BEARER_TOKEN_REGEX, 'Bearer [REDACTED_TOKEN]')
    .replace(S3_SIGNATURE_REGEX, '$1=[REDACTED]')
    .replace(RESET_TOKEN_QUERY_REGEX, '$1[REDACTED_TOKEN]')
    .replace(INLINE_KEY_SECRET_REGEX, '$1=[REDACTED]')
    .replace(AADHAAR_REGEX, (match) => {
      const clean = match.replace(/[\s-]/g, '');
      return `XXXX-XXXX-${clean.slice(-4)}`;
    })
    .replace(PAN_REGEX, (match) => {
      const upper = match.toUpperCase();
      return `XXXXX${upper.slice(5, 9)}X`;
    });
}

/**
 * Recursively sanitize objects, arrays, and primitives
 */
export function sanitizeLogData(data: unknown, depth = 0): unknown {
  if (depth > 8) return '[MAX_DEPTH_EXCEEDED]';
  if (data === null || data === undefined) return data;

  if (typeof data === 'string') {
    return maskSensitiveString(data);
  }

  if (typeof data === 'number' || typeof data === 'boolean') {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeLogData(item, depth + 1));
  }

  if (data instanceof Error) {
    return {
      name: data.name,
      message: maskSensitiveString(data.message),
      stack:
        process.env.NODE_ENV === 'production' ? undefined : maskSensitiveString(data.stack || ''),
    };
  }

  if (typeof data === 'object') {
    const sanitizedObj: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const isSensitiveKey = SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));

      if (isSensitiveKey) {
        if (typeof value === 'string' && value.length > 4 && /aadhaar/i.test(key)) {
          sanitizedObj[key] = `XXXX-XXXX-${value.slice(-4)}`;
        } else if (typeof value === 'string' && value.length === 10 && /pan/i.test(key)) {
          sanitizedObj[key] = `XXXXX${value.slice(5, 9)}X`;
        } else {
          sanitizedObj[key] = '[REDACTED]';
        }
      } else {
        sanitizedObj[key] = sanitizeLogData(value, depth + 1);
      }
    }
    return sanitizedObj;
  }

  return String(data);
}

class Logger {
  private level: LogLevel = 'info';

  constructor() {
    const envLevel = process.env.LOG_LEVEL?.toLowerCase();
    if (
      envLevel === 'debug' ||
      envLevel === 'info' ||
      envLevel === 'warn' ||
      envLevel === 'error'
    ) {
      this.level = envLevel;
    }
  }

  private shouldLog(targetLevel: LogLevel): boolean {
    const order: Record<LogLevel, number> = {
      debug: 10,
      info: 20,
      warn: 30,
      error: 40,
    };
    return order[targetLevel] >= order[this.level];
  }

  private formatMessage(level: LogLevel, message: string, meta?: unknown): string {
    const timestamp = new Date().toISOString();
    const sanitizedMeta = meta !== undefined ? sanitizeLogData(meta) : undefined;
    const sanitizedMsg = maskSensitiveString(message);

    const logPayload = {
      timestamp,
      level: level.toUpperCase(),
      message: sanitizedMsg,
      service: 'autodesk-api',
      ...(sanitizedMeta !== undefined ? { meta: sanitizedMeta } : {}),
    };

    return JSON.stringify(logPayload);
  }

  public debug(message: string, meta?: unknown): void {
    if (this.shouldLog('debug')) {
      console.debug(this.formatMessage('debug', message, meta));
    }
  }

  public info(message: string, meta?: unknown): void {
    if (this.shouldLog('info')) {
      console.info(this.formatMessage('info', message, meta));
    }
  }

  public warn(message: string, meta?: unknown): void {
    if (this.shouldLog('warn')) {
      console.warn(this.formatMessage('warn', message, meta));
    }
  }

  public error(message: string, meta?: unknown): void {
    if (this.shouldLog('error')) {
      console.error(this.formatMessage('error', message, meta));
    }
  }
}

export const logger = new Logger();
