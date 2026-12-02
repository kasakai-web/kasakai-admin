"use client";

import { useCallback, useEffect, useState } from "react";
import { getAdminToken } from "@/lib/admin-session";
import { API_BASE } from "./shared/api";

/* "For you" game recommendations — the admin controls.
 *
 * On, the player app lists the games at a player's usual venues and times of
 * day first, under "Recommended for you", then every other game under "Other
 * games". It only ever REORDERS — nothing is hidden. Off, the app lists games
 * exactly as it did before: one list, no headings, no "For you" chip.
 *
 * The rules are the server's (utils/feedDefaults.js), applied in both the
 * feed-defaults endpoint and the browse query, so this form only sends the
 * draft and renders what comes back.
 */

const TOPBAR_BTN =
  "flex cursor-pointer items-center gap-[6px] border border-border-2 bg-transparent px-[14px] py-[6px] font-mono text-[12px] tracking-[0.06em] text-body hover:border-[#555] hover:text-fg";
const TOPBAR_BTN_PRIMARY = "border-fg! bg-fg! text-black!";
const FORM_ERROR =
  "rounded-md border border-[rgba(239,68,68,0.2)] bg-[rgba(239,68,68,0.08)] px-[14px] py-[10px] text-[13px] text-danger";
const FIELD =
  "w-full rounded-md border border-border-2 bg-surface-2 px-2 py-[6px] font-mono text-[13px] text-fg";
const FIELD_LABEL = "mb-[5px] block text-[11px] uppercase tracking-[0.08em] text-muted";

type FeedSettings = {
  enabled: boolean;
  useVenues: boolean;
  includeRegularVenues: boolean;
  maxVenues: number;
  useTimes: boolean;
  includeRegularTimes: boolean;
  maxTimes: number;
  showReasons: boolean;
  allowPlayerToggle: boolean;
  limits: { maxVenues: number; maxTimes: number };
  updatedAt?: string;
};

type ToggleKey =
  | "useVenues" | "includeRegularVenues" | "useTimes" | "includeRegularTimes"
  | "showReasons" | "allowPlayerToggle";

type Toggle = { key: ToggleKey; label: string; hint: string; dependsOn?: ToggleKey };

const SIGNALS: Toggle[] = [
  {
    key: "useVenues",
    label: "Recommend by venue",
    hint: "Games at the venues a player keeps going back to come first. A player who spreads their games over many venues gets no venue preference.",
  },
  {
    key: "includeRegularVenues",
    label: "Include regular venues, not just their main one",
    hint: "Off, only the one venue a player is loyal to counts.",
    dependsOn: "useVenues",
  },
  {
    key: "useTimes",
    label: "Recommend by time of day",
    hint: "Games at the times a player usually plays (morning, afternoon, evening, night) come first. A player who plays at all hours gets no time preference.",
  },
  {
    key: "includeRegularTimes",
    label: "Include every time they play often, not just their main one",
    hint: "On, someone who plays both mornings and evenings gets both. Off, only their single most common time counts.",
    dependsOn: "useTimes",
  },
];

const DISPLAY: Toggle[] = [
  {
    key: "showReasons",
    label: "Say why on each card",
    hint: "A small “✦ Your venue” / “✦ Your time” badge on each recommended game.",
  },
  {
    key: "allowPlayerToggle",
    label: "Let players switch it off for themselves",
    hint: "Shows the “For you” chip in the filter row. Off, every player gets recommendations and has no chip to remove them.",
  },
];

const KEYS: (keyof FeedSettings)[] = [
  "enabled", "useVenues", "includeRegularVenues", "maxVenues", "useTimes",
  "includeRegularTimes", "maxTimes", "showReasons", "allowPlayerToggle",
];

export function FeedRecommendationsPanel() {
  const [config, setConfig] = useState<FeedSettings | null>(null);
  const [draft, setDraft] = useState<FeedSettings | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const apply = useCallback((data: FeedSettings) => {
    setConfig(data);
    setDraft(data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = getAdminToken();
        if (!token) { if (!cancelled) setErr("Admin session missing."); return; }
        const res = await fetch(`${API_BASE}/admin/feed-settings`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.success) { setErr(data.message || "Failed to load recommendation settings."); return; }
        apply(data.data);
      } catch {
        if (!cancelled) setErr("Cannot reach the server.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [apply]);

  const save = async (override?: Partial<FeedSettings>) => {
    if (!draft) return;
    setSaving(true);
    setErr("");
    setMsg(null);
    try {
      const token = getAdminToken();
      if (!token) { setErr("Admin session missing."); return; }
      const body = { ...draft, ...override };
      const res = await fetch(`${API_BASE}/admin/feed-settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          enabled:              body.enabled,
          useVenues:            body.useVenues,
          includeRegularVenues: body.includeRegularVenues,
          maxVenues:            Number(body.maxVenues) || 1,
          useTimes:             body.useTimes,
          includeRegularTimes:  body.includeRegularTimes,
          maxTimes:             Number(body.maxTimes) || 1,
          showReasons:          body.showReasons,
          allowPlayerToggle:    body.allowPlayerToggle,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErr(data.message || "Save failed.");
        // A refused master-switch flip must not leave the checkbox lying.
        if (override && config) setDraft((d) => (d ? { ...d, enabled: config.enabled } : d));
        return;
      }
      apply(data.data);
      setMsg("Saved ✓");
      setTimeout(() => setMsg(null), 2500);
    } catch {
      setErr("Cannot reach the server.");
    } finally {
      setSaving(false);
    }
  };

  /* The master switch saves on the spot, like the other kill switches here. */
  const toggleMaster = (next: boolean) => {
    setDraft((d) => (d ? { ...d, enabled: next } : d));
    save({ enabled: next });
  };

  const patch = (p: Partial<FeedSettings>) => setDraft((d) => (d ? { ...d, ...p } : d));

  const dirty = !!config && !!draft && KEYS.some((k) => String(config[k]) !== String(draft[k]));

  const renderToggle = (t: Toggle) => {
    if (!draft) return null;
    const disabled = !!t.dependsOn && !draft[t.dependsOn];
    return (
      <label
        key={t.key}
        className={`flex cursor-pointer items-start gap-[10px] rounded-[10px] border border-border-2 px-3 py-[10px] ${
          t.dependsOn ? "ml-6" : ""
        } ${disabled ? "opacity-50" : ""}`}
      >
        <input
          type="checkbox"
          className="mt-[3px]"
          disabled={disabled}
          checked={!!draft[t.key]}
          onChange={(e) => patch({ [t.key]: e.target.checked } as Partial<FeedSettings>)}
        />
        <span>
          <span className="block text-[13px] font-semibold text-fg">{t.label}</span>
          <span className="mt-[2px] block max-w-[620px] text-[11.5px] leading-[1.45] text-muted">{t.hint}</span>
        </span>
      </label>
    );
  };

  const summary = config ? [
    config.useVenues
      ? `By venue${config.includeRegularVenues ? ` (up to ${config.maxVenues})` : " (main venue only)"}`
      : "Not by venue",
    config.useTimes
      ? `By time${config.includeRegularTimes ? ` (up to ${config.maxTimes})` : " (main time only)"}`
      : "Not by time",
    config.showReasons ? "Cards say why" : "No reason badges",
    config.allowPlayerToggle ? "Players can switch off" : "No player switch",
  ] : [];

  return (
    <div className="mb-4 rounded-xl border border-border-2 bg-surface p-4">
      {/* ── Header ── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-[10px]">
            <span className="text-[15px] font-bold text-fg">✦ Game Recommendations</span>
            {config && (
              <span
                className={`rounded-full px-[9px] py-[2px] font-mono text-[10px] uppercase tracking-[0.08em] ${
                  config.enabled
                    ? "bg-[rgba(34,197,94,0.12)] text-success"
                    : "bg-[rgba(255,255,255,0.06)] text-muted"
                }`}
              >
                {config.enabled ? "Live" : "Off"}
              </span>
            )}
          </div>
          <div className="mt-[3px] max-w-[600px] text-[12px] leading-[1.45] text-muted">
            On, the player app lists games at each player&apos;s usual venues and times first
            (&ldquo;Recommended for you&rdquo;), then every other game. Nothing is hidden. Off, games
            are listed exactly as before: one list, no headings.
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-[7px] whitespace-nowrap text-[13px] text-fg">
            <input
              type="checkbox"
              disabled={loading || saving || !draft}
              checked={!!draft?.enabled}
              onChange={(e) => toggleMaster(e.target.checked)}
            />
            {draft?.enabled ? "Recommendations On" : "Recommendations Off"}
          </label>
          <button className={TOPBAR_BTN} type="button" onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Hide setup ▲" : "Set up ▼"}
          </button>
        </div>
      </div>

      {err && <div className={`${FORM_ERROR} mt-[10px]`}>{err}</div>}
      {loading && <div className="mt-3 text-[12px] text-muted">Loading…</div>}

      {/* ── Collapsed summary ── */}
      {!expanded && config && config.enabled && (
        <div className="mt-3 flex flex-wrap gap-2">
          {summary.map((chip) => (
            <div key={chip} className="rounded-[10px] border border-border-2 px-3 py-[7px] text-[12px] text-muted">
              {chip}
            </div>
          ))}
        </div>
      )}

      {expanded && draft && config && (
        <>
          <div className="mt-4 mb-[6px] text-[13px] font-bold text-fg">What counts as &ldquo;for you&rdquo;</div>
          <div className="flex flex-col gap-2">
            {SIGNALS.slice(0, 2).map(renderToggle)}
            <div className={`ml-6 w-[220px] ${!draft.useVenues ? "opacity-50" : ""}`}>
              <label className={FIELD_LABEL}>Max venues per player</label>
              <input
                className={FIELD}
                type="number"
                min={1}
                max={config.limits.maxVenues}
                disabled={!draft.useVenues}
                value={draft.maxVenues}
                onChange={(e) => patch({ maxVenues: Number(e.target.value) })}
              />
              <div className="mt-[5px] text-[11px] leading-[1.4] text-muted">
                Their main venue first, then the next most played. 1–{config.limits.maxVenues}.
              </div>
            </div>
            {SIGNALS.slice(2).map(renderToggle)}
            {/* Only bites when regular times count — the main time alone is one. */}
            <div className={`ml-6 w-[220px] ${!draft.useTimes || !draft.includeRegularTimes ? "opacity-50" : ""}`}>
              <label className={FIELD_LABEL}>Max times of day per player</label>
              <select
                className={FIELD}
                disabled={!draft.useTimes || !draft.includeRegularTimes}
                value={draft.maxTimes}
                onChange={(e) => patch({ maxTimes: Number(e.target.value) })}
              >
                {Array.from({ length: config.limits.maxTimes }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
              <div className="mt-[5px] text-[11px] leading-[1.4] text-muted">
                Out of Morning, Afternoon, Evening, Night — their main time first. A player
                who plays at all four gets no time preference.
              </div>
            </div>
          </div>

          <div className="mt-4 mb-[6px] text-[13px] font-bold text-fg">What players see</div>
          <div className="flex flex-col gap-2">{DISPLAY.map(renderToggle)}</div>

          <div className="mt-3 max-w-[640px] text-[11.5px] leading-[1.45] text-muted">
            Recommendations come from players&apos; behaviour tags, so a player with fewer than 4
            games played sees the plain list either way.
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              className={`${TOPBAR_BTN} ${dirty ? TOPBAR_BTN_PRIMARY : ""}`}
              type="button"
              disabled={saving || !dirty}
              onClick={() => save()}
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
            <button
              className={TOPBAR_BTN}
              type="button"
              disabled={saving || !dirty}
              onClick={() => setDraft(config)}
            >
              Discard
            </button>
            {msg && <span className="font-mono text-[12px] text-success">{msg}</span>}
            {!dirty && !msg && config.updatedAt && (
              <span className="font-mono text-[11px] text-muted">
                Last changed {new Date(config.updatedAt).toLocaleString("en-IN")}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
