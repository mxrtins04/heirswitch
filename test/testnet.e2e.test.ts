import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import {
  buildRecoveryFeeBumpTransaction, parseRecoveryKit, submitRecoveryFeeBump, verifyRecoveryHealth,
} from "../src/index.js";
import lock from "../package-lock.json" with { type: "json" };

const HORIZON_URL = "https://horizon-testnet.stellar.org";
const RPC_URL = "https://soroban-testnet.stellar.org";
const FRIENDBOT_URL = "https://friendbot.stellar.org";
const NETWORK = Networks.TESTNET;
const server = new Horizon.Server(HORIZON_URL);

async function jsonRequest(url: string) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(12_000), cache: "no-store", headers: { Connection: "close" },
      });
      if (!res.ok) {
        if (res.status < 500 && res.status !== 429) throw new Error(`HTTP ${res.status}`);
        await res.body?.cancel();
      } else {
        return await res.json();
      }
    } catch (err) {
      if (attempt === 3 || (err instanceof Error && err.message.startsWith("HTTP "))) throw err;
    }
    await sleep(500 * attempt);
  }
  throw new Error(`Read failed after three attempts at ${new URL(url).hostname}`);
}

async function fund(key: Keypair) {
  return jsonRequest(`${FRIENDBOT_URL}?addr=${key.publicKey()}`);
}

type Envelope = ReturnType<typeof TransactionBuilder.fromXDR>;

test("Testnet account recovery, owner activity, cancellation, heir control and rejection cases", { timeout: 360_000 }, async (t) => {
  const owner = Keypair.random();
  const heir = Keypair.random();
  const dir = await mkdtemp(join(tmpdir(), "stellar-recovery-e2e-"));
  const kitPath = join(dir, "kit.json");
  const source = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const dirty = execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).trim() !== "";
  const evidence = {
    source_commit: source, tracked_source_dirty: dirty, runtime: process.version, sdk: lock.packages["node_modules/@stellar/stellar-sdk"].version,
    network: NETWORK, horizon: HORIZON_URL, owner: owner.publicKey(), heir: heir.publicKey(),
    command: "npm run test:testnet", outcome: "incomplete" as "incomplete" | "passed",
    observations: {} as Record<string, unknown>,
  };
  const records = evidence.observations;
  t.after(async () => {
    await rm(dir, { recursive: true });
    if (process.env.TESTNET_EVIDENCE_OUT) {
      await writeFile(process.env.TESTNET_EVIDENCE_OUT, JSON.stringify(evidence, null, 2) + "\n",
        { flag: "wx", mode: 0o600 });
    }
    console.log(JSON.stringify({ source_commit: source, tracked_source_dirty: dirty, outcome: evidence.outcome,
      owner: owner.publicKey(), heir: heir.publicKey(),
      transactions: Object.fromEntries(Object.entries(records).flatMap(([name, value]) =>
        value && typeof value === "object" && "hash" in value ? [[name, value.hash]] : [])),
    }));
  });

  function cli(...args: string[]) {
    return JSON.parse(execFileSync(process.execPath, ["dist/src/cli.js", ...args], {
      encoding: "utf8", timeout: 90_000,
    }));
  }

  async function account(name: string) {
    const raw = await jsonRequest(`${HORIZON_URL}/accounts/${owner.publicKey()}`);
    const { account_id, sequence, sequence_ledger, sequence_time, last_modified_ledger,
      thresholds, signers, balances, subentry_count, num_sponsored, num_sponsoring } = raw;
    records[name] = { account_id, sequence, sequence_ledger, sequence_time, last_modified_ledger,
      thresholds, signers, balances, subentry_count, num_sponsored, num_sponsoring };
    return raw;
  }

  async function submit(name: string, tx: Envelope) {
    const result = await server.submitTransaction(tx);
    assert.equal(result.successful, true);
    const hash = Buffer.from(tx.hash()).toString("hex");
    assert.equal(result.hash, hash);
    records[name] = await jsonRequest(`${HORIZON_URL}/transactions/${hash}`);
    return result;
  }

  async function rejected(name: string, tx: Envelope, expectedCode: string) {
    const hash = Buffer.from(tx.hash()).toString("hex");
    const res = await fetch(`${HORIZON_URL}/transactions`, {
      method: "POST", headers: { Connection: "close" }, body: new URLSearchParams({ tx: tx.toXDR() }), signal: AbortSignal.timeout(25_000),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    records[name] = { hash, http_status: res.status, response: body };
    const codes = body.extras?.result_codes;
    assert.ok([codes?.transaction, codes?.inner_transaction].includes(expectedCode), JSON.stringify(codes));
  }

  async function ordinary(data: string, signer: Keypair) {
    const view = await server.loadAccount(owner.publicKey());
    const tx = new TransactionBuilder(view, { fee: "1000", networkPassphrase: NETWORK })
      .addOperation(Operation.manageData({ name: "recovery_evidence", value: data })).setTimeout(120).build();
    tx.sign(signer);
    return tx;
  }

  function fromXdr(xdr: string) { return TransactionBuilder.fromXDR(xdr, NETWORK); }

  const root = await jsonRequest(HORIZON_URL);
  const { horizon_version, core_version, current_protocol_version, ingest_latest_ledger, network_passphrase } = root;
  assert.equal(network_passphrase, NETWORK);
  records.network = { horizon_version, core_version, current_protocol_version, ingest_latest_ledger, network_passphrase };
  const funding = await Promise.all([fund(owner), fund(heir)]);
  records.owner_funding = funding[0];
  records.heir_funding = funding[1];
  const initialize = (path: string) => cli("init", "--owner", owner.publicKey(), "--heir", heir.publicKey(),
    "--inactivity-seconds", "45", "--seq-headroom", "1000", "--out", path);
  const temporaryKit = join(dir, "cancelled.json");
  const first = initialize(temporaryKit);
  const firstArm = fromXdr(first.unsigned_arm_tx_xdr);
  firstArm.sign(owner);
  await submit("provisional_arm", firstArm);
  const cancel = fromXdr(cli("build-cancel", temporaryKit).unsigned_cancel_tx_xdr);
  cancel.sign(owner);
  await submit("owner_cancellation", cancel);
  const afterCancel = await account("account_after_cancellation");
  assert.equal(afterCancel.signers.some(({ key }: { key: string }) => key === first.pre_auth_tx_strkey), false);

  const generated = initialize(kitPath);
  const kit = parseRecoveryKit(await readFile(kitPath, "utf8"));
  const arm = fromXdr(generated.unsigned_arm_tx_xdr);
  arm.sign(owner);
  await submit("arm", arm);
  const armed = await account("account_after_arm");
  const offline = cli("verify-offline", kitPath, "--owner", owner.publicKey(), "--heir", heir.publicKey(), "--network", "testnet");
  assert.equal(offline.ok, true);
  assert.equal(offline.decoded.recomputed_pre_auth_strkey, kit.pre_auth_tx_strkey);
  records.fresh_process_offline = offline;
  records.kit = kit;
  const live = cli("verify", kitPath, "--rpc", RPC_URL);
  assert.equal(live.overall_status, "HEALTHY");
  assert.ok(live.checks.some((c: { name: string; status: string }) => c.name === "rpc_cross_check" && c.status === "PASS"));
  records.fresh_process_health = live;

  await sleep(6500);
  await submit("normal_owner_activity", await ordinary("owner active", owner));
  const active = await account("account_after_normal_activity");
  assert.ok(Number(active.sequence_time) > Number(armed.sequence_time));

  await sleep(6500);
  const heartbeatXdr = cli("build-heartbeat", "--owner", owner.publicKey()).unsigned_heartbeat_tx_xdr;
  const badHeartbeat = fromXdr(heartbeatXdr);
  badHeartbeat.sign(heir);
  await rejected("unauthorized_heartbeat", badHeartbeat, "tx_bad_auth");
  const failedHeartbeat = await account("account_after_rejected_heartbeat");
  assert.equal(failedHeartbeat.sequence_time, active.sequence_time);
  assert.equal(failedHeartbeat.sequence, active.sequence);
  const heartbeat = fromXdr(heartbeatXdr);
  heartbeat.sign(owner);
  await submit("heartbeat", heartbeat);
  const beat = await account("account_after_heartbeat");
  assert.ok(Number(beat.sequence_time) > Number(active.sequence_time));

  const plan = { kit, feeSourcePublicKey: heir.publicKey(), maxBaseFeeStroops: "2000", horizonUrl: HORIZON_URL };
  await assert.rejects(buildRecoveryFeeBumpTransaction(plan), /inactivity window not yet elapsed/);
  const premature = await buildRecoveryFeeBumpTransaction({ ...plan, maxBaseFeeStroops: "1800", skipLiveEligibilityCheck: true });
  premature.sign(heir);
  await rejected("premature_recovery", premature, "tx_bad_minseq_age_or_gap");
  const stillArmed = await account("account_after_premature_recovery");
  assert.deepEqual(stillArmed.signers, beat.signers);
  assert.equal(stillArmed.sequence, beat.sequence);

  const deadline = Date.now() + 100_000;
  while (true) {
    const report = await verifyRecoveryHealth(kit, HORIZON_URL);
    assert.ok(Date.now() < deadline, `Timed out waiting for inactivity: ${report.reasons.join(" ")}`);
    assert.notEqual(report.overall_status, "RECOVERY_BLOCKED");
    if (report.overall_status === "HEALTHY" && report.evidence.remaining_inactivity_sec === 0) {
      records.eligible = report;
      break;
    }
    await sleep(3500);
  }

  const outer = await buildRecoveryFeeBumpTransaction(plan);
  assert.equal(outer.innerTransaction.toXDR(), kit.unsigned_recovery_tx_xdr);
  outer.sign(heir);
  const receipt = await submitRecoveryFeeBump({ ...plan, signedEnvelopeXdr: outer.toXDR() });
  const recovery = await jsonRequest(`${HORIZON_URL}/transactions/${receipt.hash}`);
  records.recovery = recovery;
  assert.equal(recovery.fee_account, heir.publicKey());
  assert.equal(recovery.inner_transaction.hash, kit.tx_hash_sha256);
  const recovered = await account("account_after_recovery");
  assert.equal(recovered.sequence, kit.target_sequence_number);
  assert.deepEqual(recovered.signers.map((entry: { key: string; weight: number }) => [entry.key, entry.weight]).sort(),
    [[heir.publicKey(), 2], [owner.publicKey(), 0]].sort());
  assert.equal(recovered.balances.find((row: { asset_type: string }) => row.asset_type === "native").balance,
    stillArmed.balances.find((row: { asset_type: string }) => row.asset_type === "native").balance);

  await assert.rejects(submitRecoveryFeeBump({ ...plan, signedEnvelopeXdr: outer.toXDR() }), /RECOVERY_BLOCKED/);
  records.duplicate_guard = "RECOVERY_BLOCKED before POST";
  await rejected("former_owner_rejected", await ordinary("former owner", owner), "tx_bad_auth");
  const rejectedOwner = await account("account_after_old_owner_rejected");
  assert.equal(rejectedOwner.sequence, recovered.sequence);
  assert.deepEqual(rejectedOwner.signers, recovered.signers);
  await submit("heir_control", await ordinary("heir authorized", heir));
  const post = await verifyRecoveryHealth(kit, HORIZON_URL);
  assert.equal(post.overall_status, "RECOVERY_BLOCKED");
  assert.ok(post.reasons.some((reason) => reason.includes("already consumed")));
  records.consumed = post;
  evidence.outcome = "passed";
});
