# Reviewer guide

Install Node.js 22.12 or later, npm and Git. Allow access to the npm registry. The test suite starts a local HTTP fixture. The commands below send no Stellar transactions.

```sh
git clone https://github.com/mxrtins04/heirswitch.git
cd heirswitch
git rev-parse HEAD
npm ci
npm run typecheck
npm test
npm run check:package
npm audit --audit-level=high
```

Expect 30 passing offline tests across 5 offline test suites, TypeScript checks to exit successfully, and the package check to verify 31 allowlisted files including the Apache-2.0 license. The package check inspects the tarball contents and the command-line entry point. The package remains private. [Final readiness report](DRIPS_FINAL_READINESS_REPORT.md) · [Publication and CI status](DRIPS_READINESS.md)

To inspect the retained recovery kit without contacting Horizon, extract it from the completed Testnet run and verify it using the built CLI. Use a scratch directory for the extracted kit. This particular kit has already been consumed.

```sh
proof_dir=$(mktemp -d)
node -e 'const p = require("./docs/evidence/testnet-736931c.json"); process.stdout.write(JSON.stringify(p.observations.kit));' > "$proof_dir/kit.json"
node dist/src/cli.js verify-offline "$proof_dir/kit.json" --network testnet
```

Expect `"ok": true` and the recomputed inner hash `d22c8a101d7594ea9556201f810cbf38f7945ecffe7b8b1ae760c634319500b0`. Compare it with the inner hash in the recorded FeeBump result. The JSON records the original responses and ledger observations. You can inspect them even if Testnet history is pruned. [Recovery Kit format](FORMAT_V1.md) · [Testnet transaction table](TESTNET_EVIDENCE.md#hardened-sdk-and-cli-run)

To rerun the live scenario, deliberately opt in with `npm run test:testnet` in a clean Git checkout. It needs access to Stellar's public Testnet Horizon and Friendbot services. The test generates disposable keys in memory, requests Testnet XLM for those accounts, and submits real Testnet transactions. Supply no existing keys or accounts. Set `TESTNET_EVIDENCE_OUT` to an unused file path to keep the sanitized results. Expect one end-to-end test to pass if the public Testnet services are available.

Read the security model before interpreting `HEALTHY`. It describes an observed ledger state under the supported signer policy. Check inactivity separately. The wallet matrix covers Testnet arming for the tested versions. Mainnet, hardware wallets, other wallet operations, and external adoption remain unverified. [Security model](SECURITY_MODEL.md) · [Wallet matrix](WALLET_MATRIX.md) · [Known limitations](KNOWN_LIMITATIONS.md)
