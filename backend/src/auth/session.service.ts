import { Injectable } from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { loadEnv } from '../config/env.js';
import type { SupportGrant } from '../platform/contracts/session.js';
import type { ProjectsSessionClaims, SessionEntry, SessionSubject } from '../shared/interfaces/auth.interface.js';
import { THIS_MODULE } from './auth.constants.js';

/**
 * The session of this module: an httpOnly cookie, HS256 with SESSION_SECRET — only this API issues and reads
 * it (the portal has its own session, «Військовий облік» and «Облік працівників» — their own). Sliding: SESSION_IDLE_MINUTES after the
 * last request, never longer than SESSION_MAX_HOURS since the sign-in. A support access of the main administrator
 * ends at its `until` at the latest, the temporary access of the vendor (`lim`) — at its end.
 */
@Injectable()
export class SessionService {
  private readonly env = loadEnv();

  get cookieName() {
    return this.env.cookieName;
  }

  private cookieOptions(seconds = this.env.sessionIdleMinutes * 60): CookieOptions {
    return {
      httpOnly: true,
      secure: this.env.cookieSecure,
      sameSite: 'lax',
      // Path=/ — the portal clears it at its sign-out; a __Host- cookie needs it anyway
      path: '/',
      maxAge: seconds * 1000,
    };
  }

  async issue(
    res: Response,
    user: SessionSubject,
    sst?: number,
    via: SessionEntry = 'portal',
    sup: SupportGrant | null = null,
    lim: number | null = null,
  ) {
    const now = Math.floor(Date.now() / 1000);
    const claims: ProjectsSessionClaims = {
      sub: user.id,
      ent: user.legalEntityId,
      role: user.role,
      sst: sst ?? now,
      via,
      ...(sup ? { sup } : {}),
      ...(lim ? { lim } : {}),
      ver: user.sessionVersion ?? 0,
    };
    const exp = Math.min(now + this.env.sessionIdleMinutes * 60, sup?.until ?? Infinity, lim ?? Infinity);
    const { sub, ...body } = claims;
    const token = await new SignJWT({ ...body })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(sub)
      .setIssuer(THIS_MODULE)
      .setAudience(THIS_MODULE)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(this.env.sessionSecret);
    res.cookie(this.env.cookieName, token, this.cookieOptions(Math.max(exp - now, 0)));
  }

  /** The claims of a valid session; null — none, expired, forged or older than the limit. */
  async verify(token: string | undefined): Promise<ProjectsSessionClaims | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.env.sessionSecret, {
        algorithms: ['HS256'],
        issuer: THIS_MODULE,
        audience: THIS_MODULE,
      });
      const claims = payload as unknown as ProjectsSessionClaims;
      if (!claims.sub || typeof claims.sst !== 'number') return null;
      if (Date.now() / 1000 - claims.sst > this.env.sessionMaxHours * 3600) return null;
      return claims;
    } catch {
      return null;
    }
  }

  clear(res: Response) {
    const { maxAge: _maxAge, ...options } = this.cookieOptions();
    res.clearCookie(this.env.cookieName, options);
  }
}
