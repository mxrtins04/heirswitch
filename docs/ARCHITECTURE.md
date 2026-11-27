# HeirSwitch Architecture

## On-Chain Contract (`contracts/heirswitch`)
- **TTL-Aware Heartbeat:** Every `heartbeat()`, `deposit()`, `owner_withdraw()`, `update_heirs()`, and `guardian_extend()` call explicitly invokes `extend_ttl` on both instance and persistent storage entries to protect long-term vaults from Soroban archival.
- **Exact Basis-Point Splits:** Heir lists must be non-empty and sum strictly to `10,000` basis points (100%).
- **Double-Claim Prevention:** Each beneficiary claim writes `DataKey::Claimed(Address)` so no heir can claim twice.

## Consumer Web App (`web/`)
- Next.js / React TypeScript dashboard integrating `HeartbeatPanel` (owner check-in + TTL status) and `HeirClaimCard` (beneficiary payout breakdown).
