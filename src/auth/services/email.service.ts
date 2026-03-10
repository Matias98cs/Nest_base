import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileLogger } from '../../logger/logger.service';

export interface SendEmailOptions {
  to: string;
  subject: string;
  text?: string;
  html?: string;
}

@Injectable()
export class EmailService {
  private readonly isProduction: boolean;

  constructor(
    private readonly configService: ConfigService,
    private readonly logger: FileLogger,
  ) {
    this.logger.setContext(EmailService.name);
    this.isProduction =
      this.configService.get<string>('NODE_ENV') === 'production';
  }

  async sendOtpEmail(
    email: string,
    code: string,
    fullName: string,
  ): Promise<void> {
    const subject = 'Código de verificación';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Hola ${fullName},</h2>
        <p>Tu código de verificación es:</p>
        <div style="background-color: #f4f4f4; padding: 20px; text-align: center; font-size: 32px; letter-spacing: 8px; font-weight: bold;">
          ${code}
        </div>
        <p>Este código expira en 10 minutos.</p>
        <p>Si no solicitaste este código, ignora este mensaje.</p>
      </div>
    `;

    await this.sendEmail({
      to: email,
      subject,
      html,
      text: `Tu código de verificación es: ${code}. Expira en 10 minutos.`,
    });
  }

  private async sendEmail(options: SendEmailOptions): Promise<void> {
    if (!this.isProduction) {
      // En desarrollo, solo loguear
      this.logger.log(`========================================`);
      this.logger.log(`[MOCK EMAIL] To: ${options.to}`);
      this.logger.log(`[MOCK EMAIL] Subject: ${options.subject}`);
      this.logger.log(`[MOCK EMAIL] Content: ${options.text}`);
      this.logger.log(`========================================`);
      return;
    }

    // TODO: Implementar envío real con servicio como:
    // - SendGrid
    // - AWS SES
    // - Nodemailer
    // - Resend
    this.logger.warn('Email service not configured for production');
  }
}
