import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const smtpTransport =
  env.EMAIL_PROVIDER === 'smtp'
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        ...(env.SMTP_USER
          ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }
          : {})
      })
    : null;

export async function sendTeamInvitation({ to, teamName, inviterName, inviteUrl, expiresAt }) {
  const subject = `Invitation to join ${teamName}`;
  const text = `${inviterName} invited you to join ${teamName}. Accept or reject this invitation: ${inviteUrl}\nThis invitation expires at ${expiresAt.toISOString()}.`;

  if (smtpTransport) {
    await smtpTransport.sendMail({
      from: env.SMTP_FROM,
      to,
      subject,
      text
    });
    return;
  }

  console.info('Team invitation email (console adapter)', {
    to,
    subject,
    expiresAt: expiresAt.toISOString()
  });
}
