import { logger } from '../utils/logger.js';
import { isProduction } from '../config/env.js';

export interface EmailDispatchResult {
  sent: boolean;
  messageId?: string;
  previewToken?: string;
}

export class EmailService {
  private static mockOutbox: Array<{
    to: string;
    subject: string;
    resetToken: string;
    timestamp: Date;
  }> = [];

  /**
   * Dispatches a password reset link or token.
   */
  public static async sendPasswordResetEmail(
    to: string,
    resetToken: string,
    userName: string,
  ): Promise<EmailDispatchResult> {
    if (isProduction) {
      // In production, an external SMTP / SES provider must be configured.
      logger.warn('Production email provider not configured. Reset email not dispatched.', {
        recipient: to,
      });
      return { sent: false };
    }

    // In development and test, capture in outbox and log safely without leaking raw token in production logs
    const entry = {
      to,
      subject: 'AutoDesk DMS — Password Reset Instructions',
      resetToken,
      timestamp: new Date(),
    };

    this.mockOutbox.push(entry);

    logger.info('Password reset instructions generated (Development/Test Mode)', {
      recipient: to,
      userName,
      // In non-production, provide token in debug log for developer verification
      devTokenNotice: 'Development reset token generated',
    });

    return {
      sent: true,
      messageId: `dev-mock-${Date.now()}`,
      previewToken: resetToken,
    };
  }

  /**
   * Retrieves the mock outbox for automated testing.
   */
  public static getMockOutbox(): Array<{
    to: string;
    subject: string;
    resetToken: string;
    timestamp: Date;
  }> {
    return [...this.mockOutbox];
  }

  /**
   * Clears mock outbox.
   */
  public static clearMockOutbox(): void {
    this.mockOutbox = [];
  }
}
