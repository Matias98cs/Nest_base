import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  RegisterParticipantDto,
  LoginUserDto,
  VerifyOtpDto,
  RefreshTokenDto,
  ResendOtpDto,
} from './dto';
import type {
  LoginResponse,
  RegisterResponse,
  VerifyOtpResponse,
  UserResponse,
} from './interfaces';
import { FileLogger } from '../logger/logger.service';
import { PrismaService } from '../prisma/prisma.service';
import type { User } from '@prisma/client';
import { Prisma, UserRole } from '@prisma/client';
import { OtpService } from './services/otp.service';
import { RefreshTokenService } from './services/refresh-token.service';
import { EmailService } from './services/email.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: FileLogger,
    private readonly otpService: OtpService,
    private readonly refreshTokenService: RefreshTokenService,
    private readonly emailService: EmailService,
  ) {
    this.logger.setContext(AuthService.name);
  }

  async registerParticipant(
    dto: RegisterParticipantDto,
  ): Promise<RegisterResponse> {
    const { email, password, fullName, birthCountry, residenceCountry } = dto;
    const normalizedEmail = email.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      if (existingUser.isVerified) {
        throw new ConflictException('El email ya está registrado');
      }
      return this.handleUnverifiedReregistration(existingUser, dto);
    }

    try {
      const user = await this.prisma.user.create({
        data: {
          email: normalizedEmail,
          password: bcrypt.hashSync(password, 10),
          fullName,
          role: UserRole.PARTICIPANT,
          birthCountry: birthCountry.toUpperCase(),
          residenceCountry: residenceCountry.toUpperCase(),
          isVerified: false,
        },
      });

      const otpCode = await this.otpService.createVerificationCode(user.id);
      await this.emailService.sendOtpEmail(user.email, otpCode, user.fullName);

      return {
        message:
          'Registro exitoso. Se ha enviado un código de verificación a tu email.',
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
        },
      };
    } catch (error) {
      this.handleDBErrors(error);
    }
  }

  private async handleUnverifiedReregistration(
    existingUser: User,
    dto: RegisterParticipantDto,
  ): Promise<RegisterResponse> {
    const updatedUser = await this.prisma.user.update({
      where: { id: existingUser.id },
      data: {
        password: bcrypt.hashSync(dto.password, 10),
        fullName: dto.fullName,
        birthCountry: dto.birthCountry.toUpperCase(),
        residenceCountry: dto.residenceCountry.toUpperCase(),
      },
    });

    const otpCode = await this.otpService.createVerificationCode(
      updatedUser.id,
    );
    await this.emailService.sendOtpEmail(
      updatedUser.email,
      otpCode,
      updatedUser.fullName,
    );

    return {
      message: 'Se ha reenviado el código de verificación a tu email.',
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        fullName: updatedUser.fullName,
      },
    };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<VerifyOtpResponse> {
    const userId = await this.otpService.verifyCode(dto.email, dto.code);

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { isVerified: true },
    });

    await this.prisma.participantProfile.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    const tokens = await this.refreshTokenService.generateTokens(userId);

    return {
      message: 'Email verificado exitosamente',
      user: this.buildUserResponse(user),
      tokens,
    };
  }

  async resendOtp(dto: ResendOtpDto): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });

    if (!user) {
      return { message: 'Si el email existe, se enviará un nuevo código' };
    }

    if (user.isVerified) {
      throw new BadRequestException('El usuario ya está verificado');
    }

    const otpCode = await this.otpService.createVerificationCode(user.id);
    await this.emailService.sendOtpEmail(user.email, otpCode, user.fullName);

    return { message: 'Si el email existe, se enviará un nuevo código' };
  }

  async login(dto: LoginUserDto): Promise<LoginResponse> {
    const { email, password } = dto;
    const normalizedEmail = email.toLowerCase().trim();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      this.logger.warn(
        `Login fallido: email no encontrado - ${normalizedEmail}`,
      );
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (!bcrypt.compareSync(password, user.password)) {
      this.logger.warn(
        `Login fallido: password incorrecto - ${normalizedEmail}`,
      );
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (!user.isVerified) {
      throw new UnauthorizedException(
        'Debes verificar tu email antes de iniciar sesión',
      );
    }

    const tokens = await this.refreshTokenService.generateTokens(user.id);

    return {
      user: this.buildUserResponse(user),
      tokens,
    };
  }

  async refreshToken(
    dto: RefreshTokenDto,
  ): Promise<{ accessToken: string; expiresIn: number }> {
    return this.refreshTokenService.refreshAccessToken(dto.refreshToken);
  }

  async logout(refreshToken: string): Promise<{ message: string }> {
    await this.refreshTokenService.revokeRefreshToken(refreshToken);
    return { message: 'Sesión cerrada exitosamente' };
  }

  async logoutAll(userId: string): Promise<{ message: string }> {
    await this.refreshTokenService.revokeAllUserTokens(userId);
    return { message: 'Todas las sesiones han sido cerradas' };
  }

  checkAuthStatus(user: User): { user: UserResponse } {
    return {
      user: this.buildUserResponse(user),
    };
  }

  private buildUserResponse(user: User): UserResponse {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isVerified: user.isVerified,
      birthCountry: user.birthCountry,
      residenceCountry: user.residenceCountry,
    };
  }

  private handleDBErrors(error: unknown): never {
    const stack = error instanceof Error ? error.stack : undefined;

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw new ConflictException('El registro ya existe');
      }
      if (error.code === 'P2003') {
        throw new BadRequestException('Error de referencia');
      }
    }

    this.logger.error(
      error instanceof Error ? error.message : 'Error de base de datos',
      stack,
    );
    throw new InternalServerErrorException('Error interno del servidor');
  }
}
