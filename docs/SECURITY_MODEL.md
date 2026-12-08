# Security model

A funded Stellar Classic account adds a PreAuthTx signer representing the network-bound hash of one unsigned recovery transaction. Its SetOptions operation adds the fixed recovery key, sets all thresholds to that signer’s positive weight, and disables the original master key. The supported arming path preserves the original thresholds and master weight. It requires that master key to be the only existing signer and have sufficient weight to operate and cancel.

Stellar checks the source's low threshold and the operation's high threshold before applying recovery. It compares the current sequence with the committed range and derives inactivity from ledger close time and the account's last sequence update. Core can consume a one-time signer during application even when a transaction fails. Use the exact transaction result and account state to distinguish completion from failed application. [CAP-21](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0021.md), [Stellar Core transaction application](https://github.com/stellar/stellar-core/blob/v30.0.0/src/transactions/TransactionFrame.cpp).

Normal transactions using the owner as the sequence-bearing source advance sequence time on ledger. A FeeBump has a separate fee source and leaves the inner source as the sequence-bearing account. A successful heartbeat consumes a sequence and a fee paid by the owner in its standard envelope. An off-chain login, operation-only source or a standalone Soroban authorization does not advance that account's sequence time. A transaction rejected before inclusion carries no heartbeat assurance. Some applied failed transactions can advance the sequence.

## Verifier states

| Status | CLI | Meaning |
| --- | --- | --- |
| HEALTHY | 0 | The kit and owner account pass the checks for the observed ledger. Review remaining inactivity separately. The executor also checks live eligibility and the fee source. |
| RECOVERY_BLOCKED | 1 | Kit invalid, network mismatch, owner absent, required signer or authorization absent, sequence exhausted, reserve insufficient, or signer configuration outside the supported policy. |
| WARNING | 2 | Known nonblocking threshold or signer-weight drift, or low remaining sequence headroom. |
| UNKNOWN | 3 | Required Horizon metadata could not be established. |

Horizon is a trust dependency. The verifier checks network identity, account response ledger, ingestion lag, and ledger close time to reject stale or mismatched observations. A synchronized dishonest endpoint can still lie. Results are observations, and concurrent transactions may change eligibility. The toolkit uses a 60-second ledger-age limit and permits a root-reported ingester lag of at most two ledgers. Keep the host clock synchronized.

CAP-15 lets the heir pay by signing an outer envelope that preserves the exact unsigned inner transaction. The executor checks enough fee-source balance for the bid and validates the heir signature before posting. Surge pricing can change. Stellar itself permits other fee payers and direct submission by a holder of the kit once eligible. Exact destination binding makes disclosure a timing risk. Store kits as confidential records. [CAP-15](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0015.md).

Owner cancellation takes effect after confirmation. Recovery and cancellation race at the ledger. Review the matching PreAuthTx and separate recovery destination before authorizing arming. The kit conveys no evidence of death, incapacity or legal beneficiary status.

## Single-master-key limitation and lifecycle trust boundaries

HeirSwitch does **not** provide general account recovery, social recovery, or protection against every key-loss scenario. Its security boundaries across key-loss and drift events are explicit:

| Scenario | Actual behavior & boundary |
| --- | --- |
| **Owner loses master key *before* arming** | Unrecoverable by HeirSwitch. Arming requires a valid owner signature on `SetOptions(PreAuthTx)`. |
| **Owner loses their copy of the kit *after* arming** | Owner can still inspect on-chain signers and revoke the armed `PreAuthTx` hash via `SetOptions(preAuthTx, weight: 0)`, then arm a fresh kit. |
| **Owner wants to cancel or alter recovery after arming** | Supported. Owner submits `build-cancel` (removes `PreAuthTx`), `build-heartbeat` / normal source tx (resets `sequence_time`), or cancels and re-arms a new kit. Cancellation races with an already-eligible recovery at ledger inclusion. |
| **Heir loses the recovery kit (`unsigned_recovery_tx_xdr`)** | The armed `PreAuthTx` becomes permanently unexecutable because the ledger stores only its SHA-256 hash, not the transaction body. Owner must cancel and re-arm a new kit. |
| **Attacker obtains an exposed recovery kit** | Attacker **cannot** change the recovery destination (committed in the transaction hash) or execute early (validators enforce `minAccountSequenceAge`). However, the kit leaks owner/heir public keys and timing, and **once inactivity elapses**, any holder of the kit can submit the inner transaction (or wrap it in a FeeBump) to trigger rotation to the fixed heir without the heir's consent. |
| **Account configuration changes after arming** | Raising `low_threshold` or `high_threshold` above the `PreAuthTx` weight, exhausting `target_sequence_number`, adding extra signers, dropping below required reserve (including sponsored-signer replacement), or removing `PreAuthTx` disables recovery. `verify` detects these drift conditions as `RECOVERY_BLOCKED`. |

## Authorization matrix by lifecycle stage

| Lifecycle transaction | Sequence-bearing source | Fee payer | Required authorization |
| --- | --- | --- | --- |
| **Arm recovery** (`SetOptions` add `PreAuthTx`) | Owner | Owner | Owner master key (high threshold) |
| **Normal owner activity** (e.g., payment, `ManageData`) | Owner | Owner | Owner master key (med threshold) |
| **Owner heartbeat** (`BumpSequence`) | Owner | Owner | Owner master key (low threshold) |
| **Owner cancellation** (`SetOptions` remove `PreAuthTx`) | Owner | Owner | Owner master key (high threshold) |
| **Recovery inner tx** (`SetOptions` master=0, add heir, set thresholds) | Owner | Wrapped by FeeBump | Armed `PreAuthTx` hash only (0 Ed25519 signatures) + CAP-21 `minSeqNum` & `minSeqAge` |
| **Recovery outer tx** (CAP-15 `FeeBumpTransaction`) | Owner (inner) | Heir | Heir master key (heir low threshold) |
| **Post-recovery former owner tx** | Owner | Owner | **Rejected (`tx_bad_auth`)** — master weight is `0` |
| **Post-recovery heir tx** | Owner | Owner (or heir FeeBump) | Heir Ed25519 signer (weight equals all thresholds) |
