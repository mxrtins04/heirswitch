import { Horizon } from "@stellar/stellar-sdk";
import { verifyRecoveryKitOffline } from "./kit.js";
import {
  CheckResult,
  DriftCategory,
  ObservedLedger,
  OverallHealthStatus,
  RecoveryKitV1,
  VerificationReport,
} from "./types.js";

export const LOW_SEQUENCE_HEADROOM_WARN = 100n;

export interface HorizonSnapshotAdapter {
  fetchRoot(): Promise<{ network_passphrase: string }>;
  fetchLatestLedger(): Promise<ObservedLedger>;
  fetchAccount(accountId: string): Promise<
    | {
        exists: true;
        sequence: string;
        sequence_time: string | null;
        thresholds: {
          low_threshold: number;
          med_threshold: number;
          high_threshold: number;
        };
        signers: Array<{ key: string; type: string; weight: number }>;
        flags: Record<string, boolean>;
      }
    | { exists: false; http_status: 404 }
  >;
}

export function createHorizonAdapter(
  horizonUrl: string,
  timeoutMs = 25_000
): HorizonSnapshotAdapter {
  const server = new Horizon.Server(horizonUrl);
  return {
    async fetchRoot() {
      const res = await fetch(horizonUrl, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as { network_passphrase?: string };
      if (!json.network_passphrase) {
        throw new Error("Horizon root response missing network_passphrase");
      }
      return { network_passphrase: json.network_passphrase };
    },
    async fetchLatestLedger() {
      const page = await server.ledgers().order("desc").limit(1).call();
      const l = page.records[0];
      if (!l) {
        throw new Error("Horizon returned no ledgers");
      }
      return {
        sequence: l.sequence,
        closed_at: l.closed_at,
        closed_at_unix: Math.floor(new Date(l.closed_at).getTime() / 1000),
      };
    },
    async fetchAccount(accountId: string) {
      try {
        const acc = await server.loadAccount(accountId);
        return {
          exists: true,
          sequence: acc.sequenceNumber(),
          sequence_time: acc.sequence_time ?? null,
          thresholds: acc.thresholds,
          signers: acc.signers.map((s) => ({
            key: s.key,
            type: s.type,
            weight: s.weight,
          })),
          flags: {
            auth_required: Boolean(acc.flags.auth_required),
            auth_revocable: Boolean(acc.flags.auth_revocable),
            auth_immutable: Boolean(acc.flags.auth_immutable),
            auth_clawback_enabled: Boolean(acc.flags.auth_clawback_enabled),
          },
        };
      } catch (err: unknown) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 404) {
          return { exists: false, http_status: 404 };
        }
        throw err;
      }
    },
  };
}

/**
 * Map OverallHealthStatus to deterministic CLI exit codes:
 *   0 = HEALTHY
 *   1 = RECOVERY_BLOCKED
 *   2 = WARNING
 *   3 = UNKNOWN
 */
export function healthStatusExitCode(status: OverallHealthStatus): number {
  switch (status) {
    case "HEALTHY":
      return 0;
    case "RECOVERY_BLOCKED":
      return 1;
    case "WARNING":
      return 2;
    case "UNKNOWN":
      return 3;
  }
}

/**
 * Conservative, read-only Drift & Health Verifier.
 * Never reports HEALTHY when required on-chain or kit facts cannot be established.
 */
export async function verifyRecoveryHealth(
  kit: unknown,
  horizonUrl: string,
  adapter?: HorizonSnapshotAdapter
): Promise<VerificationReport> {
  const verifiedAtUtc = new Date().toISOString();
  const checks: CheckResult[] = [];
  const reasons: string[] = [];

  const pushCheck = (
    name: string,
    status: "PASS" | "WARN" | "FAIL",
    category: DriftCategory,
    detail: string
  ) => {
    checks.push({ name, status, category, detail });
    if (status === "FAIL" || status === "WARN") {
      reasons.push(`${name}: ${detail}`);
    }
  };

  const offline = verifyRecoveryKitOffline(kit);
  if (!offline.ok) {
    pushCheck(
      "kit_offline_integrity",
      "FAIL",
      "RECOVERY_BREAKING",
      offline.errors.join("; ")
    );
    return {
      overall_status: "RECOVERY_BLOCKED",
      severity: "CRITICAL",
      checks,
      reasons,
      evidence: { horizon_url: horizonUrl },
      last_observed_ledger: null,
      verified_at_utc: verifiedAtUtc,
      suggested_action:
        "Do not use this kit. Re-export or obtain an untampered b1-recovery-kit/v1 file.",
    };
  }

  const typedKit = kit as RecoveryKitV1;
  pushCheck(
    "kit_offline_integrity",
    "PASS",
    "INFO",
    `Valid v1 kit; recomputed PreAuthTx=${offline.decoded?.recomputed_pre_auth_strkey}`
  );

  const client = adapter ?? createHorizonAdapter(horizonUrl);
  let root: { network_passphrase: string };
  let observedLedger: ObservedLedger;

  try {
    [root, observedLedger] = await Promise.all([
      client.fetchRoot(),
      client.fetchLatestLedger(),
    ]);
  } catch (err) {
    pushCheck(
      "horizon_connectivity",
      "FAIL",
      "UNKNOWN",
      `Horizon unreachable: ${err instanceof Error ? err.message : String(err)}`
    );
    return {
      overall_status: "UNKNOWN",
      severity: "HIGH",
      checks,
      reasons,
      evidence: { horizon_url: horizonUrl, owner_public_key: typedKit.owner_public_key },
      last_observed_ledger: null,
      verified_at_utc: verifiedAtUtc,
      suggested_action:
        "Retry verification against a reachable Horizon endpoint; never assume HEALTHY offline.",
    };
  }

  if (root.network_passphrase !== typedKit.network_passphrase) {
    pushCheck(
      "network_match",
      "FAIL",
      "RECOVERY_BREAKING",
      `Horizon network (${root.network_passphrase}) != kit network (${typedKit.network_passphrase})`
    );
    return {
      overall_status: "RECOVERY_BLOCKED",
      severity: "CRITICAL",
      checks,
      reasons,
      evidence: {
        horizon_url: horizonUrl,
        horizon_network: root.network_passphrase,
        kit_network: typedKit.network_passphrase,
        owner_public_key: typedKit.owner_public_key,
      },
      last_observed_ledger: observedLedger,
      verified_at_utc: verifiedAtUtc,
      suggested_action: "Query the Horizon endpoint matching the kit's network_passphrase.",
    };
  }
  pushCheck("network_match", "PASS", "INFO", `Matched ${root.network_passphrase}`);

  let accountRes;
  try {
    accountRes = await client.fetchAccount(typedKit.owner_public_key);
  } catch (err) {
    pushCheck(
      "owner_account_exists",
      "FAIL",
      "UNKNOWN",
      `Failed to load account: ${err instanceof Error ? err.message : String(err)}`
    );
    return {
      overall_status: "UNKNOWN",
      severity: "HIGH",
      checks,
      reasons,
      evidence: { horizon_url: horizonUrl, owner_public_key: typedKit.owner_public_key },
      last_observed_ledger: observedLedger,
      verified_at_utc: verifiedAtUtc,
      suggested_action: "Retry account fetch against Horizon.",
    };
  }

  if (!accountRes.exists) {
    pushCheck(
      "owner_account_exists",
      "FAIL",
      "RECOVERY_BREAKING",
      "Owner account does not exist on ledger (unfunded or merged)"
    );
    return {
      overall_status: "RECOVERY_BLOCKED",
      severity: "CRITICAL",
      checks,
      reasons,
      evidence: {
        horizon_url: horizonUrl,
        owner_public_key: typedKit.owner_public_key,
        http_status: 404,
      },
      last_observed_ledger: observedLedger,
      verified_at_utc: verifiedAtUtc,
      suggested_action: "Verify owner_public_key; account is not present on this ledger.",
    };
  }
  pushCheck(
    "owner_account_exists",
    "PASS",
    "INFO",
    `Account ${typedKit.owner_public_key} exists`
  );

  const currentSeq = BigInt(accountRes.sequence);
  const targetSeq = BigInt(typedKit.target_sequence_number);
  const minSeq = BigInt(typedKit.min_account_sequence);
  const seqHeadroom = targetSeq - currentSeq;
  const seqTime = accountRes.sequence_time ? Number(accountRes.sequence_time) : null;
  const elapsedSec =
    seqTime !== null ? Math.max(0, observedLedger.closed_at_unix - seqTime) : null;
  const remainingSec =
    elapsedSec !== null
      ? Math.max(0, Number(typedKit.min_account_sequence_age_sec) - elapsedSec)
      : null;

  const preAuthSigner = accountRes.signers.find(
    (s) => s.type === "preauth_tx" && s.key === typedKit.pre_auth_tx_strkey
  );
  const destSigner = accountRes.signers.find(
    (s) => s.type === "ed25519_public_key" && s.key === typedKit.recovery_destination
  );
  const masterSigner = accountRes.signers.find((s) => s.key === typedKit.owner_public_key);

  let blocked = false;
  let warned = false;

  if (currentSeq >= targetSeq) {
    blocked = true;
    const likelyConsumed = !preAuthSigner && Boolean(destSigner) && (masterSigner?.weight ?? 0) === 0;
    pushCheck(
      "sequence_headroom",
      "FAIL",
      "RECOVERY_BREAKING",
      likelyConsumed
        ? `Recovery already consumed: current_seq (${currentSeq}) >= target_seq (${targetSeq}), PreAuthTx removed, destination signer active`
        : `Target sequence exhausted: current_seq (${currentSeq}) >= target_seq (${targetSeq})`
    );
  } else if (currentSeq < minSeq) {
    blocked = true;
    pushCheck(
      "sequence_headroom",
      "FAIL",
      "RECOVERY_BREAKING",
      `Current sequence (${currentSeq}) below minAccountSequence (${minSeq})`
    );
  } else if (seqHeadroom <= LOW_SEQUENCE_HEADROOM_WARN) {
    warned = true;
    pushCheck(
      "sequence_headroom",
      "WARN",
      "SECURITY_RELEVANT_NON_BREAKING",
      `Low sequence headroom: ${seqHeadroom} transactions remaining before target_seq`
    );
  } else {
    pushCheck(
      "sequence_headroom",
      "PASS",
      "INFO",
      `${seqHeadroom} transactions remaining before target_seq`
    );
  }

  if (!preAuthSigner) {
    blocked = true;
    const likelyConsumed =
      currentSeq >= targetSeq && Boolean(destSigner) && (masterSigner?.weight ?? 0) === 0;
    pushCheck(
      "preauth_signer_present",
      "FAIL",
      "RECOVERY_BREAKING",
      likelyConsumed
        ? `PreAuthTx ${typedKit.pre_auth_tx_strkey} already consumed on execution`
        : `PreAuthTx ${typedKit.pre_auth_tx_strkey} missing on-chain (never armed or cancelled by owner)`
    );
  } else {
    pushCheck(
      "preauth_signer_present",
      "PASS",
      "INFO",
      `PreAuthTx ${typedKit.pre_auth_tx_strkey} active on-chain with weight=${preAuthSigner.weight}`
    );

    const highThreshold = accountRes.thresholds.high_threshold;
    if (preAuthSigner.weight < highThreshold) {
      blocked = true;
      pushCheck(
        "signer_weight_vs_high_threshold",
        "FAIL",
        "RECOVERY_BREAKING",
        `PreAuthTx weight (${preAuthSigner.weight}) < current high_threshold (${highThreshold}); SetOptions will fail with op_bad_auth`
      );
    } else if (preAuthSigner.weight < typedKit.expected_signer_weight) {
      warned = true;
      pushCheck(
        "signer_weight_vs_high_threshold",
        "WARN",
        "SECURITY_RELEVANT_NON_BREAKING",
        `PreAuthTx weight (${preAuthSigner.weight}) satisfies high_threshold (${highThreshold}) but drifted below kit expected weight (${typedKit.expected_signer_weight})`
      );
    } else {
      pushCheck(
        "signer_weight_vs_high_threshold",
        "PASS",
        "INFO",
        `PreAuthTx weight (${preAuthSigner.weight}) >= high_threshold (${highThreshold})`
      );
    }
  }

  if (
    accountRes.thresholds.low_threshold !== typedKit.expected_thresholds.low ||
    accountRes.thresholds.med_threshold !== typedKit.expected_thresholds.med ||
    accountRes.thresholds.high_threshold !== typedKit.expected_thresholds.high
  ) {
    if (!blocked) warned = true;
    pushCheck(
      "threshold_drift",
      "WARN",
      "SECURITY_RELEVANT_NON_BREAKING",
      `Thresholds drifted from expected ${typedKit.expected_thresholds.low}/${typedKit.expected_thresholds.med}/${typedKit.expected_thresholds.high} to ${accountRes.thresholds.low_threshold}/${accountRes.thresholds.med_threshold}/${accountRes.thresholds.high_threshold}`
    );
  } else {
    pushCheck("threshold_drift", "PASS", "INFO", "Thresholds match kit assumptions");
  }

  pushCheck(
    "inactivity_timer",
    "PASS",
    "INFO",
    seqTime === null
      ? "Account sequence_time is null (no post-CAP-21 source-account tx yet)"
      : `seq_time=${seqTime}, elapsed=${elapsedSec}s, remaining=${remainingSec}s (required=${typedKit.min_account_sequence_age_sec}s)`
  );

  const overallStatus: OverallHealthStatus = blocked
    ? "RECOVERY_BLOCKED"
    : warned
    ? "WARNING"
    : "HEALTHY";
  const severity = blocked ? "CRITICAL" : warned ? "MEDIUM" : "NONE";
  const suggestedAction = blocked
    ? "Recovery is currently non-executable. Owner must re-arm a fresh Recovery Kit (or confirm recovery already completed)."
    : warned
    ? "Recovery is still executable, but account state drifted. Review warnings and consider rotating to a fresh Recovery Kit."
    : "No action required. Recovery Kit matches live account state.";

  return {
    overall_status: overallStatus,
    severity,
    checks,
    reasons,
    evidence: {
      horizon_url: horizonUrl,
      owner_public_key: typedKit.owner_public_key,
      current_sequence: currentSeq.toString(),
      target_sequence: targetSeq.toString(),
      sequence_headroom: seqHeadroom.toString(),
      sequence_time: seqTime,
      elapsed_inactivity_sec: elapsedSec,
      remaining_inactivity_sec: remainingSec,
      thresholds: accountRes.thresholds,
      signers: accountRes.signers,
      flags: accountRes.flags,
    },
    last_observed_ledger: observedLedger,
    verified_at_utc: verifiedAtUtc,
    suggested_action: suggestedAction,
  };
}
