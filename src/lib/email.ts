type SendResult = { delivered: boolean; reason?: string };

/**
 * Transactional email. When RESEND_API_KEY is configured the message is sent
 * through Resend; otherwise it is logged so local development can complete
 * the verification flow without an email provider.
 */
export async function sendVerificationEmail(
  to: string,
  verifyUrl: string,
): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "Watcher Forum <no-reply@watcherforum.com>";

  if (!apiKey) {
    console.info(`[email] verification link for ${to}: ${verifyUrl}`);
    return { delivered: false, reason: "email_provider_not_configured" };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Confirm your Watcher Forum account",
      text: `Welcome to Watcher Forum.\n\nConfirm your email address by opening this link:\n${verifyUrl}\n\nIf you did not create an account, you can ignore this message.`,
      html: `<p>Welcome to Watcher Forum.</p><p>Confirm your email address by opening this link:</p><p><a href="${verifyUrl}">${verifyUrl}</a></p><p>If you did not create an account, you can ignore this message.</p>`,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(`[email] Resend rejected the message (${response.status}): ${detail}`);
    return { delivered: false, reason: "email_delivery_failed" };
  }

  return { delivered: true };
}
