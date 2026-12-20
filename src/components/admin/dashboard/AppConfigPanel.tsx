"use client";

import { useEffect, useState } from "react";
import { getAdminToken } from "@/lib/admin-session";
import { API_BASE } from "./shared/api";

/* The mobile app: which versions may still be used, and a notice shown in the app.
 * The rules are the server's (utils/appConfig.js). Raising "Oldest allowed" stops
 * every older app with an "Update KasaKai" screen, so it is confirmed first. */

const BTN =
  "flex cursor-pointer items-center gap-[6px] border border-border-2 bg-transparent px-[14px] py-[6px] font-mono text-[12px] tracking-[0.06em] text-body hover:border-[#555] hover:text-fg";
const BTN_PRIMARY = "border-fg! bg-fg! text-black!";
const FIELD = "w-full rounded-md border border-border-2 bg-surface-2 px-2 py-[6px] font-mono text-[13px] text-fg";
const FIELD_LABEL = "mb-[5px] block text-[11px] uppercase tracking-[0.08em] text-muted";

type Platform = "android" | "ios";
type PlatformConfig = { minVersion: string; latestVersion: string; storeUrl: string | null };
type AppConfig = Record<Platform, PlatformConfig> & { notice: string | null; updatedAt?: string };

const PLATFORMS: { key: Platform; label: string }[] = [
  { key: "android", label: "Android" },
  { key: "ios", label: "iOS" },
];

export function AppConfigPanel() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [draft, setDraft] = useState<AppConfig | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/admin/app-config`, { headers: { Authorization: `Bearer ${getAdminToken()}` } });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.success) { setErr(data.message || "Failed to load the app settings."); return; }
        setConfig(data.data);
        setDraft(data.data);
      } catch {
        if (!cancelled) setErr("Cannot reach the server.");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const patch = (platform: Platform, change: Partial<PlatformConfig>) => {
    setConfirming(false);
    setMsg("");
    setDraft((d) => (d ? { ...d, [platform]: { ...d[platform], ...change } } : d));
  };

  const dirty = JSON.stringify(config) !== JSON.stringify(draft);
  const blocks = config && draft
    ? PLATFORMS.filter((p) => config[p.key].minVersion !== draft[p.key].minVersion.trim())
    : [];

  const save = async () => {
    if (!draft) return;
    if (blocks.length > 0 && !confirming) { setConfirming(true); return; }
    setSaving(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch(`${API_BASE}/admin/app-config`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAdminToken()}` },
        body: JSON.stringify({ android: draft.android, ios: draft.ios, notice: draft.notice ?? "" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) { setErr(data.message || "Save failed."); return; }
      setConfig(data.data);
      setDraft(data.data);
      setMsg("Saved ✓");
    } catch {
      setErr("Cannot reach the server.");
    } finally {
      setSaving(false);
      setConfirming(false);
    }
  };

  return (
    <div className="mb-4 rounded-xl border border-border-2 bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-[15px] font-bold text-fg">📱 Mobile App</span>
          <div className="mt-[3px] max-w-[600px] text-[12px] leading-[1.45] text-muted">
            The oldest app version players may still use, and a notice shown inside the app.
          </div>
        </div>
        <button className={BTN} type="button" onClick={() => setExpanded((v) => !v)}>
          {expanded ? "Hide setup ▲" : "Set up ▼"}
        </button>
      </div>

      {err && (
        <div className="mt-[10px] rounded-md border border-[rgba(239,68,68,0.2)] bg-[rgba(239,68,68,0.08)] px-[14px] py-[10px] text-[13px] text-danger">
          {err}
        </div>
      )}

      {expanded && draft && (
        <>
          {PLATFORMS.map((p) => (
            <div key={p.key} className="mt-4">
              <div className="mb-[6px] text-[13px] font-bold text-fg">{p.label}</div>
              <div className="grid gap-3 sm:grid-cols-[130px_130px_1fr]">
                <label>
                  <span className={FIELD_LABEL}>Oldest allowed</span>
                  <input className={FIELD} value={draft[p.key].minVersion} placeholder="1.0.0"
                    onChange={(e) => patch(p.key, { minVersion: e.target.value })} />
                </label>
                <label>
                  <span className={FIELD_LABEL}>Newest</span>
                  <input className={FIELD} value={draft[p.key].latestVersion} placeholder="1.0.0"
                    onChange={(e) => patch(p.key, { latestVersion: e.target.value })} />
                </label>
                <label>
                  <span className={FIELD_LABEL}>Store link</span>
                  <input className={FIELD} value={draft[p.key].storeUrl ?? ""}
                    onChange={(e) => patch(p.key, { storeUrl: e.target.value })} />
                </label>
              </div>
            </div>
          ))}
          <div className="mt-[6px] max-w-[640px] text-[11.5px] leading-[1.45] text-muted">
            An app older than &ldquo;Oldest allowed&rdquo; shows only an &ldquo;Update KasaKai&rdquo; screen.
            Raise it only once the new version is live in that store. 0.0.0 blocks nobody.
          </div>

          <label className="mt-4 block">
            <span className={FIELD_LABEL}>Notice (empty for none)</span>
            <input className={FIELD} maxLength={300} value={draft.notice ?? ""}
              placeholder="Payments are down until 6 PM. You can still browse games."
              onChange={(e) => { setMsg(""); setDraft({ ...draft, notice: e.target.value }); }} />
          </label>

          {confirming && (
            <div className="mt-3 text-[12.5px] text-fg">
              {blocks.map((p) => `${p.label} players below ${draft[p.key].minVersion} can't use the app until they update.`).join(" ")}
            </div>
          )}
          <div className="mt-4 flex items-center gap-3">
            <button className={`${BTN} ${dirty ? BTN_PRIMARY : ""}`} type="button" disabled={saving || !dirty} onClick={save}>
              {saving ? "Saving…" : confirming ? "Confirm and save" : "Save changes"}
            </button>
            <button className={BTN} type="button" disabled={saving || !dirty}
              onClick={() => { setDraft(config); setConfirming(false); }}>
              Discard
            </button>
            {msg && <span className="font-mono text-[12px] text-success">{msg}</span>}
          </div>
        </>
      )}
    </div>
  );
}
