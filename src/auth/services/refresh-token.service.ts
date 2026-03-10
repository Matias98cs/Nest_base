import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import type { RefreshToken, User } from '@prisma/client';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

type RefreshTokenWithUser = RefreshToken & { user: User };

@Injectable()
export class RefreshTokenService {
  private readonly accessTokenExpiration: string;
  private readonly refreshTokenExpirationDays: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
  ) {
    this.accessTokenExpiration = this.configService.get<string>(
      'ACCESS_TOKEN_EXPIRATION',
      '15m',
    );
    this.refreshTokenExpirationDays = this.configService.get<number>(
      'REFRESH_TOKEN_EXPIRATION_DAYS',
      7,
    );
  }

  async generateTokens(userId: string): Promise<AuthTokens> {
    const payload = { id: userId };

    // Generar access token
    const accessToken = this.jwtService.sign(payload, {
      expiresIn: this.accessTokenExpiration as any,
    });

    // Generar refresh token (string aleatorio)
    const refreshToken = crypto.randomBytes(64).toString('hex');
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + this.refreshTokenExpirationDays);

    // Guardar hash del refresh token en BD
    await this.prisma.refreshToken.create({
      data: {
        token: refreshTokenHash,
        userId,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.parseExpirationToSeconds(this.accessTokenExpiration),
    };
  }

  async refreshAccessToken(
    refreshToken: string,
  ): Promise<{ accessToken: string; expiresIn: number }> {
    // Buscar tokens válidos
    const validTokens = await this.prisma.refreshToken.findMany({
      where: {
        isRevoked: false,
        expiresAt: { gt: new Date() },
      },
      include: { user: true },
    });

    // Buscar cuál token coincide
    let matchedToken: RefreshTokenWithUser | null = null;
    for (const tokenRecord of validTokens) {
      const isMatch = await bcrypt.compare(refreshToken, tokenRecord.token);
      if (isMatch) {
        matchedToken = tokenRecord;
        break;
      }
    }

    if (!matchedToken) {
      throw new UnauthorizedException('Refresh token inválido o expirado');
    }

    if (!matchedToken.user.isVerified) {
      throw new UnauthorizedException('Usuario no verificado');
    }

    // Generar nuevo access token
    const payload = { id: matchedToken.userId };
    const accessToken = this.jwtService.sign(payload, {
      expiresIn: this.accessTokenExpiration as any,
    });

    return {
      accessToken,
      expiresIn: this.parseExpirationToSeconds(this.accessTokenExpiration),
    };
  }

  async revokeRefreshToken(refreshToken: string): Promise<void> {
    const validTokens = await this.prisma.refreshToken.findMany({
      where: { isRevoked: false },
    });

    for (const tokenRecord of validTokens) {
      const isMatch = await bcrypt.compare(refreshToken, tokenRecord.token);
      if (isMatch) {
        await this.prisma.refreshToken.update({
          where: { id: tokenRecord.id },
          data: { isRevoked: true },
        });
        return;
      }
    }
  }

  async revokeAllUserTokens(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true },
    });
  }

  private parseExpirationToSeconds(expiration: string): number {
    const match = expiration.match(/^(\d+)([smhd])$/);
    if (!match) return 900; // default 15 min

    const value = parseInt(match[1], 10);
    const unit = match[2];

    switch (unit) {
      case 's':
        return value;
      case 'm':
        return value * 60;
      case 'h':
        return value * 3600;
      case 'd':
        return value * 86400;
      default:
        return 900;
    }
  }
}
