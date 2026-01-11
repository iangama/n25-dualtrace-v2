import React, { useEffect, useMemo, useState } from "react";

const API_CORE = "/api/core";
const API_SOCIAL = "/api/social";

async function jfetch(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${t ? ` — ${t}` : ""}`);
  }
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return res.json();
  return res.text();
}

function Pill({ children, tone = "neutral" }) {
  const tones = {
    neutral: "border-white/10 bg-white/5 text-zinc-200",
    core: "border-amber-500/30 bg-amber-500/10 text-amber-200",
    social: "border-cyan-500/30 bg-cyan-500/10 text-cyan-200",
    ok: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
    warn: "border-orange-500/30 bg-orange-500/10 text-orange-200",
    bad: "border-rose-500/30 bg-rose-500/10 text-rose-200",
  };
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${tones[tone] || tones.neutral}`}>
      {children}
    </span>
  );
}

function Button({ children, variant = "primary", disabled, onClick, type = "button" }) {
  const v = {
    primary: "bg-emerald-700/60 hover:bg-emerald-700/80 border-emerald-500/30",
    secondary: "bg-sky-700/40 hover:bg-sky-700/60 border-sky-500/30",
    danger: "bg-rose-700/40 hover:bg-rose-700/60 border-rose-500/30",
    ghost: "bg-white/5 hover:bg-white/10 border-white/10",
  };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`w-full rounded-xl border px-4 py-2 text-sm text-zinc-100 transition disabled:opacity-50 disabled:cursor-not-allowed ${v[variant] || v.primary}`}
    >
      {children}
    </button>
  );
}

function ReactionBar({ commentId, counts, onReact }) {
  const items = [
    { k: "like", label: "like" },
    { k: "dislike", label: "dislike" },
    { k: "laugh", label: "laugh" },
    { k: "angry", label: "angry" },
  ];

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {items.map((it) => (
        <button
          key={it.k}
          onClick={() => onReact(commentId, it.k)}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-200 hover:bg-white/10 transition"
        >
          <span className="font-medium">{it.label}</span>
          <span className="rounded-full bg-black/40 px-2 py-0.5 text-[11px] text-zinc-100">
            {counts?.[it.k] ?? 0}
          </span>
        </button>
      ))}
    </div>
  );
}

function Card({ title, right, children }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5 shadow-[0_10px_30px_-15px_rgba(0,0,0,0.7)]">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="text-sm font-semibold text-zinc-100">{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

export default function App() {
  const [claims, setClaims] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const [detail, setDetail] = useState(null); // structural + social merged
  const [loadingDetail, setLoadingDetail] = useState(false);

  // structural forms
  const [evKind, setEvKind] = useState("link");
  const [evWeight, setEvWeight] = useState(1);
  const [evSource, setEvSource] = useState("");
  const [evNote, setEvNote] = useState("");
  const [conflictDesc, setConflictDesc] = useState("");

  // social forms
  const [author, setAuthor] = useState("Anon");
  const [commentBody, setCommentBody] = useState("");

  // ui state
  const [toast, setToast] = useState(null);
  const [busyReact, setBusyReact] = useState({}); // commentId => boolean

  function notify(msg, kind = "ok") {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2400);
  }

  async function loadClaims() {
    const j = await jfetch(`${API_CORE}/claims`);
    setClaims(j.claims || []);
    if (!selectedId && (j.claims || []).length) setSelectedId(j.claims[0].id);
  }

  async function loadDetail(claimId) {
    if (!claimId) return;
    setLoadingDetail(true);
    try {
      // structural
      const tl = await jfetch(`${API_CORE}/claims/${claimId}/timeline`);
      const latest = (tl.snapshots || []).at(-1) || null;

      presa: {
      }
      // social
      const summary = await jfetch(`${API_SOCIAL}/claims/${claimId}/summary`);
      const comments = await jfetch(`${API_SOCIAL}/claims/${claimId}/comments`);

      setDetail({
        claimId,
        structural: latest,
        timeline: tl.snapshots || [],
        social: summary,
        comments: comments.comments || [],
      });
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    loadClaims().catch((e) => notify(String(e), "bad"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    // register view (observável)
    jfetch(`${API_SOCIAL}/claims/${selectedId}/view`, { method: "POST" }).catch(() => {});
    loadDetail(selectedId).catch((e) => notify(String(e), "bad"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const selectedClaim = useMemo(() => claims.find((c) => c.id === selectedId) || null, [claims, selectedId]);

  const divergence = useMemo(() => {
    if (!detail?.structural || !detail?.social) return null;
    const s = Number(detail.structural.score ?? 0);
    const soc = Number(detail.social.socialScore ?? 0);
    return Math.abs(s - soc);
  }, [detail]);

  async function createClaim() {
    setCreating(true);
    try {
      const j = await jfetch(`${API_CORE}/claims`, {
        method: "POST",
        body: JSON.stringify({ title, body }),
      });
      notify("Claim criada.", "ok");
      setTitle("");
      setBody("");
      await loadClaims();
      setSelectedId(j.claimId);
    } catch (e) {
      notify(String(e), "bad");
    } finally {
      setCreating(false);
    }
  }

  async function addEvidence() {
    if (!selectedId) return;
    try {
      await jfetch(`${API_CORE}/claims/${selectedId}/evidences`, {
        method: "POST",
        body: JSON.stringify({
          kind: evKind,
          source: evSource,
          note: evNote || undefined,
          weight: Number(evWeight || 1),
        }),
      });
      notify("Evidência adicionada (gerou snapshot).", "ok");
      setEvSource("");
      setEvNote("");
      await loadDetail(selectedId);
      await loadClaims();
    } catch (e) {
      notify(String(e), "bad");
    }
  }

  async function addConflict() {
    if (!selectedId) return;
    try {
      await jfetch(`${API_CORE}/claims/${selectedId}/conflicts`, {
        method: "POST",
        body: JSON.stringify({ description: conflictDesc }),
      });
      notify("Conflito registrado (gerou snapshot).", "warn");
      setConflictDesc("");
      await loadDetail(selectedId);
      await loadClaims();
    } catch (e) {
      notify(String(e), "bad");
    }
  }

  async function postComment() {
    if (!selectedId) return;
    try {
      await jfetch(`${API_SOCIAL}/claims/${selectedId}/comments`, {
        method: "POST",
        body: JSON.stringify({ author, body: commentBody }),
      });
      notify("Comentário enviado.", "ok");
      setCommentBody("");
      await loadDetail(selectedId);
    } catch (e) {
      notify(String(e), "bad");
    }
  }

  async function react(commentId, kind) {
    if (busyReact[commentId]) return;
    setBusyReact((m) => ({ ...m, [commentId]: true }));

    // optimistic: incrementa no UI sem esperar
    setDetail((d) => {
      if (!d) return d;
      const next = structuredClone(d);
      const c = next.comments.find((x) => x.id === commentId);
      if (c) {
        c.reactions = c.reactions || {};
        c.reactions[kind] = (c.reactions[kind] || 0) + 1;
      }
      // também sobe score social um pouco (apenas visual; backend é verdade)
      if (next.social) next.social.socialScore = Number(next.social.socialScore || 0) + 1;
      return next;
    });

    try {
      await jfetch(`${API_SOCIAL}/comments/${commentId}/reactions`, {
        method: "POST",
        body: JSON.stringify({ kind }),
      });
      // resync (fonte de verdade)
      await loadDetail(selectedId);
    } catch (e) {
      notify(String(e), "bad");
      await loadDetail(selectedId); // reverte pra verdade
    } finally {
      setBusyReact((m) => ({ ...m, [commentId]: false }));
    }
  }

  return (
    <div className="min-h-screen bg-[#07080c] text-zinc-100">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-xl font-semibold">N25 (V2) — DualTrace</div>
            <div className="text-sm text-zinc-400">Estrutural decide. Social observa. Divergência vira sinal, não voto.</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs hover:bg-white/10" href="/api/core/claims" target="_blank" rel="noreferrer">
              /api/core
            </a>
            <a className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs hover:bg-white/10" href="/api/social/health" target="_blank" rel="noreferrer">
              /api/social
            </a>
            <a className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs hover:bg-white/10" href="/grafana" target="_blank" rel="noreferrer">
              /grafana
            </a>
            <a className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs hover:bg-white/10" href="/prometheus" target="_blank" rel="noreferrer">
              /prometheus
            </a>
          </div>
        </div>

        {toast && (
          <div className="mb-5">
            <Pill tone={toast.kind === "bad" ? "bad" : toast.kind === "warn" ? "warn" : "ok"}>{toast.msg}</Pill>
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-12">
          {/* left */}
          <div className="md:col-span-4 space-y-5">
            <Card
              title="Claims"
              right={
                <div className="w-32">
                  <Button variant="ghost" onClick={() => loadClaims().catch((e) => notify(String(e), "bad"))}>
                    Atualizar
                  </Button>
                </div>
              }
            >
              <div className="space-y-2">
                {(claims || []).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selectedId === c.id ? "border-white/20 bg-white/10" : "border-white/10 bg-white/5 hover:bg-white/10"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-medium">{c.title}</div>
                      <Pill tone="core">{c.state} · {c.score}</Pill>
                    </div>
                    <div className="mt-1 text-xs text-zinc-400 line-clamp-2">{c.body}</div>
                  </button>
                ))}
              </div>

              <div className="mt-5 border-t border-white/10 pt-5">
                <div className="mb-3 text-sm font-semibold">Nova claim</div>
                <div className="space-y-2">
                  <input
                    className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                    placeholder="Título (3-140)"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <textarea
                    className="h-28 w-full resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                    placeholder="Corpo (10-4000)"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                  <Button disabled={creating || title.trim().length < 3 || body.trim().length < 10} onClick={createClaim}>
                    Criar
                  </Button>
                </div>
              </div>
            </Card>
          </div>

          {/* right */}
          <div className="md:col-span-8 space-y-5">
            <Card
              title={selectedClaim ? selectedClaim.title : "Seleciona uma claim"}
              right={
                <div className="flex gap-2">
                  {detail?.structural && <Pill tone="core">Estrutural: {detail.structural.state} · {detail.structural.score}</Pill>}
                  {detail?.social && <Pill tone="social">Social: {detail.social.socialScore} · views {detail.social.views} · comments {detail.social.commentsCount}</Pill>}
                  {typeof divergence === "number" && <Pill tone={divergence >= 20 ? "warn" : "ok"}>Divergência: {divergence}</Pill>}
                </div>
              }
            >
              {loadingDetail ? (
                <div className="text-sm text-zinc-400">Carregando…</div>
              ) : !detail ? (
                <div className="text-sm text-zinc-400">Sem detalhes.</div>
              ) : (
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-xl border border-white/10 bg-black/25 p-4">
                    <div className="text-xs text-zinc-400">Rationale (estrutural)</div>
                    <div className="mt-2 text-sm font-semibold">{detail.structural?.state || "-"}</div>
                    <div className="mt-2 text-xs text-zinc-300">
                      evidências={detail.structural?.evidencesCount ?? 0}, conflitos={detail.structural?.conflictsCount ?? 0}, score={detail.structural?.score ?? 0}
                    </div>
                    <div className="mt-2 text-[11px] text-zinc-500">{detail.structural?.at || ""}</div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/25 p-4">
                    <div className="text-xs text-zinc-400">Reações (social)</div>
                    <div className="mt-2 text-xs text-zinc-300">
                      {Object.entries(detail.social?.reactions || {}).length ? (
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(detail.social.reactions).map(([k, v]) => (
                            <Pill key={k} tone="neutral">
                              {k}: <span className="text-zinc-100 font-medium">{v}</span>
                            </Pill>
                          ))}
                        </div>
                      ) : (
                        <span className="text-zinc-500">Sem reações ainda.</span>
                      )}
                    </div>
                    <div className="mt-3 text-[11px] text-zinc-500">Observável, não decisório.</div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/25 p-4">
                    <div className="text-xs text-zinc-400">Leitura</div>
                    <div className="mt-2 text-sm font-semibold">
                      {divergence == null ? "—" : divergence <= 10 ? "Convergência alta: social acompanha o estrutural." : "Divergência: social está desalinhado do estrutural."}
                    </div>
                    <div className="mt-2 text-[11px] text-zinc-500">Sinal ≠ voto.</div>
                  </div>
                </div>
              )}
            </Card>

            <div className="grid gap-5 md:grid-cols-2">
              <Card title="Estrutural (decisório)" right={<Pill tone="core">Heurística V2</Pill>}>
                <div className="text-xs text-zinc-400">
                  Evidências e conflitos mudam snapshot/score. Social não toca aqui.
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  <input
                    className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                    value={evKind}
                    onChange={(e) => setEvKind(e.target.value)}
                    placeholder="kind"
                  />
                  <input
                    type="number"
                    min="1"
                    max="5"
                    className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                    value={evWeight}
                    onChange={(e) => setEvWeight(e.target.value)}
                    placeholder="weight"
                  />
                  <div className="text-xs text-zinc-500 flex items-center justify-end pr-1">peso 1–5</div>
                </div>

                <input
                  className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                  placeholder="source (link/referência/dataset)"
                  value={evSource}
                  onChange={(e) => setEvSource(e.target.value)}
                />
                <input
                  className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                  placeholder="note (opcional)"
                  value={evNote}
                  onChange={(e) => setEvNote(e.target.value)}
                />

                <div className="mt-3">
                  <Button variant="secondary" disabled={!selectedId || evSource.trim().length < 5} onClick={addEvidence}>
                    Adicionar evidência (gera snapshot)
                  </Button>
                </div>

                <textarea
                  className="mt-4 h-24 w-full resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                  placeholder="Descreva o conflito (contradição, viés, etc.)"
                  value={conflictDesc}
                  onChange={(e) => setConflictDesc(e.target.value)}
                />
                <div className="mt-3">
                  <Button variant="danger" disabled={!selectedId || conflictDesc.trim().length < 6} onClick={addConflict}>
                    Registrar conflito (gera snapshot)
                  </Button>
                </div>
              </Card>

              <Card title="Social (observável)" right={<Pill tone="social">Sem poder decisório</Pill>}>
                <div className="text-xs text-zinc-400">Comentários e reações: visíveis, sem poder decisório.</div>

                <input
                  className="mt-4 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Autor"
                />
                <textarea
                  className="mt-2 h-28 w-full resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-white/20"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="comentário"
                />
                <div className="mt-3">
                  <Button variant="primary" disabled={!selectedId || commentBody.trim().length < 2} onClick={postComment}>
                    Enviar comentário
                  </Button>
                </div>

                <div className="mt-5 space-y-3">
                  {(detail?.comments || []).map((c) => (
                    <div key={c.id} className="rounded-xl border border-white/10 bg-black/25 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-sm font-semibold">{c.author}</div>
                        <div className="text-[11px] text-zinc-500">{c.at}</div>
                      </div>
                      <div className="mt-1 text-sm text-zinc-200">{c.body}</div>

                      <div className="mt-3 flex items-center justify-between">
                        <div className="text-[11px] text-zinc-500">
                          {busyReact[c.id] ? "registrando reação..." : `reações: ${Object.values(c.reactions || {}).reduce((a, b) => a + (b || 0), 0)}`}
                        </div>
                        <div className="w-28">
                          <Button variant="ghost" disabled={!selectedId} onClick={() => loadDetail(selectedId).catch((e) => notify(String(e), "bad"))}>
                            sync
                          </Button>
                        </div>
                      </div>

                      <ReactionBar commentId={c.id} counts={c.reactions || {}} onReact={react} />
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <Card title="Timeline (estrutural)" right={<Pill tone="neutral">Snapshots ao longo do tempo</Pill>}>
              <div className="space-y-2">
                {(detail?.timeline || []).slice().reverse().map((s, idx) => (
                  <div key={`${s.id || idx}`} className="rounded-xl border border-white/10 bg-black/25 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-zinc-400">{s.at}</div>
                      <Pill tone="core">{s.state} · {s.score}</Pill>
                    </div>
                    <div className="mt-1 text-xs text-zinc-300">
                      evidências={s.evidencesCount} · conflitos={s.conflictsCount}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>

        <div className="mt-10 text-center text-[11px] text-zinc-600">
          DualTrace — Social é telemetria humana. Estrutural é o mecanismo decisório auditável.
        </div>
      </div>
    </div>
  );
}
