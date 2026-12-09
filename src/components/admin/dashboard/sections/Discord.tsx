"use client";

/* Discord for organisers (DISCORD_INTEGRATION_PLAN.md §10–11).

   Each organiser who connects Discord gets a private forum in the KasaKai
   server; each game they run is a post the bot keeps in step. This page owns:
     • the switch — Off / Dry run / Live. A dry run renders every post, card and
       reply into the outbox and sends nothing; Live posts. Connecting and forum
       creation work in every mode, so organisers can link before go-live.
     • the knobs — posting window, when undecided games close, backlog size,
       co-organiser posts.
     • the server registry — which Discord server(s) organisers are placed in.
       One entry with no cities is the default.
     • the linked organisers, with Open forum / Recreate forum / Unlink.
     • the outbox — what was sent, skipped, dry-run or failed in the last day.

   Every rule is the server's (utils/discordCards.js); this page sends drafts
   and renders what comes back. */

import { useCallback, useEffect, useState } from "react";
import { getAdminToken } from "@/lib/admin-session";
import {
  BADGE, BADGE_GREEN, BADGE_AMBER, BADGE_RED, BADGE_GRAY, BADGE_BLUE, TABLE_WRAP, TABLE, ACTION_BTN, ACTIONS,
  FORM_ERROR, LOADING_STATE, PANEL, PANEL_TITLE, PANEL_SUB, TOPBAR_BTN, TOPBAR_BTN_PRIMARY, TAB_BAR, TAB, TAB_ACTIVE,
} from "../shared/styles";
import { API_BASE } from "../shared/api";
import { formatDate } from "../shared/format";
import { Head } from "../shared/components";

type Mode = "off" | "dry_run" | "live";
type Settings = {
  mode: Mode;
  postWindowDays: number;
  followWindowDays: number;
  closeUndecidedAfterDays: number;
  mentionBacklogThreshold: number;
  coOrganiserPosts: boolean;
};
type Server = {
  guildId: string;
  name: string;
  metros: string[];
  organiserRoleId: string;
  adminRoleId: string;
  full: boolean;
  organisers?: number;
  stats?: { openThreads: number; forums: number; channels: number; checkedAt: string | null } | null;
};
type Overview = {
  configured: { bot: boolean; oauth: boolean; portalUrl: boolean };
  database: string | null;
  settings: Settings;
  servers: Server[];
  outbox: Record<string, number>;
  failures: { _id: string; kind: string; tier: string | null; error: string | null; attempts: number; createdAt: string }[];
  organisers: { linked: number; locked: number };
};
type OrgRow = {
  _id: string;
  name: string;
  username: string | null;
  state: "connected" | "not_in_server" | "error" | "locked" | "removed" | "not_connected" | "other_database";
  forumUrl: string | null;
  lastError: string | null;
  connectedAt: string | null;
  mentions: string;
};
type OutboxRow = {
  _id: string;
  kind: string;
  tier: string | null;
  status: string;
  error: string | null;
  createdAt: string;
  organiser?: { name?: string } | null;
  game?: { title?: string; scheduledAt?: string } | null;
  payload?: { text?: string; title?: string } | null;
};

const FIELD = "w-full rounded-md border border-border-2 bg-surface-2 px-2 py-[6px] font-mono text-[13px] text-fg";
const FIELD_LABEL = "mb-[5px] block text-[11px] uppercase tracking-[0.08em] text-muted";
// Discord's ceilings (plan §4) — the colours a server's numbers turn.
const OPEN_POST_LIMIT = 1000;
const ORGANISER_LIMIT = 480;

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "off", label: "Off", hint: "Nothing is posted or queued. Connecting still works." },
  { value: "dry_run", label: "Dry run", hint: "Everything is rendered into the outbox below; nothing reaches Discord." },
  { value: "live", label: "Live", hint: "Posts, card edits, replies and pings go to organisers' forums." },
];

const STATE_BADGE: Record<OrgRow["state"], [string, string]> = {
  connected: [BADGE_GREEN, "Connected"],
  not_in_server: [BADGE_AMBER, "Not in server"],
  error: [BADGE_RED, "Error"],
  locked: [BADGE_GRAY, "Disconnected"],
  removed: [BADGE_GRAY, "Removed (suspended)"],
  not_connected: [BADGE_GRAY, "Not connected"],
  other_database: [BADGE_BLUE, "Linked in another DB"],
};

const STATUS_BADGE: Record<string, string> = {
  sent: BADGE_GREEN, dry_run: BADGE_BLUE, pending: BADGE_AMBER, sending: BADGE_AMBER, failed: BADGE_RED, skipped: BADGE_GRAY,
};

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAdminToken();
  if (!token) throw new Error("Admin session missing.");
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.message || `Request failed (${res.status})`);
  return data.data as T;
}

const blankServer = (): Server => ({ guildId: "", name: "", metros: [], organiserRoleId: "", adminRoleId: "", full: false });

function pctTone(n: number, limit: number) {
  const p = n / limit;
  return p >= 0.9 ? "text-danger" : p >= 0.7 ? "text-warning" : "text-fg";
}

export function Discord() {
  const [tab, setTab] = useState<"setup" | "organisers" | "outbox">("setup");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [servers, setServers] = useState<Server[] | null>(null);
  const [orgs, setOrgs] = useState<OrgRow[] | null>(null);
  const [outbox, setOutbox] = useState<OutboxRow[] | null>(null);
  const [outboxFilter, setOutboxFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 2500); };

  const applyOverview = useCallback((o: Overview) => {
    setOverview(o);
    setDraft(o.settings);
    setServers(o.servers);
    setErr("");
  }, []);

  // Re-reads after an action (handlers); the effects below do the first loads.
  const loadOverview = useCallback(async () => {
    try { applyOverview(await api<Overview>("/admin/discord")); } catch (e) { setErr(e instanceof Error ? e.message : "Failed to load."); }
  }, [applyOverview]);
  const loadOrgs = useCallback(async () => {
    try { setOrgs(await api<OrgRow[]>("/admin/discord/organisers")); } catch (e) { setErr(e instanceof Error ? e.message : "Failed to load organisers."); }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const o = await api<Overview>("/admin/discord");
        if (!cancelled) applyOverview(o);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Failed to load.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [applyOverview]);

  useEffect(() => {
    if (tab !== "organisers") return;
    let cancelled = false;
    (async () => {
      try {
        const rows = await api<OrgRow[]>("/admin/discord/organisers");
        if (!cancelled) setOrgs(rows);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Failed to load organisers.");
      }
    })();
    return () => { cancelled = true; };
  }, [tab]);

  useEffect(() => {
    if (tab !== "outbox") return;
    let cancelled = false;
    (async () => {
      try {
        const rows = await api<OutboxRow[]>(`/admin/discord/outbox?limit=100${outboxFilter ? `&status=${outboxFilter}` : ""}`);
        if (!cancelled) setOutbox(rows);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Failed to load the outbox.");
      }
    })();
    return () => { cancelled = true; };
  }, [tab, outboxFilter]);

  const saveSettings = async (patch: Partial<Settings>) => {
    if (!draft) return;
    setBusy("settings");
    setErr("");
    try {
      const next = await api<Settings>("/admin/discord/settings", { method: "PUT", body: JSON.stringify({ ...draft, ...patch }) });
      setDraft(next);
      setOverview((o) => (o ? { ...o, settings: next } : o));
      flash("Saved ✓");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed.");
      if (overview) setDraft(overview.settings);
    } finally {
      setBusy(null);
    }
  };

  const setMode = (mode: Mode) => {
    if (!draft || draft.mode === mode) return;
    if (mode === "live" && !window.confirm("Go live? Posts, edits and pings will start going to every connected organiser's forum.")) return;
    setDraft({ ...draft, mode });
    saveSettings({ mode });
  };

  const saveServers = async () => {
    if (!servers) return;
    setBusy("servers");
    setErr("");
    try {
      await api("/admin/discord/servers", {
        method: "PUT",
        body: JSON.stringify({ servers: servers.map(({ guildId, name, metros, organiserRoleId, adminRoleId, full }) => ({ guildId: guildId.trim(), name, metros, organiserRoleId: organiserRoleId.trim(), adminRoleId: adminRoleId.trim(), full })) }),
      });
      await loadOverview();
      flash("Servers saved ✓");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(null);
    }
  };

  const orgAction = async (id: string, action: "forum" | "unlink") => {
    if (action === "unlink" && !window.confirm("Unlink this organiser's Discord? Their forum is kept but they lose access to it.")) return;
    setBusy(`${action}:${id}`);
    setErr("");
    try {
      if (action === "forum") await api(`/admin/organisers/${id}/discord/forum`, { method: "POST" });
      else await api(`/admin/organisers/${id}/discord`, { method: "DELETE" });
      await loadOrgs();
      flash(action === "forum" ? "Forum ready ✓" : "Unlinked ✓");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed.");
    } finally {
      setBusy(null);
    }
  };

  const patchServer = (i: number, p: Partial<Server>) =>
    setServers((list) => (list ? list.map((s, j) => (j === i ? { ...s, ...p } : s)) : list));

  if (loading) return <div className={LOADING_STATE}>Loading Discord…</div>;

  const settingsDirty = !!overview && !!draft && (["postWindowDays", "followWindowDays", "closeUndecidedAfterDays", "mentionBacklogThreshold", "coOrganiserPosts"] as const)
    .some((k) => String(overview.settings[k]) !== String(draft[k]));

  return (
    <div>
      <Head
        title="Discord"
        sub="Organisers' private forums: every game a post the bot keeps up to date."
        action={msg ? <span className="font-mono text-[12px] text-success">{msg}</span> : undefined}
      />

      {err && <div className={`${FORM_ERROR} mb-4`}>{err}</div>}

      {overview && (!overview.configured.bot || !overview.configured.oauth || !overview.configured.portalUrl) && (
        <div className={`${PANEL} mb-4 border-[rgba(245,158,11,0.25)]!`}>
          <div className={PANEL_TITLE}>Not fully set up on this backend</div>
          <div className={PANEL_SUB}>
            {!overview.configured.bot && "DISCORD_BOT_TOKEN is not set: the job does not run. "}
            {!overview.configured.oauth && "DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET / DISCORD_OAUTH_REDIRECT_URI are not all set: organisers cannot connect. "}
            {!overview.configured.portalUrl && "ORGANISER_PORTAL_URL is not set: the callback cannot send organisers back, and cards have no portal link."}
          </div>
        </div>
      )}

      <div className={TAB_BAR}>
        {(["setup", "organisers", "outbox"] as const).map((t) => (
          <button key={t} type="button" className={`${TAB} ${tab === t ? TAB_ACTIVE : ""}`} onClick={() => setTab(t)}>
            {t === "setup" ? "Setup" : t === "organisers" ? `Organisers (${overview?.organisers.linked ?? 0})` : "Outbox"}
          </button>
        ))}
      </div>

      {tab === "setup" && draft && servers && (
        <div className="flex flex-col gap-5">
          {/* The switch */}
          <div className={PANEL}>
            <div className={PANEL_TITLE}>Posting</div>
            <div className={PANEL_SUB}>Database: <span className="font-mono">{overview?.database || "?"}</span>. Links made in another database are ignored here.</div>
            <div className="flex flex-wrap gap-2">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  disabled={busy !== null}
                  className={`${TOPBAR_BTN} ${draft.mode === m.value ? TOPBAR_BTN_PRIMARY : ""}`}
                  onClick={() => setMode(m.value)}
                  title={m.hint}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="mt-2 text-[12px] text-muted">{MODES.find((m) => m.value === draft.mode)?.hint}</div>

            <div className="mt-5 grid grid-cols-4 gap-4 max-[900px]:grid-cols-1">
              <label>
                <span className={FIELD_LABEL}>Post games up to (days ahead, max 7)</span>
                <input className={FIELD} type="number" min={1} max={7} value={draft.postWindowDays}
                  onChange={(e) => setDraft({ ...draft, postWindowDays: Number(e.target.value) })} />
              </label>
              <label>
                <span className={FIELD_LABEL}>Organisers follow games up to (days ahead)</span>
                <input className={FIELD} type="number" min={1} max={7} value={draft.followWindowDays}
                  onChange={(e) => setDraft({ ...draft, followWindowDays: Number(e.target.value) })} />
              </label>
              <label>
                <span className={FIELD_LABEL}>Close undecided games after (days)</span>
                <input className={FIELD} type="number" min={1} max={30} value={draft.closeUndecidedAfterDays}
                  onChange={(e) => setDraft({ ...draft, closeUndecidedAfterDays: Number(e.target.value) })} />
              </label>
              <label>
                <span className={FIELD_LABEL}>Summarise when more pings than</span>
                <input className={FIELD} type="number" min={1} max={50} value={draft.mentionBacklogThreshold}
                  onChange={(e) => setDraft({ ...draft, mentionBacklogThreshold: Number(e.target.value) })} />
              </label>
            </div>
            <label className="mt-4 flex cursor-pointer items-start gap-[10px]">
              <input type="checkbox" className="mt-[3px]" checked={draft.coOrganiserPosts}
                onChange={(e) => setDraft({ ...draft, coOrganiserPosts: e.target.checked })} />
              <span>
                <span className="block text-[13px] font-semibold text-fg">Co-organisers get the game in their own forum</span>
                <span className="mt-[2px] block text-[11.5px] text-muted">View-only co-organisers included, tagged Co-organising.</span>
              </span>
            </label>
            <div className="mt-4 flex gap-2">
              <button type="button" className={`${TOPBAR_BTN} ${TOPBAR_BTN_PRIMARY}`} disabled={!settingsDirty || busy !== null} onClick={() => saveSettings({})}>
                {busy === "settings" ? "Saving…" : "Save"}
              </button>
              {settingsDirty && overview && (
                <button type="button" className={TOPBAR_BTN} onClick={() => setDraft(overview.settings)}>Discard</button>
              )}
            </div>
          </div>

          {/* The registry */}
          <div className={PANEL}>
            <div className={PANEL_TITLE}>Servers</div>
            <div className={PANEL_SUB}>
              Where organisers are placed. Exactly one server has no cities: it takes everyone else. An organiser&apos;s
              server is chosen once, when they connect, from where most of their games are.
            </div>
            <div className="flex flex-col gap-4">
              {servers.map((s, i) => (
                <div key={i} className="rounded-[10px] border border-border-2 p-4">
                  <div className="grid grid-cols-3 gap-3 max-[900px]:grid-cols-1">
                    <label><span className={FIELD_LABEL}>Name</span>
                      <input className={FIELD} value={s.name} onChange={(e) => patchServer(i, { name: e.target.value })} placeholder="KasaKai" /></label>
                    <label><span className={FIELD_LABEL}>Server id</span>
                      <input className={FIELD} value={s.guildId} onChange={(e) => patchServer(i, { guildId: e.target.value })} placeholder="1579872055023898637" /></label>
                    <label><span className={FIELD_LABEL}>Cities (metro slugs, comma separated; empty = default)</span>
                      <input className={FIELD} value={s.metros.join(", ")} onChange={(e) => patchServer(i, { metros: e.target.value.split(",").map((m) => m.trim()).filter(Boolean) })} placeholder="delhi-ncr" /></label>
                    <label><span className={FIELD_LABEL}>Organiser role id</span>
                      <input className={FIELD} value={s.organiserRoleId} onChange={(e) => patchServer(i, { organiserRoleId: e.target.value })} /></label>
                    <label><span className={FIELD_LABEL}>Admin role id</span>
                      <input className={FIELD} value={s.adminRoleId} onChange={(e) => patchServer(i, { adminRoleId: e.target.value })} /></label>
                    <label className="flex items-end gap-2 pb-[6px]">
                      <input type="checkbox" checked={s.full} onChange={(e) => patchServer(i, { full: e.target.checked })} />
                      <span className="text-[13px] text-fg">Full: place nobody new here</span>
                    </label>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-4 font-mono text-[12px] text-muted">
                    <span>Organisers: <span className={pctTone(s.organisers || 0, ORGANISER_LIMIT)}>{s.organisers || 0}</span> / ~{ORGANISER_LIMIT}</span>
                    <span>Open posts: <span className={pctTone(s.stats?.openThreads || 0, OPEN_POST_LIMIT)}>{s.stats?.openThreads ?? "?"}</span> / {OPEN_POST_LIMIT}</span>
                    <span>Channels: {s.stats?.channels ?? "?"} / 500</span>
                    {s.stats?.checkedAt && <span>Counted {formatDate(s.stats.checkedAt)}</span>}
                    <button type="button" className={`${ACTION_BTN} ml-auto`} onClick={() => setServers(servers.filter((_, j) => j !== i))}>Remove</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" className={TOPBAR_BTN} onClick={() => setServers([...servers, blankServer()])}>+ Add server</button>
              <button type="button" className={`${TOPBAR_BTN} ${TOPBAR_BTN_PRIMARY}`} disabled={busy !== null} onClick={saveServers}>
                {busy === "servers" ? "Saving…" : "Save servers"}
              </button>
            </div>
          </div>

          {/* Outbox at a glance */}
          {overview && (
            <div className={PANEL}>
              <div className={PANEL_TITLE}>Last 24 hours</div>
              <div className="flex flex-wrap gap-2">
                {["sent", "dry_run", "pending", "skipped", "failed"].map((k) => (
                  <span key={k} className={`${BADGE} ${STATUS_BADGE[k]}`}>{k.replace("_", " ")}: {overview.outbox[k] || 0}</span>
                ))}
              </div>
              {overview.failures.length > 0 && (
                <div className="mt-3 text-[12.5px] text-muted">
                  Latest failure: <span className="text-danger">{overview.failures[0].error}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "organisers" && (
        orgs === null ? <div className={LOADING_STATE}>Loading…</div> : orgs.length === 0 ? (
          <div className={LOADING_STATE}>No organiser has connected Discord yet.</div>
        ) : (
          <div className={TABLE_WRAP}>
            <table className={TABLE}>
              <thead><tr><th>Organiser</th><th>Discord</th><th>State</th><th>Pings</th><th>Connected</th><th>Actions</th></tr></thead>
              <tbody>
                {orgs.map((o) => {
                  const [cls, label] = STATE_BADGE[o.state];
                  return (
                    <tr key={o._id}>
                      <td>{o.name}</td>
                      <td className="font-mono text-[13px]">{o.username || "—"}</td>
                      <td>
                        <span className={`${BADGE} ${cls}`}>{label}</span>
                        {o.lastError && <div className="mt-1 max-w-[320px] text-[11.5px] text-muted">{o.lastError}</div>}
                      </td>
                      <td className="font-mono text-[12px]">{o.mentions}</td>
                      <td className="text-[13px]">{o.connectedAt ? formatDate(o.connectedAt) : "—"}</td>
                      <td>
                        <div className={ACTIONS}>
                          {o.forumUrl && <a className={ACTION_BTN} href={o.forumUrl} target="_blank" rel="noopener noreferrer">Open forum</a>}
                          {o.state !== "other_database" && o.state !== "not_connected" && (
                            <button type="button" className={ACTION_BTN} disabled={busy !== null} onClick={() => orgAction(o._id, "forum")}>
                              {busy === `forum:${o._id}` ? "…" : "Recreate forum"}
                            </button>
                          )}
                          {o.state !== "locked" && o.state !== "removed" && o.state !== "not_connected" && o.state !== "other_database" && (
                            <button type="button" className={ACTION_BTN} disabled={busy !== null} onClick={() => orgAction(o._id, "unlink")}>
                              {busy === `unlink:${o._id}` ? "…" : "Unlink"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === "outbox" && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {["", "pending", "sent", "dry_run", "skipped", "failed"].map((s) => (
              <button key={s || "all"} type="button" className={`${TOPBAR_BTN} ${outboxFilter === s ? TOPBAR_BTN_PRIMARY : ""}`} onClick={() => setOutboxFilter(s)}>
                {s ? s.replace("_", " ") : "All"}
              </button>
            ))}
          </div>
          {outbox === null ? <div className={LOADING_STATE}>Loading…</div> : outbox.length === 0 ? (
            <div className={LOADING_STATE}>Nothing here.</div>
          ) : (
            <div className={TABLE_WRAP}>
              <table className={TABLE}>
                <thead><tr><th>When</th><th>Organiser</th><th>Game</th><th>Kind</th><th>Text</th><th>Status</th></tr></thead>
                <tbody>
                  {outbox.map((r) => (
                    <tr key={r._id}>
                      <td className="whitespace-nowrap text-[12.5px]">{formatDate(r.createdAt)}</td>
                      <td>{r.organiser?.name || "—"}</td>
                      <td className="text-[13px]">{r.game?.title || "—"}</td>
                      <td className="font-mono text-[12px]">{r.kind}{r.tier ? ` · ${r.tier}` : ""}</td>
                      <td className="max-w-[380px] text-[12.5px]">{r.payload?.text || r.payload?.title || "—"}</td>
                      <td>
                        <span className={`${BADGE} ${STATUS_BADGE[r.status] || BADGE_GRAY}`}>{r.status.replace("_", " ")}</span>
                        {r.error && <div className="mt-1 max-w-[260px] text-[11.5px] text-danger">{r.error}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
