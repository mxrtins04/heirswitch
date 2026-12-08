# Final test evidence

**HeirSwitch is built around Stellar Classic account and transaction capabilities. It is not a Soroban smart-contract recovery vault.**

This document is the concise verification package for external reviewers. It separates **local tests**, **current-revision Testnet execution**, **historical Testnet evidence**, and **unverified claims**.

## Supported Stellar Classic lifecycle

1. **Arm:** Owner signs a standard `SetOptions(PreAuthTx)` transaction adding the hash of one canonical unsigned recovery transaction (`b1-recovery-kit/v1`) without altering existing thresholds or master weight.
2. **Maintain:** Normal source-account transactions or `build-heartbeat` (`BumpSequence`) advance `sequence_time` and reset the CAP-21 inactivity clock; `build-cancel` (`SetOptions` weight `0`) revokes recovery.
3. **Verify:** Offline verification reconstructs the exact canonical `TransactionV1` from metadata. Live `verify` checks Horizon freshness, ingestion lag, sequence floor/headroom, thresholds, signer policy, reserve/sponsorship deltas (`analyzeAccountReserve`), and optional independent Stellar RPC cross-verification (`--rpc`).
4. **Execute:** Once `elapsed_inactivity_sec >= min_account_sequence_age_sec`, the heir wraps the exact unsigned inner transaction in a CAP-15 `FeeBumpTransaction`, signs the outer envelope, and submits once via `submit-feebump`. Stellar validators rotate control to the heir and disable the former master key (`masterWeight: 0`) while keeping balances and trustlines in the original account.

## Verification matrix

| Check | Scope / Provenance | Observed Result |
| --- | --- | --- |
| Locked install, build and typecheck | Local (`514c459` + CLI `--rpc` test) | PASS (`tsc -p tsconfig.json --noEmit`, `@stellar/stellar-sdk@17.5.0`) |
| Offline behavior suite (`npm test`) | Local (Node 22.23.5, npm 10.9.9) | PASS — 30 passed, 0 failed, 0 skipped across 5 offline suites (`kit.test.ts`, `reserve.test.ts`, `rpc.test.ts`, `verifier.test.ts`, `cli.test.ts`) |
| Hosted GitHub Actions (`sdk-and-cli`) | Hosted CI ([Run 48071751767](https://github.com/mxrtins04/heirswitch/actions/runs/48071751767) at `514c459`) | PASS on Node 22 and Node 24 (`testnet` job skipped — manual `workflow_dispatch` only) |
| Registry dependency audit (`npm audit --audit-level=high`) | Live registry check (2026-12-08) | PASS — `found 0 vulnerabilities` |
| Package allowlist (`npm run check:package`) | Local | PASS — 31 allowlisted files (`dist/src/*`, `LICENSE`, `README.md`, `CHANGELOG.md`, `package.json`) |
| Current-revision Testnet E2E (`npm run test:testnet`) | **Current revision** (`514c459a95fb2b8e37ecf963c963d73e5dbb7a37`, 2026-12-08, Protocol 30) | PASS (1/1) — includes live `verify --rpc https://soroban-testnet.stellar.org` (`rpc_cross_check: PASS`), arming (`09c59718...`), cancel (`16006134...`), activity (`bde01521...`), heartbeat (`5861d584...`), premature rejection, CAP-15 FeeBump recovery (`2be00fde...`), former-owner `tx_bad_auth`, and heir control (`d5cf784f...`) |
| Retained sanitized Testnet runs | **Historical** (`9f1c3b8` & `736931c`) | Preserved in `docs/evidence/testnet-9f1c3b8.json` (SHA-256 `7d435ed9...`) and `docs/evidence/testnet-736931c.json` (SHA-256 `0ebe9bca...`) |
| Real browser-wallet Testnet arming | **Historical** (`736931c`) | Varial 5.53.1 (`fca7fb10...`, ledger 6047242) and xBull 1.40.0 (`4f259765...`, ledger 6047220) |
| Mainnet, hardware wallets (Ledger), mobile wallets, non-arming wallet UI signing, external adoption | **Unverified / Unsupported** | Explicitly excluded; see [known limitations](KNOWN_LIMITATIONS.md) and [security model](SECURITY_MODEL.md) |

The suite rebuilds 48 v1 transactions and checks that a flipped bit fails verification. It also independently decodes raw XDR envelopes via `@stellar/stellar-sdk` `xdr.TransactionEnvelope.fromXDR`, checks envelopes with recomputed hashes, malformed JSON, underscore-adjacent secret seeds, positive `timeoutSeconds` enforcement, every health status, exact sequence and inactivity boundaries, selling liabilities, drift in signer weights and reserves, `createHorizonAdapter` retries and redirect rejection, and direct `submitRecoveryFeeBump` envelope/signature/error handling. HTTP fixtures cover rejection and uncertain submission. The retained live Testnet run adds cancellation, one normal source transaction, a heartbeat, precondition and signature rejections, and control rotation.

## Inspect the retained proof

After building, extract the already-consumed Testnet kit and verify it without a network call.

```sh
jq '.observations.kit' docs/evidence/testnet-736931c.json > /tmp/stellar-proof-consumed-kit.json
node dist/src/cli.js verify-offline /tmp/stellar-proof-consumed-kit.json --network testnet
sha256sum docs/evidence/testnet-736931c.json
```

The recorded SHA-256 is `0ebe9bca10c18b5032a83501d94d9ff78a458f20404c3ce5f0acf7ee7d9c01a8`. Compare the observed transaction hash, source and sequence to the [Testnet run table](TESTNET_EVIDENCE.md#hardened-sdk-and-cli-run). Public Testnet history may expire. Use the retained result XDR and snapshots to inspect older observations. The [wallet matrix](WALLET_MATRIX.md) records external wallet signing separately from the test suite.

To inspect all local changes after the Milestones 1–2 baseline:

```sh
git log --reverse --format='%H %s' ba842cc5777776c1a3e4dd4095b2a032ecfbfd95..HEAD
git diff --stat ba842cc5777776c1a3e4dd4095b2a032ecfbfd95..HEAD
```
