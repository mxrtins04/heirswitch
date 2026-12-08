import test from "node:test";
import assert from "node:assert/strict";
import { Account, Asset, Keypair, Memo, Networks, Operation, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import {
  assertMainnetGuard,
  buildArmRecoveryTransaction,
  buildCancelRecoveryTransaction,
  buildHeartbeatTransaction,
  buildUnsignedRecoveryTransaction,
  exportRecoveryKit,
  verifyRecoveryKitOffline,
  parseRecoveryKit,
  serializeRecoveryKit,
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

test("canonical serialization round-trips independently of JSON field order", () => {
  const kit = makeValidKit();
  const canonical = serializeRecoveryKit(kit);
  const reversed = Object.fromEntries(Object.entries(kit).reverse()) as typeof kit;
  assert.equal(serializeRecoveryKit(reversed), canonical);
  assert.deepEqual(parseRecoveryKit(canonical), kit);
  const tx = TransactionBuilder.fromXDR(kit.unsigned_recovery_tx_xdr, TESTNET);
  assert.equal(StrKey.encodePreAuthTx(tx.hash()), kit.pre_auth_tx_strkey);
  assert.equal(tx.toXDR(), kit.unsigned_recovery_tx_xdr);
});

test("duplicate, unknown, ill-typed and oversized kit fields are rejected", () => {
  const kit = makeValidKit();
  const json = serializeRecoveryKit(kit);
  assert.throws(() => parseRecoveryKit(json.replace('"low": 1', '"low": 2, "\\u006cow": 1')), /Duplicate/);
  assert.throws(() => parseRecoveryKit(json.replace('{', '{"format_version": "other",')), /Duplicate/);
  assert.throws(() => parseRecoveryKit(json + " ".repeat(16_384)), /exceeds/);
  for (const overrides of [
    { format_version: 1 }, { target_sequence_number: 1500 }, { min_account_sequence: "01000" },
    { min_account_sequence_age_sec: "86400" }, { recovery_instructions: [false] },
    { expected_thresholds: { low: 1, med: 1, high: 2, extra: 1 } },
    { expected_signer_weight: 0 }, { created_at_utc: "2026-02-30T12:00:00.000Z" },
    { unknown: "field" }, { unsigned_recovery_tx_xdr: "not base64" },
  ]) assert.equal(verifyRecoveryKitOffline({ ...kit, ...overrides }).ok, false);
});

test("a rehashed envelope with extra operations or stronger preconditions is still rejected", () => {
  const kit = makeValidKit();
  for (const mutation of ["payment", "source", "thresholds", "ledger-gap", "expiry", "memo"]) {
    const builder = new TransactionBuilder(new Account(OWNER.publicKey(), "1499"), {
      fee: "500", networkPassphrase: TESTNET, minAccountSequence: "1000",
      minAccountSequenceAge: 86_400n, minAccountSequenceLedgerGap: mutation === "ledger-gap" ? 6 : 0,
    }).addOperation(Operation.setOptions({
      signer: { ed25519PublicKey: HEIR.publicKey(), weight: 2 },
      masterWeight: mutation === "thresholds" ? 2 : 0,
      lowThreshold: 2, medThreshold: 2, highThreshold: 2,
      source: mutation === "source" ? OTHER.publicKey() : undefined,
    }));
    if (mutation === "payment") {
      builder.addOperation(Operation.payment({ destination: OTHER.publicKey(), asset: Asset.native(), amount: "1" }));
    }
    if (mutation === "memo") builder.addMemo(Memo.text("modified"));
    const tx = builder.setTimeout(mutation === "expiry" ? 30 : 0).build();
    const candidate = { ...kit, unsigned_recovery_tx_xdr: tx.toXDR(),
      tx_hash_sha256: Buffer.from(tx.hash()).toString("hex"), pre_auth_tx_strkey: StrKey.encodePreAuthTx(tx.hash()) };
    assert.equal(verifyRecoveryKitOffline(candidate).ok, false, mutation);
  }
});

test("independently pinned network, owner and heir reject whole-kit substitution", () => {
  const kit = makeValidKit();
  assert.equal(verifyRecoveryKitOffline(kit, { expectedDestination: OTHER.publicKey() }).ok, false);
  assert.equal(verifyRecoveryKitOffline(kit, { expectedOwner: OTHER.publicKey() }).ok, false);
  assert.equal(verifyRecoveryKitOffline(kit, { expectedNetworkPassphrase: Networks.PUBLIC }).ok, false);
});

test("valid varying sequences, ages and weights round-trip and mutated XDR fails", () => {
  const options = {
    ownerPublicKey: OWNER.publicKey(), recoveryDestination: HEIR.publicKey(), networkPassphrase: TESTNET,
    currentSequence: "1000", inactivitySeconds: 1,
  };
  for (let sample = 0; sample < 48; sample++) {
    const tx = buildUnsignedRecoveryTransaction({ ...options, currentSequence: String(1000 + sample * 117),
      inactivitySeconds: sample * sample + 1, sequenceHeadroom: BigInt(sample * 89 + 2), signerWeight: sample + 1 });
    const kit = exportRecoveryKit({ recoveryTx: tx, ...options, createdAtUtc: "2026-12-03T00:00:00.000Z" });
    assert.deepEqual(parseRecoveryKit(serializeRecoveryKit(kit)), kit);
    const mutated = Buffer.from(kit.unsigned_recovery_tx_xdr, "base64");
    mutated[(sample * 29) % mutated.length] ^= 1 << (sample % 8);
    assert.equal(verifyRecoveryKitOffline({ ...kit, unsigned_recovery_tx_xdr: mutated.toString("base64") }).ok, false);
  }
  for (const overrides of [
    { currentSequence: "-1" }, { currentSequence: "9223372036854775806" }, { currentSequence: "4294967294", sequenceHeadroom: 2n },
    { sequenceHeadroom: 1n }, { inactivitySeconds: 0 }, { inactivitySeconds: Number.MAX_SAFE_INTEGER + 1 },
    { innerFeeStroops: "4294967296" }, { recoveryDestination: OWNER.publicKey() },
  ]) assert.throws(() => buildUnsignedRecoveryTransaction({ ...options, ...overrides }));
});

test("raw XDR inspection independently verifies CAP-21 preconditions and SetOptions rotation", () => {
  const kit = makeValidKit();
  const decoded = xdr.TransactionEnvelope.fromXDR(kit.unsigned_recovery_tx_xdr, "base64");
  const env = JSON.parse(JSON.stringify(decoded)) as {
    tx: {
      signatures: unknown[];
      tx: {
        source_account: string;
        seq_num: string;
        fee: number;
        memo: string;
        cond: {
          v2: {
            min_seq_num: string;
            min_seq_age: string;
            min_seq_ledger_gap: number;
            extra_signers: unknown[];
            ledger_bounds: unknown;
          };
        };
        operations: Array<{
          source_account: unknown;
          body: {
            set_options: {
              master_weight: number;
              low_threshold: number;
              med_threshold: number;
              high_threshold: number;
              inflation_dest: unknown;
              clear_flags: unknown;
              set_flags: unknown;
              home_domain: unknown;
              signer: { key: string; weight: number };
            };
          };
        }>;
      };
    };
  };
  assert.ok("tx" in env);
  assert.equal(env.tx.signatures.length, 0);
  const tx = env.tx.tx;
  assert.equal(tx.source_account, OWNER.publicKey());
  assert.equal(tx.seq_num, "1500");
  assert.equal(tx.fee, 500);
  assert.equal(tx.memo, "none");
  const condV2 = tx.cond.v2;
  assert.equal(condV2.min_seq_num, "1000");
  assert.equal(condV2.min_seq_age, "86400");
  assert.equal(condV2.min_seq_ledger_gap, 0);
  assert.equal(condV2.extra_signers.length, 0);
  assert.equal(condV2.ledger_bounds, null);
  assert.equal(tx.operations.length, 1);
  const op = tx.operations[0];
  assert.equal(op.source_account, null);
  const setOpts = op.body.set_options;
  assert.equal(setOpts.master_weight, 0);
  assert.equal(setOpts.low_threshold, 2);
  assert.equal(setOpts.med_threshold, 2);
  assert.equal(setOpts.high_threshold, 2);
  assert.equal(setOpts.inflation_dest, null);
  assert.equal(setOpts.clear_flags, null);
  assert.equal(setOpts.set_flags, null);
  assert.equal(setOpts.home_domain, null);
  assert.deepEqual(setOpts.signer, { key: HEIR.publicKey(), weight: 2 });
});

test("rejects non-positive timeoutSeconds, underscore-adjacent secret seeds, and invalid arm/cancel inputs", () => {
  const kit = makeValidKit();
  for (const badTimeout of [0, -1, -300, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => buildArmRecoveryTransaction({
      ownerPublicKey: OWNER.publicKey(), currentSequence: "1000",
      recoveryTxHashHex: kit.tx_hash_sha256, networkPassphrase: TESTNET, timeoutSeconds: badTimeout,
    }), /timeoutSeconds/);
    assert.throws(() => buildCancelRecoveryTransaction({
      kit, currentSequence: "1001", timeoutSeconds: badTimeout,
    }), /timeoutSeconds/);
    assert.throws(() => buildHeartbeatTransaction({
      ownerPublicKey: OWNER.publicKey(), currentSequence: "1001",
      networkPassphrase: TESTNET, timeoutSeconds: badTimeout,
    }), /timeoutSeconds/);
  }

  // Secret seed adjacent to underscores (word chars) must still be caught
  const resAdjacent = verifyRecoveryKitOffline({
    ...kit,
    recovery_instructions: [`backup_${OWNER.secret()}_key`],
  });
  assert.equal(resAdjacent.ok, false);
  assert.ok(resAdjacent.errors.some((e) => e.includes("SECURITY VIOLATION")));

  // Arming with insufficient weight or invalid hash or reserved ledger-start sequence
  assert.throws(() => buildArmRecoveryTransaction({
    ownerPublicKey: OWNER.publicKey(), currentSequence: "1000",
    recoveryTxHashHex: kit.tx_hash_sha256, networkPassphrase: TESTNET,
    signerWeight: 1, ownerThresholds: { low: 1, med: 1, high: 2 },
  }), /must cover/);
  assert.throws(() => buildArmRecoveryTransaction({
    ownerPublicKey: OWNER.publicKey(), currentSequence: "1000",
    recoveryTxHashHex: kit.tx_hash_sha256.toUpperCase(), networkPassphrase: TESTNET,
  }), /64 lowercase/);
  assert.throws(() => buildArmRecoveryTransaction({
    ownerPublicKey: OWNER.publicKey(), currentSequence: "4294967295",
    recoveryTxHashHex: kit.tx_hash_sha256, networkPassphrase: TESTNET,
  }), /reserved/);

  // exportRecoveryKit rejects plain Transaction without CAP-21 preconditions
  const plainTx = new TransactionBuilder(new Account(OWNER.publicKey(), "1000"), {
    fee: "500", networkPassphrase: TESTNET,
  }).addOperation(Operation.bumpSequence({ bumpTo: "1002" })).setTimeout(30).build();
  assert.throws(() => exportRecoveryKit({
    recoveryTx: plainTx, networkPassphrase: TESTNET,
    ownerPublicKey: OWNER.publicKey(), recoveryDestination: HEIR.publicKey(),
  }), /CAP-21/);

  // buildCancelRecoveryTransaction rejects tampered kit
  assert.throws(() => buildCancelRecoveryTransaction({
    kit: { ...kit, tx_hash_sha256: "0".repeat(64) }, currentSequence: "1001",
  }), /Invalid Recovery Kit/);
});
