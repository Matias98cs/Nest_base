import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { VerificationCodeType } from '@prisma/client';
import * as crypto from 'crypto';

@Injectable()
export class OtpService {
  private readonly otpExpirationMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    this.otpExpirationMinutes = this.configService.get<number>(
      'OTP_EXPIRATION_MINUTES',
      10,
    );
  }

  generateOtpCode(): string {
    return crypto.randomInt(100000, 999999).toString();
  }

  async createVerificationCode(
    userId: string,
    type: VerificationCodeType = VerificationCodeType.EMAIL_VERIFICATION,
  ): Promise<string> {
    // Invalidar códigos anteriores del mismo tipo
    await this.prisma.verificationCode.updateMany({
      where: { userId, type, used: false },
      data: { used: true },
    });

    const code = this.generateOtpCode();
    const expiresAt = new Date(
      Date.now() + this.otpExpirationMinutes * 60 * 1000,
    );

    await this.prisma.verificationCode.create({
      data: {
        code,
        userId,
        type,
        expiresAt,
      },
    });

    return code;
  }

  async verifyCode(
    email: string,
    code: string,
    type: VerificationCodeType = VerificationCodeType.EMAIL_VERIFICATION,
  ): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const verificationCode = await this.prisma.verificationCode.findFirst({
      where: {
        userId: user.id,
        code,
        type,
        used: false,
        expiresAt: { gt: new Date() },
      },
    });

    if (!verificationCode) {
      throw new BadRequestException('Código inválido o expirado');
    }

    // Marcar como usado
    await this.prisma.verificationCode.update({
      where: { id: verificationCode.id },
      data: { used: true },
    });

    return user.id;
  }
}
