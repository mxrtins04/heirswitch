# Final test evidence

The complete local Testnet run used clean commit `736931cc3e49206dfad552d018cfbbd07c6f8f26` (before the additive hardening and test-expansion updates). Hosted offline verification last succeeded at public commit `bcae2a138933c4d5e3894d39fde8b384a3c1ec61` ([GitHub Actions run 47009175809](https://github.com/mxrtins04/heirswitch/actions/runs/47009175809)). Local offline verification on the updated tree (Node 22.23.5, npm 10.9.9, Stellar SDK 17.5.0) passed all 24 tests, TypeScript checks, retained-kit offline CLI verification, and the 25-file package allowlist check.

Read-only Horizon queries confirmed the recorded FeeBump and both wallet arming transactions at their documented ledgers. Offline decoding matched the retained recovery envelope and verified the heir signature. Both wallet signatures and original transaction bodies also matched the retained evidence.

Use the [reviewer guide](REVIEWER_GUIDE.md) to clone the repository, run the checks, inspect the saved proof, or opt in to a new live run.

| Check | Observed |
| --- | --- |
| Locked install, build and typecheck | PASS (`tsc -p tsconfig.json --noEmit`, SDK 17.5.0) |
| Offline suite on Node 22.23.5 and npm 10.9.9 | 24 passed, 0 failed, 0 skipped (`kit.test.ts`, `verifier.test.ts`, `cli.test.ts`) |
| Offline suite on Node 24.23.0 | 19 passed at `bcae2a1` in hosted CI; Node 24 re-verification for the latest commit awaits push + hosted CI |
| Registry dependency audit | 0 known high/critical vulnerabilities in hosted CI run `47009175809`; dependencies unchanged since `bcae2a1` |
| Package allowlist (`npm run check:package`) | PASS, 25 files (including `LICENSE`, `dist/src/*`, `README.md`, `CHANGELOG.md`, `package.json`). |
| Retained Testnet kit offline CLI check | PASS (`ok: true`, recomputed hash `d22c8a101d7594ea9556201f810cbf38f7945ecffe7b8b1ae760c634319500b0`) |
| Testnet end-to-end (`npm run test:testnet`) | 1 passed, 0 failed, 0 skipped at clean commit `736931c`; live re-run on the latest local commit is blocked in this offline sandbox (requires outbound access to SDF Testnet Horizon and Friendbot) |
| Real wallet Testnet arming | Verified for Varial 5.53.1 and xBull 1.40.0 with the Kit adapter at `736931c`. Each original body was preserved and accepted on ledger. |
| Hosted GitHub Actions | Push run `47009175809` passed at `bcae2a1` for Node 22 and 24 (live `testnet` job skipped). Hosted CI for the new local commit awaits maintainer push. |
| Hardware, Mainnet and independent external deployment | UNVERIFIED |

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
