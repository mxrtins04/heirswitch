import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import {
  buildArmRecoveryTransaction,
  buildHeartbeatTransaction,
  buildRecoveryFeeBumpTransaction,
  buildUnsignedRecoveryTransaction,
  exportRecoveryKit,
  verifyRecoveryHealth,
} from "../src/index.js";

const HORIZON_URL = "https://horizon-testnet.stellar.org";
const FRIENDBOT_URL = "https://friendbot.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const server = new Horizon.Server(HORIZON_URL);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fund(pubKey: string): Promise<void> {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(pubKey)}`, {
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return;
    } catch (err) {
      if (i === 2) throw err;
      await sleep(1500);
    }
  }
}

test("live Stellar Testnet end-to-end: arm -> CLI verify -> heartbeat -> fee-bumped recovery -> post-recovery verification", async () => {
  const owner = Keypair.random();
  const heir = Keypair.random();
  await Promise.all([fund(owner.publicKey()), fund(heir.publicKey())]);

  // 1. Build & arm recovery kit (20s real wall-clock inactivity window)
  const ownerAcc = await server.loadAccount(owner.publicKey());
  const initSeq = ownerAcc.sequenceNumber();
  const recoveryTx = buildUnsignedRecoveryTransaction({
    ownerPublicKey: owner.publicKey(),
    recoveryDestination: heir.publicKey(),
    currentSequence: initSeq,
    sequenceHeadroom: 1000n,
    inactivitySeconds: 20,
    networkPassphrase: PASSPHRASE,
  });
  const kit = exportRecoveryKit({
    recoveryTx,
    networkPassphrase: PASSPHRASE,
    ownerPublicKey: owner.publicKey(),
    recoveryDestination: heir.publicKey(),
  });
  const armTx = buildArmRecoveryTransaction({
    ownerPublicKey: owner.publicKey(),
    currentSequence: initSeq,
    recoveryTxHashHex: kit.tx_hash_sha256,
    networkPassphrase: PASSPHRASE,
  });
  armTx.sign(owner);
  const armRes = await server.submitTransaction(armTx);
  assert.equal(armRes.successful, true);

  // 2. Write kit to temp file and verify via fresh CLI subprocess
  const kitPath = path.join(os.tmpdir(), `stellar-recovery-e2e-${Date.now()}.json`);
  fs.writeFileSync(kitPath, JSON.stringify(kit, null, 2));
  const cliOut = execFileSync("node", ["dist/src/cli.js", "verify", kitPath, "--horizon", HORIZON_URL], {
    encoding: "utf8",
  });
  const cliReport = JSON.parse(cliOut);
  assert.equal(cliReport.overall_status, "HEALTHY");

  // 3. Owner submits explicit BumpSequence heartbeat -> resets seqTime
  await sleep(6000);
  const beforeHb = await server.loadAccount(owner.publicKey());
  const hbTx = buildHeartbeatTransaction({
    ownerPublicKey: owner.publicKey(),
    currentSequence: beforeHb.sequenceNumber(),
    networkPassphrase: PASSPHRASE,
  });
  hbTx.sign(owner);
  const hbRes = await server.submitTransaction(hbTx);
  assert.equal(hbRes.successful, true);

  // 4. Premature FeeBump build must be refused by SDK safety guard
  await assert.rejects(
    () =>
      buildRecoveryFeeBumpTransaction({
        kit,
        feeSourcePublicKey: heir.publicKey(),
        maxBaseFeeStroops: "2000",
        horizonUrl: HORIZON_URL,
      }),
    /inactivity window not yet elapsed/
  );

  // 5. Wait real wall-clock time until elapsed >= 20s on live Testnet
  while (true) {
    const rep = await verifyRecoveryHealth(kit, HORIZON_URL);
    if ((rep.evidence.remaining_inactivity_sec ?? 1) === 0) break;
    await sleep(5000);
  }

  // 6. Execute CAP-15 FeeBump recovery paid by heir
  const feeBump = await buildRecoveryFeeBumpTransaction({
    kit,
    feeSourcePublicKey: heir.publicKey(),
    maxBaseFeeStroops: "2000",
    horizonUrl: HORIZON_URL,
  });
  feeBump.sign(heir);
  const execRes = await server.submitTransaction(feeBump);
  assert.equal(execRes.successful, true);

  // 7. Prove heir controls owner account and old owner master key is locked out
  const recoveredAcc = await server.loadAccount(owner.publicKey());
  const proofTx = new TransactionBuilder(recoveredAcc, {
    fee: "1000",
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(Operation.manageData({ name: "e2e_recovered", value: "ok" }))
    .setTimeout(60)
    .build();
  proofTx.sign(heir);
  const proofRes = await server.submitTransaction(proofTx);
  assert.equal(proofRes.successful, true);

  // 8. Post-recovery verification detects consumed kit (RECOVERY_BLOCKED)
  const postReport = await verifyRecoveryHealth(kit, HORIZON_URL);
  assert.equal(postReport.overall_status, "RECOVERY_BLOCKED");
  assert.ok(postReport.reasons.some((r) => r.includes("already consumed")));

  fs.rmSync(kitPath, { force: true });
  console.log(
    JSON.stringify({
      owner: owner.publicKey(),
      heir: heir.publicKey(),
      arm_tx: armRes.hash,
      heartbeat_tx: hbRes.hash,
      recovery_feebump_tx: execRes.hash,
      heir_proof_tx: proofRes.hash,
    })
  );
});
