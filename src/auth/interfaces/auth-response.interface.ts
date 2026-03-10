export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface UserResponse {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isVerified: boolean;
  birthCountry?: string | null;
  residenceCountry?: string | null;
}

export interface LoginResponse {
  user: UserResponse;
  tokens: AuthTokens;
}

export interface RegisterResponse {
  message: string;
  user: {
    id: string;
    email: string;
    fullName: string;
  };
}

export interface VerifyOtpResponse {
  message: string;
  user: UserResponse;
  tokens: AuthTokens;
}

export interface RefreshTokenResponse {
  accessToken: string;
  expiresIn: number;
}
