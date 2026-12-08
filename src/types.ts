export const SUPPORTED_KIT_VERSION = "b1-recovery-kit/v1" as const;

export type KitFormatVersion = typeof SUPPORTED_KIT_VERSION;

export type OverallHealthStatus =
  | "HEALTHY"
  | "WARNING"
  | "RECOVERY_BLOCKED"
  | "UNKNOWN";

export type DriftCategory =
  | "RECOVERY_BREAKING"
  | "SECURITY_RELEVANT_NON_BREAKING"
  | "INFO"
  | "UNKNOWN";

export interface ThresholdsSpec {
  low: number;
  med: number;
  high: number;
}

export interface RecoveryKitV1 {
  format_version: KitFormatVersion;
  network_passphrase: string;
  owner_public_key: string;
  recovery_destination: string;
  unsigned_recovery_tx_xdr: string;
  tx_hash_sha256: string;
  pre_auth_tx_strkey: string;
  target_sequence_number: string;
  min_account_sequence: string;
  min_account_sequence_age_sec: number;
  expected_signer_weight: number;
  expected_thresholds: ThresholdsSpec;
  created_at_utc: string;
  recovery_instructions: string[];
  limitations_and_warnings: string[];
}

export interface OfflineVerificationResult {
  ok: boolean;
  errors: string[];
  decoded?: {
    source: string;
    sequence: string;
    recomputed_hash_sha256: string;
    recomputed_pre_auth_strkey: string;
    min_account_sequence: string;
    min_account_sequence_age_sec: number;
    operations_count: number;
  };
}

export interface CheckResult {
  name: string;
  status: "PASS" | "WARN" | "FAIL";
  category: DriftCategory;
  detail: string;
}

export interface ObservedLedger {
  sequence: number;
  closed_at: string;
  closed_at_unix: number;
  protocol_version: number;
  base_reserve_in_stroops: number;
  base_fee_in_stroops: number;
}

export interface VerificationReport {
  overall_status: OverallHealthStatus;
  severity: "NONE" | "MEDIUM" | "HIGH" | "CRITICAL";
  checks: CheckResult[];
  reasons: string[];
  evidence: {
    horizon_url: string;
    horizon_network?: string;
    kit_network?: string;
    owner_public_key?: string;
    current_sequence?: string;
    target_sequence?: string;
    sequence_headroom?: string;
    sequence_time?: number | null;
    elapsed_inactivity_sec?: number | null;
    remaining_inactivity_sec?: number | null;
    thresholds?: {
      low_threshold: number;
      med_threshold: number;
      high_threshold: number;
    };
    signers?: Array<{ key: string; type: string; weight: number }>;
    flags?: Record<string, boolean>;
    http_status?: number;
    rpc_url?: string;
    rpc_network?: string;
    rpc_ledger?: number;
    reserve_analysis?: {
      operation: "arm" | "recover";
      base_reserve_stroops: string;
      reserve_units: number;
      extra_reserve_units_required: number;
      minimum_balance_stroops: string;
      required_balance_stroops: string;
      available_balance_stroops: string;
      shortfall_stroops: string;
      sufficient: boolean;
      sponsored_preauth_replacement: boolean;
    };
  };
  last_observed_ledger: ObservedLedger | null;
  verified_at_utc: string;
  suggested_action: string;
}

export interface BuildRecoveryPlanOptions {
  ownerPublicKey: string;
  recoveryDestination: string;
  currentSequence: string;
  sequenceHeadroom?: bigint;
  inactivitySeconds: number;
  networkPassphrase: string;
  innerFeeStroops?: string;
  signerWeight?: number;
  ownerThresholds?: ThresholdsSpec;
}
