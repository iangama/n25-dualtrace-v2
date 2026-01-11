import React, { useEffect, useMemo, useState } from "react";

const api = {
  async getClaims() {
    const r = await fetch("/api/core/claims");
    return r.json();
  },
  async createClaim(payload) {
    const r = await fetch("/api/core/claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return r.json();
  },
  async addEvidence(claimId, payload) {
    const r = await fetch(`/api/core/claims/${claimId}/evidences`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return r.json();
  },
  async addConflict(claimId, payload) {
    const r = await fetch(`/api/core/claims/${claimId}/conflicts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return r.json();
  },
  async timeline(claimId) {
    const r = await fetch(`/api/core/claims/${claimId}/timeline`);
    return r.json();
  },
  async socialSummary(claimId) {
    const r = await fetch(`/api/social/claims/${claimId}/summary`);
    return r.json();
  },
  async view(claimId) {
    await fetch(`/api/social/claims/${claimId}/view`, { method: "POST" });
  },
  async comments(claimId) {
    const r = await fetch(`/api/social/claims/${claimId}/comments`);
    return r.json();
  },
  async addComment(claimId, payload) {
    const r = await fetch(`/api/social/claims/${claimId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return r.json();
  },
  async react(commentId, payload) {
    const r = await fetch(`/api/social/comments/${commentId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return r.json();
  }
};

function Badge({ children, tone = "zinc" }) {
  const map = {
    zinc: "bg-zinc-800/60 border-zinc-700/60 text-zinc-100",
    green: "bg-emerald-900/30 border-emerald-600/30 text-emerald-200",
    yellow: "bg-amber-900/30 border-amber-600/30 text-amber-200",
    red: "bg-rose-900/30 border-rose-600/30 text-rose-200",
    blue: "bg-sky-900/30 border-sky-600/30 text-sky-200"
  };
  return (
    <span className={`inline-flex items-center px-2 py-1 text-xs rounded-lg border ${map[tone] || map.zinc}`}>
      {children}
    </span>
  );
}

function scoreTone(score) {
  if (score >= 70) return "green";
  if (score <= 35) return "red";
  return "yellow";
}

function divergenceTone(d) {
  if (d <= 10) return "green";
  if (d <= 25) return "yellow";
  return "red";
}

function fmtDate(s) {
  try {
    const d = new Date(s);
    return d.toLocaleString("pt-BR");
  } catch {
    return s;
  }
}

export default function App() {
  const [claims, setClaims] = useState([]);
  const [active, setActive] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [social, setSocial] = useState(null);
  const [comments, setComments] = useState([]);

  const [newClaim, setNewClaim] = useState({ title: "", body: "" });
  const [ev, setEv] = useState({ kind: "link", source: "", note: "", weight: 1 });
  const [conf, setConf] = useState({ description: "" });
  const [cmt, setCmt] = useState({ author: "Anon", body: "" });

  async function refreshClaims() {
    const data = await api.getClaims();
    const list = data.claims || [];
    setClaims(list);
    if (!active && list[0]) setActive(list[0].id);
  }

  useEffect(() => { refreshClaims(); }, []);

  useEffect(() => {
    if (!active) return;
    (async () => {
      await api.view(active);
      const [t, s, c] = await Promise.all([
        api.timeline(active),
        api.socialSummary(active),
        api.comments(active)
      ]);
      setTimeline(t.snapshots || []);
      setSocial(s || null);
      setComments(c.comments || []);
    })();
  }, [active]);

  const activeClaim = useMemo(() => claims.find(c => c.id === active), [claims, active]);

  const structural = useMemo(() => {
    const last = timeline[timeline.length - 1];
    return last ? { score: last.score, state: last.state, rationale: last.rationale, at: last.createdAt } : null;
  }, [timeline]);

  const divergence = useMemo(() => {
    if (!structural || !social) return null;
    return Math.abs(structural.score - (social.socialScore ?? 50));
  }, [structural, social]);

  async function onCreateClaim(e) {
    e.preventDefault();
    const r = await api.createClaim(newClaim);
    setNewClaim({ title: "", body: "" });
    await refreshClaims();
    if (r.claimId) setActive(r.claimId);
  }

  async function onAddEvidence(e) {
    e.preventDefault();
    if (!active) return;
    await api.addEvidence(active, { ...ev, weight: Number(ev.weight) || 1 });
    setEv({ kind: "link", source: "", note: "", weight: 1 });
    const t = await api.timeline(active);
    setTimeline(t.snapshots || []);
  }

  async function onAddConflict(e) {
    e.preventDefault();
    if (!active) return;
    await api.addConflict(active, conf);
    setConf({ description: "" });
    const t = await api.timeline(active);
    setTimeline(t.snapshots || []);
  }

  async function onAddComment(e) {
    e.preventDefault();
    if (!active) return;
    await api.addComment(active, cmt);
    setCmt({ author: "Anon", body: "" });
    const [s, c] = await Promise.all([api.socialSummary(active), api.comments(active)]);
    setSocial(s || null);
    setComments(c.comments || []);
  }

  async function onReact(commentId, kind) {
    await api.react(commentId, { kind });
    const [s, c] = await Promise.all([api.socialSummary(active), api.comments(active)]);
    setSocial(s || null);
    setComments(c.comments || []);
  }

  return (
    <div className="min-h-screen">
      <header className="max-w-6xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-xl font-semibold">N25 (V2) — DualTrace</div>
            <div className="text-sm text-zinc-400">
              Estrutural decide. Social observa. Divergência vira sinal, não voto.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="blue">/api/core</Badge>
            <Badge tone="blue">/api/social</Badge>
            <Badge>/grafana</Badge>
            <Badge>/prometheus</Badge>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pb-10 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-4 glass rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <div className="font-semibold">Claims</div>
            <button
              onClick={refreshClaims}
              className="text-xs px-3 py-1 rounded-lg bg-zinc-800/70 border border-zinc-700/70 hover:bg-zinc-800"
            >
              Atualizar
            </button>
          </div>

          <div className="mt-3 space-y-2 max-h-[60vh] overflow-auto pr-1">
            {claims.map((c) => {
              const s = c.snapshots?.[0];
              const tone = s ? scoreTone(s.score) : "zinc";
              return (
                <button
                  key={c.id}
                  onClick={() => setActive(c.id)}
                  className={`w-full text-left rounded-xl p-3 border ${
                    c.id === active ? "border-zinc-500/60 bg-zinc-900/60" : "border-zinc-800/70 bg-zinc-950/30"
                  } hover:bg-zinc-900/40`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium truncate">{c.title}</div>
                    {s ? <Badge tone={tone}>{s.state} · {s.score}</Badge> : <Badge>sem snapshot</Badge>}
                  </div>
                  <div className="text-xs text-zinc-400 mt-1 truncate">{c.body}</div>
                </button>
              );
            })}
            {claims.length === 0 && <div className="text-sm text-zinc-400">Crie a primeira claim.</div>}
          </div>

          <div className="mt-4 pt-4 border-t border-zinc-800/70">
            <div className="font-semibold mb-2">Nova claim</div>
            <form onSubmit={onCreateClaim} className="space-y-2">
              <input
                value={newClaim.title}
                onChange={(e) => setNewClaim((p) => ({ ...p, title: e.target.value }))}
                placeholder="Título (3-140)"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
              />
              <textarea
                value={newClaim.body}
                onChange={(e) => setNewClaim((p) => ({ ...p, body: e.target.value }))}
                placeholder="Corpo (10-4000)"
                rows={4}
                className="w-full px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
              />
              <button className="w-full px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-600/30 hover:bg-emerald-600/25">
                Criar
              </button>
            </form>
          </div>
        </section>

        <section className="lg:col-span-8 space-y-4">
          <div className="glass rounded-2xl p-4">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
              <div>
                <div className="text-lg font-semibold">{activeClaim ? activeClaim.title : "Selecione uma claim"}</div>
                <div className="text-sm text-zinc-400 mt-1">{activeClaim ? activeClaim.body : ""}</div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {structural && (
                  <Badge tone={scoreTone(structural.score)}>
                    Estrutural: {structural.state} · {structural.score}
                  </Badge>
                )}
                {social && (
                  <Badge tone="blue">
                    Social: {social.socialScore} · views {social.views} · comments {social.commentsCount}
                  </Badge>
                )}
                {divergence != null && (
                  <Badge tone={divergenceTone(divergence)}>
                    Divergência: {divergence}
                  </Badge>
                )}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-3">
                <div className="text-xs text-zinc-400">Rationale (estrutural)</div>
                <div className="text-sm mt-1">{structural ? structural.rationale : "—"}</div>
                <div className="text-xs text-zinc-500 mt-2">{structural ? fmtDate(structural.at) : ""}</div>
              </div>

              <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-3">
                <div className="text-xs text-zinc-400">Reações (social)</div>
                <div className="text-sm mt-1">
                  {social ? (
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(social.reactions || {}).map(([k, v]) => (
                        <Badge key={k}>{k}: {v}</Badge>
                      ))}
                      {Object.keys(social.reactions || {}).length === 0 && <span className="text-zinc-500">—</span>}
                    </div>
                  ) : "—"}
                </div>
                <div className="text-xs text-zinc-500 mt-2">Observável, não decisório.</div>
              </div>

              <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-3">
                <div className="text-xs text-zinc-400">Leitura</div>
                <div className="text-sm mt-1">
                  {divergence == null ? "—" : divergence <= 10
                    ? "Convergência alta: social acompanha o estrutural."
                    : divergence <= 25
                      ? "Divergência média: sinal para investigação."
                      : "Divergência alta: possível ruído social / evidência faltando."}
                </div>
                <div className="text-xs text-zinc-500 mt-2">Sinal ≠ voto.</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="glass rounded-2xl p-4">
              <div className="font-semibold">Estrutural (decisório)</div>
              <div className="text-xs text-zinc-400 mt-1">
                Evidências e conflitos mudam snapshot/score. Social não toca aqui.
              </div>

              <form onSubmit={onAddEvidence} className="mt-3 space-y-2">
                <div className="flex gap-2">
                  <input
                    value={ev.kind}
                    onChange={(e) => setEv((p) => ({ ...p, kind: e.target.value }))}
                    className="w-1/3 px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
                    placeholder="kind"
                  />
                  <input
                    value={ev.weight}
                    onChange={(e) => setEv((p) => ({ ...p, weight: e.target.value }))}
                    className="w-1/3 px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
                    placeholder="weight (1-5)"
                  />
                  <div className="w-1/3 text-xs text-zinc-500 flex items-center">
                    Heurística V2
                  </div>
                </div>
                <input
                  value={ev.source}
                  onChange={(e) => setEv((p) => ({ ...p, source: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
                  placeholder="source (link/referência/dataset)"
                />
                <input
                  value={ev.note}
                  onChange={(e) => setEv((p) => ({ ...p, note: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
                  placeholder="note (opcional)"
                />
                <button className="w-full px-3 py-2 rounded-xl bg-sky-600/20 border border-sky-600/30 hover:bg-sky-600/25">
                  Adicionar evidência (gera snapshot)
                </button>
              </form>

              <form onSubmit={onAddConflict} className="mt-4 space-y-2">
                <textarea
                  value={conf.description}
                  onChange={(e) => setConf({ description: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
                  placeholder="Descreva o conflito (contradição, viés, etc.)"
                />
                <button className="w-full px-3 py-2 rounded-xl bg-rose-600/20 border border-rose-600/30 hover:bg-rose-600/25">
                  Registrar conflito (gera snapshot)
                </button>
              </form>
            </div>

            <div className="glass rounded-2xl p-4">
              <div className="font-semibold">Social (observável)</div>
              <div className="text-xs text-zinc-400 mt-1">
                Comentários e reações: visíveis, sem poder decisório.
              </div>

              <form onSubmit={onAddComment} className="mt-3 space-y-2">
                <input
                  value={cmt.author}
                  onChange={(e) => setCmt((p) => ({ ...p, author: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
                  placeholder="autor"
                />
                <textarea
                  value={cmt.body}
                  onChange={(e) => setCmt((p) => ({ ...p, body: e.target.value }))}
                  rows={4}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900/60 border border-zinc-800/70 outline-none"
                  placeholder="comentário"
                />
                <button className="w-full px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-600/30 hover:bg-emerald-600/25">
                  Enviar comentário
                </button>
              </form>

              <div className="mt-4 space-y-2 max-h-[36vh] overflow-auto pr-1">
                {comments.map((c) => (
                  <div key={c.id} className="rounded-2xl border border-zinc-800/70 bg-zinc-950/30 p-3">
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-medium">{c.author}</div>
                      <div className="text-xs text-zinc-500">{fmtDate(c.createdAt)}</div>
                    </div>
                    <div className="text-sm text-zinc-200 mt-1">{c.body}</div>
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      <button onClick={() => onReact(c.id, "like")} className="text-xs px-2 py-1 rounded-lg bg-zinc-800/60 border border-zinc-700/60 hover:bg-zinc-800">like</button>
                      <button onClick={() => onReact(c.id, "dislike")} className="text-xs px-2 py-1 rounded-lg bg-zinc-800/60 border border-zinc-700/60 hover:bg-zinc-800">dislike</button>
                      <button onClick={() => onReact(c.id, "laugh")} className="text-xs px-2 py-1 rounded-lg bg-zinc-800/60 border border-zinc-700/60 hover:bg-zinc-800">laugh</button>
                      <button onClick={() => onReact(c.id, "angry")} className="text-xs px-2 py-1 rounded-lg bg-zinc-800/60 border border-zinc-700/60 hover:bg-zinc-800">angry</button>
                      <span className="text-xs text-zinc-500">
                        reações: {(c.reactions || []).length}
                      </span>
                    </div>
                  </div>
                ))}
                {comments.length === 0 && <div className="text-sm text-zinc-500">Sem comentários ainda.</div>}
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-4">
            <div className="font-semibold">Timeline (estrutural)</div>
            <div className="text-xs text-zinc-400 mt-1">Snapshots ao longo do tempo.</div>
            <div className="mt-3 overflow-auto">
              <table className="w-full text-sm">
                <thead className="text-zinc-400">
                  <tr>
                    <th className="text-left py-2">Quando</th>
                    <th className="text-left py-2">Estado</th>
                    <th className="text-left py-2">Score</th>
                    <th className="text-left py-2">Rationale</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-200">
                  {timeline.map((t) => (
                    <tr key={t.id} className="border-t border-zinc-800/70">
                      <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(t.createdAt)}</td>
                      <td className="py-2 pr-3"><Badge tone={scoreTone(t.score)}>{t.state}</Badge></td>
                      <td className="py-2 pr-3">{t.score}</td>
                      <td className="py-2">{t.rationale}</td>
                    </tr>
                  ))}
                  {timeline.length === 0 && (
                    <tr><td className="py-3 text-zinc-500" colSpan={4}>Sem timeline (crie uma claim).</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </section>
      </main>
    </div>
  );
}
