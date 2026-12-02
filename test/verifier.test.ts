import test from "node:test";
import assert from "node:assert/strict";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  buildRecoveryFeeBumpTransaction,
  buildUnsignedRecoveryTransaction,
  exportRecoveryKit,
  healthStatusExitCode,
  HorizonSnapshotAdapter,
  verifyRecoveryHealth,
} from "../src/index.js";

const TESTNET = Networks.TESTNET;
const OWNER = Keypair.random();
const HEIR = Keypair.random();

function makeKit() {
  const tx = buildUnsignedRecoveryTransaction({
    ownerPublicKey: OWNER.publicKey(),
    recoveryDestination: HEIR.publicKey(),
    currentSequence: "1000",
    sequenceHeadroom: 500n,
    inactivitySeconds: 100,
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

function makeAdapter(overrides: Partial<{
  network: string;
  ledgerTime: number;
  exists: boolean;
  seq: string;
  seqTime: string | null;
  thresholds: { low_threshold: number; med_threshold: number; high_threshold: number };
  signers: Array<{ key: string; type: string; weight: number }>;
  throwOnRoot: boolean;
}>): HorizonSnapshotAdapter {
  const kit = makeKit();
  return {
    async fetchRoot() {
      if (overrides.throwOnRoot) throw new Error("ECONNREFUSED");
      return { network_passphrase: overrides.network ?? TESTNET };
    },
    async fetchLatestLedger() {
      return {
        sequence: 500_000,
        closed_at: new Date((overrides.ledgerTime ?? 2_000_050) * 1000).toISOString(),
        closed_at_unix: overrides.ledgerTime ?? 2_000_050,
      };
    },
    async fetchAccount() {
      if (overrides.exists === false) return { exists: false, http_status: 404 };
      return {
        exists: true,
        sequence: overrides.seq ?? "1005",
        sequence_time: overrides.seqTime === undefined ? "2000000" : overrides.seqTime,
        thresholds: overrides.thresholds ?? {
          low_threshold: 1,
          med_threshold: 1,
          high_threshold: 2,
        },
        signers: overrides.signers ?? [
          { key: OWNER.publicKey(), type: "ed25519_public_key", weight: 2 },
          { key: kit.pre_auth_tx_strkey, type: "preauth_tx", weight: 2 },
        ],
        flags: {
          auth_required: false,
          auth_revocable: false,
          auth_immutable: false,
          auth_clawback_enabled: false,
        },
      };
    },
  };
}

test("verifier classifies HEALTHY, WARNING, RECOVERY_BLOCKED, and UNKNOWN accurately", async () => {
  const kit = makeKit();

  // 1. Healthy
  const healthy = await verifyRecoveryHealth(kit, "https://mock", makeAdapter({}));
  assert.equal(healthy.overall_status, "HEALTHY");
  assert.equal(healthStatusExitCode(healthy.overall_status), 0);

  // 2. Low sequence headroom -> WARNING
  const lowHeadroom = await verifyRecoveryHealth(
    kit,
    "https://mock",
    makeAdapter({ seq: "1450" })
  );
  assert.equal(lowHeadroom.overall_status, "WARNING");
  assert.equal(healthStatusExitCode(lowHeadroom.overall_status), 2);

  // 3. Missing PreAuthTx -> RECOVERY_BLOCKED
  const missing = await verifyRecoveryHealth(
    kit,
    "https://mock",
    makeAdapter({
      signers: [{ key: OWNER.publicKey(), type: "ed25519_public_key", weight: 2 }],
    })
  );
  assert.equal(missing.overall_status, "RECOVERY_BLOCKED");
  assert.equal(healthStatusExitCode(missing.overall_status), 1);

  // 4. Raised high_threshold -> RECOVERY_BLOCKED
  const raised = await verifyRecoveryHealth(
    kit,
    "https://mock",
    makeAdapter({
      thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 3 },
    })
  );
  assert.equal(raised.overall_status, "RECOVERY_BLOCKED");

  // 5. Exhausted sequence -> RECOVERY_BLOCKED
  const exhausted = await verifyRecoveryHealth(
    kit,
    "https://mock",
    makeAdapter({ seq: "1500" })
  );
  assert.equal(exhausted.overall_status, "RECOVERY_BLOCKED");

  // 6. Already consumed -> RECOVERY_BLOCKED with consumed reason
  const consumed = await verifyRecoveryHealth(
    kit,
    "https://mock",
    makeAdapter({
      seq: "1500",
      signers: [
        { key: OWNER.publicKey(), type: "ed25519_public_key", weight: 0 },
        { key: HEIR.publicKey(), type: "ed25519_public_key", weight: 2 },
      ],
    })
  );
  assert.equal(consumed.overall_status, "RECOVERY_BLOCKED");
  assert.ok(consumed.reasons.some((r) => r.includes("already consumed")));

  // 7. Wrong network -> RECOVERY_BLOCKED
  const wrongNet = await verifyRecoveryHealth(
    kit,
    "https://mock",
    makeAdapter({ network: Networks.PUBLIC })
  );
  assert.equal(wrongNet.overall_status, "RECOVERY_BLOCKED");

  // 8. Account 404 -> RECOVERY_BLOCKED
  const missingAcc = await verifyRecoveryHealth(
    kit,
    "https://mock",
    makeAdapter({ exists: false })
  );
  assert.equal(missingAcc.overall_status, "RECOVERY_BLOCKED");

  // 9. Horizon unreachable -> UNKNOWN (never HEALTHY!)
  const unreachable = await verifyRecoveryHealth(
    kit,
    "https://mock",
    makeAdapter({ throwOnRoot: true })
  );
  assert.equal(unreachable.overall_status, "UNKNOWN");
  assert.equal(healthStatusExitCode(unreachable.overall_status), 3);

  // 10. Malformed kit -> RECOVERY_BLOCKED
  const malformed = await verifyRecoveryHealth({ bad: true }, "https://mock");
  assert.equal(malformed.overall_status, "RECOVERY_BLOCKED");
});

test("buildRecoveryFeeBumpTransaction refuses premature or blocked recovery and succeeds when eligible", async () => {
  const kit = makeKit();

  // Premature (elapsed 50s < 100s) -> rejected
  await assert.rejects(
    () =>
      buildRecoveryFeeBumpTransaction({
        kit,
        feeSourcePublicKey: HEIR.publicKey(),
        maxBaseFeeStroops: "2000",
        horizonUrl: "https://mock",
        adapter: makeAdapter({ ledgerTime: 2_000_050 }),
      }),
    /inactivity window not yet elapsed/
  );

  // Eligible (elapsed 120s >= 100s) -> succeeds
  const feeBump = await buildRecoveryFeeBumpTransaction({
    kit,
    feeSourcePublicKey: HEIR.publicKey(),
    maxBaseFeeStroops: "2000",
    horizonUrl: "https://mock",
    adapter: makeAdapter({ ledgerTime: 2_000_120 }),
  });
  assert.equal(feeBump.feeSource, HEIR.publicKey());
  assert.equal(feeBump.signatures.length, 0);
});
