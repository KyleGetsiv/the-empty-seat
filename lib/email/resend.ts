// lib/email/resend.ts
// Sends one email through Resend's HTTP API. No package: it is one request.
// Spec: plans/lane-41-subscribe.md.
//
// The key is passed in by the caller, which reads it from the environment
// on the server. It is never logged, and an error from here never contains
// it or the recipient's address.

import type { EmailMessage } from "@/lib/subscribe";

const ENDPOINT = "https://api.resend.com/emails";

export class EmailSendError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "EmailSendError";
  }
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number }>;

export async function sendWithResend(apiKey: string, message: EmailMessage, opts: { idempotencyKey?: string; fetchImpl?: Fetch; timeoutMs?: number } = {}): Promise<void> {
  const doFetch: Fetch = opts.fetchImpl ?? ((url, init) => fetch(url, init));
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
  // The same request sent twice (a retry, a double tap) is one email.
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey.slice(0, 256);
  let res: { ok: boolean; status: number };
  try {
    res = await doFetch(ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({ from: message.from, to: [message.to], subject: message.subject, text: message.text, html: message.html, headers: message.headers }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    });
  } catch {
    throw new EmailSendError("the email service could not be reached", null);
  }
  if (!res.ok) throw new EmailSendError(`the email service answered HTTP ${res.status}`, res.status);
}
