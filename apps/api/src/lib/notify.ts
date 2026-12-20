import nodemailer, { type Transporter } from 'nodemailer';
import type { Env } from '../env';

export interface MailMessage {
  to: string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  attachments?: { filename: string; path: string; contentType: string }[];
}

export interface Mailer {
  send(msg: MailMessage): Promise<void>;
}

/** SMS notifications: interface only, a provider adapter can be added later. */
export interface SmsSender {
  send(to: string, text: string): Promise<void>;
}

export const noopSms: SmsSender = { send: async () => {} };

export class SmtpMailer implements Mailer {
  private transport: Transporter;
  constructor(
    env: Env,
    private from: string,
  ) {
    this.transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  async send(msg: MailMessage) {
    if (msg.to.length === 0) return;
    await this.transport.sendMail({ from: this.from, ...msg });
  }
}

/** Used when SMTP is not configured: e-mails are logged instead of sent. */
export class LogMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  constructor(private log: (msg: string) => void = () => {}) {}
  async send(msg: MailMessage) {
    this.sent.push(msg);
    this.log(`[mail nie skonfigurowany] do: ${msg.to.join(', ')} – ${msg.subject}`);
  }
}

export function createMailer(env: Env, log: (msg: string) => void): Mailer {
  if (env.SMTP_HOST && env.SMTP_FROM) return new SmtpMailer(env, env.SMTP_FROM);
  return new LogMailer(log);
}
