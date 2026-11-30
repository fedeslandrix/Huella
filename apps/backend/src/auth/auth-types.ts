import type { UserResponse } from './dto/auth.dto.js';

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: UserResponse;
    refreshTokens: false;
  }
}
