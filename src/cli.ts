#!/usr/bin/env node
import fs from "node:fs";
import { Horizon, Networks } from "@stellar/stellar-sdk";
import {
  assertMainnetGuard,
  buildArmRecoveryTransaction,
  buildCancelRecoveryTransaction,
  buildHeartbeatTransaction,
  buildRecoveryFeeBumpTransaction,
  buildUnsignedRecoveryTransaction,
  DEFAULT_SEQUENCE_HEADROOM,
  exportRecoveryKit,
  healthStatusExitCode,
  RecoveryKitV1,
  verifyRecoveryHealth,
  verifyRecoveryKitOffline,
} from "./index.js";

const DEFAULT_TESTNET_HORIZON = "https://horizon-testnet.stellar.org";
const DEFAULT_PUBLIC_HORIZON = "https://horizon.stellar.org";

function parseFlags(argv: string[]): { flags: Record<string, string | boolean>; positionals: string[] } {
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

function resolveNetwork(flags: Record<string, string | boolean>): {
  passphrase: string;
  horizonUrl: string;
} {
  const net = String(flags.network ?? "testnet").toLowerCase();
  const isPublic = net === "public" || net === "mainnet";
  const passphrase = isPublic ? Networks.PUBLIC : Networks.TESTNET;
  const horizonUrl =
    typeof flags.horizon === "string"
      ? flags.horizon
      : isPublic
      ? DEFAULT_PUBLIC_HORIZON
      : DEFAULT_TESTNET_HORIZON;
  return { passphrase, horizonUrl };
}

function printUsage(): void {
  console.log(`stellar-recovery (v0.1.0) — Non-custodial CAP-21 Stellar Account Recovery CLI

Commands:
  init --owner <G> --heir <G> --inactivity-seconds <N> [--seq-headroom <K>] [--out kit.json] [--network testnet|public]
  verify-offline <kit.json>
  verify <kit.json> [--horizon <url>]
  build-feebump <kit.json> --fee-source <G> [--max-fee <stroops>] [--horizon <url>] [--force]
  build-cancel <kit.json> [--horizon <url>]
  build-heartbeat --owner <G> [--network testnet|public] [--horizon <url>]

Safety:
  - Never accepts or stores private keys; all mutating commands emit unsigned XDR.
  - Mainnet transactions require --network public --i-understand-mainnet-risks.
  - verify exit codes: 0=HEALTHY, 1=RECOVERY_BLOCKED, 2=WARNING, 3=UNKNOWN.`);
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "--help" || command === "-h") {
    printUsage();
    process.exit(0);
  }

  const { flags, positionals } = parseFlags(rest);
  const allowMainnet = Boolean(flags["i-understand-mainnet-risks"]);

  if (command === "init") {
    const owner = String(flags.owner ?? "");
    const heir = String(flags.heir ?? "");
    const inactivitySec =
      flags["inactivity-seconds"] !== undefined
        ? Number(flags["inactivity-seconds"])
        : flags["inactivity-days"] !== undefined
        ? Number(flags["inactivity-days"]) * 86_400
        : 0;
    const outPath = typeof flags.out === "string" ? flags.out : "recovery-kit.json";
    const headroom = flags["seq-headroom"]
      ? BigInt(String(flags["seq-headroom"]))
      : DEFAULT_SEQUENCE_HEADROOM;
    const { passphrase, horizonUrl } = resolveNetwork(flags);
    assertMainnetGuard(passphrase, allowMainnet);

    const server = new Horizon.Server(horizonUrl);
    const acc = await server.loadAccount(owner);
    const currentSeq = acc.sequenceNumber();

    const recoveryTx = buildUnsignedRecoveryTransaction({
      ownerPublicKey: owner,
      recoveryDestination: heir,
      currentSequence: currentSeq,
      sequenceHeadroom: headroom,
      inactivitySeconds: inactivitySec,
      networkPassphrase: passphrase,
    });
    const kit = exportRecoveryKit({
      recoveryTx,
      networkPassphrase: passphrase,
      ownerPublicKey: owner,
      recoveryDestination: heir,
    });
    const armTx = buildArmRecoveryTransaction({
      ownerPublicKey: owner,
      currentSequence: currentSeq,
      recoveryTxHashHex: kit.tx_hash_sha256,
      networkPassphrase: passphrase,
    });

    fs.writeFileSync(outPath, JSON.stringify(kit, null, 2));
    console.log(
      JSON.stringify(
        {
          kit_file: outPath,
          pre_auth_tx_strkey: kit.pre_auth_tx_strkey,
          tx_hash_sha256: kit.tx_hash_sha256,
          unsigned_arm_tx_xdr: armTx.toXDR(),
          warning:
            "Verify pre_auth_tx_strkey matches your kit before signing unsigned_arm_tx_xdr in your wallet.",
        },
        null,
        2
      )
    );
    return;
  }

  if (command === "verify-offline") {
    const kitPath = positionals[0];
    if (!kitPath) throw new Error("Missing <kit.json> path");
    const kit = JSON.parse(fs.readFileSync(kitPath, "utf8"));
    const res = verifyRecoveryKitOffline(kit);
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  }

  if (command === "verify") {
    const kitPath = positionals[0];
    if (!kitPath) throw new Error("Missing <kit.json> path");
    const kit = JSON.parse(fs.readFileSync(kitPath, "utf8")) as RecoveryKitV1;
    const defaultHorizon =
      kit.network_passphrase === Networks.PUBLIC
        ? DEFAULT_PUBLIC_HORIZON
        : DEFAULT_TESTNET_HORIZON;
    const horizonUrl = typeof flags.horizon === "string" ? flags.horizon : defaultHorizon;
    const report = await verifyRecoveryHealth(kit, horizonUrl);
    console.log(JSON.stringify(report, null, 2));
    process.exit(healthStatusExitCode(report.overall_status));
  }

  if (command === "build-feebump") {
    const kitPath = positionals[0];
    if (!kitPath) throw new Error("Missing <kit.json> path");
    const kit = JSON.parse(fs.readFileSync(kitPath, "utf8")) as RecoveryKitV1;
    assertMainnetGuard(kit.network_passphrase, allowMainnet);
    const feeSource = String(flags["fee-source"] ?? "");
    const maxFee = String(flags["max-fee"] ?? "2000");
    const defaultHorizon =
      kit.network_passphrase === Networks.PUBLIC
        ? DEFAULT_PUBLIC_HORIZON
        : DEFAULT_TESTNET_HORIZON;
    const horizonUrl = typeof flags.horizon === "string" ? flags.horizon : defaultHorizon;
    const feeBump = await buildRecoveryFeeBumpTransaction({
      kit,
      feeSourcePublicKey: feeSource,
      maxBaseFeeStroops: maxFee,
      horizonUrl,
      skipLiveEligibilityCheck: Boolean(flags.force),
    });
    console.log(
      JSON.stringify(
        {
          fee_source: feeSource,
          pre_auth_tx_strkey: kit.pre_auth_tx_strkey,
          unsigned_feebump_tx_xdr: feeBump.toXDR(),
        },
        null,
        2
      )
    );
    return;
  }

  if (command === "build-cancel") {
    const kitPath = positionals[0];
    if (!kitPath) throw new Error("Missing <kit.json> path");
    const kit = JSON.parse(fs.readFileSync(kitPath, "utf8")) as RecoveryKitV1;
    assertMainnetGuard(kit.network_passphrase, allowMainnet);
    const defaultHorizon =
      kit.network_passphrase === Networks.PUBLIC
        ? DEFAULT_PUBLIC_HORIZON
        : DEFAULT_TESTNET_HORIZON;
    const horizonUrl = typeof flags.horizon === "string" ? flags.horizon : defaultHorizon;
    const server = new Horizon.Server(horizonUrl);
    const acc = await server.loadAccount(kit.owner_public_key);
    const cancelTx = buildCancelRecoveryTransaction({
      kit,
      currentSequence: acc.sequenceNumber(),
    });
    console.log(
      JSON.stringify(
        {
          owner: kit.owner_public_key,
          removed_pre_auth_tx: kit.pre_auth_tx_strkey,
          unsigned_cancel_tx_xdr: cancelTx.toXDR(),
        },
        null,
        2
      )
    );
    return;
  }

  if (command === "build-heartbeat") {
    const owner = String(flags.owner ?? "");
    const { passphrase, horizonUrl } = resolveNetwork(flags);
    assertMainnetGuard(passphrase, allowMainnet);
    const server = new Horizon.Server(horizonUrl);
    const acc = await server.loadAccount(owner);
    const hbTx = buildHeartbeatTransaction({
      ownerPublicKey: owner,
      currentSequence: acc.sequenceNumber(),
      networkPassphrase: passphrase,
    });
    console.log(
      JSON.stringify(
        {
          owner,
          unsigned_heartbeat_tx_xdr: hbTx.toXDR(),
        },
        null,
        2
      )
    );
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
