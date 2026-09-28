import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

export interface OrganizationInvitationEmail {
  to: string;
  organizationName: string;
  inviterName?: string;
  roleName: string;
  token: string;
  expiresAt: Date;
}

@Injectable()
export class EmailService {
  private readonly transporter: Transporter | null;
  private readonly from: string | null;
  private readonly frontendUrl: string;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string | null>('email.host');
    this.from = this.config.get<string | null>('email.from') ?? null;
    this.frontendUrl = this.config.get<string>('email.frontendUrl', 'http://localhost:3000');
    this.transporter = host
      ? nodemailer.createTransport({
          host,
          port: this.config.get<number>('email.port', 587),
          secure: this.config.get<boolean>('email.secure', false),
          auth: this.smtpAuth(),
        })
      : null;
  }

  async sendOrganizationInvitation(input: OrganizationInvitationEmail): Promise<void> {
    if (!this.transporter || !this.from) {
      throw new Error('SMTP email delivery is not configured');
    }
    const acceptanceUrl = this.invitationUrl(input.token);
    const inviter = input.inviterName ? ` by ${input.inviterName}` : '';
    const expiry = input.expiresAt.toLocaleString('en', { timeZone: 'UTC', timeZoneName: 'short' });
    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: `You are invited to join ${input.organizationName} on AgriSense AI`,
      text: [
        `You have been invited${inviter} to join ${input.organizationName} as ${input.roleName}.`,
        `Accept the invitation: ${acceptanceUrl}`,
        `This invitation expires on ${expiry}.`,
      ].join('\n\n'),
      html: invitationHtml({ ...input, acceptanceUrl, expiry }),
    });
  }

  private smtpAuth() {
    const user = this.config.get<string | null>('email.user');
    const pass = this.config.get<string | null>('email.password');
    return user && pass ? { user, pass } : undefined;
  }

  private invitationUrl(token: string) {
    const url = new URL('/accept-invitation', this.frontendUrl);
    url.searchParams.set('token', token);
    return url.toString();
  }
}

function invitationHtml(
  input: OrganizationInvitationEmail & { acceptanceUrl: string; expiry: string },
) {
  const organization = escapeHtml(input.organizationName);
  const role = escapeHtml(input.roleName);
  const inviter = input.inviterName
    ? `<p style="color:#475569">Invited by ${escapeHtml(input.inviterName)}</p>`
    : '';
  const url = escapeHtml(input.acceptanceUrl);
  return `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#0f172a">
      <h1 style="color:#065f46">Join ${organization} on AgriSense AI</h1>
      <p>You have been invited to join <strong>${organization}</strong> as <strong>${role}</strong>.</p>
      ${inviter}
      <p style="margin:28px 0">
        <a href="${url}" style="background:#065f46;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Accept invitation</a>
      </p>
      <p style="color:#64748b;font-size:14px">This invitation expires on ${escapeHtml(input.expiry)}.</p>
      <p style="color:#64748b;font-size:12px">If the button does not work, open: ${url}</p>
    </div>
  `;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    };
    return entities[character]!;
  });
}
