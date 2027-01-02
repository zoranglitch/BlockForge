// BlockForge engine for the browser. BF.start(canvas) once, then BF.load(gameText, mode).
// mode: 'edit' (the full maker), 'play' (a finished game), 'show' (just the world, for pictures).
window.BF = (() => {
  let ex, mem, gl, canvas, ac = null, running = false, started = null, scale = 1, locked = false, wantLock = false, lastDown = 0;
  const td = new TextDecoder(), te = new TextEncoder(), on = {};          // on.event(kind, text), on.score(n), on.msg(text)
  const u8 = () => new Uint8Array(mem.buffer), str = (p, n) => td.decode(u8().slice(p, p + n));
  const cstr = p => { const m = u8(); let e = p; while (m[e]) e++; return td.decode(m.slice(p, e)); };
  const withStr = (s, f) => { const b = te.encode(s), p = ex.mem(b.length + 1); u8().set(b, p); u8()[p + b.length] = 0; const r = f(p, b.length); ex.unmem(p); return r; };
  // ---- graphics: the engine speaks OpenGL, the browser speaks WebGL2 ----
  const O = [null], add = o => { O.push(o); return O.length - 1; }, locs = new Map(); let nLoc = 1; const L = [null];
  const gen = make => (n, p) => { const v = new Uint32Array(mem.buffer, p, n); for (let i = 0; i < n; i++) v[i] = add(make()); };
  const f32 = (p, n) => new Float32Array(mem.buffer, p, n);
  const px = (p, type, n) => !p ? null : type === 0x1401 ? new Uint8Array(mem.buffer, p, n) : f32(p, n);
  const G = {
    Clear: a => gl.clear(a), ClearColor: (a, b, c, d) => gl.clearColor(a, b, c, d), Enable: a => gl.enable(a), Disable: a => gl.disable(a),
    Viewport: (a, b, c, d) => gl.viewport(a, b, c, d), Scissor: (a, b, c, d) => gl.scissor(a, b, c, d), BlendFunc: (a, b) => gl.blendFuncSeparate(a, b, gl.ONE, gl.ONE_MINUS_SRC_ALPHA),
    DepthMask: a => gl.depthMask(!!a), DepthFunc: a => gl.depthFunc(a), CullFace: a => gl.cullFace(a), PolygonOffset: (a, b) => gl.polygonOffset(a, b),
    GenTextures: gen(() => gl.createTexture()), DeleteTextures() {}, BindTexture: (a, b) => gl.bindTexture(a, O[b]), TexParameteri: (a, b, c) => gl.texParameteri(a, b, c), TexParameterfv() {}, PixelStorei: (a, b) => gl.pixelStorei(a, b),
    GenerateMipmap: a => gl.generateMipmap(a), TexImage2D: (t, l, i, w, h, b, f, ty, p) => gl.texImage2D(t, l, i, w, h, b, f, ty, px(p, ty, w * h * (f === 0x1908 ? 4 : 1))), ReadPixels() {},
    DrawArrays: (a, b, c) => gl.drawArrays(a, b, c), GetString: () => 0, GetError: () => gl.getError(), GetIntegerv: (a, p) => { new Int32Array(mem.buffer, p, 1)[0] = gl.getParameter(a); }, ActiveTexture: a => gl.activeTexture(a),
    CreateShader: a => add(gl.createShader(a)), ShaderSource: (s, n, pp) => gl.shaderSource(O[s], cstr(new Uint32Array(mem.buffer, pp, 1)[0]).replace('#version 330 core', '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;')), CompileShader: s => gl.compileShader(O[s]),
    GetShaderiv: (s, a, p) => { new Int32Array(mem.buffer, p, 1)[0] = +gl.getShaderParameter(O[s], a); }, GetShaderInfoLog: (s, n, l, p) => { const b = te.encode(gl.getShaderInfoLog(O[s]) || '').slice(0, n - 1); u8().set(b, p); u8()[p + b.length] = 0; },
    CreateProgram: () => add(gl.createProgram()), AttachShader: (a, b) => gl.attachShader(O[a], O[b]), LinkProgram: a => gl.linkProgram(O[a]), GetProgramiv: (s, a, p) => { new Int32Array(mem.buffer, p, 1)[0] = +gl.getProgramParameter(O[s], a); },
    GetProgramInfoLog: (s, n, l, p) => { const b = te.encode(gl.getProgramInfoLog(O[s]) || '').slice(0, n - 1); u8().set(b, p); u8()[p + b.length] = 0; }, UseProgram: a => gl.useProgram(O[a]),
    GetUniformLocation: (p, s) => { const k = p * 0x4000000 + s; let i = locs.get(k); if (i === undefined) { const o = gl.getUniformLocation(O[p], cstr(s)); i = o ? nLoc++ : 0; if (o) L[i] = o; locs.set(k, i); } return i; },
    Uniform1i: (l, a) => gl.uniform1i(L[l], a), Uniform1f: (l, a) => gl.uniform1f(L[l], a), Uniform2f: (l, a, b) => gl.uniform2f(L[l], a, b), Uniform3f: (l, a, b, c) => gl.uniform3f(L[l], a, b, c), Uniform4fv: (l, n, p) => gl.uniform4fv(L[l], f32(p, n * 4)), UniformMatrix4fv: (l, n, t, p) => gl.uniformMatrix4fv(L[l], false, f32(p, n * 16)),
    GenVertexArrays: gen(() => gl.createVertexArray()), BindVertexArray: a => gl.bindVertexArray(O[a]), GenBuffers: gen(() => gl.createBuffer()), BindBuffer: (a, b) => gl.bindBuffer(a, O[b]), BufferData: (a, n, p, u) => gl.bufferData(a, new Uint8Array(mem.buffer, p, n), u),
    EnableVertexAttribArray: a => gl.enableVertexAttribArray(a), VertexAttribPointer: (a, b, c, d, e, f) => gl.vertexAttribPointer(a, b, c, !!d, e, f), VertexAttribDivisor: (a, b) => gl.vertexAttribDivisor(a, b), DrawArraysInstanced: (a, b, c, d) => gl.drawArraysInstanced(a, b, c, d),
    GenFramebuffers: gen(() => gl.createFramebuffer()), BindFramebuffer: (a, b) => gl.bindFramebuffer(a, O[b]), FramebufferTexture2D: (a, b, c, d, e) => gl.framebufferTexture2D(a, b, c, O[d], e), CheckFramebufferStatus: a => gl.checkFramebufferStatus(a),
    GenRenderbuffers: gen(() => gl.createRenderbuffer()), BindRenderbuffer: (a, b) => gl.bindRenderbuffer(a, O[b]), RenderbufferStorageMultisample: (a, b, c, d, e) => gl.renderbufferStorageMultisample(a, b, c, d, e), FramebufferRenderbuffer: (a, b, c, d) => gl.framebufferRenderbuffer(a, b, c, O[d]),
    BlitFramebuffer: (...a) => gl.blitFramebuffer(...a), DrawBuffer: a => gl.drawBuffers([a]), ReadBuffer: a => gl.readBuffer(a),
  };
  const fmtnum = (v, prec, kind, out) => { let s; if (!isFinite(v)) s = isNaN(v) ? 'nan' : v < 0 ? '-inf' : 'inf'; else if (kind === 102) s = v.toFixed(Math.min(prec, 60)); else { prec = Math.max(prec, 1); if (v === 0) s = '0'; else { const e = Math.floor(Math.log10(Math.abs(+v.toPrecision(prec)))); if (kind === 101 || e < -4 || e >= prec) { let [m, x] = v.toExponential(prec - (kind !== 101)).split('e'); if (kind !== 101 && m.includes('.')) m = m.replace(/\.?0+$/, ''); s = m + 'e' + x[0] + x.slice(1).padStart(2, '0'); } else { s = v.toFixed(Math.max(prec - 1 - e, 0)); if (s.includes('.')) s = s.replace(/\.?0+$/, ''); } } } const b = te.encode(s).slice(0, 390); u8().set(b, out); return b.length; };
  let saveKey = 'desk'; const store = { get(k) { try { return localStorage.getItem('bf:' + saveKey + ':' + k); } catch { return store.m[saveKey + k] ?? null; } }, set(k, v) { try { localStorage.setItem('bf:' + saveKey + ':' + k, v); } catch { store.m[saveKey + k] = v; } }, m: {} };
  const saves = { // everything a game saved in this browser
    list(g) { const p = 'bf:' + g + ':', o = {}; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(p)) o[k.slice(p.length)] = localStorage.getItem(k); } } catch {} return o; },
    put(g, k, v) { try { localStorage.setItem('bf:' + g + ':' + k, v); } catch {} }, drop(g) { try { for (const k in saves.list(g)) localStorage.removeItem('bf:' + g + ':' + k); } catch {} },
  };
  const E = {
    now: () => performance.now() / 1000, unix: () => Date.now() / 1000, cursor: c => { canvas.style.cursor = ['default', 'text', 'pointer', 'ew-resize', 'ns-resize'][c] || 'default'; },
    lock: v => { wantLock = !!v; if (v) tryLock(); else if (document.pointerLockElement) document.exitPointerLock(); },
    sound: (p, n) => { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); const b = u8().slice(p, p + n), s = new Int16Array(b.buffer, 44, (n - 44) >> 1), a = ac.createBuffer(1, s.length, 22050), d = a.getChannelData(0); for (let i = 0; i < s.length; i++) d[i] = s[i] / 32768; const q = ac.createBufferSource(); q.buffer = a; q.connect(ac.destination); q.start(); } catch {} },
    copy: (p, n) => { navigator.clipboard?.writeText(str(p, n)).catch(() => {}); }, msg: (p, n) => on.msg?.(str(p, n)), event: (k, p, n) => { const s = str(p, n); setTimeout(() => on.event?.(k, s)); },
    load: (k, kn, o, max) => { const v = store.get(str(k, kn)); if (v == null) return 0; const b = te.encode(v).slice(0, max); u8().set(b, o); return b.length; }, save: (k, kn, v, vn) => { const a = str(k, kn), b = str(v, vn); store.set(a, b); on.save?.(saveKey, a, b); }, score: v => on.score?.(v), shop: (k, p, n, v) => { const s = str(p, n); setTimeout(() => on.shop?.(k, s, v)); }, fmtnum,
  };
  for (const f of ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'exp', 'log', 'pow']) E[f] = Math[f]; E.fmod = (a, b) => a % b;
  const tryLock = () => { if (document.pointerLockElement !== canvas && performance.now() - lastDown < 1500) { try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch {} } };
  // ---- input ----
  const VK = { Backspace: 8, Tab: 9, Enter: 13, NumpadEnter: 13, ShiftLeft: 16, ShiftRight: 16, ControlLeft: 17, ControlRight: 17, MetaLeft: 17, MetaRight: 17, AltLeft: 18, Escape: 27, Space: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46, F1: 112, F2: 113, F5: 116, Slash: 191 };
  const vk = e => { if (VK[e.code]) return VK[e.code]; const k = e.key.length === 1 ? e.key.toUpperCase().charCodeAt(0) : 0; if (/^Key/.test(e.code) && !(k >= 65 && k <= 90)) return e.code.charCodeAt(3); if (/^Digit/.test(e.code)) return e.code.charCodeAt(5); return k >= 65 && k <= 90 ? k : 0; };
  const mods = e => ex.in_mods(+(e.ctrlKey || e.metaKey), +e.shiftKey, +e.altKey), active = () => running && ex && !document.querySelector('dialog[open]') && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
  const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height]; };
  let lastX = 0, lastY = 0, lastClick = 0;
  const bind = () => {
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; canvas.focus(); lastDown = performance.now(); const [x, y] = pos(e); mods(e); ex.in_move(x, y, 0, 0); const b = [0, 2, 1][e.button]; if (b === undefined) return; const d = b === 0 && e.timeStamp - lastClick < 350 && Math.hypot(x - lastX, y - lastY) < 6; if (b === 0) { lastClick = d ? 0 : e.timeStamp; } lastX = x; lastY = y; ex.in_btn(b, 1, +d); try { canvas.setPointerCapture(e.pointerId); } catch {} if (wantLock) tryLock(); e.preventDefault(); });
    canvas.addEventListener('pointerup', e => { if (e.pointerType === 'touch') return; const b = [0, 2, 1][e.button]; if (b !== undefined) ex.in_btn(b, 0, 0); });
    canvas.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; mods(e); const k = canvas.width / canvas.getBoundingClientRect().width; if (document.pointerLockElement === canvas) ex.in_move(curX, curY, e.movementX * k, e.movementY * k); else { const [x, y] = pos(e); ex.in_move(x, y, x - curX, y - curY); curX = x; curY = y; } });
    canvas.addEventListener('wheel', e => { ex.in_wheel(-Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 60)); e.preventDefault(); }, { passive: false });
    addEventListener('keydown', e => { if (!active()) return; mods(e); const k = vk(e); const paste = (e.ctrlKey || e.metaKey) && k === 86; if (paste) return; if (k) ex.in_key(k, 1); if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) withStr(e.key, (p, n) => ex.in_text(p, n)); if (k !== 122 && e.key !== 'F12' && e.key !== 'F11') e.preventDefault(); });
    addEventListener('keyup', e => { if (!ex) return; mods(e); const k = vk(e); if (k) ex.in_key(k, 0); });
    addEventListener('paste', e => { if (!active()) return; withStr(e.clipboardData.getData('text') || '', (p, n) => ex.in_clip(p, n)); ex.in_mods(1, 0, 0); ex.in_key(86, 1); ex.in_key(86, 0); ex.in_mods(0, 0, 0); e.preventDefault(); });
    addEventListener('blur', () => ex?.in_blur()); addEventListener('resize', size);
  };
  let curX = 0, curY = 0;
  const size = () => { if (!ex) return; const r = canvas.getBoundingClientRect(), w = Math.max(2, Math.round(r.width * scale)), h = Math.max(2, Math.round(r.height * scale)); if (r.width && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; ex.bf_size(w, h); } };
  const loop = () => { if (!running) return; requestAnimationFrame(loop); size(); try { ex.bf_frame(); } catch (e) { running = false; on.msg?.('The game stopped working: ' + e.message); } };
  const start = c => started ??= (async () => {
    canvas = c; canvas.tabIndex = 0; gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('This browser has 3D graphics (WebGL 2) turned off.');
    const bin = Uint8Array.from(atob(window.BF_WASM), ch => ch.charCodeAt(0)); const { instance } = await WebAssembly.instantiate(bin, { env: E, gl: G }); ex = instance.exports; mem = ex.memory;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), small = Math.min(innerWidth, innerHeight) < 600; scale = small ? Math.min(dpr, 1.5) : dpr; const r = canvas.getBoundingClientRect(); canvas.width = Math.max(2, Math.round(r.width * scale)); canvas.height = Math.max(2, Math.round(r.height * scale));
    ex.bf_init(canvas.width, canvas.height, scale); bind();
  })();
  // ---- models and pictures: turned into text that fits inside a game or an avatar item ----
  const withBytes = (b, f) => { const p = ex.mem(b.length); u8().set(b, p); const r = f(p, b.length); ex.unmem(p); return r; };
  const readPic = async blob => { let im; try { im = await createImageBitmap(blob); } catch { throw new Error('That picture couldn\'t be read. Use a .png or .jpg file'); } const k = Math.min(1, 512 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); withBytes(g.getImageData(0, 0, c.width, c.height).data, p => ex.conv_rgba(p, c.width, c.height)); return cstr(ex.conv_str(1)); };
  const readMesh = async file => { if (file.size > 60e6) throw new Error('That file is too big. Keep it under 60 MB'); const b = new Uint8Array(await file.arrayBuffer()); if (!withBytes(b, (p, n) => withStr(file.name, (q, m) => ex.conv_mesh(p, n, q, m)))) throw new Error(cstr(ex.conv_str(2))); const mesh = cstr(ex.conv_str(0)), msg = cstr(ex.conv_str(2)), n = ex.conv_imgn(); if (n) { const at = ex.conv_img(); try { await readPic(new Blob([u8().slice(at, at + n)])); } catch {} } return { mesh, tex: cstr(ex.conv_str(1)), msg }; };
  return {
    on, start, size, get ready() { return !!ex; },
    load(text, mode = 'play', key = 'desk') { saveKey = key; ex.in_blur(); return withStr(text, (p, n) => ex.bf_load(p, n, { edit: 0, play: 1, show: 2 }[mode])); },
    newGame(k) { saveKey = 'desk'; ex.bf_new(k); }, scene: () => cstr(ex.bf_scene()), clean: () => ex.bf_clean(), dirty: () => !!ex.bf_dirty(),
    run(v = true) { if (v && !running) { running = true; loop(); } else if (!v) { running = false; if (document.pointerLockElement) document.exitPointerLock(); } },
    // A small picture of what the camera sees, without any panels
    picture(w = 480, h = 270) { const W = canvas.width, H = canvas.height; canvas.width = w * 2; canvas.height = h * 2; ex.bf_size(w * 2, h * 2); ex.bf_pic(1); ex.bf_frame(); const o = document.createElement('canvas'); o.width = w; o.height = h; const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, w, h); ex.bf_pic(0); canvas.width = W; canvas.height = H; ex.bf_size(W, H); return o.toDataURL('image/jpeg', .72); },
    saves, readPic, readMesh, async addMesh(file) { const r = await readMesh(file); withStr(file.name.replace(/\.[^.]*$/, ''), (p, n) => ex.conv_add(p, n)); return r; }, async addPic(file) { await readPic(file); ex.conv_tex(); },
    // A square picture of the running game, for avatar items
    snap(s = 256) { const W = canvas.width, H = canvas.height; canvas.width = canvas.height = s * 2; ex.bf_size(s * 2, s * 2); ex.bf_frame(); const o = document.createElement('canvas'); o.width = o.height = s; const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, s, s); canvas.width = W; canvas.height = H; ex.bf_size(W, H); return o.toDataURL('image/jpeg', .82); },
    // Embers inside games, and what players wear (who: -1 is this player)
    money: { clear: () => ex.mon_clear(), set: (k, s, v = 0) => withStr(s, (p, n) => ex.mon_set(k, p, n, v)), bought: s => withStr(s, (p, n) => ex.mon_bought(p, n)), gave: (s, v) => withStr(s, (p, n) => ex.mon_gave(p, n, v)) },
    wear: (who, l) => { ex.wear_clear(who); for (const w of l) { const f = ex.mem(40); withStr(w.mesh, (m, mn) => withStr(w.tex || '', (t, tn) => { f32(f, 10).set([w.fit.s, w.fit.x, w.fit.y, w.fit.z, w.fit.rx, w.fit.ry, w.fit.rz, ...(w.fit.c || [1, 1, 1])]); ex.wear_add(who, w.kind, m, mn, t, tn, f); })); ex.unmem(f); } },
    release: () => ex?.in_blur(), key: (k, d) => ex.in_key(k, +d), look: (dx, dy) => { ex.in_move(curX, curY, dx * scale, dy * scale); }, button: (b, d) => ex.in_btn(b, +d, 0), at: (x, y) => { const r = canvas.getBoundingClientRect(); curX = (x - r.left) * scale; curY = (y - r.top) * scale; ex.in_move(curX, curY, 0, 0); }, control: () => ex.bf_control(), wheel: v => ex.in_wheel(v),
    // playing together, used by net.js
    net: { reset: () => ex?.net_reset(), me: (on, c, h, n) => withStr(n, (p, l) => ex.net_me(+on, c, +h, p, l)), peer: (i, c, n) => withStr(n, (p, l) => ex.net_peer(i, c, p, l)), gone: i => ex.net_gone(i), take: (i, d) => withStr(d, (p, l) => ex.net_in(i, p, l)), give: full => cstr(ex.net_out(+full)), say: (i, t) => withStr(t, (p, l) => ex.net_say(i, p, l)), tag: i => { const f = new Float32Array(mem.buffer, ex.net_tag(i), 3); return [f[0] / scale, f[1] / scale, f[2]]; }, color: i => '#' + ex.net_rgb(i).toString(16).padStart(6, '0') },
    audio() { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} },
  };
})();
