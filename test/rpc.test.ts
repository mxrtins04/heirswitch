import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { Keypair, Networks, StrKey, xdr } from "@stellar/stellar-sdk";
import {
  buildUnsignedRecoveryTransaction,
  createRpcAdapter,
  crossCheckHorizonWithRpc,
  decodeAccountEntryXdr,
  exportRecoveryKit,
  HorizonSnapshotAdapter,
  rpcEndpoint,
  RpcSnapshotAdapter,
  verifyRecoveryHealth,
} from "../src/index.js";

const TESTNET = Networks.TESTNET;
const OWNER = Keypair.random();
const HEIR = Keypair.random();
const SPONSOR = Keypair.random();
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

function makeAccountEntryXdr(params: {
  accountId: string;
  balanceStroops: bigint;
  sequence: bigint;
  subentryCount: number;
  masterWeight: number;
  low: number;
  med: number;
  high: number;
  preAuthHashHex?: string;
  preAuthWeight?: number;
  preAuthSponsor?: string;
  sellingLiabilities?: bigint;
  numSponsored?: number;
  numSponsoring?: number;
  seqLedger?: number;
  seqTime?: bigint;
}): string {
  const signers = params.preAuthHashHex
    ? [
        new xdr.Signer({
          key: xdr.SignerKey.signerKeyTypePreAuthTx(Buffer.from(params.preAuthHashHex, "hex")),
          weight: params.preAuthWeight ?? 2,
        }),
      ]
    : [];
  const sponsorIds = params.preAuthHashHex
    ? [params.preAuthSponsor ? Keypair.fromPublicKey(params.preAuthSponsor).xdrPublicKey() : null]
    : [];
  const v3 = new xdr.AccountEntryExtensionV3({
    ext: xdr.ExtensionPoint.v0(),
    seqLedger: params.seqLedger ?? 499_999,
    seqTime: xdr.Uint64.fromString((params.seqTime ?? BigInt(SEQUENCE_TIME)).toString()),
  });
  const v2 = new xdr.AccountEntryExtensionV2({
    numSponsored: params.numSponsored ?? 0,
    numSponsoring: params.numSponsoring ?? 0,
    signerSponsoringIDs: sponsorIds,
    ext: xdr.AccountEntryExtensionV2Ext.v3(v3),
  });
  const v1 = new xdr.AccountEntryExtensionV1({
    liabilities: new xdr.Liabilities({
      buying: xdr.Int64.fromString("0"),
      selling: xdr.Int64.fromString((params.sellingLiabilities ?? 0n).toString()),
    }),
    ext: xdr.AccountEntryExtensionV1Ext.v2(v2),
  });
  const entry = new xdr.AccountEntry({
    accountId: Keypair.fromPublicKey(params.accountId).xdrPublicKey(),
    balance: xdr.Int64.fromString(params.balanceStroops.toString()),
    seqNum: xdr.Int64.fromString(params.sequence.toString()),
    numSubEntries: params.subentryCount,
    inflationDest: null,
    flags: 0,
    homeDomain: "",
    thresholds: Buffer.from([params.masterWeight, params.low, params.med, params.high]),
    signers,
    ext: xdr.AccountEntryExt.v1(v1),
  });
  return xdr.LedgerEntryData.account(entry).toXDR("base64");
}

function makeHorizonAdapter(kit: ReturnType<typeof makeKit>, overrides?: { sequence?: string; high?: number }): HorizonSnapshotAdapter {
  return {
    async fetchRoot() {
      return { network_passphrase: TESTNET, core_latest_ledger: 500_000, ingest_latest_ledger: 500_000 };
    },
    async fetchLedger() {
      return {
        sequence: 500_000,
        closed_at: new Date(NOW * 1000).toISOString(),
        closed_at_unix: NOW,
        protocol_version: 30,
        base_reserve_in_stroops: 5_000_000,
        base_fee_in_stroops: 100,
      };
    },
    async fetchAccount() {
      return {
        exists: true,
        ledger: 500_000,
        account_id: OWNER.publicKey(),
        sequence: overrides?.sequence ?? "1005",
        sequence_time: String(SEQUENCE_TIME),
        sequence_ledger: 499_999,
        last_modified_ledger: 499_999,
        subentry_count: 1,
        num_sponsoring: 0,
        num_sponsored: 0,
        balances: [{ asset_type: "native", balance: "100.0000000", selling_liabilities: "0.0000000" }],
        thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: overrides?.high ?? 2 },
        signers: [
          { key: OWNER.publicKey(), type: "ed25519_public_key", weight: 2 },
          { key: kit.pre_auth_tx_strkey, type: "preauth_tx", weight: 2 },
        ],
      };
    },
  };
}

test("decodeAccountEntryXdr decodes real Stellar AccountEntry XDR including thresholds, signers, sponsors, and seqTime", () => {
  const kit = makeKit();
  const entryXdr = makeAccountEntryXdr({
    accountId: OWNER.publicKey(),
    balanceStroops: 1_000_000_000n,
    sequence: 1005n,
    subentryCount: 1,
    masterWeight: 2,
    low: 1,
    med: 1,
    high: 2,
    preAuthHashHex: kit.tx_hash_sha256,
    preAuthWeight: 2,
    preAuthSponsor: SPONSOR.publicKey(),
    sellingLiabilities: 250_000n,
    numSponsored: 1,
    numSponsoring: 0,
    seqLedger: 499_999,
    seqTime: BigInt(SEQUENCE_TIME),
  });
  const decoded = decodeAccountEntryXdr(entryXdr, 499_999, 500_000);
  assert.equal(decoded.account_id, OWNER.publicKey());
  assert.equal(decoded.sequence, "1005");
  assert.equal(decoded.sequence_time, String(SEQUENCE_TIME));
  assert.equal(decoded.sequence_ledger, 499_999);
  assert.equal(decoded.master_weight, 2);
  assert.deepEqual(decoded.thresholds, { low_threshold: 1, med_threshold: 1, high_threshold: 2 });
  assert.equal(decoded.balance_stroops, "1000000000");
  assert.equal(decoded.selling_liabilities_stroops, "250000");
  assert.equal(decoded.num_sponsored, 1);
  assert.equal(decoded.signers.length, 2);
  assert.deepEqual(decoded.signers[0], { key: OWNER.publicKey(), weight: 2 });
  assert.deepEqual(decoded.signers[1], {
    key: StrKey.encodePreAuthTx(Buffer.from(kit.tx_hash_sha256, "hex")),
    weight: 2,
    sponsor: SPONSOR.publicKey(),
  });
});

test("verifyRecoveryHealth with independent RPC cross-check passes on agreement and fails closed to UNKNOWN on disagreement", async () => {
  const kit = makeKit();
  const entryXdr = makeAccountEntryXdr({
    accountId: OWNER.publicKey(),
    balanceStroops: 1_000_000_000n,
    sequence: 1005n,
    subentryCount: 1,
    masterWeight: 2,
    low: 1,
    med: 1,
    high: 2,
    preAuthHashHex: kit.tx_hash_sha256,
    preAuthWeight: 2,
  });
  const rpcEntry = decodeAccountEntryXdr(entryXdr, 499_999, 500_001);
  const matchingRpc: RpcSnapshotAdapter = {
    async fetchNetwork() { return { passphrase: TESTNET, protocolVersion: 30 }; },
    async fetchAccountEntry() { return rpcEntry; },
  };

  // 1. Agreement -> HEALTHY with rpc_cross_check PASS
  const healthy = await verifyRecoveryHealth(kit, "https://mock", makeHorizonAdapter(kit), { rpcAdapter: matchingRpc });
  assert.equal(healthy.overall_status, "HEALTHY");
  assert.equal(healthy.evidence.rpc_ledger, 500_001);
  assert.equal(healthy.evidence.rpc_network, TESTNET);
  assert.ok(healthy.checks.some((c) => c.name === "rpc_cross_check" && c.status === "PASS"));

  // 2. Dishonest Horizon reports sequence 1005 while RPC sees sequence 1499 -> UNKNOWN (fail closed!)
  const tamperedHorizon = makeHorizonAdapter(kit, { sequence: "1006" });
  const disagreed = await verifyRecoveryHealth(kit, "https://mock", tamperedHorizon, { rpcAdapter: matchingRpc });
  assert.equal(disagreed.overall_status, "UNKNOWN");
  assert.ok(disagreed.checks.some((c) => c.name === "rpc_cross_check" && c.status === "FAIL"));

  // 3. RPC on wrong network -> UNKNOWN
  const wrongNetRpc: RpcSnapshotAdapter = {
    async fetchNetwork() { return { passphrase: Networks.PUBLIC, protocolVersion: 30 }; },
    async fetchAccountEntry() { return rpcEntry; },
  };
  const wrongNet = await verifyRecoveryHealth(kit, "https://mock", makeHorizonAdapter(kit), { rpcAdapter: wrongNetRpc });
  assert.equal(wrongNet.overall_status, "UNKNOWN");

  // 4. RPC drifted > 5 ledgers -> UNKNOWN
  const driftedRpc: RpcSnapshotAdapter = {
    async fetchNetwork() { return { passphrase: TESTNET, protocolVersion: 30 }; },
    async fetchAccountEntry() { return { ...rpcEntry, ledger: 500_010 }; },
  };
  const drifted = await verifyRecoveryHealth(kit, "https://mock", makeHorizonAdapter(kit), { rpcAdapter: driftedRpc });
  assert.equal(drifted.overall_status, "UNKNOWN");

  // 5. RPC unavailable -> UNKNOWN
  const downRpc: RpcSnapshotAdapter = {
    async fetchNetwork() { throw new Error("ECONNREFUSED"); },
    async fetchAccountEntry() { throw new Error("ECONNREFUSED"); },
  };
  const down = await verifyRecoveryHealth(kit, "https://mock", makeHorizonAdapter(kit), { rpcAdapter: downRpc });
  assert.equal(down.overall_status, "UNKNOWN");
});

test("rpcEndpoint security rules and createRpcAdapter JSON-RPC integration with retry and redirect rejection", async (t) => {
  assert.throws(() => rpcEndpoint("http://soroban-testnet.stellar.org"), /HTTPS/);
  assert.throws(() => rpcEndpoint("https://user:pass@soroban-testnet.stellar.org"), /HTTPS/);
  assert.throws(() => rpcEndpoint("https://soroban-testnet.stellar.org?x=1"), /HTTPS/);
  assert.equal(rpcEndpoint("https://soroban-testnet.stellar.org").origin, "https://soroban-testnet.stellar.org");

  const kit = makeKit();
  const entryXdr = makeAccountEntryXdr({
    accountId: OWNER.publicKey(),
    balanceStroops: 1_000_000_000n,
    sequence: 1005n,
    subentryCount: 1,
    masterWeight: 2,
    low: 1,
    med: 1,
    high: 2,
    preAuthHashHex: kit.tx_hash_sha256,
    preAuthWeight: 2,
  });

  let calls = 0;
  let mode: "transient-503" | "ok" | "missing" | "redirect" = "transient-503";
  const server = createServer(async (req, res) => {
    calls++;
    if (mode === "redirect") {
      res.statusCode = 302;
      res.setHeader("Location", "http://127.0.0.1:1/");
      res.end();
      return;
    }
    if (mode === "transient-503" && calls === 1) {
      res.statusCode = 503;
      res.end("{}");
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString()) as { id: number; method: string };
    res.setHeader("Content-Type", "application/json");
    if (body.method === "getNetwork") {
      res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { passphrase: TESTNET, protocolVersion: 30 } }));
      return;
    }
    if (body.method === "getLedgerEntries") {
      res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          latestLedger: 500_000,
          entries: mode === "missing" ? [] : [{ xdr: entryXdr, lastModifiedLedgerSeq: 499_999 }],
        },
      }));
      return;
    }
    res.statusCode = 400;
    res.end("{}");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const adapter = createRpcAdapter(`http://127.0.0.1:${addr.port}`, 3000);

  const net = await adapter.fetchNetwork();
  assert.equal(net.passphrase, TESTNET);
  assert.equal(calls, 2); // retried transient 503 once

  mode = "ok";
  const cross = await crossCheckHorizonWithRpc({
    exists: true,
    ledger: 500_000,
    networkPassphrase: TESTNET,
    accountId: OWNER.publicKey(),
    sequence: "1005",
    sequenceTime: SEQUENCE_TIME,
    lastModifiedLedger: 499_999,
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 2 },
    signers: [
      { key: OWNER.publicKey(), weight: 2 },
      { key: kit.pre_auth_tx_strkey, weight: 2 },
    ],
    availableStroops: 1_000_000_000n,
    subentryCount: 1,
    numSponsoring: 0,
    numSponsored: 0,
  }, adapter);
  assert.equal(cross.ok, true);
  assert.equal(cross.discrepancies.length, 0);

  mode = "missing";
  const missing = await adapter.fetchAccountEntry(OWNER.publicKey());
  assert.equal(missing.exists, false);

  mode = "redirect";
  await assert.rejects(adapter.fetchNetwork());
});
