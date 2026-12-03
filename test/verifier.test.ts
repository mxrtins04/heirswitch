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
const NOW = Math.floor(Date.now() / 1000);
const SEQUENCE_TIME = NOW - 120;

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
  accountLedger: number;
  accountId: string;
  balance: string;
  sponsored: number;
  sequenceLedger: number;
  ledgerSequence: number;
}>): HorizonSnapshotAdapter {
  const kit = makeKit();
  return {
    async fetchRoot() {
      if (overrides.throwOnRoot) throw new Error("ECONNREFUSED");
      return { network_passphrase: overrides.network ?? TESTNET, ingest_latest_ledger: 500_000, core_latest_ledger: 500_000 };
    },
    async fetchLedger() {
      return {
        sequence: overrides.ledgerSequence ?? 500_000,
        closed_at: new Date((overrides.ledgerTime ?? NOW) * 1000).toISOString(),
        closed_at_unix: overrides.ledgerTime ?? NOW,
        base_reserve_in_stroops: 5_000_000, base_fee_in_stroops: 100,
        protocol_version: 30,
      };
    },
    async fetchAccount(accountId) {
      const ledger = overrides.accountLedger ?? 500_000;
      if (overrides.exists === false) return { exists: false, ledger };
      if (accountId === HEIR.publicKey()) return {
        exists: true, ledger, account_id: accountId, sequence: "1000", sequence_time: null,
        sequence_ledger: 0, last_modified_ledger: 499_999, subentry_count: 0, num_sponsoring: 0, num_sponsored: 0,
        balances: [{ asset_type: "native", balance: "100.0000000", selling_liabilities: "0.0000000" }],
        thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
        signers: [{ key: accountId, type: "ed25519_public_key", weight: 1 }],
      };
      return {
        exists: true,
        ledger,
        account_id: overrides.accountId ?? OWNER.publicKey(),
        sequence_ledger: overrides.sequenceLedger ?? 499_999,
        last_modified_ledger: 499_999,
        subentry_count: 2,
        num_sponsoring: 0,
        num_sponsored: overrides.sponsored ?? 0,
        balances: [{ asset_type: "native", balance: overrides.balance ?? "100.0000000", selling_liabilities: "0.0000000" }],
        sequence: overrides.seq ?? "1005",
        sequence_time: overrides.seqTime === undefined ? String(SEQUENCE_TIME) : overrides.seqTime,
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
        adapter: makeAdapter({ ledgerTime: NOW - 40 }),
      }),
    /inactivity window not yet elapsed/
  );

  // Eligible (elapsed 120s >= 100s) -> succeeds
  const feeBump = await buildRecoveryFeeBumpTransaction({
    kit,
    feeSourcePublicKey: HEIR.publicKey(),
    maxBaseFeeStroops: "2000",
    horizonUrl: "https://mock",
    adapter: makeAdapter({ ledgerTime: NOW }),
  });
  assert.equal(feeBump.feeSource, HEIR.publicKey());
  assert.equal(feeBump.signatures.length, 0);
});

test("incomplete, malformed and stale observations are UNKNOWN", async () => {
  for (const overrides of [
    { seqTime: null }, { seqTime: "0" }, { seqTime: "broken" }, { seqTime: String(NOW + 1) },
    { seq: "1e3" }, { seq: "9223372036854775808" }, { ledgerTime: NOW - 61 },
    { accountLedger: 499_999 }, { ledgerSequence: 499_999 }, { sequenceLedger: 500_001 },
    { accountId: HEIR.publicKey() }, { exists: false, accountLedger: NaN }, { balance: "NaN" },
    { thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: NaN } },
    { signers: [{ key: OWNER.publicKey(), type: "ed25519_public_key", weight: 1 },
                { key: OWNER.publicKey(), type: "ed25519_public_key", weight: 1 }] },
  ]) {
    const report = await verifyRecoveryHealth(makeKit(), "https://mock", makeAdapter(overrides));
    assert.equal(report.overall_status, "UNKNOWN", JSON.stringify(overrides));
  }
});

test("low source threshold, sequence floor, reserve and extra signers affect recoverability", async () => {
  const kit = makeKit();
  const master = { key: OWNER.publicKey(), type: "ed25519_public_key", weight: 4 };
  const preauth = { key: kit.pre_auth_tx_strkey, type: "preauth_tx", weight: 2 };
  for (const overrides of [
    { thresholds: { low_threshold: 3, med_threshold: 1, high_threshold: 2 }, signers: [master, preauth] },
    { seq: "999" }, { balance: "1.9999999" },
    { signers: [master, preauth, { key: HEIR.publicKey(), type: "ed25519_public_key", weight: 3 }] },
    { signers: [{ ...master, weight: 0 }, preauth] },
    { balance: "1.5000000", sponsored: 1, signers: [master, { ...preauth, sponsor: HEIR.publicKey() }] },
  ]) {
    const report = await verifyRecoveryHealth(kit, "https://mock", makeAdapter(overrides));
    assert.equal(report.overall_status, "RECOVERY_BLOCKED", JSON.stringify(overrides));
  }
  for (const overrides of [
    { thresholds: { low_threshold: 1, med_threshold: 3, high_threshold: 2 }, signers: [master, preauth] },
    { signers: [master, { ...preauth, weight: 3 }] },
  ]) {
    const report = await verifyRecoveryHealth(kit, "https://mock", makeAdapter(overrides));
    assert.equal(report.overall_status, "WARNING");
  }
});

test("FeeBump preserves the unsigned inner envelope and requires explicit offline consent", async () => {
  const kit = makeKit();
  const options = { kit, feeSourcePublicKey: HEIR.publicKey(), maxBaseFeeStroops: "2000" };
  await assert.rejects(buildRecoveryFeeBumpTransaction(options), /Horizon is required/);
  const outer = await buildRecoveryFeeBumpTransaction({ ...options, skipLiveEligibilityCheck: true });
  assert.equal(outer.innerTransaction.toXDR(), kit.unsigned_recovery_tx_xdr);
  assert.equal(outer.fee, "4000");
  await assert.rejects(buildRecoveryFeeBumpTransaction({ ...options, skipLiveEligibilityCheck: true,
    feeSourcePublicKey: OWNER.publicKey() }), /Fee source/);
  for (const fee of ["1", "-2000", "1e5", "4611686018427387904", "0002000"]) {
    await assert.rejects(buildRecoveryFeeBumpTransaction({ ...options, skipLiveEligibilityCheck: true,
      maxBaseFeeStroops: fee }));
  }
});
