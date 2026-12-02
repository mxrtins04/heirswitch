# Stellar Testnet Evidence (Protocol 30)

**Network:** Stellar Testnet (`https://horizon-testnet.stellar.org`, `Test SDF Network ; September 2015`)  
**Protocol / Core / Horizon:** Protocol `30`, `stellar-core 30.0.0`, `horizon 30.0.1`  
**SDK:** `@stellar/stellar-sdk 13.3.0` | **Node.js:** `v22.23.5`  
**Date:** 2026-12-02

---

## 1. End-to-End SDK + CLI Proof (`npm run test:testnet`)

Executed `test/testnet.e2e.test.ts` (real wall-clock `minSeqAge = 20s`, fresh CLI subprocess `node dist/src/cli.js verify`, CAP-15 Fee-Bumped execution, post-recovery heir proof, and consumed-kit detection):

- **Owner (`G...`):** `GD3YRVHESM3HWLWEXOBLAYV3CECLZSOTONRJZSXYIEDWUSU7LVKZHIHD`
- **Heir (`G...`):** `GDIBGRPQCJPLK7OR6TIJ7WAR6IKQ6NUPCVFJLBYG3IC6OPKPZ3SC2GD5`

| Step | Transaction Hash | Stellar Expert Link |
|---|---|---|
| 1. Arm `PreAuthTx` (`SetOptions`) | `8868d4512b277e288f88eb00f94a0c7ab70800652fd20e5f0d46986b12cd1dc7` | https://stellar.expert/explorer/testnet/tx/8868d4512b277e288f88eb00f94a0c7ab70800652fd20e5f0d46986b12cd1dc7 |
| 2. Owner `BumpSequence` Heartbeat | `85da4c36c27777ae9f21f1141232184b7335d44f926e1dd5c028797f72b0fe0f` | https://stellar.expert/explorer/testnet/tx/85da4c36c27777ae9f21f1141232184b7335d44f926e1dd5c028797f72b0fe0f |
| 3. Heir CAP-15 `FeeBumpTransaction` Recovery | `09b4b89c06f06179e2b76f04b8625de2a7a349c7a893b90712884f7d5b496e68` | https://stellar.expert/explorer/testnet/tx/09b4b89c06f06179e2b76f04b8625de2a7a349c7a893b90712884f7d5b496e68 |
| 4. Post-Recovery Heir Control (`ManageData`) | `d268f3d88f622a7fd938b4cbc1bf3c4d44f6fd0f8abf28be8a5800ed1dc864f9` | https://stellar.expert/explorer/testnet/tx/d268f3d88f622a7fd938b4cbc1bf3c4d44f6fd0f8abf28be8a5800ed1dc864f9 |

**Verified Assertions:**
- Fresh subprocess `node dist/src/cli.js verify` returned `HEALTHY` (exit `0`) before recovery.
- Premature `buildRecoveryFeeBumpTransaction` refused with `inactivity window not yet elapsed`.
- After real wall-clock `20s`, heir-funded `FeeBumpTransaction` rotated control and auto-removed `PreAuthTx`.
- Post-recovery `verifyRecoveryHealth` returned `RECOVERY_BLOCKED` (`already consumed`).

---

## 2. Protocol Negative & Non-Source Activity Proofs (Feasibility & Blocker Gates)

- **Premature recovery (`tx_bad_minseq_age_or_gap`, `PreAuthTx` preserved):** Verified on `GALYXLFPEUTWWDG3MGNTGKPOO3M2XDXYIZRZHJGYIHD5BX7ZXXUMWNUR` (arm tx `c670f60603dad59c71fc55bffa752d2245a308308e1d7e0af91e7bda9fd8b81b`, executed via FeeBump `b38b4fb7161bb8cdd9f140f937d956ff09a859f09d8a0ab040a59d62cbc03c4f`).
- **Non-source sponsored tx leaves `seq_time` unchanged:** Owner `GCOAGEHCXMJQYDWKBFGK6V3NPM5BM7YKUDMCE4PFIGQTIURMKOUYVXIS` baseline `a7d2f7c42bb10f3f9e550981520516a905450027bb89c57b249aff884f076f16` (`seq_time=1796195211`), owner-signed sponsored payment `71e56e9de82b6f3b3a5fd495e34feb87f2eeab388f278d37a3790380caccecf5` (XLM moved, `seq_time` unchanged), followed by `BumpSequence` heartbeat `eddec4cc6a3cd75af4dffd71f23fd48d4d783631c5045b13645338dc31d8fb8d` (`seq_time` advanced `+30s`).

## Reproduce

```bash
npm install
npm test
npm run test:testnet
```
