// Where games and accounts are kept. Three homes with the same set of functions:
//   Supabase (your own database, set in config.js), the claude.ai page, or just this browser.
window.makeBackend = async () => {
  const cfg = window.BF_CONFIG || {}, ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };

  if (cfg.supabaseUrl && cfg.supabaseKey) {
    const base = cfg.supabaseUrl.replace(/\/+$/, ''); let ses = ls.get('bf-session', null), me = null, busy = null;
    const keep = s => { ses = s && { a: s.access_token, r: s.refresh_token, x: Date.now() + (s.expires_in - 60) * 1000, id: s.user.id }; ls.set('bf-session', ses); };
    const nice = m => /duplicate key.*(profiles_name)|Database error saving new user/i.test(m) ? 'That name is taken or not allowed. Try another one.' : /Invalid login/i.test(m) ? 'That name or email and password don\'t match.' : /already registered/i.test(m) ? 'That name or email already has an account. Try logging in.' : /not confirmed/i.test(m) ? 'Check your email and press the link in it first.' : /Failed to fetch|NetworkError/i.test(m) ? 'Can\'t reach the server. Check your internet.' : m;
    const call = async (path, opt = {}, retry = true) => {
      if (ses && Date.now() > ses.x && !path.startsWith('/auth/')) await fresh();
      let r; try { r = await fetch(base + path, { ...opt, headers: { apikey: cfg.supabaseKey, ...(ses && !path.includes('grant_type') && { Authorization: 'Bearer ' + ses.a }), 'Content-Type': 'application/json', ...opt.headers } }); } catch (e) { throw new Error(nice(e.message)); }
      if (r.status === 401 && ses && retry && !path.startsWith('/auth/')) { await fresh(); return call(path, opt, false); }
      const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch {}
      if (!r.ok) throw new Error(nice(d?.msg || d?.message || d?.error_description || 'Something went wrong (' + r.status + ')')); return d;
    };
    const fresh = () => busy ??= (async () => { try { keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: ses.r }) })); } catch (e) { if (!/internet/.test(e.message)) { keep(null); me = null; } } finally { busy = null; } })();
    const post = (p, b, h) => call(p, { method: 'POST', body: JSON.stringify(b), headers: h }), q = encodeURIComponent;
    const nameHost = 'zoranglitch.github.io', nameMail = n => n.toLowerCase() + '@' + nameHost;
    const who = async () => { me = null; if (ses) { const [p] = await call('/rest/v1/profiles?select=id,name,admin&id=eq.' + ses.id); if (p) me = p; } return me; };
    try { await who(); } catch {}
    const rpc = (n, a = {}) => post('/rest/v1/rpc/' + n, a); let social = null; try { await rpc('server_list', { g: 'x' }); social = {
      beat: (n, g, s) => me && rpc('beat', { n, g, s }), gone: () => me && fetch(base + '/rest/v1/rpc/gone', { method: 'POST', body: '{}', keepalive: true, headers: { apikey: cfg.supabaseKey, Authorization: 'Bearer ' + ses.a, 'Content-Type': 'application/json' } }).catch(() => {}),
      people: s => rpc('server_people', { s }), serverBeat: (i, g, z, c, o) => rpc('server_beat', { i, g, z, c, o }), servers: g => rpc('server_list', { g }), badges: async ids => Object.fromEntries((await rpc('badge_map', { ids })).map(b => [b.id, b.badges])),
      card: n => rpc('player_card', { n }), friendAsk: t => rpc('friend_ask', { t }), friendAnswer: (t, yes) => rpc('friend_answer', { t, yes }), unfriend: t => rpc('friend_remove', { t }), friends: () => rpc('friend_list'),
      notes: () => rpc('note_list'), notesSeen: () => rpc('notes_seen'), askVerify: () => rpc('ask_verify'), answerVerify: (t, yes) => rpc('answer_verify', { t, yes }), setBadge: (t, b, give) => rpc('set_badge', { t, b, give }), ban: (t, minutes, why) => rpc('ban_player', { t, minutes, why }), unban: t => rpc('unban_player', { t }),
    }; try { await rpc('chat_list', { s: 'x', after: 0 }); social.chat = { send: (s, t) => rpc('chat_send', { s, t }), list: (s, after) => rpc('chat_list', { s, after }), report: m => rpc('chat_report', { m }), remove: m => rpc('chat_remove', { m }) }; } catch {} try { await rpc('ember_shop'); social.embers = { shop: () => rpc('ember_shop'), mine: () => rpc('my_embers'), daily: () => rpc('ember_daily'), link: (c, l) => rpc('ember_link', { c, l }), give: (t, n) => rpc('ember_give', { t, n }) }; await rpc('item_list', { q: '', k: '-', newest: true, page: 0 }); social.market = { list: (q, k, newest, page) => rpc('item_list', { q, k, newest, page }), mine: () => rpc('item_mine'), get: i => rpc('item_get', { i }), make: o => rpc('item_make', o), judge: (i, yes) => rpc('item_judge', { i, yes }), edit: (i, c, s) => rpc('item_edit', { i, c, s }), remove: i => rpc('item_remove', { i }), buy: (i, c) => rpc('item_buy', { i, c }), wear: ids => rpc('wear_set', { ids }), avatars: ids => rpc('avatars', { ids }), models: ids => rpc('item_models', { ids }), passes: g => rpc('pass_list', { g }), passSave: (p, g, n, a, c, s) => rpc('pass_save', { p, g, n, a, c, s }), passBuy: (p, c) => rpc('pass_buy', { p, c }), donate: (g, t, n) => rpc('donate', { g, t, n }), raised: ids => rpc('raised', { ids }) }; if (me) await rpc('save_list', { g: '-' }); social.saves = { list: g => rpc('save_list', { g }), put: (g, d, last) => last ? fetch(base + '/rest/v1/rpc/save_put', { method: 'POST', body: JSON.stringify({ g, d }), keepalive: true, headers: { apikey: cfg.supabaseKey, Authorization: 'Bearer ' + ses.a, 'Content-Type': 'application/json' } }) : rpc('save_put', { g, d }) }; } catch {} } catch {}
    return { social,
      kind: 'supabase', get me() { return me; }, accounts: true,
      // An email is optional. Without one, Supabase gets the player's name @ nameHost, which isn't a real mailbox (update-7.sql has the same address)
      async needsMail() { try { return !(await call('/auth/v1/settings')).mailer_autoconfirm; } catch { return false; } },
      async signup(name, email, password) { const s = await post('/auth/v1/signup', { email: email || nameMail(name), password, data: { name } }); if (!s.access_token) return 'confirm'; keep(s); await who(); },
      async login(id, password) {
        const go = email => post('/auth/v1/token?grant_type=password', { email, password }); let s; id = id.trim();
        if (id.includes('@')) s = await go(id);
        else try { s = await go(nameMail(id)); } catch (e) { if (!/don't match/.test(e.message)) throw e; let m = ''; try { m = await rpc('login_mail', { n: id, p: password }); } catch {} if (m === 'wait') throw new Error('Too many wrong tries. Wait 15 minutes.'); if (!m?.includes('@')) throw e; s = await go(m); }
        keep(s); await who();
      },
      email: () => rpc('my_email'), async setEmail(e, p) { const r = await rpc('email_set', { e, p }); if (r !== 'ok') throw new Error(r + '.'); },
      async setPassword(old, now) { try { await this.login((await rpc('my_email')) || me.name, old); } catch (e) { throw new Error(/don't match/.test(e.message) ? 'That password isn\'t right.' : e.message); } await call('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: now, current_password: old }) }); },
      async logout() { try { await post('/auth/v1/logout', {}); } catch {} keep(null); me = null; },
      list: () => call('/rest/v1/game_list?select=*&order=made.desc&limit=300'),
      stats: async () => Object.fromEntries((await call('/rest/v1/stats?select=*&game=in.(' + window.BF_GAMES.map(g => g.id) + ')')).map(s => [s.game, s])),
      text: async id => (await call('/rest/v1/games?select=body&id=eq.' + q(id)))[0]?.body,
      publish: async (g, id) => { if (!social) { g = { ...g }; delete g.size; if (g.cat === 'Party') g.cat = 'Other'; } if (id) { await call('/rest/v1/games?id=eq.' + q(id), { method: 'PATCH', body: JSON.stringify({ ...g, updated: new Date().toISOString() }) }); return id; } return (await post('/rest/v1/games?select=id', g, { Prefer: 'return=representation' }))[0].id; },
      remove: id => call('/rest/v1/games?id=eq.' + q(id), { method: 'DELETE' }),
      myLikes: async () => me ? (await call('/rest/v1/likes?select=game')).map(l => l.game) : [],
      like: (g, on) => on ? post('/rest/v1/likes', { game: g }) : call('/rest/v1/likes?game=eq.' + q(g) + '&who=eq.' + me.id, { method: 'DELETE' }),
      play: g => post('/rest/v1/rpc/add_play', { g }), score: (g, s) => me && post('/rest/v1/rpc/add_score', { g, s }),
      top: g => call('/rest/v1/score_list?select=by,score,who&order=score.desc&limit=10&game=eq.' + q(g)),
      report: (g, why) => post('/rest/v1/reports', { game: g, why }), reports: () => call('/rest/v1/reports?select=id,game,why,at&order=at.desc&limit=100'), clear: id => call('/rest/v1/reports?id=eq.' + id, { method: 'DELETE' }),
    };
  }

  const late = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms, null))]);
  if (window.claude?.use) {
    const [db, user] = await Promise.all([late(window.claude.use('db'), 9000), late(window.claude.use('user'), 9000)]);
    if (db) {
      const id = (user && await user.id?.()) || 'someone', can = user ? (await user.can?.('data.write')) !== false : true; let myName = 'You';
      const names = async ids => { try { return (user && await user.profiles([...new Set(ids)])) || {}; } catch { return {}; } }; myName = (await names([id]))[id]?.name || 'You';
      const all = async c => (await db.collection(c).get()).docs.map(d => ({ id: d.id, ...d.data() })), one = async p => { const s = await db.doc(p).get(); return s.exists ? s.data() : null; };
      const no = () => { throw new Error('Only this page\'s owner can save here. Everyone else can play.'); }, w = f => async (...a) => { if (!can) no(); try { return await f(...a); } catch (e) { if (/permission|denied|forbid/i.test(e.message)) no(); throw e; } };
      const bump = async (g, k, n) => { const s = await one('stats/' + g) || {}; await db.doc('stats/' + g).set({ plays: s.plays || 0, likes: s.likes || 0, [k]: Math.max(0, (s[k] || 0) + n) }); };
      return {
        kind: 'claude', me: can ? { id, name: myName, admin: false } : null, accounts: false,
        async list() { const [g, s] = await Promise.all([all('games'), all('stats')]), m = Object.fromEntries(s.map(x => [x.id, x])), n = await names(g.map(x => x.owner)); return g.map(x => ({ ...x, by: n[x.owner]?.name || 'Someone', plays: m[x.id]?.plays || 0, likes: m[x.id]?.likes || 0 })).sort((a, b) => a.made < b.made ? 1 : -1); },
        stats: async () => Object.fromEntries((await all('stats')).map(s => [s.id, s])), text: async g => (await one('bodies/' + g))?.body,
        publish: w(async (g, gid) => { const { body, ...m } = g, old = gid && await one('games/' + gid); gid ||= crypto.randomUUID(); await db.doc('bodies/' + gid).set({ body }); await db.doc('games/' + gid).set({ ...m, owner: id, made: old?.made || new Date().toISOString() }); return gid; }),
        remove: w(async g => { await db.doc('games/' + g).delete(); await db.doc('bodies/' + g).delete(); }),
        myLikes: async () => ls.get('bf-likes', []), like: w(async (g, on) => { const l = new Set(ls.get('bf-likes', [])); on ? l.add(g) : l.delete(g); await bump(g, 'likes', on ? 1 : -1); ls.set('bf-likes', [...l]); }),
        play: async g => { if (can) await bump(g, 'plays', 1); }, score: async (g, s) => { if (!can) return; const p = 'scores/' + g, o = await one(p) || {}; if (!(o[id] >= s)) await db.doc(p).set({ ...o, [id]: s }); },
        top: async g => { const o = await one('scores/' + g) || {}, l = Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 10), n = await names(l.map(x => x[0])); return l.map(([k, s]) => ({ who: k, by: n[k]?.name || 'Someone', score: s })); },
        report: null, reports: async () => [],
      };
    }
  }

  // Only this browser
  const D = () => ls.get('bf-local', { games: [], stats: {}, scores: {} }), put = d => { if (!ls.set('bf-local', d)) throw new Error('This browser has no room left. Unpublish something first.'); };
  const bump = (g, k, n) => { const d = D(), s = d.stats[g] ??= { plays: 0, likes: 0 }; s[k] = Math.max(0, s[k] + n); put(d); };
  return {
    kind: 'local', me: { id: 'me', name: 'You', admin: false }, accounts: false,
    list: async () => { const d = D(); return d.games.map(({ body, ...g }) => ({ ...g, by: 'You', owner: 'me', ...(d.stats[g.id] || { plays: 0, likes: 0 }) })).reverse(); }, stats: async () => D().stats, text: async id => D().games.find(g => g.id === id)?.body,
    publish: async (g, id) => { const d = D(), o = d.games.find(x => x.id === id); if (o) Object.assign(o, g); else d.games.push({ ...g, id: id = 'g' + Date.now().toString(36), made: new Date().toISOString() }); put(d); return id; },
    remove: async id => { const d = D(); d.games = d.games.filter(g => g.id !== id); put(d); }, myLikes: async () => ls.get('bf-likes', []),
    like: async (g, on) => { const l = new Set(ls.get('bf-likes', [])); on ? l.add(g) : l.delete(g); ls.set('bf-likes', [...l]); bump(g, 'likes', on ? 1 : -1); }, play: async g => bump(g, 'plays', 1),
    score: async (g, s) => { const d = D(); if (!(d.scores[g] >= s)) { d.scores[g] = s; put(d); } }, top: async g => { const s = D().scores[g]; return s == null ? [] : [{ by: 'You', who: 'me', score: s }]; }, report: null, reports: async () => [],
  };
};
