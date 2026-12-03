import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { QueryFailedError } from 'typeorm';
import type { PgDriverError } from '../../shared/interfaces/common.interface.js';

/**
 * PostgreSQL errors that are data errors, not server errors — mapped to clear 400/409 instead of 500.
 * Last line of defence: such data is normally rejected by DTO validation.
 */
@Catch(QueryFailedError)
export class DbExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(DbExceptionFilter.name);

  catch(error: QueryFailedError & { driverError?: PgDriverError }, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const code = error.driverError?.code;
    const map: Record<string, [number, string]> = {
      '22001': [HttpStatus.BAD_REQUEST, 'Задовге значення в одному з полів'],
      '22007': [HttpStatus.BAD_REQUEST, 'Некоректна дата'],
      '22008': [HttpStatus.BAD_REQUEST, 'Некоректна дата'],
      '22P02': [HttpStatus.BAD_REQUEST, 'Некоректний формат значення'],
      '23502': [HttpStatus.BAD_REQUEST, 'Не заповнено обов’язкове поле'],
      '23503': [HttpStatus.CONFLICT, 'Пов’язаний запис не знайдено або він використовується'],
      '23505': [HttpStatus.CONFLICT, 'Такий запис уже існує'],
    };
    const known = code ? map[code] : undefined;
    if (!known) {
      // the message of the database may hold values — only its code and the frames of the stack go to the log
      const frames = error.stack?.split('\n').slice(1).join('\n');
      this.logger.error(`Database error ${code ?? 'unknown'}`, frames ? `QueryFailedError\n${frames}` : undefined);
      res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, message: 'Внутрішня помилка бази даних' });
      return;
    }
    const [status, message] = known;
    res.status(status).json({ statusCode: status, message });
  }
}
