# 0012 — Step 7: quality gates (CI, scanning, E2E scope, branch protection)

Date: 2026-12-02. Status: implemented on branch `step-7-quality` (both repos).

## What shipped
- **CI, both repos** (`.github/workflows/ci.yml`):
  - Server: `prisma validate` → `tsc --noEmit` → build; contracts:
    `forge test` + Slither; SDK: build + test; gitleaks secret scan.
  - Client: ESLint → `tsc --noEmit` → `next build`; Playwright job;
    gitleaks.
  - Note: the server typecheck runs in CI with a REAL generated Prisma
    client. Locally it could never be verified (the Prisma engine CDN is
    unreachable from the dev sandbox, leaving a 36-error baseline of
    un-generated types). **The first CI run is therefore the server's
    first true typecheck** — if it goes red, those are real findings to
    fix, not CI noise.
- **Slither is informational in CI for now** (`fail-on: none`): the v2
  baseline has exactly two informational missing-inheritance notes
  (audit brief). It becomes a gate when the third-party audit sets the
  accepted-findings baseline — gating earlier would train everyone to
  ignore red.
- **Dependabot**: weekly npm (server, SDK, client) + github-actions PRs,
  capped so they can't flood the queue.
- **Playwright** (client): public-page + auth-guard specs RUN in CI
  (Chromium + mobile viewport). The four full-stack flows (sign-up,
  register, escalate→approve→audit, blocked) are written as `test.fixme`
  with full step scripts: they need a seeded environment (test Clerk
  instance, funded test agent, testnet) that doesn't exist yet. Skipped
  loudly beats absent silently.
- **Component catalog** at `/catalog` (client, internal route group) and
  `docs/motion-and-spacing.md`: two durations, one easing, 4px scale,
  status-colour rules, and the accessibility standards (focus-visible
  everywhere, ≥40px primary targets, 4.5:1 text contrast floor).
- **Accessibility fixes** from the Step 7 pass: filter chips were ~24px
  with no toggle state exposed — now 32px with `aria-pressed`;
  LoadMoreButton is now a full 44px mobile target. The approvals flow
  already met the standard (40px actions, two-tap confirm, global
  focus-visible outline, muted-text tokens ≥4.5:1 in both themes).

## Branch protection — owner checklist (repo settings, both repos)
CI only protects main if the settings require it. In each repo:
Settings → Branches → Add rule for `main`:
- ☑ Require a pull request before merging (1 approval)
- ☑ Require status checks to pass: server → "Server — schema,
  typecheck, build", "Contracts — forge test + slither", "SDK — build +
  test", "Secret scanning"; client → "Lint, typecheck, build",
  "Playwright (public + guard flows)", "Secret scanning"
- ☑ Require branches to be up to date before merging
- ☑ Do not allow bypassing the above settings
Plus Settings → Code security: enable secret scanning + push protection
(native, complements gitleaks).

## First catch
The E2E HTTP-layer verification (the sandbox's proxy blocks Chromium
from localhost, so routes were asserted with curl — /, /features,
/about, /sign-in = 200; all dashboard routes = 307 to sign-in) caught
the root metadata still titling the site "Warden" — a Step 0 rename
miss. Fixed in the client in this step (app/layout.tsx). Internal code
identifiers (useWardenClient, WardenApiError) remain, per the Step 0
rename-inventory approach: user-visible names changed, internal names
are churn with regression risk and no user benefit.

## Known limits
- CI has never run yet — first runs happen when these PRs open. Any
  first-run red is triaged as real until proven otherwise.
- The E2E full-stack environment remains the biggest quality gap; it is
  also a Step 8 prerequisite (the testnet deployment it needs is the
  same one the live drills need).
