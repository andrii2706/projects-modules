import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PUBLIC_AUTH_LIMIT, PUBLIC_AUTH_WINDOW_MS } from './auth.constants.js';

/**
 * The public pages of the account (sign-in, sign-up, a new password) from one address: PUBLIC_AUTH_LIMIT requests
 * a window. Per server — with the lockout of the account after wrong passwords it stops guessing and the sending of
 * letters to strangers; a shared limit of the gateway is on top of it in production.
 */
@Injectable()
export class PublicLimiter {
  private readonly hits = new Map<string, { count: number; start: number }>();

  check(ip: string | null | undefined, bucket: string, now = Date.now()) {
    const key = `${bucket}:${ip ?? '?'}`;
    const hit = this.hits.get(key);
    if (!hit || now - hit.start > PUBLIC_AUTH_WINDOW_MS) {
      this.hits.set(key, { count: 1, start: now });
      if (this.hits.size > 10_000) this.sweep(now);
      return;
    }
    hit.count += 1;
    if (hit.count > PUBLIC_AUTH_LIMIT) {
      throw new HttpException('Забагато спроб — спробуйте за кілька хвилин', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private sweep(now: number) {
    for (const [key, hit] of this.hits) if (now - hit.start > PUBLIC_AUTH_WINDOW_MS) this.hits.delete(key);
  }
}
