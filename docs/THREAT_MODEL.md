# Threat model

The protected asset is control of the existing Stellar account. The master and heir keep their keys outside this toolkit. The ledger is authoritative. The operator trusts their signing tool, local runtime and selected Horizon service.

| Severity | Threat | Handling and residual exposure |
| --- | --- | --- |
| CRITICAL | A complete substitute kit or compromised arming UI commits an attacker-selected destination | Pin independently verified owner, heir and network. Confirm the exact `T…` signer and signer-only operation before approving the wallet envelope. Inspect the ledger after arming. |
| CRITICAL | Master or heir signing key compromised | Master can operate or cancel before recovery. Heir controls after recovery. The toolkit cannot undo a compromised key. |
| HIGH | Imported XDR carries hidden operations, signer changes, wrong network or extra preconditions | Validate bounded input and reconstruct the exact v1 envelope. Bind network using the hash and query Horizon on the same network. |
| HIGH | Stale or incomplete ledger data misclassifies an eligible plan | Require consistent account and ledger metadata, observed sequence time and valid account fields. A malicious service remains capable of lying. |
| HIGH | Sequence floor, exhaustion, threshold drift, other signers, sponsor reserve or removed signer makes the plan unusable | Fail closed against the supported account policy. Report the exact reasons and the observed ledger. |
| HIGH | Account becomes inactive while its owner still uses a sponsored app | Explain which activity changes sequence time. The owner may opt into a confirmed source transaction or heartbeat. |
| HIGH | Recovery holder loses their final copy, or sees an ambiguous transaction result | Retain verified backups. Reconcile by exact transaction hash and inspect account state before retrying. |
| MEDIUM | Attackers obtain the kit or submit it earlier than the holder intended | Validators enforce inactivity and the fixed heir. Kit possession may enable triggering recovery without heir consent after inactivity. |
| MEDIUM | Altered FeeBump, inflated bid, bad signature or duplicate attempt | Validate the entire envelope, exact inner XDR, total fee and signature. Submit once. Before retry, reconcile the hash and recheck eligibility. |
| MEDIUM | Malformed JSON or XDR consumes time or injects input into logs | Bound file and envelope sizes, validate field types and reject ambiguous JSON. Treat text as advisory. A secret-format guard is not a general-purpose secret scanner. |
| MEDIUM | Dependency compromise or unsafe package publication | Use a locked SDK, pinned CI actions, disabled lifecycle scripts in CI, read-only workflow permissions and package allowlist. The local package is private and CI has no publication step. |
| LOW | Horizon or Friendbot outage | Return UNKNOWN or stop. Run the demonstration again with fresh disposable accounts after availability returns. |
| INFORMATIONAL | Explorer history disappears during a Testnet reset | Preserve sanitized responses and exact hashes with the test source SHA. |

See [final security review](FINAL_SECURITY_REVIEW.md) for confirmed implementation findings and their disposition.
