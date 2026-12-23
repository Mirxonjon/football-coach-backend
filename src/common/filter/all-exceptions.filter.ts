import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

/** A value the database cannot take: a number out of range, a wrong enum or date, a zero byte in a text. */
const isUnstorable = (e: unknown): e is Error =>
  e instanceof Prisma.PrismaClientValidationError ||
  (e instanceof Prisma.PrismaClientKnownRequestError && ['P2020', 'P2023', 'P2033'].includes(e.code)) ||
  ((e instanceof Prisma.PrismaClientKnownRequestError || e instanceof Prisma.PrismaClientUnknownRequestError) &&
    /Unable to fit|Invalid value for skip|"22021"/.test(e.message));

@Catch()
export class AllExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Internal Server Error';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof ThrottlerException) {
      status = HttpStatus.TOO_MANY_REQUESTS;
      code = 'RATE_LIMITED';
      message = 'Too many requests, please try again later';
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (
        exception instanceof BadRequestException &&
        typeof res !== 'string' &&
        Array.isArray((res as any).message)
      ) {
        code = 'VALIDATION_ERROR';
        message = (res as any).message[0];
        details = { errors: (res as any).message };
      } else {
        message =
          typeof res === 'string'
            ? res
            : Array.isArray((res as any).message)
              ? (res as any).message[0]
              : (res as any).message || 'Bad request';
        code = (typeof res !== 'string' && (res as any).error)
          ? String((res as any).error).toUpperCase().replace(/\s+/g, '_')
          : this.statusToCode(status);
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2025'].includes(exception.code)) {
      status = exception.code === 'P2002' ? HttpStatus.CONFLICT : HttpStatus.NOT_FOUND;
      code = this.statusToCode(status);
      message = exception.code === 'P2002' ? 'This record already exists' : 'Record not found';
      this.logger.warn(`${exception.code} ${exception.meta?.modelName ?? ''}: ${exception.message}`);
    } else if (isUnstorable(exception)) {
      status = HttpStatus.BAD_REQUEST;
      code = this.statusToCode(status);
      message = 'Invalid value in the request';
      // may also be our own mistake in a query, so the log keeps all of it
      this.logger.error(`Refused by Prisma: ${exception.message}`, exception.stack);
    } else if (exception instanceof Error && (exception as any).expose && (exception as any).status < 500) {
      // errors of the body reader, e.g. a request that is too large: their text is meant for the client
      status = (exception as any).status;
      code = this.statusToCode(status);
      message = exception.message;
    } else if (exception instanceof Error) {
      // The text may name tables and queries: it goes to the log, the client gets the general message.
      this.logger.error(
        `Unhandled exception: ${exception.message}`,
        exception.stack,
      );
    } else {
      this.logger.error('Unknown error type:', exception);
    }

    const errorResponse: Record<string, unknown> = {
      error: {
        code,
        message,
        ...(details && { details }),
      },
    };

    response.status(status).json(errorResponse);
  }

  private statusToCode(status: number): string {
    const map: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      413: 'PAYLOAD_TOO_LARGE',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'RATE_LIMITED',
      500: 'INTERNAL_ERROR',
    };
    return map[status] || 'UNKNOWN_ERROR';
  }
}
