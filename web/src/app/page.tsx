"use client";

import React, { useState } from "react";
import { computeHeirPayout, HeirVaultView, secondsUntilUnlock } from "../lib/heirswitch";
import {
  buildClaimHeirShareCall,
  buildDepositCall,
  buildGuardianExtendCall,
  buildHeartbeatCall,
  fetchVaultStateRpc,
  submitSwitchCall,
  SwitchCallSpec,
  TESTNET_CONFIG,
} from "../lib/soroban";
import { signTransactionWithFreighter } from "../lib/wallet";
import { VaultStatusBanner } from "../components/VaultStatusBanner";

interface ReceiptItem {
  id: string;
  method: string;
  summary: string;
  spec: SwitchCallSpec;
  at: string;
  txHash?: string;
  explorerUrl?: string;
  broadcastError?: string;
}

const INITIAL_VAULT: HeirVaultView = {
  owner: "GOWNER...CUSTODY",
  token: "CUSDC...SAC",
  guardian: "GGUARDIAN...TRUSTED",
  inactivitySeconds: 90 * 86400,
  lastHeartbeatUnix: Math.floor(Date.now() / 1000) - 18 * 86400,
  lockedPrincipalStroops: 25_000_0000000n,
  totalClaimedStroops: 0n,
  heirs: [
    { heir: "GSPOUSE...HEIR1", shareBps: 6000 },
    { heir: "GCHILD...HEIR2", shareBps: 4000 },
  ],
};

export default function HeirSwitchDashboard() {
  const [tab, setTab] = useState<"owner" | "guardian" | "heirs" | "receipts">("owner");
  const [vault, setVault] = useState<HeirVaultView>(INITIAL_VAULT);
  const [claimedHeirs, setClaimedHeirs] = useState<Record<string, boolean>>({});
  const [depositInput, setDepositInput] = useState("500");
  const [ttlLedgers, setTtlLedgers] = useState(410_000);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [banner, setBanner] = useState<string | null>(null);

  const contractId = TESTNET_CONFIG.contractId || "CHEIRSWITCH_TESTNET_DEMO";
  const nowUnix = Math.floor(Date.now() / 1000);
  const remainingSec = secondsUntilUnlock(vault, nowUnix);
  const remainingDays = Math.ceil(remainingSec / 86400);
  const claimable = remainingSec === 0;

  function logReceipt(summary: string, spec: SwitchCallSpec) {
    setReceipts((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        method: spec.method,
        summary,
        spec,
        at: new Date().toLocaleTimeString(),
      },
      ...prev,
    ]);
    setBanner(summary);
  }

  function handleHeartbeat() {
    const spec = buildHeartbeatCall(contractId, vault.owner);
    setVault((v) => ({ ...v, lastHeartbeatUnix: Math.floor(Date.now() / 1000) }));
    setTtlLedgers(500_000);
    logReceipt("Heartbeat recorded: inactivity countdown reset and Soroban persistent/instance TTL extended to 500,000 ledgers.", spec);
  }

  function handleDeposit(e: React.FormEvent) {
    e.preventDefault();
    const stroops = BigInt(Math.round(Number(depositInput) * 1e7));
    if (stroops <= 0n) {
      setBanner("Enter a positive USDC deposit amount.");
      return;
    }
    const spec = buildDepositCall(contractId, vault.owner, stroops);
    setVault((v) => ({
      ...v,
      lockedPrincipalStroops: v.lockedPrincipalStroops + stroops,
      lastHeartbeatUnix: Math.floor(Date.now() / 1000),
    }));
    setTtlLedgers(500_000);
    logReceipt(`Deposited $${depositInput} USDC into recovery vault and refreshed TTL.`, spec);
  }

  function handleGuardianExtend() {
    if (!vault.guardian) return;
    const spec = buildGuardianExtendCall(contractId, vault.guardian);
    setVault((v) => ({ ...v, lastHeartbeatUnix: Math.floor(Date.now() / 1000) }));
    setTtlLedgers(500_000);
    logReceipt("Guardian extended grace window and bumped Soroban storage TTL.", spec);
  }

  function handleClaim(heirAddr: string, shareBps: number) {
    if (!claimable) {
      setBanner(`Vault still active (${remainingDays} days remaining before heir claims unlock).`);
      return;
    }
    const payout = computeHeirPayout(vault.lockedPrincipalStroops, shareBps);
    const spec = buildClaimHeirShareCall(contractId, heirAddr);
    setClaimedHeirs((prev) => ({ ...prev, [heirAddr]: true }));
    setVault((v) => ({ ...v, totalClaimedStroops: v.totalClaimedStroops + payout }));
    logReceipt(`Heir ${heirAddr} claimed $${(Number(payout) / 1e7).toFixed(2)} USDC (${shareBps / 100}%).`, spec);
  }

  return (
    <main style={{ maxWidth: 900, margin: "2rem auto", fontFamily: "system-ui, sans-serif", padding: "0 1rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ margin: 0 }}>HeirSwitch</h1>
          <p style={{ margin: "0.25rem 0 0", color: "#475569" }}>
            TTL-Aware Dead-Man&apos;s Switch &amp; Multi-Heir Asset Recovery Vault on Soroban
          </p>
        </div>
        <button
          type="button"
          aria-label="Sync recovery vault state from Soroban RPC"
          onClick={async () => {
            const res = await fetchVaultStateRpc(TESTNET_CONFIG, vault.owner);
            setBanner(
              res.live
                ? `Synced live Soroban RPC ledger #${res.latestLedger}.`
                : `RPC sync status: ${res.reason ?? "offline demo mode"}`
            );
          }}
          style={{
            padding: "0.5rem 0.9rem",
            borderRadius: 8,
            border: "1px solid #cbd5e1",
            background: "#fff",
            color: "#0f172a",
            cursor: "pointer",
            fontWeight: 600,
          }}
        >
          Sync RPC
        </button>
      </header>

      <VaultStatusBanner
        lockedUsdc={(Number(vault.lockedPrincipalStroops) / 1e7).toLocaleString()}
        heirCount={vault.heirs.length}
        claimable={claimable}
      />

      {banner && (
        <div role="status" aria-live="polite" style={{ padding: "0.65rem 1rem", marginBottom: "1rem", borderRadius: 8, background: "#f1f5f9", border: "1px solid #cbd5e1" }}>
          {banner}
        </div>
      )}

      <nav role="tablist" aria-label="HeirSwitch sections" style={{ display: "flex", gap: "0.5rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
        {(["owner", "guardian", "heirs", "receipts"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            style={{
              padding: "0.5rem 1rem",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: tab === t ? "#0f172a" : "#fff",
              color: tab === t ? "#fff" : "#0f172a",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            {t === "owner"
              ? "Owner Heartbeat & TTL"
              : t === "guardian"
              ? "Guardian Panel"
              : t === "heirs"
              ? "Heir Claim Portal"
              : `Receipts (${receipts.length})`}
          </button>
        ))}
      </nav>

      {tab === "owner" && (
        <section style={{ display: "grid", gap: "1rem" }}>
          <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "1.25rem", background: "#fff" }}>
            <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Inactivity Countdown &amp; Soroban TTL Health</h2>
            <p style={{ margin: "0.25rem 0", color: "#334155" }}>
              Countdown remaining: <strong>{remainingDays} days</strong> · Persistent/Instance TTL:{" "}
              <strong>{ttlLedgers.toLocaleString()} ledgers</strong> (Healthy)
            </p>
            <button
              onClick={handleHeartbeat}
              style={{
                marginTop: "0.75rem",
                padding: "0.65rem 1.25rem",
                borderRadius: 8,
                background: "#15803d",
                color: "#fff",
                border: "none",
                cursor: "pointer",
                fontWeight: 700,
              }}
            >
              I&apos;m Alive — Record Heartbeat &amp; Bump TTL
            </button>
          </div>

          <form onSubmit={handleDeposit} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "1rem", background: "#fff" }}>
            <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Deposit Additional Protected USDC</h2>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <input
                type="number"
                value={depositInput}
                onChange={(e) => setDepositInput(e.target.value)}
                style={{ padding: "0.45rem", borderRadius: 6, border: "1px solid #cbd5e1", width: 130 }}
              />
              <button
                type="submit"
                style={{ padding: "0.45rem 1rem", borderRadius: 6, background: "#0369a1", color: "#fff", border: "none", cursor: "pointer" }}
              >
                Deposit &amp; Refresh TTL
              </button>
            </div>
          </form>
        </section>
      )}

      {tab === "guardian" && (
        <section style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "1.25rem", background: "#fff" }}>
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Trusted Guardian Override</h2>
          <p style={{ color: "#475569" }}>
            Configured Guardian: <strong>{vault.guardian ?? "None"}</strong>. The guardian can extend the inactivity
            timer and bump Soroban storage TTL if the owner is traveling or temporarily unable to sign, without ever
            touching vault funds.
          </p>
          <button
            onClick={handleGuardianExtend}
            style={{ padding: "0.55rem 1.1rem", borderRadius: 8, background: "#0f172a", color: "#fff", border: "none", cursor: "pointer" }}
          >
            Guardian Extend Grace Window
          </button>
        </section>
      )}

      {tab === "heirs" && (
        <section style={{ display: "grid", gap: "0.75rem" }}>
          {vault.heirs.map((h) => {
            const payout = computeHeirPayout(vault.lockedPrincipalStroops, h.shareBps);
            const alreadyClaimed = Boolean(claimedHeirs[h.heir]);
            return (
              <div
                key={h.heir}
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: 10,
                  padding: "1rem",
                  background: "#fff",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <strong>{h.heir}</strong>
                  <div style={{ fontSize: "0.85rem", color: "#475569", marginTop: 4 }}>
                    Split: {(h.shareBps / 100).toFixed(2)}% ({h.shareBps} bps) · Projected Payout:{" "}
                    <strong>${(Number(payout) / 1e7).toLocaleString()} USDC</strong>
                  </div>
                </div>
                <button
                  disabled={alreadyClaimed}
                  onClick={() => handleClaim(h.heir, h.shareBps)}
                  style={{
                    padding: "0.45rem 0.9rem",
                    borderRadius: 6,
                    background: alreadyClaimed ? "#94a3b8" : claimable ? "#15803d" : "#0f172a",
                    color: "#fff",
                    border: "none",
                    cursor: alreadyClaimed ? "default" : "pointer",
                  }}
                >
                  {alreadyClaimed ? "Claimed" : claimable ? "Claim Heir Share" : `Locked (${remainingDays}d)`}
                </button>
              </div>
            );
          })}
        </section>
      )}

      {tab === "receipts" && (
        <section style={{ display: "grid", gap: "0.75rem" }}>
          {receipts.length === 0 ? (
            <p style={{ color: "#64748b" }}>No Soroban recovery vault invocations queued yet.</p>
          ) : (
            receipts.map((r) => (
              <div key={r.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "0.85rem 1rem", background: "#fff" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{r.method}</strong>
                  <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                    <small style={{ color: "#64748b" }}>{r.at}</small>
                    <button
                      onClick={async () => {
                        try {
                          const res = await submitSwitchCall(TESTNET_CONFIG, r.spec, signTransactionWithFreighter);
                          setReceipts((prev) =>
                            prev.map((item) =>
                              item.id === r.id
                                ? { ...item, txHash: res.txHash, explorerUrl: res.explorerUrl, broadcastError: res.error }
                                : item
                            )
                          );
                        } catch (err) {
                          setReceipts((prev) =>
                            prev.map((item) =>
                              item.id === r.id
                                ? { ...item, broadcastError: err instanceof Error ? err.message : "Broadcast failed" }
                                : item
                            )
                          );
                        }
                      }}
                      style={{ padding: "0.25rem 0.65rem", borderRadius: 6, border: "1px solid #cbd5e1", background: "#f8fafc", cursor: "pointer", fontSize: "0.8rem" }}
                    >
                      Broadcast via Freighter
                    </button>
                  </div>
                </div>
                <p style={{ margin: "0.3rem 0", fontSize: "0.9rem" }}>{r.summary}</p>
                {r.explorerUrl && (
                  <p style={{ margin: "0.25rem 0", fontSize: "0.82rem" }}>
                    Submitted:{" "}
                    <a href={r.explorerUrl} target="_blank" rel="noreferrer" style={{ color: "#0369a1" }}>
                      {r.txHash}
                    </a>
                  </p>
                )}
                {r.broadcastError && (
                  <p style={{ margin: "0.25rem 0", fontSize: "0.82rem", color: "#b91c1c" }}>{r.broadcastError}</p>
                )}
                <pre style={{ margin: 0, fontSize: "0.78rem", background: "#f8fafc", padding: "0.5rem", borderRadius: 6, overflowX: "auto" }}>
                  {JSON.stringify(r.spec, null, 2)}
                </pre>
              </div>
            ))
          )}
        </section>
      )}
    </main>
  );
}
