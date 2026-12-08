import { StrKey } from "@stellar/stellar-sdk";
import { assertValidThreshold, parseSequence } from "./guards.js";
import { verifyRecoveryKitOffline } from "./kit.js";
import { analyzeAccountReserve } from "./reserve.js";
import { createRpcAdapter, crossCheckHorizonWithRpc, rpcEndpoint, RpcSnapshotAdapter } from "./rpc.js";
import { CheckResult, ObservedLedger, OverallHealthStatus, RecoveryKitV1, VerificationReport } from "./types.js";

export const LOW_SEQUENCE_HEADROOM_WARN = 100n;
const MAX_LEDGER_AGE_SECONDS = 60;
const MAX_INGEST_LAG_LEDGERS = 2;

interface HorizonRoot {
  network_passphrase: string;
  core_latest_ledger: number;
  ingest_latest_ledger: number;
}

interface AccountState {
  exists: true;
  account_id: string;
  sequence: string;
  sequence_time: string | null;
  sequence_ledger: number;
  last_modified_ledger: number;
  thresholds: { low_threshold: number; med_threshold: number; high_threshold: number };
  signers: Array<{ key: string; type: string; weight: number; sponsor?: string }>;
  subentry_count: number;
  num_sponsoring: number;
  num_sponsored: number;
  balances: Array<{ asset_type: string; balance: string; selling_liabilities?: string }>;
}

type AccountObservation = { ledger: number } & (AccountState | { exists: false });

export interface HorizonSnapshotAdapter {
  fetchRoot(): Promise<HorizonRoot>;
  fetchLedger(sequence: number): Promise<ObservedLedger>;
  fetchAccount(accountId: string): Promise<AccountObservation>;
}

export function horizonEndpoint(horizonUrl: string, path: string): URL {
  const url = new URL(horizonUrl);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Use an HTTPS Horizon URL, or HTTP on loopback");
  }
  url.pathname = url.pathname.replace(/\/$/, "") + path;
  return url;
}

export function createHorizonAdapter(horizonUrl: string, timeoutMs = 15_000): HorizonSnapshotAdapter {
  const request = async (path: string) => {
    const url = horizonEndpoint(horizonUrl, path);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(timeoutMs),
          cache: "no-store",
          headers: { Connection: "close" },
          redirect: "error",
        });
        if (attempt || (response.status < 500 && response.status !== 429)) return response;
        await response.body?.cancel();
      } catch {
        if (attempt) throw new Error("Network request to Horizon failed");
      }
    }
    throw new Error("Horizon unavailable");
  };
  return {
    async fetchRoot() {
      const res = await request("/");
      if (!res.ok) throw new Error("Horizon root unavailable");
      return await res.json() as HorizonRoot;
    },
    async fetchLedger(sequence) {
      const res = await request(`/ledgers/${sequence}`);
      if (!res.ok) throw new Error("Observed ledger unavailable");
      const ledger = await res.json();
      return {
        sequence: ledger.sequence,
        closed_at: ledger.closed_at,
        closed_at_unix: Date.parse(ledger.closed_at) / 1000,
        protocol_version: ledger.protocol_version,
        base_reserve_in_stroops: ledger.base_reserve_in_stroops,
        base_fee_in_stroops: ledger.base_fee_in_stroops,
      };
    },
    async fetchAccount(accountId) {
      if (!StrKey.isValidEd25519PublicKey(accountId)) throw new Error("Invalid account public key");
      const res = await request(`/accounts/${accountId}`);
      const header = res.headers.get("Latest-Ledger");
      const ledger = header && /^[1-9][0-9]{0,9}$/.test(header) ? Number(header) : NaN;
      if (res.status === 404) return { exists: false, ledger };
      if (!res.ok) throw new Error("Horizon account unavailable");
      return { ...await res.json() as AccountState, exists: true, ledger };
    },
  };
}

function uint(value: unknown, max = 0xffffffff): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

function stroops(amount: unknown): bigint {
  if (typeof amount !== "string" || !/^\d{1,12}\.\d{7}$/.test(amount)) {
    throw new Error("Malformed native balance");
  }
  return BigInt(amount.replace(".", ""));
}

function validateAccount(state: AccountState, address: string, ledger: ObservedLedger, requireSequenceTime: boolean) {
  const uninitializedTime = !requireSequenceTime &&
    (state.sequence_time == null || state.sequence_time === "0") &&
    (state.sequence_ledger == null || state.sequence_ledger === 0);
  const validTime = typeof state.sequence_time === "string" &&
    /^[1-9][0-9]{0,12}$/.test(state.sequence_time) && Number(state.sequence_time) <= ledger.closed_at_unix &&
    uint(state.sequence_ledger, state.last_modified_ledger) && state.sequence_ledger > 0;
  if (state.account_id !== address ||
      !uint(state.last_modified_ledger, ledger.sequence) || state.last_modified_ledger === 0 ||
      (!uninitializedTime && !validTime)) {
    throw new Error("Inconsistent account identity or sequence metadata");
  }
  const sequence = parseSequence(state.sequence);
  const { low_threshold, med_threshold, high_threshold } = state.thresholds;
  assertValidThreshold(low_threshold, "low");
  assertValidThreshold(med_threshold, "med");
  assertValidThreshold(high_threshold, "high");

  const validators = new Map([
    ["ed25519_public_key", StrKey.isValidEd25519PublicKey],
    ["preauth_tx", (key: string) => StrKey.decodePreAuthTx(key).length === 32],
    ["sha256_hash", (key: string) => StrKey.decodeSha256Hash(key).length === 32],
    ["ed25519_signed_payload", StrKey.isValidSignedPayload],
  ]);
  const keys = new Set<string>();
  if (!Array.isArray(state.signers) || state.signers.length > 21) throw new Error("Invalid signers");
  for (const { key, type, weight, sponsor } of state.signers) {
    if (typeof key !== "string" || !validators.get(type)?.(key) || keys.has(key) ||
        !uint(weight, 255) || (weight === 0 && key !== address) ||
        (sponsor !== undefined && (typeof sponsor !== "string" || !StrKey.isValidEd25519PublicKey(sponsor)))) {
      throw new Error("Malformed or duplicate account signer");
    }
    keys.add(key);
  }
  if (!keys.has(address)) throw new Error("Missing master signer");
  if (!uint(state.subentry_count) || !uint(state.num_sponsoring) || !uint(state.num_sponsored) ||
      state.subentry_count < keys.size - 1 || state.num_sponsored > state.subentry_count + 2) {
    throw new Error("Malformed reserve accounting");
  }
  const native = state.balances.filter((balance) => balance.asset_type === "native");
  if (native.length !== 1) throw new Error("Missing or duplicate native balance");
  const nativeBalance = stroops(native[0].balance);
  const sellingLiabilities = stroops(native[0].selling_liabilities);
  const available = nativeBalance - sellingLiabilities;
  if (available < 0n) throw new Error("Inconsistent native balance and selling liabilities");
  return {
    sequence,
    sequenceTime: Number(state.sequence_time),
    nativeBalance,
    sellingLiabilities,
    available,
    reserveUnits: BigInt(2 + state.subentry_count + state.num_sponsoring - state.num_sponsored),
  };
}

/** Read and validate an account and the ledger reported by the same Horizon account response. */
export async function readHorizonSnapshot(
  address: string, network: string, client: HorizonSnapshotAdapter, requireSequenceTime = true,
) {
  const root = await client.fetchRoot();
  if (!root || typeof root.network_passphrase !== "string" || !root.network_passphrase.trim()) {
    throw new Error("Missing Horizon network");
  }
  if (root.network_passphrase !== network) {
    return { kind: "wrong-network" as const, horizonNetwork: root.network_passphrase };
  }
  const account = await client.fetchAccount(address);
  if (!uint(root.core_latest_ledger) || !uint(root.ingest_latest_ledger) ||
      !uint(account.ledger) || !account.ledger ||
      account.ledger < root.ingest_latest_ledger ||
      account.ledger + MAX_INGEST_LAG_LEDGERS < root.core_latest_ledger) {
    throw new Error("Missing or lagging Horizon ingestion position");
  }

  const ledger = await client.fetchLedger(account.ledger);
  const age = Date.now() / 1000 - ledger.closed_at_unix;
  if (ledger.sequence !== account.ledger || !Number.isSafeInteger(ledger.closed_at_unix) ||
      Date.parse(ledger.closed_at) / 1000 !== ledger.closed_at_unix ||
      age > MAX_LEDGER_AGE_SECONDS || age < -5 || !uint(ledger.protocol_version) ||
      ledger.protocol_version < 19 || !uint(ledger.base_reserve_in_stroops) || !ledger.base_reserve_in_stroops ||
      !uint(ledger.base_fee_in_stroops) || !ledger.base_fee_in_stroops) {
    throw new Error("Stale, inconsistent, or unsupported Horizon ledger");
  }
  if (account.exists === false) return { kind: "missing-account" as const, horizonNetwork: root.network_passphrase, ledger };
  if (account.exists !== true) throw new Error("Missing account observation");
  return { kind: "account" as const, horizonNetwork: root.network_passphrase, ledger, account, ...validateAccount(account, address, ledger, requireSequenceTime) };
}

export function healthStatusExitCode(status: OverallHealthStatus): number {
  return { HEALTHY: 0, RECOVERY_BLOCKED: 1, WARNING: 2, UNKNOWN: 3 }[status];
}

export interface RpcCrossCheckOptions {
  rpcUrl?: string;
  rpcAdapter?: RpcSnapshotAdapter;
}

/** Assess recoverability at a specific observed ledger. Check remaining inactivity before execution. */
export async function verifyRecoveryHealth(
  kit: unknown,
  horizonUrl: string,
  adapter?: HorizonSnapshotAdapter,
  rpc?: RpcCrossCheckOptions,
): Promise<VerificationReport> {
  const checks: CheckResult[] = [];
  const evidence: VerificationReport["evidence"] = { horizon_url: safeHorizonLabel(horizonUrl) };
  let ledger: ObservedLedger | null = null;
  const finish = (overall_status: OverallHealthStatus, suggested_action: string): VerificationReport => ({
    overall_status,
    severity: { HEALTHY: "NONE", WARNING: "MEDIUM", UNKNOWN: "HIGH", RECOVERY_BLOCKED: "CRITICAL" }[overall_status] as VerificationReport["severity"],
    checks,
    reasons: checks.filter((check) => check.status !== "PASS").map((check) => `${check.name}: ${check.detail}`),
    evidence,
    last_observed_ledger: ledger,
    verified_at_utc: new Date().toISOString(),
    suggested_action,
  });
  const check = (name: string, status: CheckResult["status"], detail: string) => checks.push({
    name, status, detail,
    category: status === "FAIL" ? "RECOVERY_BREAKING" : status === "WARN" ? "SECURITY_RELEVANT_NON_BREAKING" : "INFO",
  });

  const offline = verifyRecoveryKitOffline(kit);
  if (!offline.ok) {
    check("kit_offline_integrity", "FAIL", offline.errors.join("; "));
    return finish("RECOVERY_BLOCKED", "Obtain a valid kit and confirm its identity.");
  }

  // Copy all fields used after I/O so the report refers to the validated snapshot of the kit.
  const plan = kit as RecoveryKitV1;
  const { owner_public_key: owner, recovery_destination: heir, network_passphrase: network,
    pre_auth_tx_strkey: preAuth, min_account_sequence_age_sec: minAge, expected_signer_weight: weight } = plan;
  const target = BigInt(plan.target_sequence_number);
  const minimum = BigInt(plan.min_account_sequence);
  const expected = { ...plan.expected_thresholds };
  evidence.owner_public_key = owner;
  evidence.kit_network = network;
  check("kit_offline_integrity", "PASS", "Verified canonical recovery transaction and signer identity");
  let snapshot;
  try {
    snapshot = await readHorizonSnapshot(owner, network, adapter ?? createHorizonAdapter(horizonUrl));
  } catch {
    checks.push({
      name: "horizon_snapshot",
      status: "FAIL",
      category: "UNKNOWN",
      detail: "Required account or ledger data was unavailable, stale, malformed, or inconsistent",
    });
    return finish("UNKNOWN", "Retry with a synchronized trusted Horizon endpoint.");
  }
  evidence.horizon_network = snapshot.horizonNetwork;
  if (snapshot.kind === "wrong-network") {
    check("network_match", "FAIL", "Horizon network differs from the kit");
    return finish("RECOVERY_BLOCKED", "Use the Horizon endpoint for the kit network.");
  }
  ledger = snapshot.ledger;
  check("network_match", "PASS", "Horizon reports the kit network");
  if (snapshot.kind === "missing-account") {
    evidence.http_status = 404;
    check("owner_account_exists", "FAIL", "Owner account absent at observed ledger");
    return finish("RECOVERY_BLOCKED", "Check the owner account and its ledger history.");
  }

  const { account, sequence, sequenceTime, nativeBalance, sellingLiabilities, available } = snapshot;
  const { thresholds, signers } = account;
  const signer = signers.find(({ key }) => key === preAuth);
  const master = signers.find(({ key }) => key === owner)!;
  const destination = signers.find(({ key }) => key === heir);
  const headroom = target - sequence;
  const elapsed = ledger.closed_at_unix - sequenceTime;
  const remaining = Math.max(0, minAge - elapsed);
  const reserve = analyzeAccountReserve({
    operation: "recover",
    nativeBalanceStroops: nativeBalance,
    sellingLiabilitiesStroops: sellingLiabilities,
    baseReserveStroops: BigInt(ledger.base_reserve_in_stroops),
    subentryCount: account.subentry_count,
    numSponsoring: account.num_sponsoring,
    numSponsored: account.num_sponsored,
    preAuthSignerSponsored: Boolean(signer?.sponsor),
  });
  Object.assign(evidence, {
    current_sequence: sequence.toString(), target_sequence: target.toString(),
    sequence_headroom: headroom.toString(), sequence_time: sequenceTime,
    elapsed_inactivity_sec: elapsed, remaining_inactivity_sec: remaining, thresholds, signers,
    reserve_analysis: reserve,
  });

  if (rpc?.rpcUrl || rpc?.rpcAdapter) {
    if (rpc.rpcUrl) evidence.rpc_url = safeRpcLabel(rpc.rpcUrl);
    try {
      const rpcClient = rpc.rpcAdapter ?? createRpcAdapter(rpc.rpcUrl!);
      const cross = await crossCheckHorizonWithRpc({
        exists: true,
        ledger: ledger.sequence,
        networkPassphrase: network,
        accountId: owner,
        sequence: sequence.toString(),
        sequenceTime,
        lastModifiedLedger: account.last_modified_ledger,
        thresholds,
        signers,
        availableStroops: available,
        subentryCount: account.subentry_count,
        numSponsoring: account.num_sponsoring,
        numSponsored: account.num_sponsored,
      }, rpcClient);
      if (cross.rpc_network) evidence.rpc_network = cross.rpc_network;
      if (cross.rpc_ledger !== undefined) evidence.rpc_ledger = cross.rpc_ledger;
      if (!cross.ok) {
        checks.push({
          name: "rpc_cross_check",
          status: "FAIL",
          category: "UNKNOWN",
          detail: cross.discrepancies.join("; "),
        });
        return finish("UNKNOWN", "Horizon and Stellar RPC disagreed. Retry or inspect both endpoints.");
      }
      check("rpc_cross_check", "PASS", `Independent Stellar RPC agreed at ledger ${cross.rpc_ledger}`);
    } catch {
      checks.push({
        name: "rpc_cross_check",
        status: "FAIL",
        category: "UNKNOWN",
        detail: "Independent Stellar RPC cross-check failed or returned malformed data",
      });
      return finish("UNKNOWN", "Retry with a synchronized trusted Stellar RPC endpoint.");
    }
  }

  const probablyConsumed = headroom <= 0n && !signer && master.weight === 0 && destination !== undefined;
  check("sequence_headroom", sequence < minimum || headroom <= 0n ? "FAIL" :
    headroom <= LOW_SEQUENCE_HEADROOM_WARN ? "WARN" : "PASS",
  probablyConsumed ? "State consistent with recovery already consumed. Confirm the transaction result." :
    `Source sequence ${sequence}, permitted interval [${minimum}, ${target})`);
  check("preauth_signer_present", signer ? "PASS" : "FAIL",
    signer ? `Matching PreAuthTx weight ${signer.weight}` :
      "Matching PreAuthTx absent. Inspect transaction history for arming, cancellation or consumption.");

  const authorizationThreshold = Math.max(1, thresholds.low_threshold, thresholds.high_threshold);
  if (signer) {
    check("recovery_authorization", signer.weight < authorizationThreshold ? "FAIL" :
      signer.weight !== weight ? "WARN" : "PASS",
    `Recovery weight ${signer.weight}, required ${authorizationThreshold}, expected ${weight}`);
  }
  check("owner_authorization", master.weight < authorizationThreshold ? "FAIL" : "PASS",
    "Owner master must cover source and cancellation thresholds");
  check("owner_signer_policy", signers.some(({ key }) => key !== owner && key !== preAuth) ? "FAIL" : "PASS",
    "Supported recovery requires the master and this kit's PreAuthTx only");
  check("threshold_drift", thresholds.low_threshold === expected.low &&
    thresholds.med_threshold === expected.med && thresholds.high_threshold === expected.high ? "PASS" : "WARN",
  "Compare live thresholds with the kit's arming assumptions");

  // Core removes the one-time signer before SetOptions adds the heir. Replacing a sponsored
  // signer with an unsponsored one raises the owner's reserve by one base reserve.
  check("owner_reserve", reserve.sufficient ? "PASS" : "FAIL",
    `Available ${reserve.available_balance_stroops} stroops after selling liabilities, required ${reserve.required_balance_stroops}`);
  check("inactivity_timer", "PASS", `${remaining} seconds remain at the observed ledger`);

  if (checks.some(({ status }) => status === "FAIL")) {
    return finish("RECOVERY_BLOCKED", "Review the failed checks and confirm ledger history before changing the account.");
  }
  return finish(checks.some(({ status }) => status === "WARN") ? "WARNING" : "HEALTHY",
    remaining > 0 ? "Wait for the inactivity period to elapse and recheck before recovery." :
      "Review any warnings and recheck the live state before submitting.");
}

function safeHorizonLabel(value: string): string {
  try { return horizonEndpoint(value, "").origin; } catch { return "invalid Horizon endpoint"; }
}

function safeRpcLabel(value: string): string {
  try { return rpcEndpoint(value).origin; } catch { return "invalid Stellar RPC endpoint"; }
}
