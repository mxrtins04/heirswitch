# Security Model & Liveness Boundaries

## 1. Protocol Guarantees (Enforced by Stellar Core)
- **Tamper Resistance:** `SignerKey::PreAuthTx` authorizes only the exact SHA-256 hash of `unsigned_recovery_tx_xdr` under `network_passphrase`. Any 1-bit change fails with `tx_bad_auth`.
- **Relative Timelock:** CAP-21 `minSeqAge` requires `ledger.closeTime - account.seqTime >= min_account_sequence_age_sec`. Premature attempts fail with `tx_bad_minseq_age_or_gap` without consuming `PreAuthTx`.
- **Single-Use Consumption:** On successful execution, Stellar Core automatically removes the `PreAuthTx` signer and jumps `account.seqNum` to `target_sequence_number`.
- **Fee Decoupling:** CAP-15 `FeeBumpTransaction` allows the heir to pay current network fees without modifying the inner `PreAuthTx` hash or requiring XLM headroom on the dormant owner account.
- **Owner Cancellation:** Owner can revoke recovery instantaneously via `SetOptions(PreAuthTx, weight: 0)` (`stellar-recovery build-cancel`).

## 2. Two-Category Liveness Model (Critical Limitation)
CAP-21 `minSeqAge` tracks `account.seqTime`, NOT human liveness:
- **Protocol-Observed Activity (Resets Timer):** Transactions where the owner `G...` account is the **outer transaction `sourceAccount`** (ordinary payments, SDEX trades, self-funded Soroban calls, or `BumpSequence`).
- **Application-Perceived Activity (Does NOT Reset Timer):** Fee-sponsored Soroban `InvokeHostFunction` calls where a relayer is the outer `sourceAccount` and the owner only signs a `SorobanAuthorizationEntry`, multi-source Classic operations where the owner is only an op source, or off-chain logins.
  - **Mitigation:** Users relying on fee-sponsored wallets must periodically submit a `BumpSequence` heartbeat (`stellar-recovery build-heartbeat`).

## 3. Drift Taxonomy (`stellar-recovery verify`)
| Status | Exit Code | Condition |
|---|---|---|
| `HEALTHY` | `0` | All offline and live Horizon invariants pass; recovery executable once `minSeqAge` elapses. |
| `RECOVERY_BLOCKED` | `1` | Missing/cancelled/consumed `PreAuthTx`, `weight < high_threshold`, `current_seq >= target_seq`, wrong network, missing account, or malformed kit. |
| `WARNING` | `2` | Recovery still executable, but headroom is low (`<= 100` txs) or thresholds/weights drifted non-breakingly. |
| `UNKNOWN` | `3` | Horizon unreachable or transient error. Verifier **never** reports `HEALTHY` under uncertainty. |

## 4. Residual Risks
- **Blind-Signing Risk on Arming Tx:** Wallets displaying `SetOptions(PreAuthTx)` only show the 32-byte `T...` hash, not the inner recovery XDR. Always run `stellar-recovery verify-offline <kit.json>` and confirm `pre_auth_tx_strkey` matches before signing.
- **Off-Chain XDR Loss:** Losing `kit.json` permanently bricks on-chain `PreAuthTx` recovery.
- **Compromised Master Key:** An attacker with the owner's master key can cancel `PreAuthTx` and drain immediately.
- **Privacy:** Plaintext kits contain no secret keys, but disclose owner/heir public keys and inactivity duration; encrypt kits at rest if privacy matters.
