import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UsedTicket } from './entities/used-ticket.entity.js';

/** One ticket of the portal opens the module once — on every server of the module (the list is in the database). */
@Injectable()
export class TicketLedger {
  constructor(@InjectRepository(UsedTicket) private readonly used: Repository<UsedTicket>) {}

  /** false — this ticket was used already. */
  async take(jti: string, exp: number): Promise<boolean> {
    await this.used.query('DELETE FROM used_sso_tickets WHERE expires_at < now()');
    const rows = (await this.used.query(
      'INSERT INTO used_sso_tickets (jti, expires_at) VALUES ($1, to_timestamp($2)) ON CONFLICT DO NOTHING RETURNING jti',
      [jti, exp],
    )) as unknown[];
    return rows.length > 0;
  }
}
