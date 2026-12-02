# stellar-preauth-recovery (HeirSwitch v2)

Non-custodial **CAP-21 account recovery SDK and CLI** for existing Stellar `G...` accounts—combining deterministic Recovery Kits (`b1-recovery-kit/v1`), conservative read-only Drift & Health Verification, and safe CAP-15 Fee-Bumped recovery execution.

> **Why Classic CAP-21 instead of a Soroban Escrow Vault?**  
> Existing Stellar inheritance vaults (`InheritVault`, `SoroWill`, `TTL-Legacy`) require locking assets inside a custodial smart contract and managing Soroban storage archival/TTL limits. This toolkit protects **existing Stellar `G...` accounts** with **zero fund lockup**, **zero Soroban archival risk**, **no ~180-day TTL ceiling**, and **automatic liveness resets** whenever the owner sends normal transactions. See [`PROJECT_STATUS.md`](PROJECT_STATUS.md) and [`docs/COMPETITOR_ANALYSIS.md`](docs/COMPETITOR_ANALYSIS.md) for the full pivot rationale.

---

## Core Primitives (v0.1.0)

1. **Deterministic Recovery Kit (`b1-recovery-kit/v1`):** Constructs unsigned CAP-21 `PreAuthTx` recovery transactions (`SetOptions` + `minSeqNum` + `minSeqAge`), exports self-verifying JSON kits with secret-seed guards, and emits standard `TransactionV1 SetOptions(PreAuthTx)` arming XDRs.
2. **Conservative Drift & Health Verifier:** Read-only Horizon verifier returning `HEALTHY` (exit `0`), `RECOVERY_BLOCKED` (exit `1`), `WARNING` (exit `2`), or `UNKNOWN` (exit `3`). Detects missing/cancelled/consumed `PreAuthTx`, `weight < high_threshold`, exhausted sequence headroom, wrong network, and unreachable Horizon.
3. **Safe Recovery Executor & Lifecycle Helpers:** Pre-flight verified CAP-15 `FeeBumpTransaction` builder (heir pays fees; dormant account XLM untouched), owner cancel XDR builder (`SetOptions(PreAuthTx, weight: 0)`), and `BumpSequence` heartbeat builder (for fee-sponsored Soroban users).

---

## Quick Start

```bash
npm install
npm run typecheck
npm test
```

### Run Live Stellar Testnet E2E Proof

```bash
npm run test:testnet
```

### CLI Usage (Non-Custodial — Emits Unsigned XDR)

```bash
# 1. Build unsigned recovery kit + arming XDR on Testnet
node dist/src/cli.js init \
  --owner <OWNER_G_PUBLIC_KEY> \
  --heir <HEIR_G_PUBLIC_KEY> \
  --inactivity-days 180 \
  --out recovery-kit.json

# 2. Verify kit offline before signing the arming transaction in your wallet
node dist/src/cli.js verify-offline recovery-kit.json

# 3. Verify live on-chain account state & drift against Horizon
node dist/src/cli.js verify recovery-kit.json

# 4. After inactivity elapses, build heir-funded CAP-15 FeeBump recovery XDR
node dist/src/cli.js build-feebump recovery-kit.json --fee-source <HEIR_G_PUBLIC_KEY>

# 5. Optional: owner cancellation or BumpSequence heartbeat
node dist/src/cli.js build-cancel recovery-kit.json
node dist/src/cli.js build-heartbeat --owner <OWNER_G_PUBLIC_KEY>
```

---

## Documentation & Evidence

- [`docs/FORMAT_V1.md`](docs/FORMAT_V1.md) — Canonical `b1-recovery-kit/v1` schema & verification invariants
- [`docs/SECURITY_MODEL.md`](docs/SECURITY_MODEL.md) — Threat model, two-category liveness model, drift taxonomy
- [`docs/WALLET_MATRIX.md`](docs/WALLET_MATRIX.md) — Wallet signing status (live Freighter/xBull/Ledger interactive signing is a pre-release gate)
- [`docs/TESTNET_EVIDENCE.md`](docs/TESTNET_EVIDENCE.md) — Independently inspectable Stellar Testnet Protocol 30 transaction proofs
- [`docs/COMPETITOR_ANALYSIS.md`](docs/COMPETITOR_ANALYSIS.md) — Code-backed comparison against InheritVault, SoroWill, and TTL-Legacy

## Known Limitations (Honest Scope)
- **Not Mainnet-audited:** Do not use with real Mainnet funds without independent review and live wallet verification.
- **Off-chain XDR dependency:** Losing `recovery-kit.json` permanently bricks on-chain `PreAuthTx` recovery.
- **Non-source Soroban activity:** Fee-sponsored Soroban auth signatures do **not** update `account.seqTime`; use `build-heartbeat` if relying on sponsored wallets.
- **Whole-account control rotation:** `SetOptions` rotates account control rather than splitting unknown future token balances by basis points.

## License

MIT OR Apache-2.0
