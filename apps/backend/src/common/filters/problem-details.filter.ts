import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { AuthenticationError } from '@nestjs/authentication';
import {
  OvenbirdAuthError,
  OvenbirdError,
  OvenbirdNotFoundError,
  OvenbirdRateLimitError,
  OvenbirdValidationError,
} from '@ovenbird/node';
import type { Response } from 'express';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  errors?: Array<{ field: string; message: string }>;
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();

    if (exception instanceof AuthenticationError && exception.challenge) {
      res.setHeader('WWW-Authenticate', exception.challenge);
    }

    const problem = this.toProblemDetails(exception);

    res
      .status(problem.status)
      .setHeader('Content-Type', 'application/problem+json')
      .json(problem);
  }

  private toProblemDetails(exception: unknown): ProblemDetails {
    if (exception instanceof AuthenticationError) {
      const status = exception.status ?? HttpStatus.UNAUTHORIZED;
      const code = exception.code
        ? exception.code.toUpperCase()
        : status === HttpStatus.UNAUTHORIZED
          ? 'UNAUTHORIZED'
          : (HttpStatus[status] ?? 'AUTHENTICATION_ERROR');

      return {
        type: 'about:blank',
        title: HttpStatus[status] ?? 'Unauthorized',
        status,
        detail: exception.message || 'Token ausente o vencido.',
        code,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const bodyObj =
        typeof body === 'object' && body !== null
          ? (body as Record<string, unknown>)
          : {};

      const message = bodyObj.message ?? exception.message;
      const detail = Array.isArray(message)
        ? message.join('; ')
        : String(message);
      const code =
        typeof bodyObj.code === 'string'
          ? bodyObj.code
          : (HttpStatus[status] ?? 'HTTP_ERROR');

      return {
        type: 'about:blank',
        title: HttpStatus[status] ?? 'Error',
        status,
        detail,
        code,
        ...(Array.isArray(bodyObj.errors) ? { errors: bodyObj.errors } : {}),
      };
    }

    if (exception instanceof OvenbirdNotFoundError) {
      return {
        type: 'about:blank',
        title: 'Not Found',
        status: HttpStatus.NOT_FOUND,
        detail: exception.message,
        code: 'OVENBIRD_NOT_FOUND',
      };
    }

    if (exception instanceof OvenbirdValidationError) {
      return {
        type: 'about:blank',
        title: 'Unprocessable Entity',
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        detail: exception.message,
        code: 'OVENBIRD_VALIDATION_ERROR',
      };
    }

    if (exception instanceof OvenbirdRateLimitError) {
      return {
        type: 'about:blank',
        title: 'Too Many Requests',
        status: HttpStatus.TOO_MANY_REQUESTS,
        detail: exception.message,
        code: 'OVENBIRD_RATE_LIMITED',
      };
    }

    if (
      exception instanceof OvenbirdAuthError ||
      exception instanceof OvenbirdError
    ) {
      return {
        type: 'about:blank',
        title: 'Bad Gateway',
        status: HttpStatus.BAD_GATEWAY,
        detail: 'Error al comunicarse con la plataforma IoT.',
        code: 'OVENBIRD_UPSTREAM_ERROR',
      };
    }

    return {
      type: 'about:blank',
      title: 'Internal Server Error',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      detail: 'Error interno del servidor.',
      code: 'INTERNAL_SERVER_ERROR',
    };
  }
}
