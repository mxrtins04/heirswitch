# Final security review

Scope covers the TypeScript SDK, CLI, Horizon adapter, dependency lock, CI and package boundary. The review compared the baseline `ba842cc5777776c1a3e4dd4095b2a032ecfbfd95` with the hardened behavior. Findings refer to the supported master-only owner account and one fixed recovery destination.

| Severity | Baseline finding | Disposition |
| --- | --- | --- |
| CRITICAL | Offline verification accepted any transaction with a matching SetOptions signer somewhere in its operations. A recomputed kit could hide value transfers, different operation sources or authorization policy. | Fixed. The importer compares the complete canonical envelope. Tests recompute the hash and signer for altered envelopes and assert rejection. Authenticating a whole-kit replacement still requires trusted identity inputs and inspection before signing. |
| HIGH | Arming overwrote master weight and all thresholds. It could change a working authorization policy and leave other signers active after recovery. | Fixed for the supported path. Arming changes only the PreAuthTx slot. CLI refuses extra signers and insufficient owner authorization. Live verification blocks unexpected signers. |
| HIGH | Missing or inconsistent sequence time and account fields could produce HEALTHY. Drift omitted source low threshold, actual observed ledger, and reserve changes. | Fixed at the Horizon trust boundary. Validation covers ingestion lag and time, owner identity, source and operation threshold, account reserve and unusual signer state. Tests exercise incomplete and malformed objects and real HTTP behavior using a fixture. |
| HIGH | The build API skipped live preflight when the URL was omitted. CLI accepted `--force` and a caller-chosen fee source. | Fixed. Offline wrapping requires an explicit SDK flag. The CLI has no bypass. Submission requires the exact rebuilt FeeBump and one valid heir signature before receiving a new preflight. |
| HIGH | Two package audit paths resolved to the vulnerable `toml` parser through SDK 13. | Fixed in the new lock. The focused application never parsed Stellar TOML directly. The clean-install audit reports no known advisories for the resolved tree at verification time. [Registry advisory](https://github.com/advisories/GHSA-h895-cgqg-jf52) |
| MEDIUM | CLI treated any unknown network like Testnet, permitted duplicate flags and overwrote kit files. Errors could echo input that resembled secrets. | Fixed. Strict command options, mismatch rejection, bounded text reads, exclusive kit writes, safe public-key diagnostics, and wrong-network tests. |
| MEDIUM | Consumption language implied a matching post-state proved that recovery succeeded. | Reduced to an inference. Confirm the transaction result by exact hash. The live test checks both the result and post-state. |
| MEDIUM | Submission timeouts, races and included failure can leave ambiguous results. | The executor submits once and exposes the outer hash on uncertainty. The ledger determines outcomes. Source sequences and one-time signers limit repeated application. |
| INFORMATIONAL | Package metadata suggests a license choice, but the repository lacks the corresponding license files. | The maintainer confirmed authority and project scope. The root Apache-2.0 license is required in the package tarball. [Licensing record](LICENSING.md) |

The baseline issues above were remediated in the supported workflow.

## 2026-12-08 follow-up audit findings and fixes

| Severity | Finding | Disposition |
| --- | --- | --- |
| MEDIUM | `buildArmRecoveryTransaction`, `buildCancelRecoveryTransaction`, and `buildHeartbeatTransaction` accepted `timeoutSeconds: 0` (which `@stellar/stellar-sdk` encodes as `TIMEOUT_INFINITE`, producing non-expiring owner transactions) as well as negative or non-integer values. | Fixed in `src/guards.ts` (`assertTimeoutSeconds`), `src/kit.ts`, and `src/executor.ts`. Positive integer timeouts are now enforced across all three builders with regression tests in `test/kit.test.ts`. |
| LOW | `STELLAR_SECRET_SEED_REGEX` used `\b`, missing a secret seed adjacent to underscore characters (e.g., `backup_S..._key`). | Fixed in `src/guards.ts` using base32 lookaround `(?<![A-Z2-7])S[A-Z2-7]{55}(?![A-Z2-7])` with regression test in `test/kit.test.ts`. |
| LOW | `VerificationReport.evidence` declared `kit_network` and `horizon_network`, but `verifyRecoveryHealth` did not populate them, reducing diagnostic clarity on network mismatches. | Fixed in `src/verifier.ts` with regression assertions in `test/verifier.test.ts`. |
| LOW | CLI `verify-offline --network` threw plain text instead of emitting structured JSON like `--owner`/`--heir`, and `init` deferred `owner === heir` and `--seq-headroom < 2` checks until after a Horizon request. | Fixed in `src/cli.ts` with regression tests in `test/cli.test.ts`. |

Three boundaries remain central to safe operation. Wallets must allow users to inspect and sign the intended arming envelope, trusted providers and clocks support snapshot freshness, and an independently confirmed heir address is required before arming. The project has no formal or independent third-party security audit. See [known limitations](KNOWN_LIMITATIONS.md), [threat model](THREAT_MODEL.md), and [test evidence](FINAL_TEST_EVIDENCE.md).
