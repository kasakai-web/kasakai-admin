"use client";

import React, { useEffect, useState, useCallback } from "react";
import { getAdminToken } from "@/lib/admin-session";
import { usePagination } from "../shared/usePagination";
import { Pagination } from "../shared/Pagination";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:5000/api/v1";

// ── Types ─────────────────────────────────────────────────────────────────────

type PassType =
  | "none"
  | "weekday"
  | "weekend"
  | "day"
  | "night"
  | "weekday_day"
  | "weekday_night"
  | "weekend_day"
  | "weekend_night"
  | "full_month"
  | "half_month_1"
  | "half_month_2";

type PlayerPassRow = {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  location?: string | null;
  gamesPlayed: number;
  rating: number;
  totalSpentPaise: number;
  passType: PassType;
  passStart: string | null;
  passExpiry: string | null;
  passMonthYear?: string | null;
};


type HistoryEntry = {
  type: string;
  label: string;
  startDate: string | null;
  expiryDate: string | null;
  passMonthYear: string | null;
  assignedBy: { name: string; email: string } | null;
  assignedAt: string | null;
  replacedAt?: string | null;
};

type HistoryModal = {
  playerId: string;
  playerName: string;
  loading: boolean;
  current: HistoryEntry | null;
  history: HistoryEntry[];
  error: string | null;
} | null;

const PASS_OPTIONS: { value: PassType; label: string }[] = [
  { value: "none",          label: "None" },
  { value: "weekday",       label: "Weekday" },
  { value: "weekend",       label: "Weekend" },
  { value: "day",           label: "Day" },
  { value: "night",         label: "Night" },
  { value: "weekday_day",   label: "Weekday + Day" },
  { value: "weekday_night", label: "Weekday + Night" },
  { value: "weekend_day",   label: "Weekend + Day" },
  { value: "weekend_night", label: "Weekend + Night" },
  { value: "full_month",    label: "Full Month" },
  { value: "half_month_1",  label: "Half Month (1–15)" },
  { value: "half_month_2",  label: "Half Month (16–31)" },
];

const PASS_TEXT: Record<PassType, string> = {
  none:          "#666",
  weekday:       "#60a5fa",
  weekend:       "#fb923c",
  day:           "#fbbf24",
  night:         "#a78bfa",
  weekday_day:   "#60a5fa",
  weekday_night: "#a78bfa",
  weekend_day:   "#fbbf24",
  weekend_night: "#fb923c",
  full_month:    "#34d399",
  half_month_1:  "#34d399",
  half_month_2:  "#34d399",
};

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

// ── Component ─────────────────────────────────────────────────────────────────

type PlayerListSummary = { total: number; activePasses: number; noPass: number };

export function PassPage() {
  const [players, setPlayers]   = useState<PlayerPassRow[]>([]);
  const [total, setTotal]       = useState(0);
  const [summary, setSummary]   = useState<PlayerListSummary>({ total: 0, activePasses: 0, noPass: 0 });
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const [search, setSearch]     = useState("");
  const [filterPass, setFilterPass] = useState<PassType | "all">("all");

  // ── Pagination — page + cards-per-page live in the URL (?page=2&limit=50) ──
  const { page, limit, setPage, setLimit, resetPage } = usePagination();

  // Debounced search — avoids one request per keystroke
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  // History modal
  const [historyModal, setHistoryModal] = useState<HistoryModal>(null);

  // Searching and the pass filter run on the server, so the page holds only the
  // cards on screen instead of every player on the platform.
  const query = (() => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    if (filterPass !== "all")   params.set("passType", filterPass);
    return params.toString();
  })();

  const fetchPlayers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = getAdminToken();
      const res = await fetch(`${API_BASE}/admin/players?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Failed to load players");
      setPlayers(data.data);
      setTotal(data.total ?? data.data.length);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load players");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { fetchPlayers(); }, [fetchPlayers]);

  /* The three cards are their own request with no query of their own, so they
     are counted once on mount instead of on every page change. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/admin/players/summary`, {
          headers: { Authorization: `Bearer ${getAdminToken()}` },
        });
        const data = await res.json();
        if (!cancelled && data.success) setSummary(data.data);
      } catch { /* the cards just stay at 0; the table is unaffected */ }
    })();
    return () => { cancelled = true; };
  }, []);

  // ── API calls ──────────────────────────────────────────────────────────────

  const openHistory = async (playerId: string, playerName: string) => {
    setHistoryModal({ playerId, playerName, loading: true, current: null, history: [], error: null });
    try {
      const token = getAdminToken();
      const res = await fetch(`${API_BASE}/admin/players/${playerId}/pass-history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Failed to load history");
      setHistoryModal({ playerId, playerName, loading: false, current: data.data.current, history: data.data.history, error: null });
    } catch (err: unknown) {
      setHistoryModal((prev) => prev ? { ...prev, loading: false, error: err instanceof Error ? err.message : "Failed" } : null);
    }
  };

  // The server returns the already-searched, already-filtered page.
  const filtered = players;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div style={{ padding: "0 0 40px", width: "100%", maxWidth: "100%", minWidth: 0 }}>

      {/* ── History Modal ───────────────────────────────────────────────── */}
      {historyModal && (
        <div
          onClick={() => setHistoryModal(null)}
          style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: "#111", border: "1px solid #222", borderRadius: 14, padding: "28px 32px", width: 480, maxWidth: "92vw", maxHeight: "80vh", display: "flex", flexDirection: "column", boxShadow: "0 24px 64px rgba(0,0,0,0.7)" }}
          >
            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 800, color: "#fff" }}>Pass History</div>
                <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{historyModal.playerName}</div>
              </div>
              <button
                onClick={() => setHistoryModal(null)}
                style={{ background: "none", border: "none", color: "#555", fontSize: 20, cursor: "pointer", lineHeight: 1, padding: "0 4px" }}
              >×</button>
            </div>

            {historyModal.loading ? (
              <div style={{ textAlign: "center", padding: 40, color: "#555" }}>Loading…</div>
            ) : historyModal.error ? (
              <div style={{ textAlign: "center", padding: 20, color: "#f87171" }}>{historyModal.error}</div>
            ) : (
              <div style={{ overflowY: "auto", flex: 1 }}>
                {/* Current pass */}
                <div style={{ fontSize: 10, fontWeight: 800, color: "#444", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>
                  Current Pass
                </div>
                {historyModal.current ? (
                  <div style={{ padding: "12px 16px", background: "rgba(74,222,128,0.06)", border: "1px solid rgba(74,222,128,0.2)", borderRadius: 10, marginBottom: 24 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#4ade80" }}>{historyModal.current.label}</div>
                        {historyModal.current.passMonthYear && (
                          <div style={{ fontSize: 11, color: "#555", marginTop: 3 }}>Month: {historyModal.current.passMonthYear}</div>
                        )}
                        {historyModal.current.startDate && (
                          <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>Valid from: {fmtDate(historyModal.current.startDate)}</div>
                        )}
                        <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>
                          Expires: {historyModal.current.expiryDate ? fmtDate(historyModal.current.expiryDate) : "No expiry"}
                        </div>
                      </div>
                      <span style={{ fontSize: 10, fontWeight: 800, color: "#4ade80", background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.2)", borderRadius: 20, padding: "3px 10px" }}>
                        Approved
                      </span>
                    </div>
                    <div style={{ fontSize: 10, color: "#444", marginTop: 8 }}>
                      Assigned {fmtDate(historyModal.current.assignedAt)}
                      {historyModal.current.assignedBy && ` by ${historyModal.current.assignedBy.name}`}
                    </div>
                  </div>
                ) : (
                  <div style={{ padding: "12px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid #1a1a1a", borderRadius: 10, marginBottom: 24, color: "#555", fontSize: 13 }}>
                    No active pass
                  </div>
                )}

                {/* History list */}
                <div style={{ fontSize: 10, fontWeight: 800, color: "#444", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>
                  Previous Passes ({historyModal.history.length})
                </div>

                {historyModal.history.length === 0 ? (
                  <div style={{ padding: "12px 16px", color: "#444", fontSize: 12, background: "rgba(255,255,255,0.02)", border: "1px solid #1a1a1a", borderRadius: 10 }}>
                    No pass history yet.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {historyModal.history.map((h, i) => (
                      <div key={i} style={{ padding: "12px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid #1a1a1a", borderRadius: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 700, color: "#aaa" }}>{h.label}</div>
                            {h.passMonthYear && (
                              <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>Month: {h.passMonthYear}</div>
                            )}
                            {h.startDate && (
                              <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>Valid from: {fmtDate(h.startDate)}</div>
                            )}
                            <div style={{ fontSize: 11, color: "#555", marginTop: 2 }}>
                              Expired: {h.expiryDate ? fmtDate(h.expiryDate) : "No expiry"}
                            </div>
                          </div>
                          <span style={{ fontSize: 10, fontWeight: 700, color: "#555", background: "rgba(255,255,255,0.04)", border: "1px solid #1a1a1a", borderRadius: 20, padding: "3px 10px", whiteSpace: "nowrap" }}>
                            Expired
                          </span>
                        </div>
                        <div style={{ fontSize: 10, color: "#333", marginTop: 8, borderTop: "1px solid #1a1a1a", paddingTop: 8, display: "flex", gap: 16 }}>
                          <span>Assigned {fmtDate(h.assignedAt)}{h.assignedBy ? ` by ${h.assignedBy.name}` : ""}</span>
                          {h.replacedAt && <span>Replaced {fmtDate(h.replacedAt)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#888", marginBottom: 6 }}>
          Football / Passes
        </div>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: "#fff", letterSpacing: "-0.02em" }}>
          Pass Management
        </h1>
        <p style={{ margin: "6px 0 0", fontSize: 13, color: "#666" }}>
          Read-only. v1 passes are no longer granted: grant from the Catalogue instead. Every v1 pass a
          player holds has a matching pass under Issued passes, and that is the one bookings use.
        </p>
      </div>

      {/* Summary strip */}
      <div style={{ display: "flex", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
        {/* Counted platform-wide by the API, so they hold still while paging. */}
        {[
          { label: "Total Players",  value: summary.total },
          { label: "Active Passes",  value: summary.activePasses, accent: "#c8ff3e" },
          { label: "No Pass",        value: summary.noPass },
        ].map(({ label, value, accent }) => (
          <div key={label} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid #1a1a1a", borderRadius: 10, padding: "14px 20px", minWidth: 120 }}>
            <div style={{ fontSize: 11, color: "#555", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>{label}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: accent || "#e0e0e0" }}>{value}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
        <input
          type="text"
          placeholder="Search by name, phone or email…"
          value={search}
          onChange={(e) => { setSearch(e.target.value); resetPage(); }}
          style={{ flex: 1, minWidth: 200, background: "#0a0a0a", border: "1px solid #222", borderRadius: 8, padding: "9px 14px", color: "#fff", fontSize: 13, outline: "none" }}
        />
        <select
          value={filterPass}
          onChange={(e) => { setFilterPass(e.target.value as PassType | "all"); resetPage(); }}
          style={{ background: "#0a0a0a", border: "1px solid #222", borderRadius: 8, padding: "9px 14px", color: "#aaa", fontSize: 13, outline: "none", cursor: "pointer" }}
        >
          <option value="all">All Pass Types</option>
          {PASS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {/* Player cards — responsive grid (auto-fills columns, single column on small screens) */}
      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#555" }}>Loading players…</div>
      ) : error ? (
        <div style={{ textAlign: "center", padding: 40, color: "#f87171" }}>{error}</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: 40, color: "#555" }}>No players found.</div>
      ) : (
        <div style={{
          display: "grid",
          // min(340px, 100%) guarantees a single column never exceeds the container
          // on very narrow screens — no horizontal overflow at any width.
          gridTemplateColumns: "repeat(auto-fill, minmax(min(340px, 100%), 1fr))",
          gap: 14,
        }}>
          {filtered.map((p) => {
            const hasSavedPass = p.passType !== "none";
            const isExpired = hasSavedPass && !!p.passExpiry && new Date(p.passExpiry) < new Date();
            // A pass whose start date is still in the future is assigned but not yet active.
            const isUpcoming = hasSavedPass && !!p.passStart && new Date(p.passStart) > new Date();

            return (
              <div
                key={p.id}
                style={{
                  background: isExpired ? "rgba(251,146,60,0.03)" : "rgba(255,255,255,0.02)",
                  border: isExpired ? "1px solid rgba(251,146,60,0.15)" : "1px solid #1a1a1a",
                  borderRadius: 12, padding: "16px 18px",
                  borderLeft: isExpired
                    ? "3px solid #fb923c"
                    : hasSavedPass
                      ? `3px solid ${PASS_TEXT[p.passType]}`
                      : "3px solid #1a1a1a",
                  display: "flex", flexDirection: "column", gap: 14,
                  minWidth: 0,
                }}
              >
                {/* ── Card header: name/email + status + history ── */}
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#e0e0e0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                    {p.email && <div style={{ fontSize: 12, color: "#666", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }}>{p.email}</div>}
                    <div style={{ fontSize: 12, color: "#777", marginTop: 3 }}>{p.phone}{p.location ? ` · ${p.location}` : ""}</div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    {/* Status badge */}
                    {isExpired && (
                      <span style={{ fontSize: 10, fontWeight: 800, color: "#fb923c", background: "rgba(251,146,60,0.1)", border: "1px solid rgba(251,146,60,0.25)", borderRadius: 20, padding: "3px 10px", letterSpacing: "0.04em" }}>Expired</span>
                    )}
                    {!isExpired && isUpcoming && (
                      <span style={{ fontSize: 10, fontWeight: 800, color: "#60a5fa", background: "rgba(96,165,250,0.1)", border: "1px solid rgba(96,165,250,0.25)", borderRadius: 20, padding: "3px 10px", letterSpacing: "0.04em" }}>Upcoming</span>
                    )}
                    {hasSavedPass && !isExpired && !isUpcoming && (
                      <span style={{ fontSize: 10, fontWeight: 800, color: "#4ade80", background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.2)", borderRadius: 20, padding: "3px 10px", letterSpacing: "0.04em" }}>Approved</span>
                    )}
                    {!hasSavedPass && (
                      <span style={{ fontSize: 10, color: "#444", fontWeight: 700, background: "rgba(255,255,255,0.03)", border: "1px solid #222", borderRadius: 20, padding: "3px 10px" }}>No Pass</span>
                    )}

                    {/* History icon */}
                    <button
                      onClick={() => openHistory(p.id, p.name)}
                      title="View pass history"
                      style={{
                        background: "rgba(255,255,255,0.04)", border: "1px solid #1a1a1a",
                        borderRadius: 6, width: 28, height: 28, cursor: "pointer",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        color: "#666", fontSize: 13, fontWeight: 700, flexShrink: 0,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = "#aaa")}
                      onMouseLeave={(e) => (e.currentTarget.style.color = "#666")}
                    >
                      ≡
                    </button>
                  </div>
                </div>

                {/* ── Meta chips: games · rating · spent ── */}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {[
                    { label: "Games",  value: String(p.gamesPlayed ?? 0) },
                    { label: "Rating", value: p.rating ? p.rating.toFixed(1) : "—" },
                    { label: "Spent",  value: `₹${Math.round((p.totalSpentPaise || 0) / 100)}` },
                  ].map(({ label, value }) => (
                    <div key={label} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid #1a1a1a", borderRadius: 6, padding: "4px 10px" }}>
                      <span style={{ fontSize: 10, color: "#555", textTransform: "uppercase", letterSpacing: "0.06em" }}>{label} </span>
                      <span style={{ fontSize: 12, color: "#bbb", fontWeight: 700 }}>{value}</span>
                    </div>
                  ))}
                </div>

                {/* ── The v1 pass, read-only: v1 passes are no longer granted ── */}
                <div style={{ fontSize: 12, color: "#999", lineHeight: 1.5 }}>
                  {hasSavedPass ? (
                    <>
                      <span style={{ color: PASS_TEXT[p.passType], fontWeight: 700 }}>
                        {PASS_OPTIONS.find((o) => o.value === p.passType)?.label || p.passType}
                      </span>
                      {" · "}
                      {p.passStart ? fmtDate(p.passStart) : "from the start"} – {p.passExpiry ? fmtDate(p.passExpiry) : "no expiry"}
                    </>
                  ) : (
                    "No v1 pass."
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && !error && (
        <Pagination
          page={page}
          limit={limit}
          total={total}
          onPageChange={setPage}
          onLimitChange={setLimit}
          label="players"
        />
      )}
    </div>
  );
}
