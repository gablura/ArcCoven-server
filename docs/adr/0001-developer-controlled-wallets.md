# 1. Developer-controlled wallets for custody
Date: 2026-09 (recorded 2026-12-02)

Agent and human wallets are Circle developer-controlled / embedded wallets,
provisioned by the server (humans get one automatically on first login).
No seed phrases are ever shown or stored. This keeps signing server-side
where policy checks live, at the cost of trusting Circle's infrastructure.
