import type { EmailContent } from '../notifications/EmailFactory';

export interface EmailMessage extends EmailContent {
  to: { email: string; name: string };
}

// Kept behind an interface so the provider can change, and tests never send real email
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

// Adapter for Brevo's transactional email API
export class BrevoEmailSender implements EmailSender {
  constructor(
    private readonly apiKey: string,
    private readonly from: { email: string; name: string },
  ) {}

  async send({ to, subject, text, html, attachment }: EmailMessage) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': this.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: this.from,
        to: [to],
        subject,
        textContent: text,
        htmlContent: html,
        ...(attachment && {
          attachment: [
            {
              name: attachment.name,
              content: Buffer.from(attachment.content).toString('base64'),
            },
          ],
        }),
      }),
      // a stuck provider must not pile up open requests
      signal: AbortSignal.timeout(10_000),
    });

    // the status is enough to debug with; the body could repeat the customer's address
    if (!res.ok) throw new Error(`Email provider answered ${res.status}`);
  }
}
