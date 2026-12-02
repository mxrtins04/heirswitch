# Wallet Compatibility Matrix

The recovery transaction (`T_recover`) is **never signed by a wallet**—its SHA-256 hash is its authorization. Only the **arming transaction** (`SetOptions(signer: PreAuthTx)`), **cancel transaction** (`SetOptions(PreAuthTx, weight: 0)`), and **heartbeat** (`BumpSequence`) require owner signing, and all three are standard `TransactionV1` envelopes with standard `timeBounds` (no CAP-21 preconditions).

| Wallet / Tool | Architectural Compatibility | Live Interactive Signing Test | Status |
|---|---|---|---|
| **Freighter / Varial** (`@stellar/freighter-api`, SEP-43) | Standard `TransactionV1 SetOptions(PreAuthTx)` via `signTransaction(xdr, { networkPassphrase })` | Pending (mandatory pre-`v0.1.0` release gate) | `PARTIALLY VERIFIED` (live UI: `UNVERIFIED`) |
| **xBull / Stellar Wallets Kit** | Standard `TransactionV1 SetOptions(PreAuthTx)` via `signTransaction` / `signXDR` | Pending (mandatory pre-`v0.1.0` release gate) | `PARTIALLY VERIFIED` (live UI: `UNVERIFIED`) |
| **Ledger (`LedgerHQ/app-stellar`)** | Official app parses `SetOptions` & `PreAuthTx` (`T...`) signers in XDR decoder | Pending physical hardware test | `PARTIALLY VERIFIED` (hardware: `UNVERIFIED`) |
| **`stellar-cli 28.1.0`** | `stellar tx new set-options` / `tx update` do not expose `minSeqNum` / `minSeqAge` | Verified locally | `VERIFIED` (confirms need for this toolkit) |

> **Pre-Release Requirement:** Do not treat Mainnet wallet signing as verified until live interactive signing tests on Freighter/Varial and xBull (recording exact displayed `PreAuthTx` StrKey and XDR preservation) are completed and logged here.
