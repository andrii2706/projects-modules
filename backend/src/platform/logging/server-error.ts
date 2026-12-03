import { HttpException, Logger } from '@nestjs/common';

const log = new Logger('Exceptions');

/**
 * An exception that becomes a 5xx answer: written with its stack (Nest itself logs only the errors that are not an
 * HttpException). The text of a 4xx is the answer to the person — the request log already has its status.
 */
export function logServerError(exception: unknown, status: number) {
  if (status < 500) return;
  if (exception instanceof HttpException || exception instanceof Error) {
    log.error(`${status} ${exception.name}: ${exception.message}`, exception);
  } else {
    log.error(`${status} ${String(exception)}`);
  }
}
