// コエブロック 手触り試作 v0.2（作り直し版）
{
const {Engine, Bodies, Body, Composite, Events, Query, Sleeping} = Matter;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const eoq = t => 1 - Math.pow(1 - t, 5); // EaseOutQuint
const now = () => performance.now();
const inFrame = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();

/* ---------- エラーを画面に出す（止まって見える原因を隠さない） ---------- */
let errN = 0;
function showErr(m) {
  if (errN++ > 4) return;
  const b = $('err'); b.style.display = 'block';
  b.textContent = 'エラー（この文を教えてください）\n' + String(m).slice(0, 400);
}
addEventListener('error', e => showErr((e.message || '') + ' @' + (e.lineno || '') + ':' + (e.colno || '')));
addEventListener('unhandledrejection', e => showErr(e.reason && (e.reason.stack || e.reason.message) || e.reason));

/* ---------- 設定 ---------- */
const DEFS = [
  ['声 → ブロック'],
  ['volMin', '音量の下限（最小サイズ）', -70, -20, 1, -48, 'dB'],
  ['volMax', '音量の上限（最大サイズ）', -40, 0, 1, -12, 'dB'],
  ['volGate', '声とみなす最小音量', -80, -30, 1, -55, 'dB'],
  ['sizeMin', '最小ブロック', 12, 80, 1, 28, 'px'],
  ['sizeMax', '最大ブロック', 40, 220, 1, 120, 'px'],
  ['pitchLow', '低い声（最も遅い）', 60, 300, 5, 110, 'Hz'],
  ['pitchHigh', '高い声（最も速い）', 200, 1000, 10, 480, 'Hz'],
  ['speedMin', '最遅スピード', 50, 800, 10, 260, 'px/s'],
  ['speedMax', '最速スピード', 300, 2200, 10, 1150, 'px/s'],
  ['charGap', '文字の発射間隔', 20, 400, 10, 110, 'ms'],
  ['maxChars', '1回の最大文字数', 1, 20, 1, 10, '字'],
  ['perChar', '声の変化を1文字ずつ反映', 'tg', 1],
  ['fallbackA', '聞き取れない時は「ア」で出す', 'tg', 1],
  ['useSR', '音声認識を使う（オフ＝入力欄の言葉を声で発射）', 'tg', 1],
  ['recWait', '変換の待ち時間上限', 1, 8, 0.5, 3.5, '秒'],
  ['物理'],
  ['gravity', '重力', 0.2, 2.5, 0.05, 1, '倍'],
  ['density', 'ブロックの重さ（密度）', 0.2, 5, 0.1, 1, '倍'],
  ['friction', 'ブロックの摩擦', 0, 1.5, 0.05, 0.8, ''],
  ['bounce', 'ブロックの反発', 0, 0.9, 0.05, 0.08, ''],
  ['round', 'ブロックの角の丸み', 0, 0.45, 0.01, 0.12, ''],
  ['maxBlocks', 'ブロックの上限数', 10, 300, 5, 120, '個'],
  ['life', 'ブロックの寿命（0=消えない）', 0, 120, 1, 0, '秒'],
  ['キャラ操作'],
  ['run', '走る速さ', 100, 600, 10, 290, 'px/s'],
  ['accel', '加速のキビキビ感', 0.05, 1, 0.01, 0.32, ''],
  ['jump', 'ジャンプ力', 300, 1000, 10, 590, 'px/s'],
  ['jumpCut', 'ボタンを離した時の減速', 0, 0.9, 0.05, 0.5, ''],
  ['coyote', '足場を離れても跳べる猶予', 0, 250, 10, 100, 'ms'],
  ['buffer', '先行入力の猶予', 0, 250, 10, 110, 'ms'],
  ['pMass', 'キャラの重さ', 0.5, 6, 0.1, 2, '倍'],
  ['スマホ操作'],
  ['stickR', 'スティックの半径', 30, 110, 2, 56, 'px'],
  ['stickDead', 'スティックの遊び', 0, 0.6, 0.02, 0.18, ''],
  ['stickJump', 'スティックを上にはじいてジャンプ', 'tg', 0],
  ['voiceTap', '声ボタンをタップで開始/停止にする', 'tg', 0],
  ['btn', 'ボタンの大きさ', 0.8, 1.5, 0.05, 1, '倍'],
  ['autoFull', '開始時に全画面・横向き', 'tg', 1],
  ['手応え・音'],
  ['shake', '画面の揺れ', 0, 2, 0.05, 1, '倍'],
  ['hitstop', '重い着地のヒットストップ', 0, 150, 5, 45, 'ms'],
  ['fx', 'エフェクト量', 0, 2, 0.1, 1, '倍'],
  ['sfx', '効果音の音量', 0, 1, 0.05, 0.55, ''],
  ['vibe', 'スマホの振動', 'tg', 1],
  ['表示'],
  ['zoom', 'カメラの距離（大きいほど遠い）', 360, 1000, 10, 560, 'px'],
  ['camLag', 'カメラの追従', 0.02, 0.4, 0.01, 0.1, ''],
  ['guide', '発射方向のガイド', 'tg', 1],
  ['ui', 'UIの大きさ', 0.7, 1.4, 0.05, 1, '倍'],
];
const S = {}, SK = 'koeblock.v2';
const isGroup = d => d.length === 1;
const isTg = d => d[2] === 'tg';
const defOf = d => isTg(d) ? d[3] : d[5];
let saved = {};
try { saved = JSON.parse(localStorage.getItem(SK) || '{}'); } catch (e) {}
for (const d of DEFS) if (!isGroup(d)) S[d[0]] = d[0] in saved ? saved[d[0]] : defOf(d);
const save = () => { try { localStorage.setItem(SK, JSON.stringify(S)); } catch (e) {} };
const fmt = (v, d) => (Math.round(v * 100) / 100) + (d[6] ? ' ' + d[6] : '');
function buildSettings() {
  let h = '', open = false;
  DEFS.forEach((d, i) => {
    if (isGroup(d)) { h += (open ? '</details>' : '') + `<details${i ? '' : ' open'}><summary>${d[0]}</summary>`; open = true; return; }
    h += isTg(d)
      ? `<label class="sr tg"><span>${d[1]}</span><input type="checkbox" data-k="${d[0]}"${S[d[0]] ? ' checked' : ''}></label>`
      : `<label class="sr"><span>${d[1]}</span><input type="range" data-k="${d[0]}" min="${d[2]}" max="${d[3]}" step="${d[4]}" value="${S[d[0]]}"><output id="o_${d[0]}">${fmt(S[d[0]], d)}</output></label>`;
  });
  $('setBody').innerHTML = h + '</details>';
}
$('setBody').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  const d = DEFS.find(x => x[0] === k);
  S[k] = isTg(d) ? (e.target.checked ? 1 : 0) : +e.target.value;
  if (!isTg(d)) $('o_' + k).textContent = fmt(S[k], d);
  apply(); save();
});
function apply() {
  const r = document.documentElement.style;
  r.setProperty('--u', S.ui); r.setProperty('--b', S.btn); r.setProperty('--sr', S.stickR + 'px');
  $('vHint').textContent = S.voiceTap || voiceMode() === 'dict' ? 'タップで開始/停止' : '押して話す';
  if (engine) engine.gravity.y = S.gravity;
  if (player) Body.setDensity(player, 0.0016 * S.pMass);
  requestAnimationFrame(layout);
}

/* ---------- 効果音（控えめ・意味に合わせた音） ---------- */
let AC = null, master = null, muted = false, nbuf = null;
function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const c = AC.createDynamicsCompressor(); c.threshold.value = -20; c.ratio.value = 6;
    master = AC.createGain(); master.gain.value = 0.5; master.connect(c); c.connect(AC.destination);
  } catch (e) { AC = null; }
}
const V = () => AC && !muted ? S.sfx : 0;
function env(g, t, a, p, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, p), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function noise() {
  if (!nbuf) { nbuf = AC.createBuffer(1, AC.sampleRate * 0.5, AC.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = AC.createBufferSource(); s.buffer = nbuf; return s;
}
function tone(type, f0, f1, dur, peak) {
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
  env(g, t, 0.005, peak, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function hiss(type, f0, f1, dur, peak, q) {
  const t = AC.currentTime, n = noise(), f = AC.createBiquadFilter(), g = AC.createGain();
  f.type = type; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, 0.004, peak, dur); n.connect(f); f.connect(g); g.connect(master); n.start(t); n.stop(t + dur + 0.05);
}
const SFX = {
  pop(st, zt) { if (!V()) return; const f = lerp(260, 700, st) * lerp(1.3, 0.7, zt); tone('sine', f * 1.6, f, 0.12, 0.22 * V()); },
  thud(a, zt) { if (!V()) return; a = clamp(a, 0.05, 1) * V(); hiss('lowpass', lerp(1800, 380, zt), lerp(1400, 300, zt), 0.1 + zt * 0.12, 0.35 * a); tone('sine', lerp(220, 70, zt), lerp(120, 40, zt), 0.16 + zt * 0.1, 0.3 * a); },
  jump() { if (V()) hiss('bandpass', 600, 1800, 0.12, 0.12 * V(), 2); },
  land() { if (V()) hiss('lowpass', 700, 500, 0.07, 0.12 * V()); },
  erase() { if (V()) hiss('highpass', 800, 4000, 0.2, 0.1 * V()); },
  fall() { if (V()) tone('sine', 500, 140, 0.4, 0.15 * V()); },
  chime() { if (!V()) return; [660, 880, 1320].forEach((f, i) => setTimeout(() => tone('triangle', f, f, 0.5, 0.16 * V()), i * 90)); },
};
const buzz = ms => { if (S.vibe && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} };

/* ---------- かな変換 ---------- */
let tok = null, dictState = 'idle', kana = 'kata';
function loadDict() {
  if (dictState !== 'idle' || !window.kuromoji) return;
  dictState = 'loading';
  try { kuromoji.builder({dicPath: /github\.io$/.test(location.hostname) ? 'https://cdn.jsdelivr.net/npm/kuromoji@0.1.2/dict/' : 'vendor/dict/'}).build((e, t) => { if (e) dictState = 'error'; else { tok = t; dictState = 'ready'; } }); }
  catch (e) { dictState = 'error'; }
}
const toKata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const toHira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
function toKana(text) {
  let k = '';
  if (tok) for (const t of tok.tokenize(text)) k += toKata(t.reading && t.reading !== '*' ? t.reading : t.surface_form);
  else k = toKata(text);
  return [...k].filter(c => /[ァ-ヺー]/.test(c)).map(c => kana === 'hira' && c !== 'ー' ? toHira(c) : c);
}

/* ---------- マイク解析（音量・音高） ---------- */
const mic = {ok: false, an: null, buf: null, db: -100, hz: 0, sr: 48000, err: ''};
async function openMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { mic.err = 'nomedia'; return false; }
  try {
    const s = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false}});
    initAudio();
    const src = AC.createMediaStreamSource(s); mic.an = AC.createAnalyser(); mic.an.fftSize = 2048; src.connect(mic.an);
    mic.buf = new Float32Array(2048); mic.sr = AC.sampleRate; mic.ok = true; return true;
  } catch (e) { mic.err = e && e.name || 'error'; return false; }
}
function analyse() {
  if (!mic.ok) return;
  mic.an.getFloatTimeDomainData(mic.buf);
  let s = 0; for (const v of mic.buf) s += v * v;
  mic.db = 20 * Math.log10(Math.sqrt(s / mic.buf.length) + 1e-9);
  mic.hz = mic.db > S.volGate ? pitch(mic.buf, mic.sr) : 0;
}
function pitch(b, sr) { // 正規化自己相関＋放物線補間
  const n = 1024, lo = Math.floor(sr / 1100), hi = Math.floor(sr / 65), c = new Float32Array(hi + 2);
  let gmax = 0;
  for (let L = lo; L <= hi + 1; L++) {
    let x = 0, e1 = 0, e2 = 0;
    for (let i = 0; i < n; i++) { const p = b[i], q = b[i + L]; x += p * q; e1 += p * p; e2 += q * q; }
    c[L] = x / Math.sqrt(e1 * e2 + 1e-12); if (L < hi && c[L] > gmax) gmax = c[L];
  }
  for (let L = lo + 1; L < hi; L++) {
    if (c[L] > gmax * 0.9 && c[L] >= c[L - 1] && c[L] >= c[L + 1]) {
      if (c[L] < 0.55) return 0;
      const a = c[L - 1], m = c[L], z = c[L + 1], d = a - 2 * m + z;
      return sr / (L + (d ? clamp((a - z) / (2 * d), -1, 1) : 0));
    }
  }
  return 0;
}
const tVol = db => clamp((db - S.volMin) / (S.volMax - S.volMin), 0, 1);
const tPitch = hz => hz ? clamp(Math.log(hz / S.pitchLow) / Math.log(S.pitchHigh / S.pitchLow), 0, 1) : 0.4;
const sizeOf = t => Math.round(lerp(S.sizeMin, S.sizeMax, t));
const speedOf = t => lerp(S.speedMin, S.speedMax, t);

/* ---------- 声の入力：マイク（ブラウザ）／Claudeの音声入力（claude.ai内）／手動 ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let dictCap = null;
try {
  if (window.claude && claude.use) claude.use('dictation').then(d => {
    if (!d) return;
    dictCap = d;
    d.onPartial(({text}) => { if (voice.src === 'dict') voice.interim = text; });
    d.onFinal(({text}) => { if (voice.src === 'dict') voice.text += text; });
    d.onState(({state, reason}) => {
      if (state === 'idle' && voice.src === 'dict' && voice.state === 'listening') {
        voice.state = 'converting'; voice.until = now() + 800;
        if (reason && reason !== 'stopped' && reason !== 'viewer_stopped') dictMsg(reason);
        finishVoice();
      }
    });
    apply();
  }).catch(() => {});
} catch (e) {}
const dictMsg = c => toast({not_granted: '音声入力が許可されていません', dismissed: 'もう一度押すと許可を聞きます', unavailable: 'この画面では音声入力が使えません', rate_limited: '少し待ってからもう一度', upstream_error: '音声入力でエラーが起きました'}[c] || '音声入力が止まりました');
const voiceMode = () => mic.ok ? 'mic' : dictCap ? 'dict' : 'none';
const voice = {state: 'idle', src: '', frames: [], text: '', interim: '', rec: null, recErr: '', until: 0, t0: 0};

function voiceDown() {
  if (!started || paused) return;
  const m = voiceMode();
  if (m === 'dict' || S.voiceTap) { voice.state === 'listening' ? voiceUp(true) : voiceBegin(); return; }
  voiceBegin();
}
function voiceUp(force) {
  const m = voiceMode();
  if (!force && (m === 'dict' || S.voiceTap)) return;
  if (voice.state !== 'listening') return;
  voice.state = 'converting'; voice.c0 = now(); voice.until = now() + S.recWait * 1000;
  if (voice.src === 'dict') { dictCap.stop().then(finishVoice, finishVoice); return; }
  if (voice.rec) { try { voice.rec.stop(); } catch (e) { finishVoice(); } } else finishVoice();
}
function voiceBegin() {
  initAudio();
  if (voice.state === 'converting') finishVoice();
  const m = voiceMode();
  if (m === 'none') { toast(inFrame ? 'この画面ではマイクを使えません。「文字」で発射できます' : 'マイクが使えません。「文字」で発射できます'); toggleText(true); return; }
  Object.assign(voice, {state: 'listening', frames: [], text: '', interim: '', recErr: '', t0: now(), src: m, rec: null});
  if (m === 'dict') {
    dictCap.start({language: 'ja'}).catch(e => { if (voice.src === 'dict') voice.state = 'idle'; if (e && e.code !== 'stopped') dictMsg(e.code); });
    return;
  }
  if (SR && S.useSR) {
    try {
      const r = new SR(); voice.rec = r;
      r.lang = 'ja-JP'; r.interimResults = true; r.continuous = true;
      r.onresult = e => { let f = '', it = ''; for (const x of e.results) x.isFinal ? f += x[0].transcript : it += x[0].transcript; voice.text = f; voice.interim = it; };
      r.onerror = e => { voice.recErr = e.error; };
      r.onend = () => { if (voice.rec === r && voice.state === 'converting') finishVoice(); };
      r.start();
    } catch (e) { voice.rec = null; }
  }
}
let warned = {};
function finishVoice() {
  if (voice.state !== 'converting') return;
  voice.state = 'idle';
  const r = voice.rec; voice.rec = null; if (r) try { r.abort(); } catch (e) {}
  const raw = (voice.text + voice.interim).trim();
  let chars = raw ? toKana(raw) : [], note = raw;
  const fr = voice.frames;
  if (voice.recErr === 'audio-capture' && !warned.cap) { warned.cap = 1; toast('この端末は認識と音量測定を同時にできません。設定で音声認識をオフにすると声で遊べます'); }
  if (!chars.length) {
    if (voice.src === 'dict') { toast('聞き取れませんでした'); return; }
    if (fr.length < 4) { toast('声が小さくて拾えませんでした'); return; }
    const typed = $('textIn').value.trim();
    if (typed) { chars = toKana(typed); note = '入力欄の言葉'; }
    else if (S.fallbackA) { chars = Array(clamp(Math.round(fr.length / 60 / 0.22), 1, 6)).fill(kana === 'hira' ? 'あ' : 'ア'); note = '聞き取れず→ア'; }
    else { toast('聞き取れませんでした'); return; }
  }
  chars = chars.slice(0, S.maxChars);
  if (!chars.length) return;
  let per;
  if (fr.length >= 3) {
    per = chars.map((c, i) => {
      let seg = fr;
      if (S.perChar && fr.length >= chars.length) seg = fr.slice(Math.floor(i * fr.length / chars.length), Math.max(Math.floor((i + 1) * fr.length / chars.length), Math.floor(i * fr.length / chars.length) + 1));
      const dbs = seg.map(f => f.db).sort((a, b) => b - a), top = dbs.slice(0, Math.max(1, Math.ceil(dbs.length * 0.3)));
      const hz = seg.map(f => f.hz).filter(Boolean).sort((a, b) => a - b);
      return {c, vt: tVol(top.reduce((s, v) => s + v, 0) / top.length), pt: tPitch(hz.length ? hz[hz.length >> 1] : 0), hz: hz.length ? hz[hz.length >> 1] : 0};
    });
  } else {
    if (voice.src === 'mic' && !warned.lv) { warned.lv = 1; toast('この端末は認識中の音量・高さを測れません → 左上の値で発射'); }
    per = chars.map(c => ({c, vt: +$('mSize').value, pt: +$('mSpeed').value, hz: 0}));
  }
  shout(per, note);
}
function fireText() {
  const v = $('textIn').value.trim();
  if (!v) { toast('ことばを入力してください'); return; }
  initAudio();
  const ch = toKana(v).slice(0, S.maxChars);
  if (!ch.length) { toast(dictState === 'loading' ? '辞書を読み込み中：かなで入力してください' : '漢字が使えない環境です：かなで入力してください'); return; }
  shout(ch.map(c => ({c, vt: +$('mSize').value, pt: +$('mSpeed').value, hz: 0})), v);
  $('textIn').blur();
}

/* ---------- 世界・ステージ ---------- */
let engine, world, player, statics = [], blocks = [], parts = [], bubbles = [], queue = [];
let started = false, paused = false, finished = false;
const G = 500;
const STAGE = [ // x, 上端y, 幅, 高さ
  [-400, G, 1300, 600], [-460, -400, 60, 1500], [640, G - 90, 260, 690], [900, G, 520, 600],
  [1260, G - 230, 420, 830], [1680, G + 220, 300, 400], [1980, G, 520, 600], [2240, G - 330, 260, 30],
  [2500, G, 360, 600], [2860, G - 320, 340, 920], [3360, G - 320, 120, 920], [3480, G - 120, 700, 720], [4180, -400, 60, 1500],
];
const SIGNS = [[300, 'ことばを叫ぶと文字ブロック'], [1120, '高い壁は積んで登ろう'], [1730, '穴をブロックで埋めよう'], [2700, '大声＝大きくて重い']];
const CHECKS = [1500, 2560, 3560], GOAL = 4000, KILL = G + 700;
let cp = 0, spawn = {x: 100, y: G - 60}, stats = {}, history = [], aim = 20;
const groundAt = x => { let y = 1e9; for (const [sx, sy, w] of STAGE) if (x >= sx && x <= sx + w && w > 80 && sy < y) y = sy; return y; };
const pl = {face: 1, ground: false, coyote: 0, buf: 0, held: false, fallV: 0, squash: 0, mouth: 0};

function resetWorld() {
  if (engine) { Composite.clear(engine.world, false); Engine.clear(engine); }
  engine = Engine.create({gravity: {x: 0, y: S.gravity}, enableSleeping: true});
  engine.positionIterations = 10; engine.velocityIterations = 8; world = engine.world;
  statics = STAGE.map(([x, y, w, h]) => Object.assign(Bodies.rectangle(x + w / 2, y + h / 2, w, h, {isStatic: true, friction: 0.9, label: 'wall'}), {w, h}));
  player = Bodies.rectangle(spawn.x, spawn.y, 34, 54, {inertia: Infinity, friction: 0, frictionStatic: 0, frictionAir: 0, restitution: 0, chamfer: {radius: 10}, density: 0.0016 * S.pMass, label: 'player'});
  Composite.add(world, [...statics, player]);
  blocks = []; parts = []; bubbles = []; queue = [];
  Events.on(engine, 'collisionStart', onHit);
  Object.assign(pl, {face: 1, ground: false, coyote: 0, buf: 0, held: false});
  cam.x = spawn.x; cam.y = spawn.y - 80;
}
function restart() {
  cp = 0; spawn = {x: 100, y: G - 60}; finished = false;
  stats = {t0: now(), shouts: 0, chars: 0, big: 0, falls: 0, time: 0};
  history = []; showHistory(); resetWorld();
}

/* ---------- ブロック ---------- */
function shout(per, note) {
  const id = ++stats.shouts;
  per.forEach((p, i) => queue.push({at: now() + i * S.charGap, c: p.c, size: sizeOf(p.vt), st: p.pt, id}));
  history.unshift({id, txt: per.map(p => p.c).join(''), note, vt: per.reduce((s, p) => s + p.vt, 0) / per.length, pt: per.reduce((s, p) => s + p.pt, 0) / per.length});
  history.length = Math.min(history.length, 30); showHistory();
  bubbles.push({txt: history[0].txt, x: player.position.x, y: player.position.y - 70, t: 0});
}
function showHistory() {
  const c = $('chip'), h = history[0];
  c.classList.toggle('has', !!h);
  c.textContent = h ? `「${h.txt}」` : '';
  c.title = history.map(s => `#${s.id} ${s.txt}　認識:${s.note || '-'}　大きさ${Math.round(s.vt * 100)}%　速さ${Math.round(s.pt * 100)}%`).join('\n');
}
function spawnBlock(q) {
  const a = aim * Math.PI / 180, dir = pl.face, dx = Math.cos(a) * dir, dy = -Math.sin(a);
  const off = 30 + q.size * 0.62, x = player.position.x + dir * 6 + dx * off, y = player.position.y - 12 + dy * off;
  const b = Bodies.rectangle(x, y, q.size, q.size, {density: 0.001 * S.density, friction: S.friction, frictionStatic: S.friction * 1.2, restitution: S.bounce, chamfer: {radius: q.size * S.round}, label: 'block'});
  Object.assign(b, {ch: q.c, size: q.size, hue: lerp(215, 345, q.st), born: now(), die: 0, sid: q.id, zt: clamp((q.size - S.sizeMin) / (S.sizeMax - S.sizeMin || 1), 0, 1), grow: 0});
  Body.setAngle(b, (Math.random() - 0.5) * 0.2);
  const v = speedOf(q.st) / 60;
  Body.setVelocity(b, {x: dx * v + player.velocity.x * 0.5, y: dy * v});
  Body.setAngularVelocity(b, dir * (0.02 + q.st * 0.06));
  Composite.add(world, b); blocks.push(b);
  stats.chars++; stats.big = Math.max(stats.big, q.size);
  const alive = blocks.filter(o => !o.die);
  if (alive.length > S.maxBlocks) alive.slice(0, alive.length - S.maxBlocks).forEach(o => o.die = now());
  SFX.pop(q.st, b.zt); shakeAdd(1.5 + b.zt * 3); buzz(8 + Math.round(b.zt * 20));
  burst(x, y, 6 + b.zt * 10, `hsl(${b.hue} 90% 70%)`, speedOf(q.st) / 200, dx, dy);
  pl.mouth = 1;
}
function erase(all) {
  const last = blocks.filter(b => !b.die).map(b => b.sid).pop();
  let n = 0;
  for (const b of blocks) if (!b.die && (all || b.sid === last)) { b.die = now(); n++; }
  queue = all ? [] : queue.filter(q => q.id !== last);
  if (n) { SFX.erase(); toast(all ? 'ブロックを全部消しました' : '最後の声を消しました'); }
}

/* ---------- 衝突の手応え ---------- */
let lastThud = 0, stopUntil = 0, shake = 0;
function onHit(e) {
  for (const p of e.pairs) {
    const a = p.bodyA, b = p.bodyB, k = a.label === 'block' ? a : b.label === 'block' ? b : null;
    if (!k) continue;
    const o = k === a ? b : a, rv = Math.hypot(a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y);
    if (rv < 1.6) continue;
    const st = clamp(rv / 14, 0, 1) * (0.4 + k.zt * 0.6);
    if (now() - lastThud > 45) { SFX.thud(st, k.zt); lastThud = now(); }
    if (o.label === 'player') continue;
    shakeAdd(st * (2 + k.zt * 10));
    const s = p.collision.supports && p.collision.supports[0];
    if (s) burst(s.x, s.y, 3 + k.zt * 8 * st, 'rgba(255,255,255,.9)', 1 + st * 2, 0, -1);
    if (k.zt > 0.6 && rv > 6 && S.hitstop) { stopUntil = now() + S.hitstop * k.zt; buzz(25); }
  }
}
const shakeAdd = v => { shake = Math.min(24, shake + v * S.shake); };
function burst(x, y, n, col, sp, dx, dy) {
  n = Math.round(n * S.fx);
  for (let i = 0; i < n; i++) {
    const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 2.2, v = (0.5 + Math.random()) * sp * 60;
    parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, max: 0.35 + Math.random() * 0.3, r: 2 + Math.random() * 4, col});
  }
}
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2000); }

/* ---------- 入力：キーボード ---------- */
const keys = {};
const jumpPress = () => { pl.buf = S.buffer; pl.held = true; };
function jumpRelease() { if (!pl.held) return; pl.held = false; if (player && player.velocity.y < 0) Body.setVelocity(player, {x: player.velocity.x, y: player.velocity.y * (1 - S.jumpCut)}); }
addEventListener('keydown', e => {
  if (e.target.id === 'textIn') { if (e.key === 'Enter') { fireText(); e.preventDefault(); } else if (e.key === 'Escape') e.target.blur(); return; }
  const k = e.key.toLowerCase();
  if (k === 'escape') { isOpen('ovSet') ? closeOv('ovSet') : toggleMenu(); return; }
  if (!started || e.repeat && k === 'v') return;
  keys[k] = true;
  if (k === 'v') voiceDown();
  else if (k === 'm') toggleMute();
  else if (k === 'k') toggleKana();
  else if (k === 't') { toggleText(true); setTimeout(() => $('textIn').focus(), 0); e.preventDefault(); }
  else if (k === 'x') erase(false); else if (k === 'c') erase(true);
  else if (k === 'q') setAim(aim + 5); else if (k === 'e') setAim(aim - 5);
  if ([' ', 'w', 'arrowup'].includes(k)) { if (!e.repeat) jumpPress(); e.preventDefault(); }
  if (k === 'arrowdown') e.preventDefault();
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (k === 'v') voiceUp(); if ([' ', 'w', 'arrowup'].includes(k)) jumpRelease(); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; voiceUp(); });
addEventListener('wheel', e => { if (started && !paused && !e.target.closest('.card')) setAim(aim - Math.sign(e.deltaY) * 3); }, {passive: true});

/* ---------- 入力：タッチ／マウスを1か所で受ける ----------
   どの指が何を握っているかを画面の位置で判定する。pointer イベントには頼らない。 */
let isTouch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
function setTouch(on) { isTouch = on; document.body.classList.toggle('pc', !on); $('pcKeys').style.display = on ? 'none' : ''; layout(); }
const grabs = new Map(); // contactId -> {kind}
const stick = {id: null, ox: 0, oy: 0, ax: 0, flick: false};
const inRect = (el, x, y, pad = 0) => { const r = el.getBoundingClientRect(); return r.width && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad; };
function contactDown(id, x, y, target) {
  if (!started || paused) return false;
  if (target && target.closest && target.closest('#top, #textBar, #meters, #chip, .ov')) return false; // 通常のボタン・入力欄へ任せる
  let kind = null;
  if (inRect($('bVoice'), x, y, 8)) { kind = 'voice'; $('bVoice').classList.add('on'); voiceDown(); }
  else if (isTouch && inRect($('bJump'), x, y, 8)) { kind = 'jump'; $('bJump').classList.add('on'); jumpPress(); }
  else if (inRect($('dial'), x, y, 6)) { kind = 'dial'; dialAt(x, y); }
  else if (isTouch && x < innerWidth * 0.5 && stick.id === null) {
    kind = 'stick'; Object.assign(stick, {id, ox: x, oy: y, ax: 0, flick: false}); drawStick(x, y, x, y, true);
  }
  if (kind) grabs.set(id, kind);
  return !!kind;
}
function contactMove(id, x, y) {
  const k = grabs.get(id);
  if (k === 'dial') dialAt(x, y);
  if (k !== 'stick') return;
  const R = S.stickR;
  let dx = x - stick.ox, dy = y - stick.oy, d = Math.hypot(dx, dy);
  if (d > R * 1.4) { const f = (d - R * 1.4) / d; stick.ox += dx * f; stick.oy += dy * f; dx = x - stick.ox; dy = y - stick.oy; d = Math.hypot(dx, dy); }
  const m = Math.min(1, d / R), a = Math.atan2(dy, dx), nx = Math.cos(a) * m;
  stick.ax = Math.abs(nx) < S.stickDead ? 0 : Math.sign(nx) * Math.min(1, (Math.abs(nx) - S.stickDead) / (1 - S.stickDead) * 1.25);
  drawStick(stick.ox, stick.oy, stick.ox + Math.cos(a) * m * R, stick.oy + Math.sin(a) * m * R, true);
  if (S.stickJump && dy < -R * 0.7 && !stick.flick) { stick.flick = true; jumpPress(); }
  if (stick.flick && dy > -R * 0.3) { stick.flick = false; jumpRelease(); }
}
function contactUp(id) {
  const k = grabs.get(id); if (!k) return;
  grabs.delete(id);
  if (k === 'voice') { $('bVoice').classList.remove('on'); voiceUp(); }
  if (k === 'jump') { $('bJump').classList.remove('on'); jumpRelease(); }
  if (k === 'stick') { if (stick.flick) jumpRelease(); stick.id = null; stick.ax = 0; homeStick(); }
}
let touches = 0;
addEventListener('touchstart', e => {
  touches++;
  if (!isTouch) setTouch(true);
  let used = false;
  for (const t of e.changedTouches) used = contactDown('t' + t.identifier, t.clientX, t.clientY, e.target) || used;
  if (used && e.cancelable) e.preventDefault();
}, {passive: false, capture: true});
addEventListener('touchmove', e => {
  for (const t of e.changedTouches) contactMove('t' + t.identifier, t.clientX, t.clientY);
  if (e.cancelable && !e.target.closest('.card')) e.preventDefault();
}, {passive: false, capture: true});
const tEnd = e => { for (const t of e.changedTouches) contactUp('t' + t.identifier); };
addEventListener('touchend', tEnd, {capture: true}); addEventListener('touchcancel', tEnd, {capture: true});
let mouseFromTouch = 0;
addEventListener('touchend', () => { mouseFromTouch = now(); }, {capture: true});
addEventListener('mousedown', e => { if (now() - mouseFromTouch < 800 || e.button) return; if (contactDown('m', e.clientX, e.clientY, e.target)) e.preventDefault(); });
addEventListener('mousemove', e => contactMove('m', e.clientX, e.clientY));
addEventListener('mouseup', () => contactUp('m'));
['gesturestart', 'gesturechange', 'dblclick', 'contextmenu'].forEach(t => document.addEventListener(t, e => { if (!e.target.closest('input')) e.preventDefault(); }, {passive: false}));
// 通常ボタン：指を離した位置がボタン上なら押したことにする（click が来ない環境向け）
document.addEventListener('touchend', e => {
  const b = e.target.closest && e.target.closest('button');
  if (!b || b.closest('#pad')) return;
  const t = e.changedTouches[0];
  if (t && inRect(b, t.clientX, t.clientY)) { e.preventDefault(); b.click(); }
}, {passive: false});

/* スティックの表示 */
function stickHome() { const p = $('pad').getBoundingClientRect(); const y = innerHeight - Math.max(12, p.height / 2) - 50; return {x: Math.max(90, Math.min(innerWidth * 0.2, 160)), y: Math.min(y, innerHeight - 90)}; }
function drawStick(bx, by, kx, ky, act) { $('stick').style.transform = `translate(${bx}px,${by}px)`; $('knob').style.transform = `translate(${kx}px,${ky}px)`; $('stick').classList.toggle('act', act); }
function homeStick() {
  const h = stickHome(), kn = $('knob');
  kn.style.transition = 'transform .25s cubic-bezier(.22,1,.36,1)';
  drawStick(h.x, h.y, h.x, h.y, false);
  setTimeout(() => kn.style.transition = '', 260);
  $('stickHint').style.transform = `translate(calc(${h.x}px - 50%), ${h.y + S.stickR + 6}px)`;
}

/* ダイヤル */
const AMIN = -45, AMAX = 85, dial = $('dial');
function drawDial() {
  const P = (d, r) => [Math.cos(d * Math.PI / 180) * r, -Math.sin(d * Math.PI / 180) * r];
  const arc = (a, b, r) => { const [x0, y0] = P(a, r), [x1, y1] = P(b, r); return `M${x0} ${y0}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 0 ${x1} ${y1}`; };
  let ticks = '';
  for (let d = AMIN; d <= AMAX; d += 15) { const [a, b] = P(d, 40), [c, e] = P(d, 46); ticks += `<line x1="${a}" y1="${b}" x2="${c}" y2="${e}" stroke="#1d2433" stroke-opacity=".35" stroke-width="2"/>`; }
  const [nx, ny] = P(aim, 38);
  dial.innerHTML = `<circle r="56" fill="rgba(255,255,255,.88)" stroke="rgba(29,36,51,.15)"/>
    <path d="${arc(AMIN, AMAX, 48)}" fill="none" stroke="#e7ebf2" stroke-width="10" stroke-linecap="round"/>
    <path d="${arc(Math.min(0, aim), Math.max(0, aim), 48)}" fill="none" stroke="#ff5a36" stroke-width="10" stroke-linecap="round"/>${ticks}
    <line x2="${nx}" y2="${ny}" stroke="#1d2433" stroke-width="6" stroke-linecap="round"/>
    <circle cx="${nx}" cy="${ny}" r="9" fill="#ff5a36" stroke="#fff" stroke-width="3"/><circle r="7" fill="#1d2433"/>
    <text x="-50" y="34" font-size="11" font-weight="800" fill="#1d2433" fill-opacity=".55">後</text>
    <text x="38" y="34" font-size="11" font-weight="800" fill="#1d2433" fill-opacity=".55">前</text>`;
  $('dialL').textContent = `角度 ${Math.round(aim)}°`;
}
function setAim(v) { aim = clamp(v, AMIN, AMAX); drawDial(); }
function dialAt(x, y) {
  const r = dial.getBoundingClientRect();
  let d = Math.atan2(-(y - r.top - r.height / 2), x - r.left - r.width / 2) * 180 / Math.PI;
  if (d < -135) d += 360;
  setAim(d > 90 ? AMAX : d);
}

/* ---------- ボタン・画面 ---------- */
function toggleText(on) {
  on = on ?? !$('textBar').classList.contains('show');
  $('textBar').classList.toggle('show', on); $('bText').classList.toggle('on', on); layout();
}
function toggleKana() {
  kana = kana === 'kata' ? 'hira' : 'kata';
  $('kK').classList.toggle('on', kana === 'kata'); $('kH').classList.toggle('on', kana === 'hira');
  try { localStorage.setItem(SK + '.kana', kana); } catch (e) {}
  toast(kana === 'kata' ? 'カタカナで出します' : 'ひらがなで出します');
}
try { if (localStorage.getItem(SK + '.kana') === 'hira') { kana = 'kata'; toggleKana(); } } catch (e) {}
function toggleMute() { muted = !muted; $('bMute').textContent = muted ? '消音中' : '音'; $('bMute').classList.toggle('on', muted); }
const isOpen = id => $(id).classList.contains('show');
function openOv(id) { const o = $(id); o.classList.remove('hide'); o.classList.add('show'); syncPause(); }
function closeOv(id) { const o = $(id); if (!o.classList.contains('show')) return; o.classList.replace('show', 'hide'); setTimeout(() => o.classList.remove('hide'), 180); syncPause(); }
function syncPause() {
  paused = ['ovTitle', 'ovMenu', 'ovSet', 'ovRes', 'ovRot'].some(isOpen);
  if (paused) { for (const id of [...grabs.keys()]) contactUp(id); if (voice.state === 'listening') voiceUp(true); }
}
function toggleMenu() { if (started) isOpen('ovMenu') ? closeOv('ovMenu') : openOv('ovMenu'); }
function openSet() { buildSettings(); openOv('ovSet'); }
function goFull() {
  try {
    const d = document.documentElement, p = d.requestFullscreen ? d.requestFullscreen() : d.webkitRequestFullscreen && d.webkitRequestFullscreen();
    if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
  } catch (e) {}
}
const on = (id, f) => $(id).addEventListener('click', f);
on('bKana', toggleKana); on('bText', () => toggleText()); on('bMute', toggleMute); on('bSet', openSet); on('bMenu', toggleMenu);
on('bFire', fireText);
on('mResume', () => closeOv('ovMenu')); on('mRestart', () => { closeOv('ovMenu'); restart(); });
on('mSet', () => { closeOv('ovMenu'); openSet(); }); on('mFull', () => document.fullscreenElement ? document.exitFullscreen() : goFull());
on('mTitle', () => { closeOv('ovMenu'); started = false; openOv('ovTitle'); });
on('sClose', () => closeOv('ovSet'));
on('sReset', () => { for (const d of DEFS) if (!isGroup(d)) S[d[0]] = defOf(d); save(); apply(); buildSettings(); toast('初期値に戻しました'); });
on('rAgain', () => { closeOv('ovRes'); restart(); }); on('rTitle', () => { closeOv('ovRes'); started = false; openOv('ovTitle'); });
let rotOk = false;
on('rotGo', () => { rotOk = true; closeOv('ovRot'); });
function checkRot() { if (isTouch && innerHeight > innerWidth && !rotOk && started) openOv('ovRot'); else if (isOpen('ovRot') && innerWidth >= innerHeight) closeOv('ovRot'); }
document.addEventListener('visibilitychange', () => { if (document.hidden && started && !paused) openOv('ovMenu'); });

on('bStart', () => {
  initAudio(); loadDict();
  if (isTouch && S.autoFull && !inFrame) goFull();
  started = true; closeOv('ovTitle'); restart(); checkRot();
  if (!mic.ok) {
    micBusy = true;
    Promise.race([openMic(), new Promise(r => setTimeout(() => r('timeout'), 6000))]).then(ok => {
      micBusy = false; apply();
      if (ok === true) { if (!SR) toast('音声認識は未対応：声の大きさ・高さ＋入力欄の言葉で発射'); return; }
      if (dictCap) toast('声で言葉を入力できます（大きさ・速さは左上で調整）');
      else { toast(inFrame ? 'この画面ではマイクが使えません → 「文字」で発射できます' : 'マイクが使えません → 「文字」で発射できます'); toggleText(true); }
    });
  }
});
let micBusy = false;
$('envNote').textContent = inFrame
  ? 'claude.ai 内では声の大きさ・高さを測れません（言葉は音声入力、大きさ・速さは左上で調整）。ブラウザで開くとマイクで全部遊べます。'
  : 'Chrome / Edge / Safari 推奨。マイクの使用を許可してください。';

/* ---------- 配置（はみ出し・重なり防止） ---------- */
function layout() {
  const tb = $('textBar');
  if (tb.classList.contains('show')) {
    const pad = $('pad').getBoundingClientRect(), left = isTouch ? Math.min(innerWidth * 0.36, 300) : 16, right = pad.left - 10;
    const w = Math.min(460, right - left);
    if (w >= 240) Object.assign(tb.style, {left: left + 'px', width: w + 'px', top: '', bottom: Math.max(12, innerHeight - pad.bottom) + 'px'});
    else { const m = $('meters').getBoundingClientRect(), ww = Math.min(460, innerWidth - 24); Object.assign(tb.style, {left: (innerWidth - ww) / 2 + 'px', width: ww + 'px', top: m.bottom + 8 + 'px', bottom: 'auto'}); }
  }
  if (stick.id === null) homeStick();
}
addEventListener('resize', () => { resize(); layout(); checkRot(); });

/* ---------- 更新 ---------- */
const STEP = 1000 / 60;
function update() {
  const t = now(), p = player.position;
  let dir = ((keys.d || keys.arrowright) ? 1 : 0) - ((keys.a || keys.arrowleft) ? 1 : 0);
  if (!dir && stick.ax) dir = stick.ax;
  if (dir) pl.face = Math.sign(dir);
  const under = Query.region(Composite.allBodies(world), {min: {x: p.x - 15, y: p.y + 26}, max: {x: p.x + 15, y: p.y + 31}}).filter(b => b !== player && !b.die);
  const was = pl.ground;
  pl.ground = under.length > 0 && player.velocity.y > -0.5;
  pl.coyote = pl.ground ? S.coyote : pl.coyote - STEP;
  if (pl.ground && !was && pl.fallV > 6) { SFX.land(); burst(p.x, p.y + 27, 6, 'rgba(255,255,255,.9)', 1.5, 0, -1); pl.squash = 1; }
  pl.fallV = player.velocity.y;
  let vx = lerp(player.velocity.x, dir * S.run / 60, pl.ground ? S.accel : S.accel * 0.6);
  const ride = pl.ground && !dir && under.find(b => b.label === 'block');
  if (ride) vx = lerp(vx, ride.velocity.x, 0.5);
  Body.setVelocity(player, {x: vx, y: player.velocity.y});
  if (pl.buf > 0) pl.buf -= STEP;
  if (pl.buf > 0 && pl.coyote > 0) {
    Body.setVelocity(player, {x: player.velocity.x, y: -S.jump / 60 * (pl.held ? 1 : 1 - S.jumpCut)});
    pl.buf = 0; pl.coyote = 0; pl.squash = -1; SFX.jump(); burst(p.x, p.y + 27, 5, 'rgba(255,255,255,.8)', 1, 0, 1);
  }
  if (player.isSleeping) Sleeping.set(player, false);
  if (voice.state === 'listening' && voice.src === 'mic' && mic.db > S.volGate) voice.frames.push({db: mic.db, hz: mic.hz});
  if (voice.state === 'converting' && t > voice.until) finishVoice();
  while (queue.length && queue[0].at <= t) spawnBlock(queue.shift());
  for (const b of blocks) {
    if (!b.die && S.life > 0 && t - b.born > S.life * 1000) b.die = t;
    if ((b.die && t - b.die > 260) || b.position.y > KILL + 400) { Composite.remove(world, b); b.gone = true; }
  }
  blocks = blocks.filter(b => !b.gone);
  CHECKS.forEach((x, i) => { if (p.x > x && i + 1 > cp) { cp = i + 1; spawn = {x, y: groundAt(x) - 60}; toast('チェックポイント'); SFX.chime(); } });
  if (p.y > KILL) { stats.falls++; SFX.fall(); buzz(60); Body.setPosition(player, spawn); Body.setVelocity(player, {x: 0, y: 0}); }
  if (!finished && p.x > GOAL) {
    finished = true; SFX.chime(); buzz([30, 40, 30]); stats.time = (t - stats.t0) / 1000;
    $('resStat').innerHTML = [['タイム', stats.time.toFixed(1) + ' 秒'], ['叫んだ回数', stats.shouts + ' 回'], ['出した文字', stats.chars + ' 個'], ['最大ブロック', stats.big + ' px'], ['落ちた回数', stats.falls + ' 回']].map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
    setTimeout(() => openOv('ovRes'), 600);
  }
  Engine.update(engine, STEP);
}

/* ---------- 描画 ---------- */
const cv = $('cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; }
resize();
const cam = {x: 100, y: 400};
const clouds = Array.from({length: 14}, (_, i) => ({x: i * 520 + Math.random() * 300, y: 40 + Math.random() * 170, s: 0.6 + Math.random() * 0.8}));
function rr(x, y, w, h, r) { // 角丸（古いブラウザでも動く）
  r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const FONT = '"M PLUS Rounded 1c", sans-serif';
function draw(dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#6ec6ff'); sky.addColorStop(1, '#d8f1ff');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  if (!player) return;
  const z = H / S.zoom, p = player.position;
  cam.x = lerp(cam.x, p.x + pl.face * 45 / z + player.velocity.x * 8, S.camLag);
  cam.y = Math.min(lerp(cam.y, p.y - 60, S.camLag * 0.8), G + 340 - H / z / 2);
  shake *= Math.pow(0.0015, dt / 1000);
  for (const c of clouds) {
    const x = ((c.x - cam.x * 0.15) % 7280 + 7280) % 7280 - 400;
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath();
    ctx.ellipse(x, c.y, 60 * c.s, 22 * c.s, 0, 0, 7); ctx.ellipse(x + 40 * c.s, c.y - 12 * c.s, 40 * c.s, 24 * c.s, 0, 0, 7); ctx.fill();
  }
  for (const [par, col, amp, base, fq] of [[0.25, '#a5dcb5', 40, 0.62, 0.004], [0.45, '#7fcb93', 30, 0.72, 0.006]]) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W + 20; x += 20) { const wx = x / z + cam.x * par; ctx.lineTo(x, H * base - Math.sin(wx * fq) * amp - Math.sin(wx * fq * 2.3 + 1) * amp * 0.4); }
    ctx.lineTo(W, H); ctx.fill();
  }
  ctx.save();
  ctx.translate(W / 2 + (Math.random() - 0.5) * shake, H / 2 + (Math.random() - 0.5) * shake); ctx.scale(z, z); ctx.translate(-cam.x, -cam.y);
  for (const b of statics) {
    const x = b.position.x - b.w / 2, y = b.position.y - b.h / 2;
    ctx.fillStyle = '#c98a55'; ctx.fillRect(x, y, b.w, b.h);
    ctx.fillStyle = 'rgba(0,0,0,.06)'; for (let i = 20; i < b.h; i += 34) ctx.fillRect(x, y + i, b.w, 3);
    ctx.fillStyle = '#5cbf5a'; rr(x - 2, y - 4, b.w + 4, Math.min(16, b.h + 4), 6); ctx.fill();
    ctx.fillStyle = '#7fd97a'; ctx.fillRect(x, y - 4, b.w, 4);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  CHECKS.forEach((x, i) => {
    const y = groundAt(x); ctx.fillStyle = '#556'; ctx.fillRect(x - 2, y - 70, 4, 70);
    ctx.fillStyle = i < cp ? '#2f7cf6' : '#b8c0cc'; ctx.beginPath(); ctx.moveTo(x + 2, y - 70); ctx.lineTo(x + 34, y - 60); ctx.lineTo(x + 2, y - 50); ctx.fill();
  });
  { const y = groundAt(GOAL + 10), w = Math.sin(now() / 300) * 6;
    ctx.fillStyle = '#334'; ctx.fillRect(GOAL - 3, y - 150, 6, 150);
    ctx.fillStyle = '#ff5a36'; ctx.beginPath(); ctx.moveTo(GOAL + 3, y - 150); ctx.quadraticCurveTo(GOAL + 40, y - 140 + w, GOAL + 70, y - 128); ctx.lineTo(GOAL + 3, y - 106); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 16px ${FONT}`; ctx.fillText('ゴール', GOAL + 26, y - 122); }
  ctx.font = `800 15px ${FONT}`;
  for (const [x, t] of SIGNS) {
    const y = groundAt(x), w = ctx.measureText(t).width + 20;
    ctx.fillStyle = '#8a5a34'; ctx.fillRect(x - 3, y - 50, 6, 50);
    ctx.fillStyle = '#fff6e6'; rr(x - w / 2, y - 84, w, 32, 8); ctx.fill(); ctx.strokeStyle = '#8a5a34'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5a3a20'; ctx.fillText(t, x, y - 67);
  }
  if (S.guide && started) drawGuide();
  const t = now();
  for (const b of blocks) {
    const k = b.die ? 1 - eoq(clamp((t - b.die) / 260, 0, 1)) : 1;
    b.grow = Math.min(1, b.grow + dt / 120);
    const s = b.size * k * lerp(0.6, 1, eoq(b.grow)), r = s * S.round;
    ctx.save(); ctx.translate(b.position.x, b.position.y); ctx.rotate(b.angle); ctx.globalAlpha = k;
    ctx.fillStyle = 'rgba(0,0,0,.18)'; rr(-s / 2 + 2, -s / 2 + 4, s, s, r); ctx.fill();
    const g = ctx.createLinearGradient(0, -s / 2 - 1, 0, s / 2 + 1); g.addColorStop(0, `hsl(${b.hue} 85% 66%)`); g.addColorStop(1, `hsl(${b.hue} 75% 50%)`);
    ctx.fillStyle = g; rr(-s / 2, -s / 2, s, s, r); ctx.fill();
    ctx.strokeStyle = `hsl(${b.hue} 70% 34%)`; ctx.lineWidth = Math.max(1.5, s * 0.04); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; rr(-s * 0.42, -s * 0.44, s * 0.84, s * 0.14, r * 0.6); ctx.fill();
    if (s > 4) {
      ctx.font = `800 ${s * 0.72}px ${FONT}`; ctx.lineWidth = s * 0.07; ctx.lineJoin = 'round';
      ctx.strokeStyle = `hsl(${b.hue} 70% 28%)`; ctx.strokeText(b.ch, 0, s * 0.04); ctx.fillStyle = '#fff'; ctx.fillText(b.ch, 0, s * 0.04);
    }
    ctx.restore();
  }
  drawPlayer(dt);
  for (const q of parts) {
    q.t += dt / 1000; q.x += q.vx * dt / 1000; q.y += q.vy * dt / 1000; q.vy += 600 * dt / 1000;
    const u = q.t / q.max; ctx.globalAlpha = Math.max(0, 1 - u); ctx.fillStyle = q.col; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1 - u * 0.5), 0, 7); ctx.fill();
  }
  parts = parts.filter(q => q.t < q.max);
  ctx.font = `800 20px ${FONT}`;
  for (const b of bubbles) {
    b.t += dt / 1000; ctx.globalAlpha = clamp(1 - (b.t - 1.2) / 0.3, 0, 1);
    const w = ctx.measureText(b.txt).width + 24, y = b.y - eoq(Math.min(1, b.t / 0.35)) * 20;
    ctx.fillStyle = '#fff'; rr(b.x - w / 2, y - 18, w, 36, 18); ctx.fill(); ctx.fillStyle = '#1d2433'; ctx.fillText(b.txt, b.x, y + 1);
  }
  bubbles = bubbles.filter(b => b.t < 1.5);
  ctx.globalAlpha = 1; ctx.restore();
}
function liveT() { // 今の声（または手動値）から大きさ・速さの割合
  if (voice.state === 'listening' && voice.src === 'mic' && mic.db > S.volGate) return {vt: tVol(mic.db), pt: tPitch(mic.hz), live: true};
  if (!mic.ok) return {vt: +$('mSize').value, pt: +$('mSpeed').value, live: voice.state === 'listening'};
  return {vt: 0.35, pt: 0.5, live: false};
}
function drawGuide() {
  const a = aim * Math.PI / 180, d = pl.face, L = liveT(), size = sizeOf(L.vt), v = speedOf(L.pt), off = 30 + size * 0.62;
  let x = player.position.x + d * 6 + Math.cos(a) * d * off, y = player.position.y - 12 - Math.sin(a) * off, vx = Math.cos(a) * d * v, vy = -Math.sin(a) * v;
  ctx.fillStyle = L.live ? 'rgba(255,90,54,.85)' : 'rgba(29,36,51,.35)';
  for (let i = 0; i < 16; i++) { x += vx * 0.045; y += vy * 0.045; vy += 1000 * S.gravity * 0.045; ctx.beginPath(); ctx.arc(x, y, L.live ? 4 : 3, 0, 7); ctx.fill(); }
  if (L.live) { ctx.strokeStyle = 'rgba(255,90,54,.7)'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.strokeRect(x - size / 2, y - size / 2, size, size); ctx.setLineDash([]); }
}
function drawPlayer(dt) {
  const p = player.position, f = pl.face;
  pl.squash = lerp(pl.squash, 0, 1 - Math.pow(0.001, dt / 1000)); pl.mouth = Math.max(0, pl.mouth - dt / 250);
  const talk = voice.state === 'listening' ? (voice.src === 'mic' ? clamp((mic.db - S.volGate) / 30, 0.15, 1) : 0.5 + Math.sin(now() / 90) * 0.3) : pl.mouth;
  const run = Math.abs(player.velocity.x) > 0.5 && pl.ground, ph = run ? Math.sin(now() / 70) : 0;
  ctx.save(); ctx.translate(p.x, p.y + 27); ctx.scale(f * (1 + pl.squash * 0.15), 1 - pl.squash * 0.15);
  ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.beginPath(); ctx.ellipse(0, 0, 18, 4, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#1d2433'; rr(-12 + ph * 5, -10, 10, 10, 4); ctx.fill(); rr(2 - ph * 5, -10, 10, 10, 4); ctx.fill();
  ctx.translate(0, ph * 2);
  ctx.fillStyle = '#ffcf3a'; rr(-17, -54, 34, 46, 16); ctx.fill(); ctx.strokeStyle = '#d99a12'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff3dc'; rr(-11, -48, 26, 22, 10); ctx.fill();
  ctx.fillStyle = '#1d2433'; ctx.beginPath(); ctx.arc(4, -40, 2.6, 0, 7); ctx.arc(11, -40, 2.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#c7321a'; ctx.beginPath(); ctx.ellipse(9, -32, 3.5 + talk * 2.2, 1.5 + talk * 5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#d99a12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-6, -54); ctx.quadraticCurveTo(-10, -66, -2, -70); ctx.stroke();
  ctx.fillStyle = '#ff5a36'; ctx.beginPath(); ctx.arc(-2, -70, 4.5, 0, 7); ctx.fill();
  if (talk > 0.2) { ctx.strokeStyle = `rgba(255,90,54,${talk * 0.7})`; ctx.lineWidth = 2; for (let i = 1; i <= 2; i++) { ctx.beginPath(); ctx.arc(14, -32, 6 + i * 6 * talk, -0.7, 0.7); ctx.stroke(); } }
  ctx.restore();
}

/* ---------- HUD ---------- */
function hud() {
  const t = now(), M = $('meters');
  M.classList.toggle('manual', !mic.ok);
  if (mic.ok) {
    const on = mic.db > S.volGate, vt = tVol(mic.db), pt = tPitch(mic.hz);
    $('vB').firstChild.style.width = (on ? vt * 100 : 0) + '%'; $('pB').firstChild.style.width = (mic.hz ? pt * 100 : 0) + '%';
    $('vV').textContent = mic.db < -90 ? '無音' : `${Math.round(mic.db)} dB → ${on ? sizeOf(vt) : '—'} px`;
    $('pV').textContent = mic.hz ? `${Math.round(mic.hz)} Hz → ${Math.round(speedOf(pt))}` : '— Hz';
    $('bVoice').style.setProperty('--lv', voice.state === 'listening' && on ? vt : 0);
  } else {
    $('vV').textContent = `手動 ${sizeOf(+$('mSize').value)} px`; $('pV').textContent = `手動 ${Math.round(speedOf(+$('mSpeed').value))} px/s`;
  }
  $('bVoice').classList.toggle('on', voice.state === 'listening');
  const st = $('st'), wt = $('wt');
  let m, cls = '';
  if (voice.state === 'listening') { cls = 'live'; m = '聞いています… ' + (voice.text + voice.interim); }
  else if (voice.state === 'converting') { cls = 'busy'; const tot = voice.until - voice.c0, left = Math.max(0, voice.until - t); m = `言葉に変換中… 残り${(left / 1000).toFixed(1)}秒`; wt.firstChild.style.width = (100 - left / tot * 100) + '%'; }
  else if (queue.length) m = `発射中（残り${queue.length}字）`;
  else if (micBusy) m = 'マイクを準備中…（許可を求められたら「許可」）';
  else if (!started) m = '準備OK';
  else if (voiceMode() === 'dict') m = '「声」をタップして話す → もう一度タップで発射';
  else if (voiceMode() === 'none') m = '「文字」で言葉を入れて発射（大きさ・速さは上で調整）';
  else m = isTouch ? (S.voiceTap ? '「声」をタップして話す' : '「声」を押しながら話す') : 'V を押しながら話す → 離すと発射';
  if (isTouch) m += `（タッチ${touches}）`;
  st.className = cls; $('stT').textContent = m; $('stT').title = m;
  wt.style.visibility = voice.state === 'converting' ? 'visible' : 'hidden';
}

/* ---------- ループ（エラーが出ても止めない） ---------- */
let acc = 0, last = now();
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(50, t - last); last = t;
  try {
    analyse();
    if (started && !paused) {
      if (t < stopUntil) acc = 0;
      else { acc += dt; let n = 0; while (acc >= STEP && n < 4) { update(); acc -= STEP; n++; } if (n === 4) acc = 0; }
    }
  } catch (e) { showErr('update: ' + (e.stack || e)); }
  try { draw(paused ? 0 : dt); } catch (e) { showErr('draw: ' + (e.stack || e)); }
  try { hud(); } catch (e) { showErr('hud: ' + (e.stack || e)); }
}
setTouch(isTouch);
resetWorld(); drawDial(); apply();
requestAnimationFrame(frame);
window.__koe = {get player() { return player; }, get blocks() { return blocks; }, stick, get touches() { return touches; }, get dict() { return dictState; }};
}
