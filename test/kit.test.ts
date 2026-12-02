import test from "node:test";
import assert from "node:assert/strict";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import {
  assertMainnetGuard,
  buildArmRecoveryTransaction,
  buildCancelRecoveryTransaction,
  buildHeartbeatTransaction,
  buildUnsignedRecoveryTransaction,
  exportRecoveryKit,
  verifyRecoveryKitOffline,
} from "../src/index.js";

const TESTNET = Networks.TESTNET;
const OWNER = Keypair.random();
const HEIR = Keypair.random();
const OTHER = Keypair.random();

function makeValidKit() {
  const tx = buildUnsignedRecoveryTransaction({
    ownerPublicKey: OWNER.publicKey(),
    recoveryDestination: HEIR.publicKey(),
    currentSequence: "1000",
    sequenceHeadroom: 500n,
    inactivitySeconds: 86_400,
    networkPassphrase: TESTNET,
  });
  return exportRecoveryKit({
    recoveryTx: tx,
    networkPassphrase: TESTNET,
    ownerPublicKey: OWNER.publicKey(),
    recoveryDestination: HEIR.publicKey(),
    expectedSignerWeight: 2,
    expectedThresholds: { low: 1, med: 1, high: 2 },
  });
}

test("export and offline verification succeeds on valid v1 kit", () => {
  const kit = makeValidKit();
  const res = verifyRecoveryKitOffline(kit, {
    expectedNetworkPassphrase: TESTNET,
    expectedOwner: OWNER.publicKey(),
    expectedDestination: HEIR.publicKey(),
  });
  assert.equal(res.ok, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.decoded?.recomputed_hash_sha256, kit.tx_hash_sha256);
  assert.equal(res.decoded?.recomputed_pre_auth_strkey, kit.pre_auth_tx_strkey);
  assert.equal(res.decoded?.sequence, "1500");
  assert.equal(res.decoded?.min_account_sequence, "1000");
  assert.equal(res.decoded?.min_account_sequence_age_sec, 86_400);
});

test("detects modified XDR", () => {
  const kit = makeValidKit();
  const altTx = buildUnsignedRecoveryTransaction({
    ownerPublicKey: OWNER.publicKey(),
    recoveryDestination: HEIR.publicKey(),
    currentSequence: "1000",
    sequenceHeadroom: 501n,
    inactivitySeconds: 86_400,
    networkPassphrase: TESTNET,
  });
  const res = verifyRecoveryKitOffline({
    ...kit,
    unsigned_recovery_tx_xdr: altTx.toXDR(),
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("Hash mismatch")));
});

test("detects modified network passphrase", () => {
  const kit = makeValidKit();
  const res = verifyRecoveryKitOffline({
    ...kit,
    network_passphrase: Networks.PUBLIC,
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("Hash mismatch")));
});

test("detects incorrect owner public key", () => {
  const kit = makeValidKit();
  const res = verifyRecoveryKitOffline({
    ...kit,
    owner_public_key: OTHER.publicKey(),
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("XDR source")));
});

test("detects mismatched recovery destination", () => {
  const kit = makeValidKit();
  const res = verifyRecoveryKitOffline({
    ...kit,
    recovery_destination: OTHER.publicKey(),
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("recovery_destination")));
});

test("detects missing fields and incompatible version", () => {
  const kit = makeValidKit();
  const resMissing = verifyRecoveryKitOffline({ ...kit, min_account_sequence: "" });
  assert.equal(resMissing.ok, false);
  assert.ok(resMissing.errors.some((e) => e.includes("Missing required field")));

  const resVersion = verifyRecoveryKitOffline({ ...kit, format_version: "b1-recovery-kit/v99" });
  assert.equal(resVersion.ok, false);
  assert.ok(resVersion.errors.some((e) => e.includes("Unsupported format_version")));
});

test("rejects signed recovery XDR and leaked secret seeds", () => {
  const kit = makeValidKit();
  const signed = TransactionBuilder.fromXDR(kit.unsigned_recovery_tx_xdr, TESTNET);
  signed.sign(OWNER);
  const resSigned = verifyRecoveryKitOffline({
    ...kit,
    unsigned_recovery_tx_xdr: signed.toXDR(),
  });
  assert.equal(resSigned.ok, false);
  assert.ok(resSigned.errors.some((e) => e.includes("must be unsigned")));

  const resSecret = verifyRecoveryKitOffline({
    ...kit,
    recovery_instructions: [`NEVER DO THIS: ${OWNER.secret()}`],
  });
  assert.equal(resSecret.ok, false);
  assert.ok(resSecret.errors.some((e) => e.includes("SECURITY VIOLATION")));
});

test("builds valid arm, cancel, and heartbeat unsigned transactions and enforces mainnet guard", () => {
  const kit = makeValidKit();
  const armTx = buildArmRecoveryTransaction({
    ownerPublicKey: OWNER.publicKey(),
    currentSequence: "1000",
    recoveryTxHashHex: kit.tx_hash_sha256,
    networkPassphrase: TESTNET,
  });
  assert.equal(armTx.signatures.length, 0);
  assert.equal(armTx.operations[0]?.type, "setOptions");

  const cancelTx = buildCancelRecoveryTransaction({ kit, currentSequence: "1001" });
  assert.equal(cancelTx.signatures.length, 0);
  assert.equal(cancelTx.operations[0]?.type, "setOptions");

  const hbTx = buildHeartbeatTransaction({
    ownerPublicKey: OWNER.publicKey(),
    currentSequence: "1001",
    networkPassphrase: TESTNET,
  });
  assert.equal(hbTx.operations[0]?.type, "bumpSequence");

  assert.throws(() => assertMainnetGuard(Networks.PUBLIC, false), /Mainnet safety guard/);
  assert.doesNotThrow(() => assertMainnetGuard(Networks.PUBLIC, true));
});
