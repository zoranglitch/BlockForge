// Playing together. Players in the same game talk through Supabase Realtime (Broadcast), using the project in config.js.
// The free plan carries 100 messages a second for the whole site, so rooms are small and quiet players send almost nothing.
window.makeNet = (cfg, { onPeople, onNote }) => {
  if (!cfg?.supabaseUrl || !cfg?.supabaseKey || !window.WebSocket) return null;
  const MAX = Math.min(8, Math.max(2, cfg.roomSize || 4)), BUDGET = cfg.messagesPerSecond || 64;
  const url = cfg.supabaseUrl.replace(/\/+$/, '').replace(/^http/, 'ws') + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + encodeURIComponent(cfg.supabaseKey);
  const CHAT = ['Hi!', 'Follow me!', 'Nice one!', 'Help!', 'Oops!', 'Good game!'], COLORS = ['#ffa826', '#409eff', '#5cd166', '#ff6b8c', '#a873ff', '#33d9d9', '#ffdb40', '#f2f2ff'];
  let S = null; // the room we're in
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const send = (s, event, payload) => { if (s.ws?.readyState === 1 && s.joined) s.ws.send(JSON.stringify({ topic: s.topic, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: String(++s.ref), join_ref: s.jref })); };
  const older = (a, b) => a.t < b.t || (a.t === b.t && a.id < b.id);
  const everyone = s => [s.me, ...s.peers.values()], host = s => everyone(s).reduce((a, b) => older(a, b) ? a : b) === s.me;
  const tellMe = s => { if (S === s) BF.net.me(true, s.me.c, host(s), s.me.n); };
  const people = s => { if (S === s && s.ready) onPeople?.(everyone(s).map(p => ({ name: p.n, color: COLORS[p.c], best: p.b, me: p === s.me })), s); };
  const hello = (s, full) => ({ i: s.me.id, n: s.me.n, t: s.me.t, c: s.me.c, b: s.me.b, ...(full && { f: 1 }) });
  const drop = (s, id) => { const p = s.peers.get(id); if (!p) return; s.peers.delete(id); if (S === s) BF.net.gone(p.k); tellMe(s); people(s); };
  const freeColor = s => { const used = new Set([...s.peers.values()].map(p => p.c)); for (let c = 0; c < 8; c++) if (!used.has(c)) return c; return 0; };
  const heard = (s, event, m) => {
    if (!m || typeof m.i !== 'string' || m.i.length > 24 || m.i === s.me.id) return; if (event === 'bye') return drop(s, m.i);
    let p = s.peers.get(m.i); const name = cfg.clean(m.n), fresh = !p;
    if (!p) { const used = new Set([...s.peers.values()].map(q => q.k)); let k = 0; while (used.has(k)) k++; if (k > 7) return; p = { id: m.i, k }; s.peers.set(m.i, p); }
    const c = m.c >= 0 && m.c < 8 ? m.c | 0 : 0, b = typeof m.b === 'number' && isFinite(m.b) ? m.b : undefined, changed = fresh || p.n !== name || p.c !== c || p.b !== b;
    p.n = name; p.t = +m.t || 0; p.c = c; p.b = b; p.seen = Date.now();
    if (changed) { BF.net.peer(p.k, c, name); if (p.c === s.me.c && older(p, s.me)) s.me.c = freeColor(s); tellMe(s); people(s); }
    if (typeof m.d === 'string' && m.d.length < 40000 && !cfg.bad.test(m.d)) BF.net.take(p.k, m.d);
    if (event === 'chat' && CHAT[m.q]) BF.net.say(p.k, CHAT[m.q]);
    if (event === 'hi') setTimeout(() => { if (S !== s) return; send(s, 'here', { ...hello(s), d: host(s) || s.peers.size < 2 ? BF.net.give(true) : '' }); }, 40 + Math.random() * 160);
  };
  const connect = s => new Promise((ok, no) => {
    const ws = s.ws = new WebSocket(url); s.joined = false; s.jref = String(++s.ref); const t = setTimeout(() => { no(new Error('slow')); ws.close(); }, 6000);
    ws.onopen = () => ws.send(JSON.stringify({ topic: s.topic, event: 'phx_join', payload: { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } }, ref: s.jref, join_ref: s.jref }));
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.topic !== s.topic) return; if (m.event === 'phx_reply' && m.ref === s.jref) { clearTimeout(t); if (m.payload?.status === 'ok') { s.joined = true; ok(); } else { no(new Error(JSON.stringify(m.payload?.response || 'refused'))); ws.close(); } } else if (m.event === 'broadcast') heard(s, m.payload?.event, m.payload?.payload); else if (m.event === 'phx_error' || m.event === 'phx_close') ws.close(); };
    ws.onerror = () => {}; ws.onclose = () => { clearTimeout(t); no(new Error('closed')); if (S === s && s.joined && s.ws === ws) { s.joined = false; s.slow = Math.min(4, s.slow * 1.5); again(s); } };
  });
  const again = async s => { for (let i = 1; S === s; i++) { await sleep(Math.min(15000, 800 * i * i)); if (S !== s) return; try { await connect(s); send(s, 'hi', hello(s)); return; } catch {} } };
  const leaveRoom = s => { send(s, 'bye', { i: s.me.id }); clearInterval(s.beat); s.ws?.close(); };
  const tick = s => {
    if (S !== s) return; const now = Date.now(), N = s.peers.size + 1;
    if (now - s.hb > 20000) { s.hb = now; if (s.ws?.readyState === 1) s.ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++s.ref) })); }
    for (const [id, p] of s.peers) if (now - p.seen > 12000) drop(s, id);
    if (!s.ready || !s.joined || now - s.sent < (N === 1 ? 1000 : Math.max(100, N * N * 1000 / BUDGET) * s.slow)) return;
    const d = BF.net.give(false); if (d === s.last && now - s.sent < 3000) return; s.last = d.includes('\x1e') ? '' : d; s.sent = now; s.slow = Math.max(1, s.slow * .999); send(s, 's', { ...hello(s), d });
  };
  const net = {
    max: MAX, chat: CHAT, get room() { return S; },
    // Finds a room with space (or a friend's room), then waits until we know who is there.
    async join(game, name, code) {
      net.leave(); const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join(''), me = { id, n: name, t: Date.now(), c: 0 };
      for (let k = 1; k <= 12; k++) {
        const s = S = { game, code, me, k, topic: 'realtime:bf-' + (code ? 'p-' + code + '-' : k + '-') + game, peers: new Map(), ref: 0, sent: 0, hb: Date.now(), slow: 1, ready: false, last: '' };
        BF.net.reset(); try { await connect(s); } catch (e) { if (S === s) { S = null; BF.net.reset(); } onNote?.('Couldn\'t reach the other players, so you\'re playing alone.'); return null; }
        if (S !== s) { s.ws.close(); return null; } send(s, 'hi', hello(s)); await sleep(1100); if (S !== s) return null;
        if ([...s.peers.values()].filter(p => older(p, me)).length >= MAX) { S = null; leaveRoom(s); if (code) { BF.net.reset(); onNote?.('That room is full, so you\'re playing alone.'); return null; } continue; }
        me.c = freeColor(s); const same = new Set([...s.peers.values()].map(p => p.n)); if (same.has(me.n)) { let q = 2; while (same.has(name + ' ' + q)) q++; me.n = name + ' ' + q; }
        s.ready = true; tellMe(s); people(s); s.beat = setInterval(() => tick(s), 33); send(s, 's', hello(s)); return s;
      }
      S = null; BF.net.reset(); return null;
    },
    leave() { const s = S; S = null; if (s) { leaveRoom(s); if (BF.ready) BF.net.reset(); onPeople?.([], null); } },
    best(n) { if (S && !(S.me.b >= n)) { S.me.b = n; people(S); } },
    say(q) { if (!S || !CHAT[q] || Date.now() - (S.said || 0) < 900) return; S.said = Date.now(); BF.net.say(-1, CHAT[q]); send(S, 'chat', { ...hello(S), q }); },
  };
  addEventListener('pagehide', () => net.leave()); return net;
};
