# Final test evidence

The latest live Testnet end-to-end run executed on clean commit `9f1c3b807db9bcb41c429252bad861b85152a7be` (`tracked_source_dirty: false`, `docs/evidence/testnet-9f1c3b8.json`, SHA-256 `7d435ed921c47b9a66f46e5c397646aeb126cd72e81bc7da97ef29f2ee1130ea`), reproducing the full recovery lifecycle on Protocol 30. The earlier hardened Testnet run at `736931cc3e49206dfad552d018cfbbd07c6f8f26` is preserved alongside it. Local offline verification on Node 22.23.5 / npm 10.9.9 / Stellar SDK 17.5.0 passed all 24 tests, TypeScript checks, `npm audit --audit-level=high` (0 vulnerabilities), retained-kit offline CLI verification, and the 25-file package allowlist check.

Read-only Horizon queries confirmed the recorded FeeBump and both wallet arming transactions at their documented ledgers. Offline decoding matched the retained recovery envelope and verified the heir signature. Both wallet signatures and original transaction bodies also matched the retained evidence.

Use the [reviewer guide](REVIEWER_GUIDE.md) to clone the repository, run the checks, inspect the saved proof, or opt in to a new live run.

| Check | Observed |
| --- | --- |
| Locked install, build and typecheck | PASS (`tsc -p tsconfig.json --noEmit`, SDK 17.5.0) |
| Offline suite on Node 22.23.5 and npm 10.9.9 | 30 passed, 0 failed, 0 skipped (`kit.test.ts`, `reserve.test.ts`, `rpc.test.ts`, `verifier.test.ts`, `cli.test.ts`) |
| Registry dependency audit (`npm audit --audit-level=high`) | PASS — `found 0 vulnerabilities` |
| Package allowlist (`npm run check:package`) | PASS, 31 files (including `LICENSE`, `dist/src/*`, `README.md`, `CHANGELOG.md`, `package.json`). |
| Retained Testnet kit offline CLI check | PASS (`ok: true`, recomputed hash `d22c8a101d7594ea9556201f810cbf38f7945ecffe7b8b1ae760c634319500b0`) |
| Testnet end-to-end (`npm run test:testnet`) | PASS — 1 passed, 0 failed, 0 skipped on clean commit `9f1c3b8` (`docs/evidence/testnet-9f1c3b8.json`, FeeBump `f9d710f8...` at ledger 6142187) and previously on `736931c` |
| Real wallet Testnet arming | Verified for Varial 5.53.1 and xBull 1.40.0 with the Kit adapter at `736931c`. Each original body was preserved and accepted on ledger. |
| Hosted GitHub Actions | Push run on `main` verifies Node 22 and Node 24 (`sdk-and-cli`); live `testnet` job is manual `workflow_dispatch`. |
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
