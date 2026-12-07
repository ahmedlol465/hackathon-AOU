import nodemailer from "nodemailer";

export interface Mail { to: string; subject: string; text: string }
export type MailResult = "sent" | "logged";

/** Anything that can deliver a short transactional message. */
export interface Mailer { send(mail: Mail): Promise<MailResult> }

export interface SmtpConfig { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string }

/**
 * Plain SMTP, configured entirely from the environment, so any provider (Resend, SES, Gmail,
 * a company relay) can be plugged in without touching code.
 *
 * With no SMTP configured the message is printed to the log instead of sent. That keeps
 * development and the first deployment usable - the reset link is right there in the log -
 * without inventing a provider the owner has not chosen.
 */
export function createMailer(config: SmtpConfig | null | undefined): Mailer {
  if (!config) {
    return {
      async send(mail) {
        console.log(`[mail:not-sent] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
        return "logged";
      },
    };
  }
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.user ? { auth: { user: config.user, pass: config.pass ?? "" } } : {}),
  });
  return {
    async send(mail) {
      await transport.sendMail({ from: config.from, to: mail.to, subject: mail.subject, text: mail.text });
      return "sent";
    },
  };
}

export function smtpFromEnv(env: NodeJS.ProcessEnv = process.env): SmtpConfig | null {
  if (!env.SMTP_HOST) return null;
  const port = Number(env.SMTP_PORT ?? 587);
  return {
    host: env.SMTP_HOST,
    port: Number.isInteger(port) && port > 0 ? port : 587,
    secure: env.SMTP_SECURE === "true" || port === 465,
    ...(env.SMTP_USER ? { user: env.SMTP_USER } : {}),
    ...(env.SMTP_PASSWORD ? { pass: env.SMTP_PASSWORD } : {}),
    from: env.MAIL_FROM ?? "no-reply@localhost",
  };
}
