import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { FeeBumpTransaction, Keypair, Networks, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { parseRecoveryKit } from "../src/index.js";

test("CLI covers the complete unsigned workflow, submission and automation exits", async (t) => {
  const owner = Keypair.random();
  const heir = Keypair.random();
  const cli = (args: string[]) => new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    execFile(process.execPath, ["dist/src/cli.js", ...args], { timeout: 20000 }, (error, stdout, stderr) => {
      if (error && typeof error.code !== "number") reject(error);
      else resolve({ code: (error?.code as number | undefined) ?? 0, stdout, stderr });
    });
  });

  const dir = await mkdtemp(join(tmpdir(), "recovery-cli-"));
  t.after(() => rm(dir, { recursive: true }));
  const kitFile = join(dir, "kit.json");
  const signedFile = join(dir, "signed.xdr");
  const invalidFile = join(dir, "bad.json");
  const network = Networks.TESTNET;
  let preAuth: string | undefined;
  let mode = "normal";
  let posts = 0;
  let submittedXdr: string | undefined;

  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    const now = Math.floor(Date.now() / 1000);
    if (req.url === "/") {
      res.end(JSON.stringify({ network_passphrase: mode === "network" ? Networks.PUBLIC : network,
        core_latest_ledger: 500_000, ingest_latest_ledger: 500_000 }));
    } else if (req.url === "/ledgers/500000") {
      res.end(JSON.stringify({ sequence: 500_000, closed_at: new Date(now * 1000).toISOString(),
        base_reserve_in_stroops: 5_000_000, base_fee_in_stroops: 100, protocol_version: 30 }));
    } else if (req.url === `/accounts/${owner.publicKey()}`) {
      res.setHeader("Latest-Ledger", "500000");
      if (mode === "missing") {
        res.statusCode = 404;
        res.end("{}");
        return;
      }
      if (mode === "bad-header") res.removeHeader("Latest-Ledger");
      res.end(JSON.stringify({ account_id: owner.publicKey(),
        sequence: mode === "warning" ? "10975" : "1001",
        sequence_time: mode === "malformed" ? null : String(now - 100),
        sequence_ledger: 499_999, last_modified_ledger: 499_999,
        thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
        signers: [{ key: owner.publicKey(), type: "ed25519_public_key", weight: 1 },
          ...(preAuth && mode !== "cancelled" ? [{ key: preAuth, type: "preauth_tx", weight: 1 }] : [])],
        subentry_count: preAuth ? 1 : 0, num_sponsored: 0, num_sponsoring: 0,
        balances: [{ asset_type: "native", balance: "100.0000000", selling_liabilities: "0.0000000" }],
      }));
    } else if (req.url === `/accounts/${heir.publicKey()}`) {
      res.setHeader("Latest-Ledger", "500000");
      res.end(JSON.stringify({ account_id: heir.publicKey(), sequence: "1000",
        last_modified_ledger: 499_999, thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
        signers: [{ key: heir.publicKey(), type: "ed25519_public_key", weight: 1 }],
        subentry_count: 0, num_sponsored: 0, num_sponsoring: 0,
        balances: [{ asset_type: "native", balance: "100.0000000", selling_liabilities: "0.0000000" }],
      }));
    } else if (req.url === "/transactions" && req.method === "POST") {
      posts++;
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = new URLSearchParams(Buffer.concat(chunks).toString()).get("tx");
      submittedXdr = raw ?? undefined;
      if (mode === "unconfirmed") {
        res.statusCode = 504;
        res.end("{}");
        return;
      }
      if (mode === "rejected") {
        res.statusCode = 400;
        res.end(JSON.stringify({ extras: { result_codes: { transaction: "tx_fee_bump_inner_failed",
          inner_transaction: "tx_bad_seq" } } }));
        return;
      }
      const tx = TransactionBuilder.fromXDR(raw!, network);
      res.end(JSON.stringify({ hash: Buffer.from(tx.hash()).toString("hex"), successful: true, ledger: 500_001 }));
    } else {
      res.statusCode = 503;
      res.end("{}");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const horizon = ["--horizon", `http://127.0.0.1:${address.port}`];
  const init = ["init", "--owner", owner.publicKey(), "--heir", heir.publicKey(), "--inactivity-seconds",
    "60", "--seq-headroom", "10000", "--out", kitFile, ...horizon];
  assert.match((await cli(["--help"])).stdout, /submit-feebump/);
  const arming = await cli(init);
  assert.equal(arming.code, 0, arming.stderr);
  const kit = parseRecoveryKit(await readFile(kitFile, "utf8"));
  preAuth = kit.pre_auth_tx_strkey;
  const arm = TransactionBuilder.fromXDR(JSON.parse(arming.stdout).unsigned_arm_tx_xdr, network);
  assert.ok(arm instanceof Transaction);
  const op = arm.operations[0];
  assert.equal(op.type, "setOptions");
  if (op.type !== "setOptions") assert.fail();
  assert.equal(op.masterWeight, undefined);
  assert.equal(op.highThreshold, undefined);
  assert.equal((await cli(init)).code, 1);

  assert.equal((await cli(["verify-offline", kitFile, "--heir", heir.publicKey()])).code, 0);
  assert.equal((await cli(["verify-offline", kitFile, "--heir", owner.publicKey()])).code, 1);
  const wrongNetOffline = await cli(["verify-offline", kitFile, "--network", "public"]);
  assert.equal(wrongNetOffline.code, 1);
  assert.equal(JSON.parse(wrongNetOffline.stdout).ok, false);
  assert.ok(JSON.parse(wrongNetOffline.stdout).errors.some((e: string) => e.includes("Network passphrase")));
  for (const [state, exit] of [["normal", 0], ["warning", 2], ["missing", 1], ["cancelled", 1],
    ["network", 1], ["bad-header", 3], ["malformed", 3]] as const) {
    mode = state;
    assert.equal((await cli(["verify", kitFile, ...horizon])).code, exit, state);
  }
  mode = "normal";
  const cancel = await cli(["build-cancel", kitFile, ...horizon]);
  assert.equal(cancel.code, 0);
  assert.equal(JSON.parse(cancel.stdout).removed_pre_auth_tx, preAuth);
  const heartbeat = await cli(["build-heartbeat", "--owner", owner.publicKey(), ...horizon]);
  assert.equal(heartbeat.code, 0, heartbeat.stderr);
  const beat = TransactionBuilder.fromXDR(JSON.parse(heartbeat.stdout).unsigned_heartbeat_tx_xdr, network);
  assert.ok(beat instanceof Transaction);
  assert.deepEqual(beat.operations[0], { type: "bumpSequence", bumpTo: beat.sequence });

  const fee = ["--fee-source", heir.publicKey(), ...horizon];
  const build = await cli(["build-feebump", kitFile, ...fee]);
  assert.equal(build.code, 0, build.stderr);
  const xdr = JSON.parse(build.stdout).unsigned_feebump_tx_xdr;
  const outer = TransactionBuilder.fromXDR(xdr, network);
  assert.ok(outer instanceof FeeBumpTransaction);
  const submit = ["submit-feebump", kitFile, signedFile, ...fee];
  await writeFile(signedFile, xdr);
  assert.equal((await cli(submit)).code, 1);
  assert.equal(posts, 0);
  const wrongNetwork = TransactionBuilder.fromXDR(xdr, Networks.PUBLIC);
  wrongNetwork.sign(heir);
  await writeFile(signedFile, wrongNetwork.toXDR());
  assert.match((await cli(submit)).stderr, /Invalid heir signature/);
  assert.equal(posts, 0);
  outer.sign(heir);
  await writeFile(signedFile, outer.toXDR());
  const wrongFee = await cli([...submit, "--max-fee", "2001"]);
  assert.equal(wrongFee.code, 1);
  assert.equal(posts, 0);
  const accepted = await cli(submit);
  assert.equal(accepted.code, 0, accepted.stderr);
  assert.equal(submittedXdr, outer.toXDR());
  assert.equal(JSON.parse(accepted.stdout).hash, Buffer.from(outer.hash()).toString("hex"));
  mode = "unconfirmed";
  const unknown = await cli(submit);
  assert.equal(unknown.code, 3);
  assert.match(unknown.stderr, new RegExp(Buffer.from(outer.hash()).toString("hex")));
  mode = "rejected";
  assert.match((await cli(submit)).stderr, /tx_fee_bump_inner_failed.*tx_bad_seq/);
  assert.equal(posts, 3);
  mode = "cancelled";
  assert.equal((await cli(submit)).code, 1);
  assert.equal(posts, 3);

  await writeFile(invalidFile, "{bad");
  assert.equal((await cli(["verify", invalidFile, ...horizon])).code, 1);
  for (const invalid of [["unknown"], ["verify"], ["verify", kitFile, "extra"],
    ["verify", kitFile, "--network", "invalid"], ["build-feebump", kitFile, "--force"],
    ["build-heartbeat", "--owner", "invalid"], ["build-heartbeat", "--owner"], [...init, "--owner", owner.publicKey()],
    [...init, "--inactivity-days", "1"], ["build-feebump", kitFile, ...fee, "--max-fee", "1e8"],
    ["init", "--owner", owner.publicKey(), "--heir", owner.publicKey(), "--inactivity-seconds", "60"],
    ["init", "--owner", owner.publicKey(), "--heir", heir.publicKey(), "--inactivity-seconds", "60", "--seq-headroom", "1"]]) {
    assert.equal((await cli(invalid)).code, 64, invalid.join(" "));
  }
  const secret = owner.secret();
  const invalidKey = await cli(["build-heartbeat", "--owner", secret]);
  assert.equal(invalidKey.code, 64);
  assert.ok(!invalidKey.stderr.includes(secret));
  const mainnet = await cli(["build-heartbeat", "--owner", owner.publicKey(), "--network", "public", ...horizon]);
  assert.match(mainnet.stderr, /Mainnet safety guard/);
  const mainnetNoAck = await cli(["build-heartbeat", "--owner", owner.publicKey(), "--i-understand-mainnet-risks", ...horizon]);
  assert.equal(mainnetNoAck.code, 0);
  const down = await cli(["verify", kitFile, "--horizon", "http://127.0.0.1:1"]);
  assert.equal(down.code, 3);
});
