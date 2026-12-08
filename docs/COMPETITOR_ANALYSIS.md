# HeirSwitch — Competitor Analysis (Phase 1 Differentiation Gate)

**Audit Date:** 2026-12-02  
**HeirSwitch Baseline:** `main` @ `c3debbd578f2d46ab3cecfb86f09d3a5a8b9a25c`  
**Methodology:** Direct source-code and test-suite inspection of shallow clones of each competitor repository.

---

## Summary Comparison Matrix

| Dimension | **HeirSwitch** (`c3debbd`) | **InheritVault** (`ishtiaqahmedcoder/InheritVault` @ `6f259db`, 2026-08-07) | **SoroWill** (`SoroWill/sorowill-contracts` @ `45cb8fc`, 2026-11-30) | **TTL-Legacy** (`TTL-Legacy/TTL-Legacy` @ `49f3a42`, 2026-11-30) |
|---|---|---|---|---|
| **Soroban SDK** | `29.0.1` | `26` | `28.0.0` | `21.0.0` |
| **Vault Model** | Single vault per contract; single SEP-41 token | Single vault per contract; single SEP-41 token | Multi-will registry; **multi-token** per will (`Vec<Address>`) | Multi-vault registry; native XLM + whitelisted/wrapped tokens |
| **Beneficiaries & Payouts** | Basis-point splits (`10_000` bps); pull-based `claim_heir_share(heir)` | Basis-point splits (`10_000` bps); permissionless atomic push `claim()` (dust to last heir) | `Allocation::Percentage(bp)` + `Allocation::FixedAmount(i128)` + privacy `HashedBeneficiary` (`reveal_and_claim`) + `retry_failed_payout` | Up to 20 splits (`create_vault_with_splits`), conditional acceptance, vesting schedules, conflict resolution, batch/escrow withdrawals |
| **Guardian & Delegation** | Optional single guardian (`guardian_extend` only) | None (`interval + grace` period) | Weighted multi-guardian quorum with explicit consent (`GuardianConsent::Pending/Accepted/Rejected`), vote expiry, cooldowns, `guardian_trigger`, `guardian_cancel_trigger`, plus `set_delegate` check-in | Check-in delegates with replay nonces + Passkey (WebAuthn) delegation + admin freeze + owner lock |
| **Lifecycle State Machine** | Implicit (`last_heartbeat + inactivity_seconds`); broken post-claim transitions | Explicit 3-state (`Active`, `Claimable`, `Claimed`) | Explicit 6-state (`PendingConfirmation`, `Active`, `Triggered`, `Released`, `Cancelled`, `Settled`) + reentrancy lock (`release_lock.rs`) + transition history | Explicit `vault_state_machine.rs` (`Active`, `Paused`, `Released`, `Cancelled`, `EmergencyFrozen`, `Failed`, `Archived`, `Pruned`) |
| **Soroban TTL / Archival** | Hardcoded `500_000` ledgers (~28.9d); mismatched with unbounded inactivity window | Hardcoded 30d instance TTL bump (`30 * 17_280` ledgers) | 30d threshold / 60d bump on both instance and persistent entries (`storage.rs`) | Clamped to `MAX_PERSISTENT_TTL = 3_110_400` (~180d), 180d hibernation cap (`constants.rs`), storage rent estimator (`contracts/vault/src/rent.rs`) |
| **Test Suite** | 9 contract tests; 3 non-behavioral web tests | 14 contract tests (`contracts/inherit-vault/src/test.rs`) | **142 test files** + fuzz harness + separate `@sorowill/sdk` & `sorowill-app` repos | **98 test files** + `proptest` + fuzz targets + `zk_verifier` + backend + web + mobile |
| **Deployment / Activity** | No verified Testnet deployment | Live on Testnet (`CAWHXHUN2UG5C7VQNIO5UAIPIINVBQKGHN5YZN62B3ZF4OKTARLO7FPZ`); static HTML mockup | Active Drips Stellar Wave project (last commit 2026-11-30) | Active Drips Stellar Wave project (PR #2265, last commit 2026-11-30) |

---

## Code-Backed Competitor Findings

### 1. InheritVault (`https://github.com/ishtiaqahmedcoder/InheritVault`, `6f259db`)
- **Contract (`contracts/inherit-vault/src/lib.rs`, 400 LOC):** Implements `init`, `check_in`, `withdraw`, `set_beneficiaries`, `set_schedule`, `deposit`, `claim`, plus read views (`deadline`, `is_claimable`, `status`, `time_left`, `beneficiaries`, `owner`, `token`, `last_check_in`).
- **Implemented vs. Documented:** Core single-vault contract and 14 unit tests are implemented; frontend (`web/`) is a static HTML/JS demo mockup and keeper bot is documented as planned.
- **Overlap:** Nearly 1:1 overlap with HeirSwitch's core primitive, already deployed on Testnet.

### 2. SoroWill (`https://github.com/SoroWill/sorowill-contracts`, `45cb8fc`)
- **Contract (`contracts/will/src/lib.rs`, 7,215 LOC; `types.rs`, `storage.rs`, `release_lock.rs`, `grace_boundary.rs`):** Implements `create_will`, `confirm_will`, `check_in`, `set_delegate`, `batch_check_in`, `trigger_will`, `emergency_checkin`, `release_inheritance`, `retry_failed_payout`, `cancel_will`, `close_will`, `update_beneficiaries`, `update_guardians_weighted`, `guardian_trigger`, `guardian_cancel_trigger`, `accept_guardian_role`, `add_hashed_beneficiary`, `reveal_and_claim`, `archive_will`, `split_will`, `merge_wills`.
- **Implemented vs. Documented:** Extensively implemented and tested across 142 test files plus companion `sorowill-sdk` and `sorowill-app` repositories.
- **Overlap:** Strictly subsumes HeirSwitch's entire contract and product surface.

### 3. TTL-Legacy (`https://github.com/TTL-Legacy/TTL-Legacy`, `49f3a42`)
- **Contracts (`contracts/ttl_vault/src/lib.rs`, `vault_state_machine.rs`, `constants.rs`, `contracts/vault/src/rent.rs`, `contracts/zk_verifier/`):** Implements `create_vault`, `create_vault_with_splits`, `check_in` (with owner, check-in delegate + nonce, and passkey delegation), `deposit`, `withdraw`, `batch_withdraw`, vesting schedules, hibernation capped at `MAX_PERSISTENT_TTL` (180 days), and storage rent estimation.
- **Implemented vs. Documented:** Extensively implemented across 98 test files, property tests, fuzz targets, and backend/frontend scaffolds (note: some secondary docs/roadmap items like custom token support are still evolving alongside core XLM/whitelisted token flows).
- **Overlap:** Directly owns HeirSwitch's exact *"TTL-Aware Dead-Man's Switch"* positioning.

---

## Verdict

No unserved user workflow differentiates HeirSwitch from InheritVault, SoroWill, and TTL-Legacy. Continuing as a standalone custodial inheritance vault was rejected at the Phase 1 gate. See [`PROJECT_STATUS.md`](../PROJECT_STATUS.md).

## December 2026 refresh for the Classic toolkit

**Refresh Date:** 2026-12-08

The material overlap starts with Stellar's own [CAP-21 key-recovery example](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0021.md#key-recovery). It documents time-delayed account recovery with a signed declaration followed by a recovery transaction. This toolkit applies the existing protocol with an armed PreAuthTx, an exportable exact transaction, and ongoing verification of the existing account's ability to execute it. That combination is the contribution worth evaluating.

- **[SEP-30](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0030.md)** covers account recovery and account transfer for Classic accounts via registered signing services that authenticate users off-chain (email, SMS, OAuth) and co-sign signer updates. It is an alternative for developers who want identity-based recovery backed by hosted recovery servers.
- **[Passkey Kit](https://github.com/stellar/passkey-kit)**, **[Smart Account Kit](https://github.com/stellar/smart-account-kit)** (`smart-account-kit-bindings`), and **[`@stellar-social-recovery/sdk`](https://github.com/davedumto/stellar-social-recovery)** cover WebAuthn (`secp256r1` via Protocol 21), guardian-approved time-locked social recovery, and programmable policies for **Soroban smart contract accounts**. They require adopting a smart-account contract architecture rather than operating on an existing Classic `G...` account.
- **Custodial Soroban inheritance vaults** (InheritVault, SoroWill, TTL-Legacy) require depositing assets into contract escrow and managing Soroban TTL/storage archival. Here the asset-holding Classic account, balances, and trustlines stay in place and the ledger changes who can sign.
- **[Stellar CLI 30.0.1](https://github.com/stellar/stellar-cli/releases/tag/v30.0.1)**, **[`@stellar/stellar-sdk`](https://www.npmjs.com/package/@stellar/stellar-sdk)**, **[Stellar Wallets Kit](https://github.com/Creit-Tech/Stellar-Wallets-Kit)**, and **[SEP-43](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md)** provide low-level transaction building and wallet connection plumbing, without canonical recovery kit verification, drift/reserve auditing, or preflight-gated CAP-15 recovery execution.

### What HeirSwitch / Stellar PreAuth Recovery adds beyond raw CAP-21

1. **Canonical, tamper-evident Recovery Kits (`b1-recovery-kit/v1`)**: Full envelope reconstruction from kit metadata to reject hidden operations, extra preconditions, network mismatches, duplicate JSON keys, and leaked secret seeds.
2. **Conservative live drift verification**: Ledger-freshness, ingestion-lag, sequence-floor/headroom, threshold, signer-policy, and sponsored-signer reserve checks distinguishing `HEALTHY`, `WARNING`, `RECOVERY_BLOCKED`, and `UNKNOWN`.
3. **Preflight-gated CAP-15 FeeBump execution**: Verifies eligibility, heir fee-source balance/authorization, exact outer hash, and heir signature before a single broadcast, returning the exact outer hash on ambiguous transport errors.
4. **Drop-in Classic compatibility**: Usable by any independent developer or operator on an existing Classic `G...` account without deploying a Soroban contract, migrating assets, or running a recovery server.

The comparison covered primary protocol docs, upstream source, npm packages, and repository documentation for Classic key recovery, SEP-30, passkey/smart accounts, social recovery SDKs, and custodial vaults. The bounded search found no documented package combining independently reconstructed CAP-21 recovery kits with live signer, sequence, inactivity, and reserve verification plus checked CAP-15 execution for existing Classic accounts. Adoption, willingness to integrate, and independent user validation remain unverified.
