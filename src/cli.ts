#!/usr/bin/env node
import fs from "node:fs";
import { Networks } from "@stellar/stellar-sdk";
import {
  assertMainnetGuard, assertValidEd25519PublicKey, buildArmRecoveryTransaction,
  buildCancelRecoveryTransaction, buildHeartbeatTransaction, buildRecoveryFeeBumpTransaction,
  buildUnsignedRecoveryTransaction, createHorizonAdapter, exportRecoveryKit,
  healthStatusExitCode, MAX_KIT_BYTES, parseRecoveryKit, readHorizonSnapshot,
  serializeRecoveryKit, submitRecoveryFeeBump, RecoverySubmissionError, verifyRecoveryHealth,
  verifyRecoveryKitOffline,
} from "./index.js";

const COMMANDS = new Map([
  ["init", { positional: 0, flags: ["owner", "heir", "inactivity-seconds", "inactivity-days", "seq-headroom", "out", "horizon", "network"] }],
  ["verify-offline", { positional: 1, flags: ["owner", "heir", "network"] }],
  ["verify", { positional: 1, flags: ["horizon", "network", "rpc"] }],
  ["build-feebump", { positional: 1, flags: ["fee-source", "max-fee", "horizon", "network"] }],
  ["submit-feebump", { positional: 2, flags: ["fee-source", "max-fee", "horizon", "network"] }],
  ["build-cancel", { positional: 1, flags: ["horizon", "network"] }],
  ["build-heartbeat", { positional: 0, flags: ["owner", "horizon", "network"] }],
]);
const MAINNET_ACK = "i-understand-mainnet-risks";

class UsageError extends Error {}

function printUsage() {
  console.log(`stellar-recovery · Stellar account recovery

  init --owner G... --heir G... --inactivity-seconds N [--seq-headroom N] [--out kit.json]
  verify-offline kit.json [--owner G...] [--heir G...] [--network testnet|public]
  verify kit.json [--horizon URL] [--rpc URL]
  build-feebump kit.json --fee-source G... [--max-fee STROOPS]
  submit-feebump kit.json signed.xdr --fee-source G... [--max-fee STROOPS]
  build-cancel kit.json
  build-heartbeat --owner G...

--inactivity-days N is an alternative to --inactivity-seconds.
--max-fee is the per-operation bid. A v1 FeeBump caps the total at twice that bid.
Live commands accept --network testnet|public and --horizon URL.
Mainnet construction and submission require --network public --i-understand-mainnet-risks.
Builders emit unsigned envelopes. Sign outside this CLI. Only submit-feebump broadcasts.
verify exits 0 HEALTHY, 1 RECOVERY_BLOCKED, 2 WARNING, 3 UNKNOWN. Usage errors exit 64.
A submission with an unknown outcome exits 3 and prints the hash for reconciliation.`);
}

function parseArgs(command: string, argv: string[]) {
  const spec = COMMANDS.get(command);
  if (!spec) throw new UsageError("Unknown command. Run stellar-recovery --help.");
  const flags = new Map<string, string>();
  const positionals: string[] = [];
  const mutates = command === "init" || command.startsWith("build-") || command === "submit-feebump";
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("-")) {
      positionals.push(token);
      continue;
    }
    if (!token.startsWith("--")) throw new UsageError("Unsupported short option");
    const key = token.slice(2);
    if (flags.has(key)) throw new UsageError("Duplicate option");
    if (mutates && key === MAINNET_ACK) {
      flags.set(key, "true");
      continue;
    }
    if (!spec.flags.includes(key)) throw new UsageError("Unknown option");
    const value = argv[++i];
    if (!value || value.startsWith("-")) throw new UsageError(`Missing value for --${key}`);
    flags.set(key, value);
  }
  if (positionals.length !== spec.positional) throw new UsageError("Wrong number of file arguments");
  const selected = flags.get("network");
  if (selected && !["testnet", "public", "mainnet"].includes(selected)) {
    throw new UsageError("Network must be testnet or public");
  }
  const network = selected === undefined ? undefined : selected === "testnet" ? Networks.TESTNET : Networks.PUBLIC;
  return { flags, positionals, network, mutates };
}

function smallFile(path: string, limit: number): string {
  let fd: number | undefined;
  try {
    fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    if (!fs.fstatSync(fd).isFile()) throw new Error("Expected a regular file");
    const bytes = Buffer.alloc(limit + 1);
    const read = fs.readSync(fd, bytes, 0, bytes.length, 0);
    if (read > limit) throw new Error("Input file too large");
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, read));
  } catch {
    throw new Error("Input must be a readable, bounded UTF-8 file");
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function integer(value: string, label: string): bigint {
  if (!/^[1-9][0-9]{0,18}$/.test(value)) throw new UsageError(`${label} requires a positive decimal integer`);
  return BigInt(value);
}

function requiredKey(value: string | undefined, label: string): string {
  if (!value) throw new UsageError(`Missing --${label}`);
  try {
    assertValidEd25519PublicKey(value, label);
  } catch {
    throw new UsageError(`Invalid public key for --${label}`);
  }
  return value;
}

function print(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || ((command === "--help" || command === "-h") && args.length === 0)) {
    printUsage();
    return;
  }
  const { flags, positionals, network, mutates } = parseArgs(command, args);
  const kit = positionals.length ? parseRecoveryKit(smallFile(positionals[0], MAX_KIT_BYTES)) : undefined;
  if (command === "verify-offline" && kit) {
    const result = verifyRecoveryKitOffline(kit, {
      expectedNetworkPassphrase: network,
      expectedOwner: flags.has("owner") ? requiredKey(flags.get("owner"), "owner") : undefined,
      expectedDestination: flags.has("heir") ? requiredKey(flags.get("heir"), "heir") : undefined,
    });
    print(result);
    process.exitCode = result.ok ? 0 : 1;
    return;
  }
  if (kit && network && kit.network_passphrase !== network) throw new Error("Selected network differs from kit");

  const passphrase = kit?.network_passphrase ?? network ?? Networks.TESTNET;
  const defaultHorizon = passphrase === Networks.PUBLIC ? "https://horizon.stellar.org" :
    passphrase === Networks.TESTNET ? "https://horizon-testnet.stellar.org" : undefined;
  const horizon = flags.get("horizon") ?? defaultHorizon;
  if (!horizon) throw new UsageError("Custom network kits require --horizon");
  if (mutates) assertMainnetGuard(passphrase, network === Networks.PUBLIC && flags.has(MAINNET_ACK));

  if (command === "verify" && kit) {
    const rpcUrl = flags.get("rpc");
    const report = await verifyRecoveryHealth(kit, horizon, undefined, rpcUrl ? { rpcUrl } : undefined);
    print(report);
    process.exitCode = healthStatusExitCode(report.overall_status);
    return;
  }
  if ((command === "build-feebump" || command === "submit-feebump") && kit) {
    const feeSource = requiredKey(flags.get("fee-source"), "fee-source");
    const baseFee = flags.get("max-fee") ?? "2000";
    integer(baseFee, "--max-fee");
    const plan = { kit, feeSourcePublicKey: feeSource, maxBaseFeeStroops: baseFee, horizonUrl: horizon };
    if (command === "submit-feebump") {
      print(await submitRecoveryFeeBump({ ...plan, signedEnvelopeXdr: smallFile(positionals[1], 4096).trim() }));
    } else {
      const outer = await buildRecoveryFeeBumpTransaction(plan);
      print({ fee_source: feeSource, fee_bid_total_stroops: outer.fee,
        pre_auth_tx_strkey: kit.pre_auth_tx_strkey, unsigned_feebump_tx_xdr: outer.toXDR() });
    }
    return;
  }

  const owner = kit?.owner_public_key ?? requiredKey(flags.get("owner"), "owner");
  const heir = command === "init" ? requiredKey(flags.get("heir"), "heir") : undefined;
  if (command === "init" && owner === heir) {
    throw new UsageError("--heir must be distinct from --owner");
  }
  const seconds = flags.get("inactivity-seconds");
  const days = flags.get("inactivity-days");
  if (command === "init" && Boolean(seconds) === Boolean(days)) {
    throw new UsageError("Choose exactly one inactivity option");
  }
  const age = seconds ? integer(seconds, "--inactivity-seconds") :
    days ? 86_400n * integer(days, "--inactivity-days") : undefined;
  if (age !== undefined && age > BigInt(Number.MAX_SAFE_INTEGER)) throw new UsageError("Inactivity is too large");
  const headroom = flags.has("seq-headroom") ? integer(flags.get("seq-headroom")!, "--seq-headroom") : undefined;
  if (headroom !== undefined && headroom < 2n) {
    throw new UsageError("--seq-headroom must be at least 2");
  }
  let snapshot;
  try {
    snapshot = await readHorizonSnapshot(owner, passphrase, createHorizonAdapter(horizon), false);
  } catch {
    console.error("Required Horizon account or ledger data was unavailable or inconsistent");
    process.exitCode = 3;
    return;
  }
  if (snapshot.kind !== "account") {
    throw new Error(snapshot.kind === "wrong-network" ? "Horizon network differs from selected network" : "Owner account is absent");
  }
  const { account, available, reserveUnits, ledger } = snapshot;
  const sequence = account.sequence;
  if (command === "init" && heir && age !== undefined) {
    const thresholds = { low: account.thresholds.low_threshold, med: account.thresholds.med_threshold,
      high: account.thresholds.high_threshold };
    const weight = Math.max(1, thresholds.low, thresholds.high);
    const master = account.signers.find(({ key }) => key === owner)!;
    if (account.signers.length !== 1 || master.weight < Math.max(weight, thresholds.med)) {
      throw new Error("Arming requires a master-only account with sufficient owner weight");
    }
    if (available < (reserveUnits + 1n) * BigInt(ledger.base_reserve_in_stroops) + 1000n) {
      throw new Error("Insufficient available XLM for arming fee and signer reserve");
    }
    const recoveryTx = buildUnsignedRecoveryTransaction({ ownerPublicKey: owner, recoveryDestination: heir,
      currentSequence: sequence, sequenceHeadroom: headroom, inactivitySeconds: Number(age), networkPassphrase: passphrase });
    const newKit = exportRecoveryKit({ recoveryTx, networkPassphrase: passphrase, ownerPublicKey: owner,
      recoveryDestination: heir, expectedSignerWeight: weight, expectedThresholds: thresholds });
    const arm = buildArmRecoveryTransaction({ ownerPublicKey: owner, currentSequence: sequence,
      recoveryTxHashHex: newKit.tx_hash_sha256, networkPassphrase: passphrase, signerWeight: weight,
      ownerThresholds: thresholds });
    const output = flags.get("out") ?? "recovery-kit.json";
    try {
      fs.writeFileSync(output, serializeRecoveryKit(newKit), { flag: "wx", mode: 0o600 });
    } catch {
      throw new Error("Could not create a new kit file. Use an unused writable path.");
    }
    print({ kit_file: output, pre_auth_tx_strkey: newKit.pre_auth_tx_strkey, tx_hash_sha256: newKit.tx_hash_sha256,
      unsigned_arm_tx_xdr: arm.toXDR() });
  } else if (command === "build-cancel" && kit) {
    if (!account.signers.some(({ key }) => key === kit.pre_auth_tx_strkey)) {
      throw new Error("Matching PreAuthTx is absent. Check ledger history.");
    }
    const tx = buildCancelRecoveryTransaction({ kit, currentSequence: sequence });
    print({ owner, removed_pre_auth_tx: kit.pre_auth_tx_strkey, unsigned_cancel_tx_xdr: tx.toXDR() });
  } else if (command === "build-heartbeat") {
    const tx = buildHeartbeatTransaction({ ownerPublicKey: owner, currentSequence: sequence, networkPassphrase: passphrase });
    print({ owner, unsigned_heartbeat_tx_xdr: tx.toXDR() });
  }
}

main().catch((err: unknown) => {
  process.exitCode = err instanceof UsageError ? 64 : err instanceof RecoverySubmissionError &&
    err.outcome === "UNKNOWN" ? 3 : 1;
  console.error(err instanceof Error ? err.message : "Command failed");
});
