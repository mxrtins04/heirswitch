# Final test evidence

The complete live flagship ran from clean commit `736931cc3e49206dfad552d018cfbbd07c6f8f26`. The initial hardened code commit is `6d206a2a90e39271dce00551819a3de37b278d96`. Later commits record evidence or documentation. GitHub Actions on the hardened revision remain unverified until the revision is published.

## Reproduce from a local clone

```sh
git clone --no-hardlinks /home/mxr/martins/heirswitch /tmp/stellar-recovery-repro
cd /tmp/stellar-recovery-repro
git switch --detach 736931cc3e49206dfad552d018cfbbd07c6f8f26
git status --porcelain
node --version
npm --version
npm ci --ignore-scripts
npm run typecheck
npm test
npm audit --audit-level=high
npm run check:package
TESTNET_EVIDENCE_OUT=/tmp/stellar-recovery-new-run.json npm run test:testnet
```

Use a new clone destination and unused evidence path. With a read-only npm cache, set `npm_config_cache` to a writable directory before running the commands. The final step requires live Horizon and Friendbot. It uses new accounts and produces new hashes.

| Check | Observed |
| --- | --- |
| Locked install, build and typecheck | PASS in isolated checkout. SDK 17.5.0 |
| Offline suite on Node 22.23.5 and npm 10.9.9 | 19 passed, 0 failed, 0 skipped |
| Offline suite on Node 24.23.0 | 19 passed, 0 failed, 0 skipped |
| Registry dependency audit | 0 known vulnerabilities returned |
| Package allowlist | PASS, 24 files. Installed the packed tarball in a separate directory, imported the library and ran the installed command. |
| Testnet end-to-end | 1 passed, 0 failed, 0 skipped in the completed run. Two earlier pinned runs stopped on network errors. |
| Real wallet Testnet arming | Verified for Varial 5.53.1 and xBull 1.40.0 with the Kit adapter. Each original body was preserved and accepted on ledger. |
| Hosted GitHub Actions | UNVERIFIED for the hardened SHA |
| Hardware, Mainnet and independent external deployment | UNVERIFIED |

The suite rebuilds 48 v1 transactions and checks that a flipped bit fails verification. It also checks envelopes with recomputed hashes, malformed JSON, every health status, drift in signer weights and reserves, and tampered FeeBumps. HTTP fixtures cover rejection and uncertain submission. The live run adds cancellation, one normal source transaction, a heartbeat, precondition and signature rejections, and control rotation.

## Inspect the retained proof

From the current branch, extract the already-consumed Testnet kit and verify it without a network call.

```sh
jq '.observations.kit' docs/evidence/testnet-736931c.json > /tmp/stellar-proof-consumed-kit.json
node dist/src/cli.js verify-offline /tmp/stellar-proof-consumed-kit.json --network testnet
sha256sum docs/evidence/testnet-736931c.json
```

Compare the observed transaction hash, source and sequence to the [Testnet run table](TESTNET_EVIDENCE.md#hardened-sdk-and-cli-run). Public Testnet history may expire. Use the retained result XDR and snapshots to inspect older observations. The [wallet matrix](WALLET_MATRIX.md) records external wallet signing separately from the test suite.

To inspect all local changes after the Milestones 1–2 baseline:

```sh
git log --reverse --format='%H %s' ba842cc5777776c1a3e4dd4095b2a032ecfbfd95..HEAD
git diff --stat ba842cc5777776c1a3e4dd4095b2a032ecfbfd95..HEAD
```
