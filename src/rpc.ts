import { Keypair, StrKey, xdr } from "@stellar/stellar-sdk";
import { parseSequence } from "./guards.js";

export const MAX_RPC_LEDGER_DRIFT = 5;

export interface RpcNormalizedSigner {
  key: string;
  weight: number;
  sponsor?: string;
}

export interface RpcAccountState {
  exists: true;
  ledger: number;
  account_id: string;
  sequence: string;
  sequence_ledger: number;
  sequence_time: string | null;
  last_modified_ledger: number;
  thresholds: {
    low_threshold: number;
    med_threshold: number;
    high_threshold: number;
  };
  master_weight: number;
  signers: RpcNormalizedSigner[];
  balance_stroops: string;
  selling_liabilities_stroops: string;
  subentry_count: number;
  num_sponsoring: number;
  num_sponsored: number;
}

export type RpcAccountObservation =
  | RpcAccountState
  | { exists: false; ledger: number };

export interface RpcNetworkInfo {
  passphrase: string;
  protocolVersion: number;
}

export interface RpcSnapshotAdapter {
  fetchNetwork(): Promise<RpcNetworkInfo>;
  fetchAccountEntry(accountId: string): Promise<RpcAccountObservation>;
}

export interface HorizonCrossCheckTarget {
  exists: boolean;
  ledger: number;
  networkPassphrase: string;
  accountId: string;
  sequence?: string;
  sequenceTime?: number | null;
  lastModifiedLedger?: number;
  thresholds?: { low_threshold: number; med_threshold: number; high_threshold: number };
  signers?: Array<{ key: string; weight: number; sponsor?: string }>;
  availableStroops?: bigint;
  subentryCount?: number;
  numSponsoring?: number;
  numSponsored?: number;
}

export interface RpcCrossCheckResult {
  ok: boolean;
  discrepancies: string[];
  rpc_network?: string;
  rpc_ledger?: number;
}

export function rpcEndpoint(rpcUrl: string): URL {
  const url = new URL(rpcUrl);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Use an HTTPS Stellar RPC URL, or HTTP on loopback");
  }
  return url;
}

interface RawAccountEntryJson {
  account?: {
    account_id?: string;
    balance?: string;
    seq_num?: string;
    num_sub_entries?: number;
    thresholds?: string;
    signers?: Array<{ key?: string; weight?: number }>;
    ext?: {
      v1?: {
        liabilities?: { selling?: string };
        ext?: {
          v2?: {
            num_sponsored?: number;
            num_sponsoring?: number;
            signer_sponsoring_i_ds?: Array<string | null>;
            ext?: {
              v3?: {
                seq_ledger?: number;
                seq_time?: string;
              };
            };
          };
        };
      };
    };
  };
}

/**
 * Decode a raw base64 LedgerEntryData XDR for an AccountEntry into normalized fields.
 */
export function decodeAccountEntryXdr(
  entryXdr: string,
  lastModifiedLedger: number,
  latestLedger: number
): RpcAccountState {
  if (typeof entryXdr !== "string" || entryXdr.length === 0 || entryXdr.length > 16_384) {
    throw new Error("Invalid AccountEntry XDR length");
  }
  if (!Number.isInteger(lastModifiedLedger) || lastModifiedLedger <= 0 ||
      !Number.isInteger(latestLedger) || latestLedger < lastModifiedLedger) {
    throw new Error("Invalid RPC ledger metadata");
  }
  const decoded = xdr.LedgerEntryData.fromXDR(entryXdr, "base64");
  const json = JSON.parse(JSON.stringify(decoded)) as RawAccountEntryJson;
  const acct = json.account;
  if (!acct || typeof acct.account_id !== "string" || !StrKey.isValidEd25519PublicKey(acct.account_id)) {
    throw new Error("RPC XDR does not contain a valid AccountEntry");
  }
  if (typeof acct.thresholds !== "string" || !/^[0-9a-f]{8}$/i.test(acct.thresholds)) {
    throw new Error("Malformed AccountEntry thresholds");
  }
  const thresholdBytes = Buffer.from(acct.thresholds, "hex");
  const masterWeight = thresholdBytes[0];
  const lowThreshold = thresholdBytes[1];
  const medThreshold = thresholdBytes[2];
  const highThreshold = thresholdBytes[3];

  const sequence = parseSequence(acct.seq_num).toString();
  if (typeof acct.balance !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(acct.balance)) {
    throw new Error("Malformed AccountEntry balance");
  }
  const v1 = acct.ext && typeof acct.ext === "object" ? acct.ext.v1 : undefined;
  const selling = v1?.liabilities?.selling ?? "0";
  if (typeof selling !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(selling)) {
    throw new Error("Malformed AccountEntry selling liabilities");
  }
  const v2 = v1?.ext && typeof v1.ext === "object" ? v1.ext.v2 : undefined;
  const numSponsored = v2?.num_sponsored ?? 0;
  const numSponsoring = v2?.num_sponsoring ?? 0;
  const sponsoringIds = Array.isArray(v2?.signer_sponsoring_i_ds) ? v2.signer_sponsoring_i_ds : [];
  const v3 = v2?.ext && typeof v2.ext === "object" ? v2.ext.v3 : undefined;
  const seqLedger = v3?.seq_ledger ?? 0;
  const seqTime = v3?.seq_time !== undefined && v3.seq_time !== "0" ? String(v3.seq_time) : null;

  const extraSigners = Array.isArray(acct.signers) ? acct.signers : [];
  const signers: RpcNormalizedSigner[] = [
    { key: acct.account_id, weight: masterWeight },
  ];
  for (let i = 0; i < extraSigners.length; i++) {
    const s = extraSigners[i];
    if (typeof s.key !== "string" || !Number.isInteger(s.weight)) {
      throw new Error("Malformed AccountEntry signer");
    }
    const sponsor = sponsoringIds[i];
    signers.push({
      key: s.key,
      weight: s.weight as number,
      ...(typeof sponsor === "string" ? { sponsor } : {}),
    });
  }

  return {
    exists: true,
    ledger: latestLedger,
    account_id: acct.account_id,
    sequence,
    sequence_ledger: seqLedger,
    sequence_time: seqTime,
    last_modified_ledger: lastModifiedLedger,
    thresholds: {
      low_threshold: lowThreshold,
      med_threshold: medThreshold,
      high_threshold: highThreshold,
    },
    master_weight: masterWeight,
    signers,
    balance_stroops: acct.balance,
    selling_liabilities_stroops: selling,
    subentry_count: acct.num_sub_entries ?? 0,
    num_sponsoring: numSponsoring,
    num_sponsored: numSponsored,
  };
}

export function createRpcAdapter(rpcUrl: string, timeoutMs = 15_000): RpcSnapshotAdapter {
  const endpoint = rpcEndpoint(rpcUrl);
  let nextId = 1;

  const callRpc = async <T>(method: string, params?: Record<string, unknown>): Promise<T> => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, ...(params ? { params } : {}) });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Connection: "close" },
          body,
          signal: AbortSignal.timeout(timeoutMs),
          cache: "no-store",
          redirect: "error",
        });
        if (!attempt && (response.status >= 500 || response.status === 429)) {
          await response.body?.cancel();
          continue;
        }
        if (!response.ok) throw new Error(`Stellar RPC HTTP ${response.status}`);
        const payload = await response.json() as { result?: T; error?: { message?: string } };
        if (payload.error || payload.result === undefined) {
          throw new Error("Stellar RPC returned an error response");
        }
        return payload.result;
      } catch (err) {
        if (attempt) {
          throw err instanceof Error ? err : new Error("Network request to Stellar RPC failed");
        }
      }
    }
    throw new Error("Stellar RPC unavailable");
  };

  return {
    async fetchNetwork(): Promise<RpcNetworkInfo> {
      const result = await callRpc<{ passphrase?: string; protocolVersion?: number }>("getNetwork");
      if (typeof result.passphrase !== "string" || !result.passphrase.trim() ||
          !Number.isInteger(result.protocolVersion)) {
        throw new Error("Invalid Stellar RPC getNetwork response");
      }
      return { passphrase: result.passphrase, protocolVersion: result.protocolVersion as number };
    },

    async fetchAccountEntry(accountId: string): Promise<RpcAccountObservation> {
      if (!StrKey.isValidEd25519PublicKey(accountId)) {
        throw new Error("Invalid account public key");
      }
      const key = xdr.LedgerKey.account(
        new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(accountId).xdrPublicKey() })
      ).toXDR("base64");
      const result = await callRpc<{
        latestLedger?: number;
        entries?: Array<{ xdr?: string; lastModifiedLedgerSeq?: number }>;
      }>("getLedgerEntries", { keys: [key] });
      if (!Number.isInteger(result.latestLedger) || (result.latestLedger as number) <= 0) {
        throw new Error("Invalid Stellar RPC latestLedger");
      }
      const latestLedger = result.latestLedger as number;
      if (!Array.isArray(result.entries) || result.entries.length === 0) {
        return { exists: false, ledger: latestLedger };
      }
      const entry = result.entries[0];
      return decodeAccountEntryXdr(entry.xdr ?? "", entry.lastModifiedLedgerSeq ?? 0, latestLedger);
    },
  };
}

function canonicalSigners(signers: Array<{ key: string; weight: number; sponsor?: string }>): string {
  return JSON.stringify(
    signers
      .map(({ key, weight, sponsor }) => ({ key, weight, sponsor: sponsor ?? null }))
      .sort((a, b) => a.key.localeCompare(b.key))
  );
}

/**
 * Cross-verify a Horizon account snapshot against an independent Stellar RPC AccountEntry read.
 * Any network mismatch, ledger drift beyond tolerance, or field discrepancy fails closed.
 */
export async function crossCheckHorizonWithRpc(
  horizon: HorizonCrossCheckTarget,
  rpcAdapter: RpcSnapshotAdapter,
  maxLedgerDrift = MAX_RPC_LEDGER_DRIFT
): Promise<RpcCrossCheckResult> {
  const discrepancies: string[] = [];
  const net = await rpcAdapter.fetchNetwork();
  if (net.passphrase !== horizon.networkPassphrase) {
    return {
      ok: false,
      discrepancies: ["RPC network passphrase differs from Horizon/kit network"],
      rpc_network: net.passphrase,
    };
  }
  const rpc = await rpcAdapter.fetchAccountEntry(horizon.accountId);
  if (Math.abs(rpc.ledger - horizon.ledger) > maxLedgerDrift) {
    discrepancies.push(`RPC ledger (${rpc.ledger}) drifted more than ${maxLedgerDrift} ledgers from Horizon (${horizon.ledger})`);
  }
  if (rpc.exists !== horizon.exists) {
    discrepancies.push(`Account existence disagreement (Horizon=${horizon.exists}, RPC=${rpc.exists})`);
    return { ok: false, discrepancies, rpc_network: net.passphrase, rpc_ledger: rpc.ledger };
  }
  if (!rpc.exists) {
    return { ok: discrepancies.length === 0, discrepancies, rpc_network: net.passphrase, rpc_ledger: rpc.ledger };
  }

  if (horizon.lastModifiedLedger !== undefined && rpc.last_modified_ledger !== horizon.lastModifiedLedger) {
    discrepancies.push(
      `Account last_modified_ledger differs (Horizon=${horizon.lastModifiedLedger}, RPC=${rpc.last_modified_ledger})`
    );
  }
  if (horizon.sequence !== undefined && rpc.sequence !== horizon.sequence) {
    discrepancies.push(`Account sequence differs (Horizon=${horizon.sequence}, RPC=${rpc.sequence})`);
  }
  if (horizon.sequenceTime !== undefined && horizon.sequenceTime !== null) {
    const rpcSeqTime = rpc.sequence_time !== null ? Number(rpc.sequence_time) : null;
    if (rpcSeqTime !== horizon.sequenceTime) {
      discrepancies.push(`Account sequence_time differs (Horizon=${horizon.sequenceTime}, RPC=${rpcSeqTime})`);
    }
  }
  if (horizon.thresholds && (
    rpc.thresholds.low_threshold !== horizon.thresholds.low_threshold ||
    rpc.thresholds.med_threshold !== horizon.thresholds.med_threshold ||
    rpc.thresholds.high_threshold !== horizon.thresholds.high_threshold
  )) {
    discrepancies.push("Account thresholds differ between Horizon and Stellar RPC");
  }
  if (horizon.signers && canonicalSigners(rpc.signers) !== canonicalSigners(horizon.signers)) {
    discrepancies.push("Account signer set, weights, or sponsors differ between Horizon and Stellar RPC");
  }
  if (horizon.availableStroops !== undefined) {
    const rpcAvailable = BigInt(rpc.balance_stroops) - BigInt(rpc.selling_liabilities_stroops);
    if (rpcAvailable !== horizon.availableStroops) {
      discrepancies.push(`Available native balance differs (Horizon=${horizon.availableStroops}, RPC=${rpcAvailable})`);
    }
  }
  if ((horizon.subentryCount !== undefined && rpc.subentry_count !== horizon.subentryCount) ||
      (horizon.numSponsoring !== undefined && rpc.num_sponsoring !== horizon.numSponsoring) ||
      (horizon.numSponsored !== undefined && rpc.num_sponsored !== horizon.numSponsored)) {
    discrepancies.push("Account subentry or sponsorship counts differ between Horizon and Stellar RPC");
  }

  return {
    ok: discrepancies.length === 0,
    discrepancies,
    rpc_network: net.passphrase,
    rpc_ledger: rpc.ledger,
  };
}
