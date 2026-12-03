# Changelog

## Unreleased

- Validate the exact v1 recovery envelope, including its complete operation and preconditions. Add bounded JSON import and deterministic serialization.
- Arm with a signer-only SetOptions operation. The CLI checks that the existing master can still operate and cancel recovery.
- Verify account identity, ingestion freshness, sequence time, thresholds, signer policy and reserve against the reported ledger.
- Add checked submission of an externally signed heir FeeBump and expose the transaction hash if the submission outcome is unknown.
- Add strict CLI argument handling, lockfile installation, package verification, and opt-in live CI.
- Move to Stellar SDK 17.5.0 and Node.js 22.12 or later. Keep the package private pending release review.

The v1 format string is unchanged. Import rejects malformed or noncanonical files that older readers may have accepted. The SDK snapshot adapter now requires account observation ledger metadata and a specific-ledger fetch. SDK callers must explicitly opt into offline FeeBump construction. Arming now preserves existing account thresholds. The CLI rejects the former `--force` option.
