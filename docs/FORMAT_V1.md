# Recovery Kit Format Specification (`b1-recovery-kit/v1`)

A `b1-recovery-kit/v1` file is a deterministic, self-verifying JSON document representing an unsigned CAP-21 Stellar pre-authorized recovery transaction (`TransactionV1`) and its expected on-chain preconditions.

## Mandatory Fields

| Field | Type | Description |
|---|---|---|
| `format_version` | `"b1-recovery-kit/v1"` | Exact schema version; incompatible versions are rejected. |
| `network_passphrase` | `string` | Exact Stellar network passphrase (binds transaction SHA-256 hash). |
| `owner_public_key` | `string` (`G...`) | Existing Stellar account protected by recovery. |
| `recovery_destination` | `string` (`G...`) | Beneficiary/heir key granted control on recovery execution. |
| `unsigned_recovery_tx_xdr` | `string` (Base64) | Unsigned `TransactionV1` containing `SetOptions` and CAP-21 `PreconditionsV2`. |
| `tx_hash_sha256` | `string` (64 hex) | SHA-256 hash of `unsigned_recovery_tx_xdr` under `network_passphrase`. |
| `pre_auth_tx_strkey` | `string` (`T...`) | `StrKey.encodePreAuthTx(tx_hash_sha256)` matching on-chain `SignerKey::PreAuthTx`. |
| `target_sequence_number` | `string` (u64) | Target `tx.seqNum` (`initial_seq + headroom`). |
| `min_account_sequence` | `string` (u64) | CAP-21 `minSeqNum` lower bound. |
| `min_account_sequence_age_sec` | `number` | CAP-21 `minSeqAge` inactivity duration in seconds. |
| `expected_signer_weight` | `number` (`1..255`) | Expected weight of the armed `PreAuthTx` signer (`>= expected_thresholds.high`). |
| `expected_thresholds` | `{ low, med, high }` | Expected owner account thresholds when armed. |
| `created_at_utc` | `string` (ISO-8601) | Kit creation timestamp. |
| `recovery_instructions` | `string[]` | Human-readable verification and execution steps. |
| `limitations_and_warnings` | `string[]` | Explicit operational and security boundaries. |

## Verification Invariants
1. **No Private Keys:** Any payload matching a Stellar secret seed (`S[A-Z2-7]{55}`) is rejected immediately.
2. **Unsigned Inner XDR:** `unsigned_recovery_tx_xdr` must decode as `TransactionV1` (not `FeeBumpTransaction`) with `0` signatures.
3. **Cryptographic Binding:** Recomputing `tx.hash()` and `StrKey.encodePreAuthTx()` must match `tx_hash_sha256` and `pre_auth_tx_strkey` byte-for-byte.
4. **Metadata Consistency:** Decoded `tx.source`, `tx.sequence`, `minAccountSequence`, `minAccountSequenceAge`, and `setOptions.signer.ed25519PublicKey` must match kit fields exactly.
