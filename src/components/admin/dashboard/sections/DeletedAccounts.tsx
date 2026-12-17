"use client";

import { useState } from "react";
import { getAdminToken } from "@/lib/admin-session";
import {
  BADGE, BADGE_GREEN, BADGE_AMBER, BADGE_GRAY,
  TOOLBAR, FILTER_SELECT, TABLE_WRAP, TABLE, ACTION_BTN,
  FORM_ERROR, LOADING_STATE, SUMMARY_ITEM, STAT_LABEL, SUMMARY_VALUE, PAY_SUB,
} from "../shared/styles";
import { API_BASE } from "../shared/api";
import { useAdminFetch } from "../shared/useAdminFetch";
import { usePagination } from "../shared/usePagination";
import { Pagination } from "../shared/Pagination";
import { formatCurrency, formatDate, formatDateTime } from "../shared/format";

// Players who deleted their account from the app (kasakai-backend
// utils/accountDeletion.js). The account is anonymised, so there is no name or
// number here by design. What support needs is the money: a balance left in the
// wallet is refunded BY REQUEST — the money the player added, not offer
// bonuses — to the original payment method within 7 working days.
//
// Support refunds at the Razorpay dashboard against the payment ids listed,
// then records it here. Recording takes the amount out of the frozen wallet as
// a 'withdrawal', so the ledger says where it went. "Nothing to refund" closes
// a row whose balance was all bonus. Passes that ended are listed for the
// record only: they are never refunded.

type Topup = { amountPaise: number; paymentId: string | null; at: string };
type PassEnded = { id: string; name: string; bought: boolean; pricePaidPaise: number; expiresAt: string | null };
type Refund = { status: "none" | "due" | "refunded" | "closed"; refundedAt?: string | null; refundedPaise?: number; note?: string | null };

type Row = {
  playerId: string;
  joinedAt: string;
  deletedAt: string;
  balanceAtDeletionPaise: number;
  bonusEverPaise: number;
  balanceNowPaise: number;
  totalTopUpPaise: number;
  passesEnded: PassEnded[];
  refund: Refund;
  topups: Topup[];
};

type ListResponse = {
  success: boolean;
  data: { total: number; due: number; page: number; limit: number; rows: Row[] };
};

const VIEWS = [
  { value: "due",      label: "Refund due" },
  { value: "refunded", label: "Refunded" },
  { value: "closed",   label: "Closed, nothing owed" },
  { value: "all",      label: "All deleted accounts" },
] as const;

const REFUND_BADGE: Record<Refund["status"], string> = {
  due:      BADGE_AMBER,
  refunded: BADGE_GREEN,
  closed:   BADGE_GRAY,
  none:     BADGE_GRAY,
};

const REFUND_LABEL: Record<Refund["status"], string> = {
  due: "Refund due", refunded: "Refunded", closed: "Closed", none: "Nothing owed",
};

export function DeletedAccounts() {
  const [view, setView] = useState<string>("due");
  const { page, limit, setPage, setLimit, resetPage } = usePagination();
  const params = new URLSearchParams({ page: String(page), limit: String(limit), refund: view });
  const { data, loading, error, refresh } = useAdminFetch<ListResponse>(
    `/admin/account-deletions?${params.toString()}`,
    { errorMessage: "Failed to load deleted accounts." },
  );
  const rows = data?.data.rows ?? [];
  const due = data?.data.due ?? 0;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={SUMMARY_ITEM}>
          <div className={STAT_LABEL}>Refunds due</div>
          <div className={`${SUMMARY_VALUE} ${due > 0 ? "text-warning!" : "text-success!"}`}>{due}</div>
          <div className={PAY_SUB}>Promised within 7 working days of deletion</div>
        </div>
        <div className={SUMMARY_ITEM}>
          <div className={STAT_LABEL}>How to refund</div>
          <div className="text-[12.5px] text-body">
            Refund the money the player added (not offer bonuses) in the Razorpay dashboard, against the payment ids
            below. Then record it here with the Razorpay refund id as the note.
          </div>
        </div>
      </div>

      <div className={TOOLBAR}>
        <select className={FILTER_SELECT} value={view} onChange={(e) => { setView(e.target.value); resetPage(); }}>
          {VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
        </select>
        <button className={ACTION_BTN} type="button" onClick={refresh}>Refresh</button>
      </div>

      {error && <div className={FORM_ERROR}>{error}</div>}
      {loading && <div className={LOADING_STATE}>Loading deleted accounts…</div>}

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th>Account</th><th>Deleted</th><th>Wallet</th><th>Bonus ever</th>
              <th>Top-ups (latest)</th><th>Passes ended</th><th>Refund</th>
            </tr>
          </thead>
          <tbody>
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6! text-center text-muted!">
                  {view === "due" ? "No refunds waiting." : "No deleted accounts here."}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.playerId}>
                <td>
                  <div className="font-mono text-[11px] text-muted">{r.playerId}</div>
                  <div className="text-[11px] text-muted">Joined {formatDate(r.joinedAt)}</div>
                </td>
                <td className="text-[12px]">{formatDateTime(r.deletedAt)}</td>
                <td className="text-[12px]">
                  <div className="font-semibold">{formatCurrency(r.balanceNowPaise)}</div>
                  {r.balanceNowPaise !== r.balanceAtDeletionPaise && (
                    <div className="text-[10px] text-muted">{formatCurrency(r.balanceAtDeletionPaise)} at deletion</div>
                  )}
                  <div className="text-[10px] text-muted">{formatCurrency(r.totalTopUpPaise)} added in all</div>
                </td>
                <td className="text-[12px] text-muted">{formatCurrency(r.bonusEverPaise)}</td>
                <td className="max-w-[220px] font-mono text-[10px] text-muted">
                  {r.topups.length === 0 && <span>—</span>}
                  {r.topups.map((t, i) => (
                    <div key={`${t.paymentId}-${i}`}>
                      {formatCurrency(t.amountPaise)} · {t.paymentId || "no payment id"} · {formatDate(t.at)}
                    </div>
                  ))}
                </td>
                <td className="text-[11px]">
                  {r.passesEnded.length === 0 && <span className="text-muted">—</span>}
                  {r.passesEnded.map((p) => (
                    <div key={p.id}>
                      {p.name}
                      <span className="text-muted"> · {p.bought ? `bought ${formatCurrency(p.pricePaidPaise)}, not refunded` : "granted"}</span>
                    </div>
                  ))}
                </td>
                <td className="min-w-[240px]">
                  <span className={`${BADGE} ${REFUND_BADGE[r.refund.status] || BADGE_GRAY}`}>{REFUND_LABEL[r.refund.status] || r.refund.status}</span>
                  {r.refund.status === "due" ? (
                    <RecordRefund row={r} onDone={refresh} />
                  ) : (
                    r.refund.refundedAt && (
                      <div className="mt-1 text-[11px] text-muted">
                        {formatCurrency(r.refund.refundedPaise ?? 0)} on {formatDate(r.refund.refundedAt)}
                        {r.refund.note && <div className="font-mono text-[10px]">{r.refund.note}</div>}
                      </div>
                    )
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination page={page} limit={limit} total={data?.data.total ?? 0} onPageChange={setPage} onLimitChange={setLimit} label="accounts" />
    </>
  );
}

function RecordRefund({ row, onDone }: { row: Row; onDone: () => void }) {
  const [rupees, setRupees] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (nothingOwed: boolean) => {
    const value = nothingOwed ? 0 : Number(rupees);
    if (!nothingOwed && !(value > 0)) { setError("Enter the amount you refunded."); return; }
    if (!note.trim()) { setError(nothingOwed ? "Say why nothing is owed." : "Add the Razorpay refund id."); return; }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/admin/account-deletions/${row.playerId}/refund`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAdminToken()}` },
        body: JSON.stringify({ refundedPaise: Math.round(value * 100), note: note.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body.message || "Could not record the refund."); return; }
      onDone();
    } catch {
      setError("Cannot reach the server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-2 flex flex-col gap-[6px]">
      <input
        className="border border-border-2 bg-surface px-2 py-1 text-[12px]"
        inputMode="decimal"
        placeholder={`Refunded ₹ (max ${(Math.max(0, row.balanceNowPaise) / 100).toFixed(2)})`}
        value={rupees}
        onChange={(e) => setRupees(e.target.value)}
      />
      <input
        className="border border-border-2 bg-surface px-2 py-1 text-[12px]"
        placeholder="Razorpay refund id, or why nothing is owed"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <div className="text-[11px] text-danger">{error}</div>}
      <div className="flex gap-[6px]">
        <button className={ACTION_BTN} type="button" disabled={saving} onClick={() => void submit(false)}>Record refund</button>
        <button className={ACTION_BTN} type="button" disabled={saving} onClick={() => void submit(true)}>Nothing to refund</button>
      </div>
    </div>
  );
}
