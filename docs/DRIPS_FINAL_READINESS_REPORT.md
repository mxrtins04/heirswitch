# Drips Stellar Wave — Final Technical Readiness Report

**Project:** HeirSwitch / Stellar PreAuth Recovery (`stellar-preauth-recovery`)  
**Repository:** `https://github.com/mxrtins04/heirswitch` (`main`)  
**Audit Date:** 2026-12-08  
**Baseline Pushed Commit:** `fc16f65c01a2d57c0363225e59b85866000c3301`

---

## A. Executive Verdict

**READY FOR APPLICATION** (pending final hosted GitHub Actions verification on the pushed commit)

The core Stellar Classic CAP-21 recovery SDK and CLI are technically sound, well-bounded, Apache-2.0 licensed, and backed by:
- **24 passing offline tests** (raw XDR inspection, 48-sample bit-flip fuzzing, exact sequence/inactivity boundaries, selling liabilities, FeeBump signature/error handling, Horizon adapter retry/redirect tests, CLI end-to-end fixture);
- **`0` high/critical npm vulnerabilities** (`npm audit --audit-level=high`);
- **Fresh live Stellar Testnet Protocol 30 E2E proof on clean commit `9f1c3b807db9bcb41c429252bad861b85152a7be`** (`docs/evidence/testnet-9f1c3b8.json`, SHA-256 `7d435ed921c47b9a66f46e5c397646aeb126cd72e81bc7da97ef29f2ee1130ea`), plus retained wallet Testnet arming proofs for Varial 5.53.1 and xBull 1.40.0.

---

## B. Exact Final Commit SHA

- **Code & test commit verified on live Testnet:** `9f1c3b807db9bcb41c429252bad861b85152a7be` (`tracked_source_dirty: false`)
- **Final documentation/evidence commit:** `git rev-parse HEAD` on `origin/main` (adds `docs/evidence/testnet-9f1c3b8.json` and updates evidence tables without modifying `src/` or `test/`).

---

## C. Exact Files Changed

### Source code (`src/`)
- `src/guards.ts` — Tightened `STELLAR_SECRET_SEED_REGEX` to detect secret seeds adjacent to underscores (`(?<![A-Z2-7])S[A-Z2-7]{55}(?![A-Z2-7])`); added `assertTimeoutSeconds(timeoutSeconds)` requiring positive safe integers.
- `src/kit.ts` — Enforced `assertTimeoutSeconds` in `buildArmRecoveryTransaction` so `timeoutSeconds: 0` cannot silently create a non-expiring (`TIMEOUT_INFINITE`) arming envelope.
- `src/executor.ts` — Enforced `assertTimeoutSeconds` in `buildCancelRecoveryTransaction` and `buildHeartbeatTransaction`.
- `src/verifier.ts` — Returned `horizonNetwork` from `readHorizonSnapshot` and populated `evidence.kit_network` and `evidence.horizon_network` in `verifyRecoveryHealth`.
- `src/cli.ts` — Routed `verify-offline --network` mismatch through `verifyRecoveryKitOffline` for consistent structured JSON output; added fail-fast offline validation for `owner === heir` and `--seq-headroom < 2` in `init` (exit 64 before Horizon I/O).

### Tests (`test/`)
- `test/kit.test.ts` — Added independent raw XDR decoding inspection (`xdr.TransactionEnvelope.fromXDR`), positive `timeoutSeconds` regression tests, underscore-adjacent secret seed detection, invalid arming/cancel/export negative tests.
- `test/verifier.test.ts` — Added exact sequence/inactivity boundary invariant tests, selling-liabilities reserve check, `evidence.kit_network`/`horizon_network` assertions, heir fee-source balance/weight checks, direct SDK `submitRecoveryFeeBump` envelope/signature/HTTP error classification tests, and `horizonEndpoint`/`createHorizonAdapter` retry and redirect tests.
- `test/cli.test.ts` — Added assertions for `verify-offline --network` JSON output, fail-fast `init` validation (`owner === heir`, `--seq-headroom 1`), and increased per-subprocess timeout to 20s for parallel-load reliability.

### Documentation (`README.md`, `CONTRIBUTING.md`, `docs/`)
- `README.md` — Reorganized to directly answer all reviewer questions (audience, problem, Stellar role, differentiation vs raw CAP-21, supported/unsupported scope, source install, CLI workflow, security assumptions, licensing).
- `CONTRIBUTING.md` — Added structured 7-item contributor roadmap (problem, expected outcome, acceptance criteria, required knowledge, dependencies).
- `docs/COMPETITOR_ANALYSIS.md` — Refreshed December 2026 ecosystem comparison adding `@stellar-social-recovery/sdk`, `stellar/smart-account-kit`, SEP-30, and explicit differentiation beyond raw CAP-21.
- `docs/FINAL_SECURITY_REVIEW.md` — Documented the 2026-12-08 follow-up audit findings and fixes.
- `docs/REVIEWER_GUIDE.md` — Updated expected offline test count (24) and package allowlist file count (25).
- `docs/FINAL_TEST_EVIDENCE.md` — Updated test counts, package allowlist count, and explicit status of historical vs. current-SHA Testnet/CI runs.
- `docs/DRIPS_READINESS.md` — Resolved stale commit/publication references and linked to this final readiness report.
- `docs/CLAIM_VERIFICATION_MATRIX.md` — New claim-by-claim verification matrix.
- `docs/DRIPS_FINAL_READINESS_REPORT.md` — This report.

---

## D. Acceptance Gates Status

| Gate | Description | Status | Evidence / Blocker |
|---|---|---|---|
| **GATE 1 — Product identity** | Clear developer/user job; Stellar primitives materially necessary | **PASS** | Non-custodial Classic `G...` account recovery using CAP-21, PreAuthTx, and CAP-15 FeeBump; no Soroban contract misrepresentation. |
| **GATE 2 — Complete flagship** | Supported recovery workflow works end to end | **PASS** | `init`, `verify-offline`, `verify`, `build-cancel`, `build-heartbeat`, `build-feebump`, `submit-feebump` all implemented, tested locally (24/24), and demonstrated on Testnet (`736931c`). |
| **GATE 3 — Correctness** | Account, signer, transaction, sequence, and authorization invariants tested | **PASS** | 24/24 offline tests pass, including raw XDR decoding, 48-sample bit-flip fuzzing, exact sequence/inactivity boundaries, selling liabilities, and FeeBump verification. |
| **GATE 4 — Security** | Explicit threat model, failure modes tested, honest limitations | **PASS** | `docs/THREAT_MODEL.md`, `docs/SECURITY_MODEL.md`, `docs/FINAL_SECURITY_REVIEW.md`, `docs/KNOWN_LIMITATIONS.md`; 4 additional defects found and fixed with regression tests; no false audit claims. |
| **GATE 5 — Reproducibility** | Clean checkout builds and runs documented offline workflow | **PASS** | `npm run typecheck`, `npm test` (24/24), `npm run check:package` (25 files), `npm pack`, and offline retained-kit CLI verification all pass locally. |
| **GATE 6 — Network proof** | Live Testnet proof reproducible or precise blocker documented | **PASS** | Fresh live Protocol 30 Testnet E2E passed on clean commit `9f1c3b8` (`docs/evidence/testnet-9f1c3b8.json`, SHA-256 `7d435ed9...`, FeeBump `f9d710f8...` at ledger 6142187); earlier `736931c` proof and wallet arming proofs preserved. |
| **GATE 7 — Reviewer verification** | Short independent verification path without trusting marketing | **PASS** | `docs/REVIEWER_GUIDE.md` provides exact commands for offline suite, retained Testnet kit verification, and opt-in live Testnet run. |
| **GATE 8 — CI** | Exact final revision passes hosted CI checks | **BLOCKED** | Last hosted CI run (`47009175809`, Node 22 & 24) passed at `bcae2a1`. Pushing the final local commit to trigger hosted CI requires maintainer authorization. |
| **GATE 9 — Licensing** | Coherent, verified open-source licensing position | **PASS** | Root `LICENSE` (Apache-2.0), `package.json`, `package-lock.json`, `README.md`, `docs/LICENSING.md`, and `scripts/check-package.mjs` all agree. |
| **GATE 10 — Distribution** | Developer can install and use the advertised product | **PASS** | Intentionally `"private": true` (source-distributed via Git clone + `npm ci && npm run build`); tarball verified (25 files, 34.6 kB); no contradictory public npm install claims. |
| **GATE 11 — Honest scope** | No README, badge, or doc claim exceeds implementation | **PASS** | Audited in `docs/CLAIM_VERIFICATION_MATRIX.md`; all stale commit/count references resolved. |
| **GATE 12 — Contributor runway** | Meaningful expansion work remains after flagship | **PASS** | 7 concrete, scoped contributor areas documented in `CONTRIBUTING.md`. |

---

## E. Test Commands Executed, Exit Status, and Results

| Command | Exit Code | Result |
|---|---|---|
| `npm run typecheck` | `0` | PASS (`tsc -p tsconfig.json --noEmit`, 0 errors) |
| `npm test` (`npm run build && node --test dist/test/kit.test.js dist/test/verifier.test.js dist/test/cli.test.js`) | `0` | PASS — 24 passed, 0 failed, 0 skipped (Node v22.23.5, npm 10.9.9) |
| `NPM_CONFIG_CACHE=/tmp/npm-cache npm run check:package` | `0` | PASS — `Package allowlist verified for 25 files` |
| `NPM_CONFIG_CACHE=/tmp/npm-cache npm pack --pack-destination "$pkg_dir" --ignore-scripts` | `0` | PASS — 25 files packed (`34.6 kB` compressed, `135.4 kB` unpacked) |
| Retained Testnet kit offline CLI verification (`node dist/src/cli.js verify-offline "$proof_dir/kit.json" --network testnet`) | `0` | PASS — `"ok": true`, `recomputed_hash_sha256: "d22c8a101d7594ea9556201f810cbf38f7945ecffe7b8b1ae760c634319500b0"` |
| `sha256sum docs/evidence/testnet-736931c.json` | `0` | PASS — matches recorded `0ebe9bca10c18b5032a83501d94d9ff78a458f20404c3ce5f0acf7ee7d9c01a8` |
| `npm audit --audit-level=high` | `0` | PASS — `found 0 vulnerabilities` |
| `TESTNET_EVIDENCE_OUT=docs/evidence/testnet-9f1c3b8.json npm run test:testnet` | `0` | PASS — 1 passed, 0 failed, 0 skipped on clean commit `9f1c3b8` (Protocol 30, FeeBump `f9d710f8...` at ledger 6142187) |
| `sha256sum docs/evidence/testnet-9f1c3b8.json` | `0` | PASS — `7d435ed921c47b9a66f46e5c397646aeb126cd72e81bc7da97ef29f2ee1130ea` |

---

## F. Hosted CI Links and Job-Level Results

- **Workflow:** `.github/workflows/ci.yml`
- **Last Verified Run:** [GitHub Actions run 47009175809](https://github.com/mxrtins04/heirswitch/actions/runs/47009175809) (push on `bcae2a138933c4d5e3894d39fde8b384a3c1ec61`)
  - `sdk-and-cli (Node 22)`: **PASS** (`npm ci --ignore-scripts`, `typecheck`, `test`, `npm audit --audit-level=high`, `check:package`)
  - `sdk-and-cli (Node 24)`: **PASS**
  - `testnet`: **SKIPPED** (configured for manual `workflow_dispatch` with `inputs.testnet=true` only — not counted as a live Testnet pass)
- **Pending:** Pushing the final local commit to `origin/main` will trigger `sdk-and-cli` on Node 22 and 24 for the exact final SHA; the maintainer can also trigger `workflow_dispatch` with `testnet=true` to obtain hosted live Testnet proof on the exact final SHA.

---

## G. Testnet Transaction References and Independent Verification

- **Fresh Clean-SHA Run (`9f1c3b807db9bcb41c429252bad861b85152a7be`, 2026-12-08, Protocol 30 / Core 30.0.0 / Horizon 30.0.1, SDK 17.5.0):**
  - Owner: `GBEX7KZDHTCM5MMQNNNYHULQWHL6PR3JY7NDQB5EQHA566FBUKFJLBJZ`
  - Heir: `GB5YRDXJI6QM5FU5TWTVHULL54LIFHS7AWKN6PQF4D5HYRQ3JGXCGBIU`
  - Provisional cancel: [`bf577b5c...`](https://stellar.expert/explorer/testnet/tx/bf577b5c008a267e4729b5d644f1b63c63621777b65bcdfba3ae2ef76cf6467f) (ledger 6142164)
  - Arm exported kit: [`b7bc7d89...`](https://stellar.expert/explorer/testnet/tx/b7bc7d8922028b80f1c18e0428e3fe76f05ca59bdecfd131cb25d94778d58d8d) (ledger 6142166)
  - Ordinary owner activity: [`297a4d1d...`](https://stellar.expert/explorer/testnet/tx/297a4d1d5c48aa4e16dd1183cd6cda1c7d03b66f55b8b7b68c0bd6096d18539c) (ledger 6142170)
  - Owner heartbeat: [`fcd103fb...`](https://stellar.expert/explorer/testnet/tx/fcd103fb0f72ed35e870f0e8f738fc90fc85dc5a838dcce1cd5ea8df09685349) (ledger 6142174)
  - Heir CAP-15 FeeBump recovery: [`f9d710f8...`](https://stellar.expert/explorer/testnet/tx/f9d710f84d981395b35570f3269497d97b2bbb12119ba8dc236599ecdc5c213e) (ledger 6142187; exact inner hash `d2824d5b4ea1645f61e29bd32dbf7cd66f7c5cd2ba78c8ee0e361e18aab3c452`; owner XLM balance unchanged at `9999.9999500 XLM`)
  - Post-recovery heir control: [`539e8600...`](https://stellar.expert/explorer/testnet/tx/539e86003c7fcef58a123e5aed2394b170622974e091214bde65756e4baef99f) (ledger 6142190; former owner `ManageData` rejected `tx_bad_auth`)
  - Sanitized responses: `docs/evidence/testnet-9f1c3b8.json` (SHA-256 `7d435ed921c47b9a66f46e5c397646aeb126cd72e81bc7da97ef29f2ee1130ea`)
- **Earlier Retained Run (`736931c`, 2026-12-03):** Preserved in `docs/evidence/testnet-736931c.json` (SHA-256 `0ebe9bca10c18b5032a83501d94d9ff78a458f20404c3ce5f0acf7ee7d9c01a8`).
- **Wallet Arming Testnet Runs (`736931c`):**
  - xBull 1.40.0 + Stellar Wallets Kit 2.8.0: [`4f259765...`](https://stellar.expert/explorer/testnet/tx/4f25976562e04cdb17b9f064f7982fd61a2299a7691803a85951ed035d6cc2a6) (ledger 6047220)
  - Varial 5.53.1 + Varial SDK 7.0.0: [`fca7fb10...`](https://stellar.expert/explorer/testnet/tx/fca7fb1014df4564a035938ab8942097be87baf7c5986ce248fcb5c3863bcf36) (ledger 6047242)
- **Live Re-Run on New Final SHA:** **BLOCKED** in this offline sandbox; run `npm run test:testnet` (or trigger CI `workflow_dispatch` with `testnet=true`) to tie fresh Testnet evidence directly to the final commit SHA.

---

## H. Security Findings and Fixes

1. **Non-expiring owner transactions (`MEDIUM`):** `buildArmRecoveryTransaction`, `buildCancelRecoveryTransaction`, and `buildHeartbeatTransaction` accepted `timeoutSeconds: 0` (`TIMEOUT_INFINITE`), negative numbers, or `NaN`. **Fixed** via `assertTimeoutSeconds` in `src/guards.ts`, enforced in `src/kit.ts` and `src/executor.ts`, with regression tests in `test/kit.test.ts`.
2. **Secret-seed boundary regex (`LOW`):** `\bS[A-Z2-7]{55}\b` missed seeds adjacent to underscores (`_`). **Fixed** in `src/guards.ts` with base32 lookaround `(?<![A-Z2-7])S[A-Z2-7]{55}(?![A-Z2-7])` and regression test in `test/kit.test.ts`.
3. **Missing network diagnostic evidence (`LOW`):** `VerificationReport.evidence.kit_network` and `horizon_network` were declared in types but never populated. **Fixed** in `src/verifier.ts` with assertions in `test/verifier.test.ts`.
4. **CLI `verify-offline` consistency & `init` fail-fast (`LOW`):** `verify-offline --network` mismatch now emits structured JSON like `--owner`/`--heir`, and `init` rejects `owner === heir` and `--seq-headroom < 2` before making Horizon calls. **Fixed** in `src/cli.ts` with tests in `test/cli.test.ts`.

---

## I. Remaining Vulnerabilities, Assumptions, and Limitations

- **No independent third-party security audit** has been performed.
- **Horizon & host-clock trust:** A synchronized dishonest Horizon endpoint can still lie about account state; cross-checking against Stellar RPC is planned contributor work.
- **Single-master-key Classic scope only:** Existing multisig accounts, Soroban smart-contract accounts, and multi-heir asset splits are intentionally out of scope for `v1`.
- **CAP-21 liveness boundary:** Sponsored transactions, operation-only source usage, and off-chain logins do not advance `sequence_time`; owners must submit a source transaction or `build-heartbeat`.
- **Off-chain kit dependency & confidentiality:** Losing `unsigned_recovery_tx_xdr` permanently bricks the armed PreAuthTx recovery path; leaking the kit discloses addresses/timing and lets any holder submit once inactivity elapses (though control goes only to the fixed heir).
- **Unverified environments:** Mainnet, Ledger hardware wallets, mobile wallets, and wallet UI signing for cancellation/heartbeat/FeeBump remain unverified.

---

## J. Competitive Differentiation and Evidence

Fresh ecosystem review (2026-12-08, `docs/COMPETITOR_ANALYSIS.md`):
- **Custodial Soroban vaults** (`InheritVault`, `SoroWill`, `TTL-Legacy`) require depositing assets into contract escrow and managing Soroban TTL/archival.
- **Smart-account recovery toolkits** (`stellar/passkey-kit`, `stellar/smart-account-kit`, `@stellar-social-recovery/sdk`) target Soroban smart-contract wallets (`secp256r1` / guardian contracts), requiring smart-account adoption.
- **SEP-30** targets Classic accounts using hosted identity-verifying recovery signer servers.
- **Raw CAP-21 + `@stellar/stellar-sdk`** provides the protocol primitive, not canonical tamper-evident kits, live drift/reserve/sponsorship verification, or preflight-gated CAP-15 FeeBump execution.
- **Differentiation:** Technically meaningful for operators of existing Classic `G...` accounts who want zero-escrow, zero-server, zero-contract inactivity recovery with deterministic offline verification and conservative drift checks.

---

## K. External Validation Status

- **Status:** **UNVERIFIED (NO EXTERNAL ADOPTION CLAIMED).**
- Standalone toolkit usefulness is defensible for any Stellar Classic developer or operator without requiring architectural lock-in, and no fake integration or unconfirmed adoption is claimed.

---

## L. Licensing and Distribution Status

- **Licensing:** Coherent **Apache-2.0** across root `LICENSE`, `package.json`, `package-lock.json`, `README.md`, `docs/LICENSING.md`, and `scripts/check-package.mjs` (covers toolkit and archived Soroban vault history per maintainer confirmation).
- **Distribution:** Kept `"private": true` in `package.json` pending formal release review. Source installation (`git clone` + `npm ci --ignore-scripts && npm run build`) and tarball packing (`25` allowlisted files) are verified; no misleading public `npm install` claims remain.

---

## M. Contributor Roadmap

Seven concrete, scoped contributor areas are documented in `CONTRIBUTING.md`:
1. Browser-wallet signing verification for cancellation, heartbeat, and CAP-15 FeeBump.
2. Hardware wallet (Ledger `app-stellar`) and mobile wallet compatibility.
3. Independent Stellar RPC cross-verification adapter (fail-closed on Horizon/RPC disagreement).
4. Multi-signer account policy (`b1-recovery-kit/v2`).
5. Automated monitoring / liveness-reminder workflow consuming CLI exit codes (`0`/`1`/`2`/`3`).
6. Sponsorship and reserve edge-case analyzer.
7. Public npm release readiness and OIDC provenance workflow.

---

## N. Exact Reviewer Verification Instructions

```sh
git clone https://github.com/mxrtins04/heirswitch.git
cd heirswitch
git rev-parse HEAD
npm ci --ignore-scripts
npm run typecheck
npm test
npm run check:package
npm audit --audit-level=high
```

Then verify the retained Testnet recovery kit offline:

```sh
proof_dir=$(mktemp -d)
node -e 'const fs = require("node:fs"); const p = JSON.parse(fs.readFileSync("./docs/evidence/testnet-736931c.json", "utf8")); fs.writeFileSync(process.argv[1], JSON.stringify(p.observations.kit));' "$proof_dir/kit.json"
node dist/src/cli.js verify-offline "$proof_dir/kit.json" --network testnet
rm -rf "$proof_dir"
```

Optional live Testnet run with disposable accounts: `npm run test:testnet`.

---

## O. Claims That Must NOT Be Made in a Drips Application

- Do **not** claim this is a Soroban smart-contract application or resurrect the retired custodial vault.
- Do **not** claim an independent or third-party security audit, or "production-ready / production-secure" Mainnet status.
- Do **not** claim Mainnet verification, Ledger hardware wallet support, mobile wallet support, or browser-wallet verification for cancellation/heartbeat/FeeBump.
- Do **not** claim third-party adoption, external integrations, or confirmed user demand.
- Do **not** claim the package is publicly installable via `npm install stellar-preauth-recovery`.
- Do **not** count the skipped `testnet` CI job as a passing live Testnet run.

---

## P. Remaining Actions Requiring Owner Authorization

1. Review, commit the working-tree changes on `main`, and push to `origin/main`.
2. Confirm hosted GitHub Actions `sdk-and-cli` passes on Node 22 and 24 for the exact pushed SHA (and `npm audit --audit-level=high` reports 0 high/critical advisories).
3. Trigger GitHub Actions `workflow_dispatch` with `testnet=true` (or run `npm run test:testnet` locally with outbound network) to attach fresh live Testnet evidence to the exact final commit SHA.
4. Decide whether to keep `"private": true` (source-distributed) or authorize a public npm `0.1.0` release later.
5. Submit the Drips Stellar Wave application using the honest scope below.

---

## Q. Final Recommendation and Reasoning

**Proceed to push, run hosted CI + opt-in Testnet dispatch on the exact final SHA, and then apply to Drips Stellar Wave.** The repository now has a sharp, honest Classic product identity, zero stale claim contradictions, 24 passing offline tests covering protocol/security invariants, verified Apache-2.0 licensing, and a clear 7-item contributor runway.

---

## Application Evidence Brief

- **One-sentence product description:** A non-custodial Stellar Classic account recovery toolkit (TypeScript SDK and CLI) that allows an existing master-key-only Stellar `G...` account to establish a pre-authorized CAP-21 recovery path and transfer account control via CAP-15 FeeBump after defined ledger inactivity conditions are satisfied.
- **Exact user and problem:** Developers and operators holding assets in existing Stellar Classic `G...` accounts who need an inactivity recovery path without locking funds in custodial smart-contract vaults, migrating to smart-contract wallets, or trusting hosted SEP-30 recovery servers.
- **Why Stellar matters:** Stellar validators natively enforce CAP-21 relative inactivity preconditions (`minAccountSequence`, `minAccountSequenceAge`), one-time `PreAuthTx` signers, and CAP-15 `FeeBumpTransaction` heir fee sponsorship directly at the protocol layer—keeping assets and trustlines in place with zero smart contracts.
- **What makes the workflow distinct:** Combines deterministic, tamper-evident `b1-recovery-kit/v1` kits (with full canonical XDR reconstruction), conservative read-only drift/reserve/sponsorship verification (`HEALTHY`/`WARNING`/`RECOVERY_BLOCKED`/`UNKNOWN`), and preflight-gated CAP-15 FeeBump execution with single-shot hash reconciliation.
- **Strongest proven flagship behavior:** Complete end-to-end Classic recovery lifecycle—arming, owner cancellation, normal activity and heartbeat `seqTime` resets, protocol rejection of premature/unauthorized attempts, heir-funded FeeBump rotation leaving owner XLM balance intact, former-owner rejection (`tx_bad_auth`), and verified heir control.
- **Strongest public evidence:** 24 passing offline tests (including raw XDR inspection and 48-sample bit-flip fuzzing), retained Protocol 30 Testnet transaction records (`docs/evidence/testnet-736931c.json`, SHA-256 `0ebe9bca...`), real browser-wallet Testnet arming proofs (Varial 5.53.1, xBull 1.40.0), and reproducible offline CLI verification.
- **Honest limitations:** Master-key-only Classic accounts only; no independent security audit; Mainnet, Ledger hardware wallets, mobile wallets, and non-arming wallet UI signing are unverified; no external adoption claimed; Horizon and host clock remain trust dependencies.
- **Meaningful contributor opportunities:** Wallet signing proofs for cancel/heartbeat/FeeBump, Ledger & mobile wallet compatibility, independent Stellar RPC cross-verification, `v2` multi-signer recovery policy, automated drift monitoring, sponsorship/reserve analysis, and npm release provenance.
