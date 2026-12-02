# 0009 — Step 4: dashboard completion, filtered export, email notifications

Date: 2026-12-02. Status: implemented on branch `step-4-dashboard`
(server + client PRs).

## Audit findings first
Most of Step 4 already existed (same pattern as Step 2): server-side
keyset pagination for `/audit` (default 50, hard cap 200, `db/pagination.ts`),
a streaming CSV export, an audit page with filters, cursor "load more",
row expansion (desktop + mobile), empty states, and a Pause gesture in the
policy editor (zero caps + two-tap confirmation + paused banner).

## Decisions
- **CSV export honours filters.** `/audit/export` now accepts the same
  `agent` / `from` / `to` parameters as `GET /audit` and applies them —
  what you see is what you export. An unfiltered export remains available
  by clearing the filters; a filtered view must never silently download
  the whole trail. The client's Export button now carries the active
  filters.
- **Policies page: resolved by absence.** There is no Policies page and
  no nav entry for one (nav is Dashboard / Agents / Approvals / Audit);
  policy editing lives on the Agent Passport, which is the arrangement
  the roadmap's "remove" branch wanted. Building the alternative
  cross-agent overview remains an owner option for later.
- **Approver notifications: email first.** Escalations from `POST
  /payments` trigger `notifyApproversOfEscalation` (fire-and-forget).
  Recipients: `APPROVER_ALERT_EMAILS`. Transport: SMTP via `SMTP_URL`
  (nodemailer; any provider). Without SMTP the alert is logged with an
  `email_not_configured` marker — never silently dropped. Push/Slack are
  later additions behind the same notify interface.
- **Pause gets a real button.** The zero-caps gesture existed but only
  appeared after typing 0 into both cap fields. The policy editor now
  shows a standalone **Pause agent** button (same two-tap confirmation,
  same zero-caps submission) whenever the agent is not already paused.

## States
Audit page gained the missing error state (with retry); the dashboard
home gained a visible load-error banner with retry instead of silently
showing zeros. Approvals and Agents already surfaced their states.

## Not yet live-verified
Email delivery needs a real SMTP account; the audit/export/dashboard
changes need a running stack. Both join the live-drill list.
