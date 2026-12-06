import nodemailer from "nodemailer";
import { getEnv } from "@/server/config/env";
import { logger } from "@/server/security/logger";

export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailSender {
  send(message: OutboundEmail): Promise<void>;
}

export class ConsoleEmailSender implements EmailSender {
  public readonly sent: OutboundEmail[] = [];

  async send(message: OutboundEmail): Promise<void> {
    this.sent.push(message);
    // Development/test only: never reached in production (env validation requires smtp).
    logger.info(
      { to: message.to, subject: message.subject, body: message.text },
      "DEV email (not delivered)",
    );
  }
}

class SmtpEmailSender implements EmailSender {
  async send(message: OutboundEmail): Promise<void> {
    const env = getEnv();
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth:
        env.SMTP_USER && env.SMTP_PASS
          ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
          : undefined,
    });
    await transport.sendMail({
      from: env.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  }
}

export function getEmailSender(): EmailSender {
  const env = getEnv();
  return env.EMAIL_PROVIDER === "smtp" ? new SmtpEmailSender() : new ConsoleEmailSender();
}

export function isEmailConfigured(): boolean {
  const env = getEnv();
  return env.EMAIL_PROVIDER === "smtp" && Boolean(env.SMTP_HOST);
}
