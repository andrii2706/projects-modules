import { Injectable, Logger } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import nodemailer, { type Transporter } from 'nodemailer';
import { loadEnv } from '../config/env.js';
import type { Letter, MailAttachment } from './utils/letters.utils.js';

/**
 * Sends the letters of the notifications: by SMTP (SMTP_URL, MAIL_FROM — Google Workspace with an app password,
 * SendGrid, a corporate server…). Locally, without SMTP, a letter is written into MAIL_DIR as an .eml file and goes
 * nowhere. In production without SMTP the letters are off.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly env = loadEnv();
  private transport: Transporter | null = null;

  /** Letters go somewhere: to a mail server, or (locally) into files. */
  get on(): boolean {
    return !!this.env.smtpUrl || !!this.env.mailDir;
  }

  private get transporter(): Transporter {
    this.transport ??= this.env.smtpUrl
      ? nodemailer.createTransport(this.env.smtpUrl, { disableFileAccess: true, disableUrlAccess: true })
      : nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
    return this.transport;
  }

  /** One letter to one person; `unsubscribe` — the link of the header List-Unsubscribe (one click in Gmail). */
  async send(to: string, letter: Letter, unsubscribe: string): Promise<void> {
    await this.deliver(to, letter, {
      'List-Unsubscribe': `<${unsubscribe}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      'Auto-Submitted': 'auto-generated',
    });
  }

  /**
   * A letter of the account (a sign-up, a new password, an invitation, an invoice): asked for by the person, no
   * unsubscribe; `attachments` — the PDF of an invoice.
   */
  async sendAccount(to: string, letter: Letter, attachments: MailAttachment[] = []): Promise<void> {
    await this.deliver(to, letter, { 'Auto-Submitted': 'auto-generated' }, attachments);
  }

  private async deliver(
    to: string,
    letter: Letter,
    headers: Record<string, string>,
    attachments: MailAttachment[] = [],
  ): Promise<void> {
    const info = (await this.transporter.sendMail({
      from: this.env.mailFrom,
      to: to.trim().toLowerCase(),
      subject: letter.subject,
      text: letter.text,
      html: letter.html,
      headers,
      attachments: attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
    })) as { message?: Buffer };
    if (!this.env.smtpUrl && this.env.mailDir && info.message) {
      const dir = resolve(this.env.mailDir);
      await mkdir(dir, { recursive: true });
      const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 8)}.eml`;
      await writeFile(join(dir, name), info.message);
      this.logger.log(`Email written to ${join(this.env.mailDir, name)} (SMTP_URL is not set)`);
    }
  }
}
