# Project Status — Pivot from v0 Soroban Vault to CAP-21 Recovery Toolkit

**Status:** ACTIVE (Pivoted to B1-Classic CAP-21 Non-Escrow Account Recovery SDK & CLI)  
**Pivot Date:** 2026-12-02  
**Legacy v0 Baseline Commit:** `c3debbd578f2d46ab3cecfb86f09d3a5a8b9a25c` (`main`)

---

## Why the v0 Soroban Vault Was Retired

The original HeirSwitch v0 custodial Soroban vault (`contracts/heirswitch`, commit `c3debbd`) was evaluated against active Stellar/Soroban inheritance implementations before investing in further contract, frontend, or Testnet work. Code-level inspection of **InheritVault**, **SoroWill**, and **TTL-Legacy** (see [`docs/COMPETITOR_ANALYSIS.md`](docs/COMPETITOR_ANALYSIS.md)) established that **no meaningful user-workflow differentiation survived for a custodial Soroban escrow vault**:

- Every capability in v0 `contracts/heirswitch/src/lib.rs` (single-token custodial dead-man's switch, basis-point multi-heir splits summing to `10,000`, owner `heartbeat`, optional guardian `guardian_extend`, and `extend_ttl` on writes) is strictly subsumed by **SoroWill** (142 test files, multi-token wills, weighted guardian quorum, SDK + dApp) and **TTL-Legacy** (98 test files, Passkeys, `MAX_PERSISTENT_TTL` clamping, rent estimation, hibernation, vesting).
- The minimal single-vault footprint already exists on Stellar Testnet in **InheritVault** (`CAWHXHUN2UG5C7VQNIO5UAIPIINVBQKGHN5YZN62B3ZF4OKTARLO7FPZ`).
- Both **SoroWill** and **TTL-Legacy** are actively maintained Drips Stellar Wave participants.

Rather than shipping a redundant fourth custodial Soroban vault, this repository preserves its full Git history and pivots to an unserved Stellar-native workflow validated on **Stellar Testnet (Protocol 30)**: a **non-custodial CAP-21 account recovery toolkit (`stellar-preauth-recovery`)** for existing Stellar `G...` accounts—combining deterministic Recovery Kits (`b1-recovery-kit/v1`), conservative read-only Drift & Health Verification, and safe CAP-15 Fee-Bumped execution, with **zero fund lockup** and **zero Soroban storage archival risk**.

---

## Verified Baseline Snapshot (`c3debbd578f2d46ab3cecfb86f09d3a5a8b9a25c`)

### Toolchain
- `rustc 1.95.0 (59807616e 2026-04-14)` / `cargo 1.95.0` (`wasm32v1-none`, `wasm32-unknown-unknown`)
- `stellar 28.1.0` (`stellar-xdr 28.0.0`)
- `soroban-sdk = "29.0.1"` (`Cargo.toml`)
- `node v22.23.5` / `npm 10.9.9` (`web/node_modules` not installed)

### Verified Build & Test Results
| Check | Command | Result |
|---|---|---|
| Contract unit tests | `cargo test -j 2` | **PASS** — `9 passed; 0 failed` (`contracts/heirswitch/src/test.rs`) |
| Contract WASM build | `stellar contract build` | **PASS** — `target/wasm32v1-none/release/heirswitch.wasm` (`14,993` bytes optimized from `18,283` bytes; 20 exported functions) |
| Optimized WASM SHA-256 | `sha256sum target/wasm32v1-none/release/heirswitch.wasm` | `8f9c16700774312f5694397979b7a01d9bdd4ddc7ad901f1e770b739ab71a55f` |
| Web tests | `node --test web/src/lib/*.test.mjs` | **PASS (3/3)** — non-behavioral (inline math re-implementation + `fs.readFileSync` substring checks) |

---

## Known Technical Defects (Unfixed by Design — Archived)

Do not deploy the archived contract or frontend to Mainnet or treat them as production-ready. Key defects observed at baseline:

1. **TTL vs. Inactivity Window Mismatch (`contracts/heirswitch/src/lib.rs:20-21, 40-42`):** `TTL_EXTEND_TO_LEDGERS = 500_000` (~28.9 days at 5s/ledger), while `inactivity_seconds` has no upper bound (UI defaults to 90 days). A vault can be archived before its claim deadline. `claim_heir_share` does not extend TTL on `DataKey::Claimed(heir)` or `DataKey::Vault`.
2. **Broken Post-Claim Lifecycle (`contracts/heirswitch/src/lib.rs:77-242`):** After an heir claims, the owner can still call `owner_withdraw`, `deposit`, `heartbeat`, and `set_guardian`, and a guardian can still call `guardian_extend`, re-locking remaining unclaimed heirs or draining their owed principal.
3. **Incomplete Beneficiary Validation (`contracts/heirswitch/src/lib.rs:47-56, 259-268`):** Duplicate heir addresses, owner-as-beneficiary, and unbounded beneficiary vector lengths are not rejected.
4. **Arithmetic Overflow & Dust Loss (`contracts/heirswitch/src/lib.rs:91, 233, 237`):** `(state.locked_principal * (bps as i128)) / (TOTAL_BPS as i128)` can overflow `i128` on large principals, and integer-division remainder dust is permanently stranded in the contract.
5. **Simulated Frontend State (`web/src/app/page.tsx:29-114`):** Initializes with placeholder addresses (`GOWNER...CUSTODY`, `CUSDC...SAC`, `GSPOUSE...HEIR1`), mutates local React state and generates "receipts" immediately on click before Freighter signing or RPC confirmation, never polls `getTransaction`, and ignores decoded RPC state in `fetchVaultStateRpc`.
6. **Non-Portable Scripts & Incomplete CI:** `scripts/verify-all.sh` defaults `CARGO_TARGET_DIR` to a local machine path (`/home/mxr/.cache/soroban29-target`); `.github/workflows/ci.yml` does not run `clippy`, `fmt`, `stellar contract build`, or frontend typecheck/build/tests.

---

## Archive Rules Preserved
- Repository source and Git history preserved intact; no destructive resets or force-pushes.
- No Drips application submitted; no competitor maintainers contacted.
- Full competitor comparison preserved in [`docs/COMPETITOR_ANALYSIS.md`](docs/COMPETITOR_ANALYSIS.md).

## Current implementation

The above records the vault retirement and early pivot. The hardened TypeScript implementation, current proof and remaining release gates are described in [Drips readiness](docs/DRIPS_READINESS.md) and [final test evidence](docs/FINAL_TEST_EVIDENCE.md).

The repository uses [Apache-2.0](LICENSE), including the archived vault and its historical contributions. The [licensing record](docs/LICENSING.md) describes the scope.
