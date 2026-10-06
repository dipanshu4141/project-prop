import { Injectable, Logger } from '@nestjs/common';
import { Resend } from 'resend';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly resend = new Resend(process.env.RESEND_API_KEY);
  private readonly from   = process.env.RESEND_FROM ?? 'noreply@growcliento.com';
  private readonly appUrl = process.env.FRONTEND_URL ?? 'http://localhost:3001';

  private esc(s: string): string {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async sendVerificationEmail(email: string, name: string | null, token: string) {
    const link = `${this.appUrl}/verify-email?token=${token}`;
    await this.resend.emails.send({
      from:    this.from,
      to:      email,
      subject: 'Verify your GrowCliento email',
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#0B1F14;margin-bottom:8px">Verify your email</h2>
          <p style="color:#6b7280;margin-bottom:24px">
            Hi ${name ?? 'there'}, click the button below to verify your email address.
            This link expires in 24 hours.
          </p>
          <a href="${link}" style="display:inline-block;background:#0B1F14;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">
            Verify email
          </a>
          <p style="color:#9ca3af;font-size:12px;margin-top:24px">
            Or copy this link: ${link}
          </p>
        </div>
      `,
    }).catch(err => this.logger.error('sendVerificationEmail failed:', err));
  }

  async sendPasswordResetEmail(email: string, name: string | null, token: string) {
    const link = `${this.appUrl}/reset-password?token=${token}`;
    await this.resend.emails.send({
      from:    this.from,
      to:      email,
      subject: 'Reset your GrowCliento password',
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#0B1F14;margin-bottom:8px">Reset your password</h2>
          <p style="color:#6b7280;margin-bottom:24px">
            Hi ${name ?? 'there'}, click below to reset your password. This link expires in 1 hour.
          </p>
          <a href="${link}" style="display:inline-block;background:#0B1F14;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">
            Reset password
          </a>
          <p style="color:#9ca3af;font-size:12px;margin-top:24px">
            If you didn't request this, ignore this email.
          </p>
        </div>
      `,
    }).catch(err => this.logger.error('sendPasswordResetEmail failed:', err));
  }

  /** Daily "follow-ups due" digest to a workspace owner. */
  async sendDueFollowUpsDigest(
    email: string,
    name: string | null,
    items: { title: string; reason: string }[],
    total: number,
  ) {
    const link = `${this.appUrl}/v2/dashboard`;
    const rows = items
      .map(
        (i) => `
          <tr><td style="padding:10px 0;border-bottom:1px solid #f1f5f9">
            <div style="font-weight:600;color:#0B1F14;font-size:14px">${this.esc(i.title)}</div>
            <div style="color:#6b7280;font-size:12px;margin-top:2px">${this.esc(i.reason)}</div>
          </td></tr>`,
      )
      .join('');
    const more = total > items.length
      ? `<p style="color:#9ca3af;font-size:12px;margin:8px 0 0">+${total - items.length} more in your dashboard</p>`
      : '';

    await this.resend.emails.send({
      from:    this.from,
      to:      email,
      subject: `${total} follow-up${total === 1 ? '' : 's'} due today`,
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#0B1F14;margin-bottom:4px">${total} follow-up${total === 1 ? '' : 's'} due</h2>
          <p style="color:#6b7280;margin:0 0 16px">Hi ${this.esc(name ?? 'there')}, these matches are waiting on you.</p>
          <table style="width:100%;border-collapse:collapse">${rows}</table>
          ${more}
          <a href="${link}" style="display:inline-block;background:#0B1F14;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;margin-top:20px">
            Open follow-ups
          </a>
        </div>
      `,
    }).catch(err => this.logger.error('sendDueFollowUpsDigest failed:', err));
  }

  /** Internal alert to the founder (ALERT_EMAIL). */
  async sendOpsAlert(subject: string, lines: string[]) {
    const to = process.env.ALERT_EMAIL;
    if (!to) {
      this.logger.warn(`ALERT_EMAIL not set — alert not sent: ${subject}`);
      return;
    }
    await this.resend.emails.send({
      from:    this.from,
      to,
      subject: `[GrowCliento] ${subject}`,
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
          <h3 style="color:#b91c1c;margin:0 0 12px">${this.esc(subject)}</h3>
          <ul style="color:#374151;padding-left:18px;margin:0">${lines.map((l) => `<li>${this.esc(l)}</li>`).join('')}</ul>
        </div>
      `,
    }).catch(err => this.logger.error('sendOpsAlert failed:', err));
  }
}