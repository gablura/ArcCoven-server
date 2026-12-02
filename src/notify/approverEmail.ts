import { createTransport, type Transporter } from "nodemailer";
import { config } from "../config.js";

/// Approver email notifications (Step 4 — email first; push/Slack later).
///
/// When a payment escalates, the humans who can approve it should hear
/// about it without watching the dashboard. Recipients come from
/// APPROVER_ALERT_EMAILS (comma-separated env). Delivery is SMTP via
/// SMTP_URL (any provider works: SES, Resend, Gmail, a self-hosted relay).
///
/// If SMTP is not configured, the alert is written to the structured log
/// with a clear `email_not_configured` marker instead of being silently
/// dropped — a deployment must never believe email is on when it is not.
/// Fire-and-forget: a mail failure never fails the payment request.

export interface EscalationAlert {
  agent: string;
  counterparty: string;
  amountBaseUnits: bigint;
  requestId: string;
}

function formatUsdc(base: bigint): string {
  return `${(Number(base) / 1_000_000).toFixed(2)} USDC`;
}

let transporter: Transporter | null = null;

export function notifyApproversOfEscalation(
  alert: EscalationAlert,
  log: { info: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void },
): void {
  void send(alert, log).catch((err) => {
    log.error({ err }, "approver escalation email failed unexpectedly");
  });
}

async function send(
  alert: EscalationAlert,
  log: { info: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void },
): Promise<void> {
  const recipients = config.APPROVER_ALERT_EMAILS ?? [];
  if (recipients.length === 0) {
    log.info({ alert: { ...alert, amountBaseUnits: alert.amountBaseUnits.toString() } }, "escalation alert: no APPROVER_ALERT_EMAILS configured, not sending");
    return;
  }

  const approvalsUrl = `${config.CORS_ORIGIN.replace(/\/$/, "")}/dashboard/approvals`;
  const subject = `ArcCoven: payment approval needed — ${formatUsdc(alert.amountBaseUnits)} from agent ${alert.agent.slice(0, 10)}…`;
  const text = [
    `An agent payment has escalated and needs a human decision.`,
    ``,
    `Agent:        ${alert.agent}`,
    `Counterparty: ${alert.counterparty}`,
    `Amount:       ${formatUsdc(alert.amountBaseUnits)}`,
    `Request ID:   ${alert.requestId}`,
    ``,
    `Review it here: ${approvalsUrl}`,
  ].join("\n");

  if (!config.SMTP_URL) {
    log.info(
      { alert: { ...alert, amountBaseUnits: alert.amountBaseUnits.toString() }, recipients, email_not_configured: true },
      "escalation alert: SMTP_URL not set — email NOT sent (log-only mode)",
    );
    return;
  }

  transporter ??= createTransport(config.SMTP_URL);
  await transporter.sendMail({
    from: config.SMTP_FROM,
    to: recipients.join(", "),
    subject,
    text,
  });
  log.info({ recipients, requestId: alert.requestId }, "escalation alert email sent");
}
