# Recovery Kit v1

`b1-recovery-kit/v1` is a JSON document. `parseRecoveryKit` accepts UTF-8 JSON up to 16 KiB, rejects duplicate keys including escaped aliases, and rejects keys outside this schema. The parser independently validates the exact Stellar transaction. `serializeRecoveryKit` emits fields in specification order with two-space indentation and a final newline. Fix `createdAtUtc` at export when testing reproducibility.

| Field | Value |
| --- | --- |
| `format_version` | The literal `b1-recovery-kit/v1` |
| `network_passphrase` | Exact passphrase, 1 to 256 UTF-8 bytes with a non-whitespace character |
| `owner_public_key`, `recovery_destination` | Distinct Ed25519 Stellar `G…` addresses |
| `unsigned_recovery_tx_xdr` | Canonical base64 TransactionV1 envelope without signatures |
| `tx_hash_sha256` | 64 lowercase hex digits for the Stellar network-bound signature payload hash |
| `pre_auth_tx_strkey` | Stellar `T…` encoding of the same hash |
| `target_sequence_number`, `min_account_sequence` | Canonical nonnegative int64 decimal strings. The target exceeds the minimum by at least two and leaves room for later account operations. |
| `min_account_sequence_age_sec` | Positive, safe JavaScript integer in seconds |
| `expected_signer_weight` | Arming weight, 1–255, covering the expected low and high thresholds |
| `expected_thresholds` | Exactly `low`, `med`, and `high` as integers from 0 to 255 |
| `created_at_utc` | UTC, millisecond ISO timestamp from `Date.toISOString()` |
| `recovery_instructions`, `limitations_and_warnings` | Up to twelve informational strings of at most 512 characters each |

The v1 inner transaction has no memo, extra signers, ledger gap, ledger bounds or finite time expiry. It uses the owner as the transaction and implicit operation source. Its only operation is SetOptions with master weight zero, the heir as Ed25519 signer, and each threshold equal to the heir's signer weight. It carries CAP-21's minimum sequence and age. The inner fee is a positive uint32 value. The verifier rebuilds the full envelope and compares the serialized bytes, so a new hash alone cannot make extra operations admissible.

The sequence checks require `min_account_sequence <= current sequence < target_sequence_number`. The budget includes one sequence for arming. Targets equal to the reserved start sequence of any ledger are rejected.

The transaction hash binds the network, addresses, fee and preconditions. The arming assumptions, timestamp and instructional text are advisory. A fully replaced kit can have a valid hash of its own. Pin the network, owner and destination from trusted inputs. On ledger, independently match the exact PreAuthTx key. Treat imported instructional text as untrusted.

Common v1 kits produced by the original builder retain their format and transaction identity. This revision rejects malformed, noncanonical or unusable inputs that the older verifier accepted. Any intentional transaction policy expansion requires a new format version.
