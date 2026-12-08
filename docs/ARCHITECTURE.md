# Architecture

The owner prepares a recovery for a funded Classic account controlled by its master key. Arming adds the hash of one transaction as a Stellar PreAuthTx signer. When the account's last sequence update is old enough, that signer authorizes a SetOptions operation which disables the original master and grants the recovery key sufficient weight. The account address, balances and trustlines stay under that account.

| Stage | SDK entry points | Result |
| --- | --- | --- |
| Prepare | `buildUnsignedRecoveryTransaction`, `exportRecoveryKit`, `serializeRecoveryKit` | A deterministic inner transaction and a JSON kit |
| Arm | `buildArmRecoveryTransaction` | Unsigned, expiring SetOptions with only the new PreAuthTx signer |
| Verify | `parseRecoveryKit`, `verifyRecoveryKitOffline`, `verifyRecoveryHealth`, `analyzeAccountReserve`, `crossCheckHorizonWithRpc` | Exact format and identity checks, reserve/sponsorship analysis, ledger-scoped account report, and optional independent Stellar RPC cross-check |
| Execute | `buildRecoveryFeeBumpTransaction`, `submitRecoveryFeeBump` | Unsigned outer envelope and checked broadcast of the signed envelope |
| Maintain | `buildCancelRecoveryTransaction`, `buildHeartbeatTransaction` | Unsigned owner transactions to revoke or refresh |

Export once and store the kit with the recovery holder. Pass independently verified owner, heir and network values to offline verification before arming. Export derives the hash from the transaction signature payload, which includes the network identifier. Kit advisory fields can be edited without changing protocol authorization.

For custom networks, supply the exact network passphrase to SDK builders and a Horizon endpoint on that network. The CLI supports existing custom-network kits with an explicit endpoint. The built-in Horizon adapter reads the root, the account response's ingestion ledger, and the corresponding ledger. Custom adapters must supply the same semantics. `HEALTHY` applies to owner configuration and the inner transaction at that ledger. FeeBump preflight additionally checks the funded heir account, its authorization and the projected fee capacity.

For submission, the caller supplies the same kit and fee bid plus signed outer XDR. The SDK checks the outer hash, exact inner envelope and one heir master signature. On an ambiguous response it returns the outer hash through `RecoverySubmissionError`. Look up that hash at the selected Horizon endpoint before trying another bid. Frontier fees and account changes can invalidate an earlier preflight.

The SDK exports ES modules with TypeScript declarations. BigInt is used for account sequences and stroop arithmetic. The CLI never asks for keys or passwords. Its health command uses exit codes 0 to 3, invalid command usage uses 64, and invalid kit or rejected construction uses 1.
