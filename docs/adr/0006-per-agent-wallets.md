# 6. One wallet per agent
Date: 2026-09 (recorded 2026-12-02)

Every agent gets its own Circle wallet, created before its policy is set
(`setPolicy`). SpendGuard is non-custodial: it pulls approved USDC from
the agent's own wallet via allowance. ArcCoven never pools or holds agent
funds, so one agent's compromise cannot touch another agent's money.
