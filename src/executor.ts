import {
  Account,
  FeeBumpTransaction,
  Operation,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { assertValidEd25519PublicKey } from "./guards.js";
import { verifyRecoveryKitOffline } from "./kit.js";
import { RecoveryKitV1 } from "./types.js";
import { HorizonSnapshotAdapter, verifyRecoveryHealth } from "./verifier.js";

/**
 * Wrap a verified unsigned Recovery Kit inner TransactionV1 in an unsigned CAP-15 FeeBumpTransaction
 * so the heir (feeSourcePublicKey) pays network fees without touching the dormant owner account's XLM.
 */
export async function buildRecoveryFeeBumpTransaction(params: {
  kit: RecoveryKitV1;
  feeSourcePublicKey: string;
  maxBaseFeeStroops: string;
  horizonUrl?: string;
  adapter?: HorizonSnapshotAdapter;
  skipLiveEligibilityCheck?: boolean;
}): Promise<FeeBumpTransaction> {
  assertValidEd25519PublicKey(params.feeSourcePublicKey, "feeSourcePublicKey");

  const offline = verifyRecoveryKitOffline(params.kit);
  if (!offline.ok) {
    throw new Error(`Refusing to build FeeBump: invalid Recovery Kit (${offline.errors.join("; ")})`);
  }

  if (!params.skipLiveEligibilityCheck && params.horizonUrl) {
    const report = await verifyRecoveryHealth(params.kit, params.horizonUrl, params.adapter);
    if (report.overall_status === "RECOVERY_BLOCKED" || report.overall_status === "UNKNOWN") {
      throw new Error(
        `Refusing to build FeeBump: live status is ${report.overall_status} (${report.reasons.join("; ")})`
      );
    }
    const remaining = report.evidence.remaining_inactivity_sec;
    if (remaining !== null && remaining !== undefined && remaining > 0) {
      throw new Error(
        `Refusing to build FeeBump: inactivity window not yet elapsed (${remaining}s remaining)`
      );
    }
  }

  const innerTx = TransactionBuilder.fromXDR(
    params.kit.unsigned_recovery_tx_xdr,
    params.kit.network_passphrase
  );
  if (innerTx instanceof FeeBumpTransaction) {
    throw new Error("Recovery Kit XDR must be TransactionV1, not FeeBumpTransaction");
  }

  return TransactionBuilder.buildFeeBumpTransaction(
    params.feeSourcePublicKey,
    params.maxBaseFeeStroops,
    innerTx,
    params.kit.network_passphrase
  );
}

/**
 * Build an unsigned SetOptions transaction removing the armed PreAuthTx signer (weight = 0).
 */
export function buildCancelRecoveryTransaction(params: {
  kit: RecoveryKitV1;
  currentSequence: string;
  feeStroops?: string;
  timeoutSeconds?: number;
}): Transaction {
  const offline = verifyRecoveryKitOffline(params.kit);
  if (!offline.ok) {
    throw new Error(`Invalid Recovery Kit: ${offline.errors.join("; ")}`);
  }

  const hashBuf = Buffer.from(params.kit.tx_hash_sha256, "hex");
  const accountView = new Account(params.kit.owner_public_key, params.currentSequence);

  return new TransactionBuilder(accountView, {
    fee: params.feeStroops ?? "1000",
    networkPassphrase: params.kit.network_passphrase,
  })
    .addOperation(
      Operation.setOptions({
        signer: { preAuthTx: hashBuf, weight: 0 },
      })
    )
    .setTimeout(params.timeoutSeconds ?? 300)
    .build();
}

/**
 * Build an unsigned BumpSequence(currentSequence + 1) heartbeat transaction for owner accounts
 * whose normal activity is fee-sponsored / non-source Soroban (which does not update account.seqTime).
 */
export function buildHeartbeatTransaction(params: {
  ownerPublicKey: string;
  currentSequence: string;
  networkPassphrase: string;
  feeStroops?: string;
  timeoutSeconds?: number;
}): Transaction {
  assertValidEd25519PublicKey(params.ownerPublicKey, "ownerPublicKey");
  const nextSeq = (BigInt(params.currentSequence) + 1n).toString();
  const accountView = new Account(params.ownerPublicKey, params.currentSequence);

  return new TransactionBuilder(accountView, {
    fee: params.feeStroops ?? "1000",
    networkPassphrase: params.networkPassphrase,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: nextSeq }))
    .setTimeout(params.timeoutSeconds ?? 300)
    .build();
}
