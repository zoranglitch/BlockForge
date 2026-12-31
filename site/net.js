// Playing together, through Supabase Realtime (Broadcast), using the project in config.js.
// Supabase counts every message once when it is sent and once for each player who gets it. So nobody talks to everybody:
// one player's browser is the host. The others send their moves to the host alone, and the host sends everyone one bundle.
// If the host leaves, the next player takes over.
window.makeNet = (cfg, { onPeople, onNote, onPoke, onSay, onChat }) => {
  if (!cfg?.supabaseUrl || !cfg?.supabaseKey || !window.WebSocket) return null;
  const BUDGET = cfg.messagesPerSecond || 80, LINES = 90, DEAD = 5000;
  const url = cfg.supabaseUrl.replace(/\/+$/, '').replace(/^http/, 'ws') + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + encodeURIComponent(cfg.supabaseKey);
  const CHAT = ['Hi!', 'Follow me!', 'Nice one!', 'Help!', 'Oops!', 'Good game!']; let S = null;
  const sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now(), abc = 'abcdefghjkmnpqrstuvwxyz23456789', newId = (n = 6) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => abc[b % 31]).join('');
  const older = (a, b) => a.t < b.t || (a.t === b.t && a.i < b.i), guestName = n => /^Guest \d{4}$/.test(n) ? n : 'Guest';
  const raw = (s, o) => { if (s.ws?.readyState === 1) s.ws.send(JSON.stringify(o)); };
  const send = (s, topic, event, payload) => { if (s.lines.get(topic) === 'ok') raw(s, { topic, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: String(++s.ref), join_ref: s.refs.get(topic) }); };
  const join = (s, topic) => new Promise((ok, no) => { if (s.lines.get(topic) === 'ok') return ok(); const ref = String(++s.ref), t = setTimeout(() => no(new Error('slow')), 6000); s.refs.set(topic, ref); s.lines.set(topic, 'wait'); s.wait.set(ref, r => { clearTimeout(t); if (r === 'ok') { s.lines.set(topic, 'ok'); ok(); } else no(new Error('refused')); }); raw(s, { topic, event: 'phx_join', payload: { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } }, ref, join_ref: ref }); });
  const quit = (s, topic) => { if (!s.lines.has(topic)) return; raw(s, { topic, event: 'phx_leave', payload: {}, ref: String(++s.ref), join_ref: s.refs.get(topic) }); s.lines.delete(topic); };
  const upOf = (s, u) => s.topic + '-' + u, hosting = s => s.host === s.me.i;

  // ---- who is here ----
  const people = s => { if (S !== s || !s.ready) return; onPeople?.([...s.list.values()].sort((a, b) => older(a, b) ? -1 : 1).map(p => ({ net: p.i, c: p.c, name: nameOf(s, p), id: s.who.get(p.i)?.id, badges: s.who.get(p.i)?.badges || [], best: p.b, me: p.i === s.me.i })), s); };
  const nameOf = (s, p) => s.who.get(p.i)?.name || (p.i === s.me.i || cfg.trust?.() ? cfg.clean(p.n) : guestName(p.n));
  // Names and badges come from the database, so nobody can pretend to be someone else. A player shows up once we know who they are.
  const lookUp = s => s.look ||= (async () => { await sleep(s.tries ? 5000 : 60); s.look = null; const l = [...s.list.keys()]; try { for (const w of await Promise.race([cfg.people(s.id), sleep(1500).then(() => [])])) s.who.set(w.net, w); } catch {} if (S !== s) return; for (const i of l) s.known.add(i); paint(s); if (l.some(i => !s.who.has(i)) && s.tries++ < 3) lookUp(s); })();
  const take = (s, c, d) => { if (s.on.has(c)) BF.net.take(c, d); else { const h = s.held.get(c) || []; h.push(d); s.held.set(c, h.slice(-20)); } };
  const gone = (s, c) => { s.held.delete(c); if (s.on.delete(c)) BF.net.gone(c); };
  const paint = s => { if (S !== s) return; const own = s.list.get(s.me.i) || s.me; BF.net.me(true, own.c, hosting(s), nameOf(s, own)); for (const p of s.list.values()) if (p.i !== s.me.i && s.known.has(p.i)) { BF.net.peer(p.c, p.c, nameOf(s, p)); s.on.add(p.c); const h = s.held.get(p.c); if (h) { s.held.delete(p.c); for (const d of h) BF.net.take(p.c, d); } } people(s); };
  const setList = (s, rows) => {
    const next = new Map(); for (const r of rows) if (typeof r.i === 'string' && r.i.length < 20 && Number.isInteger(r.c) && r.c >= 0 && r.c < 250) next.set(r.i, { i: r.i, n: String(r.n || ''), t: +r.t || 0, c: r.c, u: String(r.u || '').slice(0, 20), b: Number.isFinite(r.b) ? r.b : undefined });
    let fresh = false; for (const p of s.list.values()) if (p.i !== s.me.i && next.get(p.i)?.c !== p.c) gone(s, p.c); for (const i of next.keys()) if (!s.list.has(i)) fresh = true;
    s.list = next; if (fresh) { s.tries = 0; lookUp(s); } paint(s);
  };
  const row = p => ({ i: p.i, n: p.n, t: p.t, c: p.c, u: p.u, ...(p.b != null && { b: p.b }) });

  // ---- being the host ----
  const freeColor = s => { const used = new Set([...s.list.values()].map(p => p.c)); let c = 0; while (used.has(c)) c++; return c; };
  const drop = (s, i) => { const p = s.list.get(i); if (!p || i === s.me.i) return; s.list.delete(i); s.seen.delete(i); gone(s, p.c); if (p.u && ![...s.list.values()].some(q => q.u === p.u)) quit(s, upOf(s, p.u)); s.news = true; paint(s); beat(s); };
  const addPlayer = async (s, m) => {
    const old = s.list.get(m.i); if (old?.u) { s.seen.set(m.i, now()); s.news = s.full = true; return; } if (!old && s.list.size >= s.size) return send(s, s.topic, 'full', { i: m.i });
    const lines = [...new Set([...s.list.values()].map(p => p.u).filter(Boolean))], u = lines.length < LINES ? newId(4) : lines[Math.random() * lines.length | 0];
    const p = { i: m.i, n: String(m.n || '').slice(0, 20), t: Math.max(+m.t || now(), s.me.t + 1), c: old ? old.c : freeColor(s), u, b: old?.b }; s.list.set(p.i, p); s.seen.set(p.i, now());
    try { await join(s, upOf(s, u)); } catch { s.list.delete(p.i); return; } if (S !== s) return; s.news = s.full = true; s.tries = 0; lookUp(s); paint(s); beat(s);
  };
  const beat = s => { clearTimeout(s.bt); s.bt = setTimeout(() => { if (S === s && hosting(s)) cfg.serverBeat(s.id, s.game, s.size, s.list.size, s.open)?.catch?.(() => {}); }, 600); };
  const becomeHost = async s => {
    s.host = s.me.i; s.news = s.full = true; s.out.clear(); const t = now(); for (const p of s.list.values()) s.seen.set(p.i, t);
    if (s.upMine) { quit(s, upOf(s, s.upMine)); s.upMine = null; } const own = s.list.get(s.me.i); if (own) own.u = '';
    for (const u of new Set([...s.list.values()].map(p => p.u).filter(Boolean))) join(s, upOf(s, u)).catch(() => {}); paint(s); beat(s);
  };
  const stepDown = (s, h) => { s.host = h; for (const t of [...s.lines.keys()]) if (t !== s.topic) quit(s, t); s.upMine = null; };
  const bundle = s => { // everything that happened since the last bundle
    const mine = BF.net.give(false), rows = [...s.out].map(([c, d]) => [c, d]); s.out.clear(); const own = s.list.get(s.me.i).c; if (mine && mine !== s.last) rows.push([own, mine]); s.last = mine.includes('\x1e') ? '' : mine;
    const o = { h: s.me.i, t: s.me.t, ms: Math.round(s.ms) }; if (rows.length) o.s = rows; if (s.says.length) o.e = s.says.splice(0); if (s.news) { o.r = [...s.list.values()].map(row); o.z = s.size; o.o = +s.open; } if (s.full) o.f = BF.net.give(true); s.news = s.full = false; return o;
  };

  // ---- messages ----
  const clean = d => typeof d === 'string' && d.length < 60000 && !cfg.bad.test(d);
  const sayFrom = (s, c, q) => { if (CHAT[q]) { onSay?.(c, CHAT[q]); BF.net.say(c, CHAT[q]); } };
  const heard = (s, topic, event, m) => {
    if (!m || typeof m !== 'object') return;
    if (topic !== s.topic) { // a player's own line to the host
      if (!hosting(s)) return; const p = s.list.get(m.i); if (!p || topic !== upOf(s, p.u)) return; s.seen.set(p.i, now()); p.h = !!m.h;
      if (event === 'bye') return drop(s, p.i); if (Number.isFinite(m.b) && m.b !== p.b) { p.b = m.b; s.news = true; people(s); }
      if (clean(m.d) && m.d) { take(s, p.c, m.d); const a = s.out.get(p.c); if (a) { const [S1, ...r1] = a.split('\x1e'), [S2, ...r2] = m.d.split('\x1e'); s.out.set(p.c, [S2, ...(S1[0] === 'S' ? r1 : [S1, ...r1]), ...r2].join('\x1e').slice(-20000)); } else s.out.set(p.c, m.d); }
      if (m.q != null && now() - (p.said || 0) > 700) { p.said = now(); s.says.push([p.c, m.q | 0]); sayFrom(s, p.c, m.q); } return;
    }
    if (event === 'hi' && typeof m.i === 'string' && m.i.length < 20 && m.i !== s.me.i) { if (hosting(s) && s.ready) addPlayer(s, m); return; }
    if (event === 'full' && m.i === s.me.i) { s.isFull = true; return; } if (event === 'poke') return onPoke?.(); if (event === 'chat') return onChat?.();
    if (event === 'bye' && m.i === s.host) { s.lost = 0; s.heard = 0; if (m.to === s.me.i) { if (!m.stay) { s.list.delete(m.i); gone(s, m.c); } becomeHost(s); } else s.heard = now() - DEAD + 700; return; }
    if (event !== 'k' || typeof m.h !== 'string') return;
    if (hosting(s) && m.h !== s.me.i) { if (older({ t: m.t, i: m.h }, s.me)) { stepDown(s, m.h); send(s, s.topic, 'hi', { i: s.me.i, n: s.me.n, t: s.me.t }); } else return; }
    s.host = m.h; s.heard = now(); if (m.ms >= 50 && m.ms <= 60000) s.ms = m.ms;
    if (Array.isArray(m.r)) { if (m.z >= 2 && m.z <= 250) s.size = m.z; s.open = !!m.o; const own = m.r.find(r => r.i === s.me.i); if (!own && s.ready && now() - (s.hiAt || 0) > 3000) { s.hiAt = now(); send(s, s.topic, 'hi', { i: s.me.i, n: s.me.n, t: s.me.t }); } if (own) { setList(s, m.r); if (own.u && own.u !== s.upMine) { if (s.upMine) quit(s, upOf(s, s.upMine)); s.upMine = own.u; join(s, upOf(s, own.u)).then(() => s.in()).catch(() => { s.upMine = null; }); } else if (own.u) s.in(); } }
    const own = s.list.get(s.me.i)?.c, hc = s.list.get(m.h)?.c; if (m.f && hc != null && clean(m.f)) take(s, hc, m.f);
    if (Array.isArray(m.s)) for (const [c, d] of m.s) if (c !== own && clean(d)) take(s, c, d); if (Array.isArray(m.e)) for (const [c, q] of m.e) if (c !== own) sayFrom(s, c, q);
  };
  const open = s => new Promise((ok, no) => {
    const ws = s.ws = new WebSocket(url), t = setTimeout(() => { no(new Error('slow')); ws.close(); }, 6000); s.lines = new Map(); s.refs = new Map(); s.wait = new Map();
    ws.onopen = () => join(s, s.topic).then(() => { clearTimeout(t); ok(); }, no);
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.event === 'phx_reply') { const w = s.wait.get(m.ref); if (w) { s.wait.delete(m.ref); w(m.payload?.status); } } else if (m.event === 'broadcast') heard(s, m.topic, m.payload?.event, m.payload?.payload); else if ((m.event === 'phx_error' || m.event === 'phx_close') && s.refs.get(m.topic) && s.lines.has(m.topic)) ws.close(); };
    ws.onerror = () => {}; ws.onclose = () => { clearTimeout(t); no(new Error('closed')); if (S === s && s.ready && s.ws === ws) { s.slow = Math.min(5, s.slow * 1.4); again(s); } };
  });
  const again = async s => { for (let k = 1; S === s; k++) { await sleep(Math.min(15000, 700 * k * k * (.7 + Math.random() * .6))); if (S !== s) return; try { const was = hosting(s); await open(s); s.upMine = null; s.heard = now(); if (was) becomeHost(s); else send(s, s.topic, 'hi', { i: s.me.i, n: s.me.n, t: s.me.t }); return; } catch {} } };

  // ---- the clock ----
  const tick = s => {
    if (S !== s) return; const t = now(), N = s.list.size; if (t - s.hb > 20000) { s.hb = t; raw(s, { topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++s.ref) }); } s.slow = Math.max(1, s.slow * .9995);
    if (hosting(s)) {
      for (const [i, at] of s.seen) if (i !== s.me.i && t - at > 26000) drop(s, i); if (t - s.sb > 20000) { s.sb = t; beat(s); }
      s.ms = Math.max(100, (N < 2 ? 1 : 2 * (Math.min(N - 1, s.busy + 1)) + N) * 1000 / BUDGET) * s.slow; if (t - s.sent < (N === 1 ? 1500 : s.ms)) return;
      s.busy = s.out.size; const o = bundle(s); if (N === 1 && !o.r) return; if (!o.s && !o.r && !o.f && !o.e && t - s.sent < 2000) return; s.sent = t; send(s, s.topic, 'k', o);
    } else {
      if (t - s.heard > DEAD) { const rest = [...s.list.values()].filter(p => p.i !== s.host).sort((a, b) => older(a, b) ? -1 : 1), k = rest.findIndex(p => p.i === s.me.i); if (t - s.heard > DEAD + k * 1500) { const h = s.list.get(s.host); if (h) { s.list.delete(s.host); gone(s, h.c); } becomeHost(s); } return; }
      if (!s.upMine || t - s.sent < s.ms) return; const d = BF.net.give(false), nb = s.me.b !== s.sentB, h = document.hidden; if (d === s.last && !nb && s.say == null && h === s.sentH && t - s.sent < 9000) return;
      s.last = d.includes('\x1e') ? '' : d; s.sent = t; s.sentB = s.me.b; s.sentH = h; const o = { i: s.me.i, d }; if (nb) o.b = s.me.b; if (h) o.h = 1; if (s.say != null) { o.q = s.say; s.say = null; } send(s, upOf(s, s.upMine), 's', o);
    }
  };
  // Browsers slow down hidden tabs, so a hidden host hands over to someone who is looking
  document.addEventListener('visibilitychange', () => { const s = S; if (!s || !document.hidden || !hosting(s) || s.list.size < 2) return; const to = [...s.list.values()].filter(p => p.i !== s.me.i && !p.h).sort((a, b) => older(a, b) ? -1 : 1)[0]; if (to) pass(s, to, true); });
  const pass = (s, to, stay) => { if (S === s && s.news) send(s, s.topic, 'k', bundle(s)); send(s, s.topic, 'bye', { i: s.me.i, c: s.list.get(s.me.i)?.c, to: to.i, ...(stay && { stay: 1 }) }); if (stay) { stepDown(s, to.i); s.heard = now(); setTimeout(() => { if (S === s) send(s, s.topic, 'hi', { i: s.me.i, n: s.me.n, t: s.me.t }); }, 500); } };
  const leaveRoom = s => { if (hosting(s) && s.ready) { const to = [...s.list.values()].filter(p => p.i !== s.me.i).sort((a, b) => (!!a.h - !!b.h) || (older(a, b) ? -1 : 1))[0]; if (to) pass(s, to); else cfg.serverBeat(s.id, s.game, s.size, 0, s.open)?.catch?.(() => {}); } else if (s.upMine) send(s, upOf(s, s.upMine), 'bye', { i: s.me.i }); clearInterval(s.beat); s.ws?.close(); };
  const net = {
    chat: CHAT, newId, get room() { return S; },
    // Joins a server. If nobody is in it, this player opens it.
    async join({ game, server, size = 50, open: isOpen = true, name }) {
      net.leave(); const me = { i: newId(8), n: name, t: now(), c: 0 }, s = S = { id: server, game, size, open: isOpen, me, topic: 'realtime:bf2-' + server, list: new Map(), who: new Map(), known: new Set([me.i]), on: new Set(), held: new Map(), seen: new Map(), out: new Map(), says: [], ref: 0, sent: 0, sb: now(), hb: now(), heard: now(), ms: 150, slow: 1, busy: 0, tries: 0, last: '', host: null };
      BF.net.reset(); await cfg.beat?.(me.i, server); if (S !== s) return null;
      try { await open(s); } catch { if (S === s) { S = null; BF.net.reset(); } onNote?.('Couldn\'t reach the other players, so you\'re playing alone.'); return null; }
      if (S !== s) { s.ws.close(); return null; } const inside = new Promise(r => { s.in = () => { for (const p of s.list.values()) if (!s.known.has(p.i)) return lookUp(s).then(r); r(); }; }); let got = false; inside.then(() => { got = true; });
      for (let k = 0; k < 2 && !got && !s.isFull; k++) { send(s, s.topic, 'hi', { i: me.i, n: me.n, t: me.t }); await Promise.race([inside, sleep(s.host ? 2500 : 1300)]); if (S !== s) return null; if (!s.host) break; }
      if (s.isFull) { S = null; s.ws.close(); BF.net.reset(); return 'full'; }
      if (!got) { s.list.set(me.i, me); s.ready = true; await becomeHost(s); } s.ready = true; paint(s); lookUp(s); s.beat = setInterval(() => tick(s), 33); return s;
    },
    leave() { const s = S; S = null; if (s) { leaveRoom(s); if (BF.ready) BF.net.reset(); onPeople?.([], null); } },
    best(n) { if (S && !(S.me.b >= n)) { S.me.b = n; const p = S.list.get(S.me.i); if (p) p.b = n; if (hosting(S)) S.news = true; people(S); } },
    say(q) { const s = S; if (!s || !CHAT[q] || now() - (s.said || 0) < 900) return; s.said = now(); BF.net.say(-1, CHAT[q]); if (hosting(s)) s.says.push([s.list.get(s.me.i).c, q]); else s.say = q; },
    chatted() { if (S) send(S, S.topic, 'chat', {}); }, poke() { if (S) send(S, S.topic, 'poke', {}); }, look() { if (S) { S.tries = 0; lookUp(S); } },
  };
  addEventListener('pagehide', () => net.leave()); return net;
};
