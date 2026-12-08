'use strict';

/* ============================================================
   EL SISTEMA — misiones diarias de entrenamiento
   Todo se guarda en el teléfono (localStorage).
   ============================================================ */

const STORE_KEY = 'sistema.state.v1';
const DIFFS = {
  beg: { name: 'Principiante', desc: 'Empiezo desde cero o hace tiempo no entreno.' },
  int: { name: 'Intermedio', desc: 'Puedo hacer 15 flexiones seguidas.' },
  adv: { name: 'Avanzado', desc: 'Entreno con frecuencia.' },
};

// Ejercicios base (repeticiones por nivel de dificultad)
const CORE = [
  { id: 'squat', type: 'squat', name: 'Sentadillas', note: 'Bajar hasta muslos paralelos', base: { beg: 20, int: 35, adv: 50 } },
  { id: 'push', type: 'push', name: 'Flexiones', note: 'Pecho casi al suelo, cuerpo recto', base: { beg: 8, int: 15, adv: 25 } },
  { id: 'burpee', type: 'burpee', name: 'Burpees', note: 'Con salto al final', base: { beg: 5, int: 10, adv: 15 } },
];
const DUMBBELL = [
  { id: 'curl', name: 'Curl de bíceps con mancuerna', note: 'Repeticiones por brazo', base: { beg: 10, int: 12, adv: 15 } },
  { id: 'row', name: 'Remo a una mano', note: 'Apoyado en rodilla · por brazo', base: { beg: 10, int: 12, adv: 15 } },
  { id: 'press', name: 'Press de hombro', note: 'De pie · por brazo', base: { beg: 8, int: 10, adv: 12 } },
  { id: 'goblet', name: 'Sentadilla goblet', note: 'Mancuerna al pecho', base: { beg: 12, int: 15, adv: 20 } },
  { id: 'rdl', name: 'Peso muerto rumano', note: 'Espalda recta, cadera atrás', base: { beg: 12, int: 15, adv: 20 } },
  { id: 'swing', name: 'Swing con mancuerna', note: 'Impulso con la cadera', base: { beg: 15, int: 20, adv: 25 } },
];
const BONUS = [
  { id: 'b-burpee', type: 'burpee', name: 'Burpees extra', base: { beg: 5, int: 10, adv: 15 } },
  { id: 'b-squat', type: 'squat', name: 'Sentadillas con salto', base: { beg: 10, int: 15, adv: 20 } },
  { id: 'b-push', type: 'push', name: 'Flexiones lentas (3 s bajando)', base: { beg: 5, int: 8, adv: 12 } },
  { id: 'b-db', type: 'db', name: 'Mantener mancuerna a un lado (segundos por brazo)', base: { beg: 30, int: 45, adv: 60 } },
];

const RANKS = [
  { min: 50, r: 'S', title: 'Leyenda', color: '#ff4dd2' },
  { min: 35, r: 'A', title: 'Maestro del Sistema', color: '#ffcf4d' },
  { min: 20, r: 'B', title: 'Élite', color: '#ff8a3d' },
  { min: 10, r: 'C', title: 'Guerrero constante', color: '#45f0a0' },
  { min: 5, r: 'D', title: 'Cazador en ascenso', color: '#4fd8ff' },
  { min: 1, r: 'E', title: 'Novato despertado', color: '#9aa9b8' },
];
const STAT_NAMES = { FUE: 'Fuerza', AGI: 'Agilidad', VIT: 'Vitalidad', RES: 'Resistencia' };

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); };
const vibrate = p => navigator.vibrate && navigator.vibrate(p);
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const roundReps = n => n >= 20 ? Math.round(n / 5) * 5 : Math.max(1, Math.round(n));

/* ---------- estado ---------- */
let S = load();

function freshState(diff) {
  return {
    v: 1, diff, created: dayKey(), lastDay: dayKey(),
    level: 1, xp: 0, totalXp: 0, points: 0,
    stats: { FUE: 10, AGI: 10, VIT: 10, RES: 10 },
    streak: 0, bestStreak: 0, completed: 0, missed: 0,
    totals: { squat: 0, push: 0, burpee: 0, db: 0 },
    days: {}, penalty: null, notif: false,
  };
}
function load() { try { return JSON.parse(localStorage.getItem(STORE_KEY)); } catch { return null; } }
function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify(S));
  // copia mínima para que el service worker sepa si hay que recordar
  if ('caches' in window) {
    const today = S.days[dayKey()];
    caches.open('sistema-state').then(c => c.put('state', new Response(JSON.stringify({ doneDay: today && today.done ? dayKey() : null }))));
  }
}

const xpNeeded = lvl => 100 + 40 * (lvl - 1);
const rankOf = lvl => RANKS.find(r => lvl >= r.min);
const levelFactor = () => Math.min(2.5, 1 + (S.level - 1) * 0.07);

/* ---------- generación de misiones ---------- */
function buildQuest(k) {
  const r = rng(hash('quest' + k));
  const sunday = parseDay(k).getDay() === 0;
  const f = levelFactor() * (sunday ? 0.6 : 1);
  const db = DUMBBELL[Math.floor(r() * DUMBBELL.length)];
  const items = [...CORE, { ...db, type: 'db' }].map(e => ({
    id: e.id, type: e.type, name: e.name, note: e.note, target: roundReps(e.base[S.diff] * f),
  }));
  let bonus = null;
  if (r() < 0.35) {
    const b = BONUS[Math.floor(r() * BONUS.length)];
    bonus = { id: b.id, type: b.type, name: b.name, note: 'Misión oculta', target: roundReps(b.base[S.diff] * levelFactor()) };
  }
  return { sunday, items, bonus };
}

function today() {
  const k = dayKey();
  if (!S.days[k]) S.days[k] = { quest: buildQuest(k), progress: {}, done: false, bonusDone: false, announced: false };
  return S.days[k];
}

function buildPenalty(days) {
  const m = Math.min(days, 3);
  const f = levelFactor();
  return {
    days,
    items: [
      { id: 'p-burpee', type: 'burpee', name: 'Burpees de castigo', note: 'Sin descanso largo', target: roundReps(CORE[2].base[S.diff] * f * (1 + m)) },
      { id: 'p-squat', type: 'squat', name: 'Sentadillas de castigo', note: '', target: roundReps(CORE[0].base[S.diff] * f * (1 + m * 0.5)) },
      { id: 'p-push', type: 'push', name: 'Flexiones de castigo', note: '', target: roundReps(CORE[1].base[S.diff] * f * (1 + m * 0.5)) },
    ],
    progress: {},
  };
}

/* ---------- paso de los días ---------- */
function processDays() {
  const k = dayKey();
  if (S.lastDay === k) return [];
  const msgs = [];
  let missed = 0;
  for (let d = S.lastDay; d < k; d = addDays(d, 1)) {
    if (d < S.created) continue;
    if (!(S.days[d] && S.days[d].done)) missed++;
  }
  if (missed > 0) {
    const lost = Math.min(S.xp, 50 * missed);
    S.xp -= lost;
    S.missed += missed;
    const prevStreak = S.streak;
    S.streak = 0;
    const totalDays = (S.penalty ? S.penalty.days : 0) + missed;
    S.penalty = buildPenalty(totalDays);
    msgs.push({
      title: 'ADVERTENCIA', red: true,
      body: `No completaste la misión diaria${missed > 1 ? ` durante <span class="red">${missed} días</span>` : ''}.<br><br>
        Has entrado en la <span class="red">ZONA DE PENALIZACIÓN</span>.<br>
        ${lost ? `Pierdes <span class="red">${lost} XP</span>. ` : ''}${prevStreak ? `Tu racha de ${prevStreak} días se ha roto.` : ''}<br><br>
        Completa la misión de castigo para desbloquear la misión de hoy.`,
    });
  }
  S.lastDay = k;
  return msgs;
}

/* ---------- progreso ---------- */
function addProgress(scope, id, delta) {
  const set = scope === 'penalty' ? S.penalty : today();
  const list = scope === 'penalty' ? set.items : (scope === 'bonus' ? [set.quest.bonus] : set.quest.items);
  const item = list.find(i => i.id === id);
  const key = scope === 'bonus' ? 'bonus:' + id : id;
  const cur = set.progress[key] || 0;
  const next = Math.max(0, Math.min(item.target, cur + delta));
  if (next === cur) return;
  set.progress[key] = next;
  S.totals[item.type] += next - cur;
  if (next === item.target) vibrate(40);
  save();
  render();
}

const isComplete = (items, progress, prefix = '') => items.every(i => (progress[prefix + i.id] || 0) >= i.target);

function claimDaily() {
  const t = today();
  if (t.done || !isComplete(t.quest.items, t.progress)) return;
  t.done = true;
  S.streak++;
  S.bestStreak = Math.max(S.bestStreak, S.streak);
  S.completed++;
  const reward = 100 + Math.min(S.streak - 1, 10) * 10;
  const ups = gainXp(reward);
  save();
  vibrate([80, 60, 160]);
  showModal('MISIÓN COMPLETADA', `
    La misión diaria ha sido completada.<br><br>
    Recompensa: <span class="hl">+${reward} XP</span><br>
    Racha actual: <span class="hl">${S.streak} ${S.streak === 1 ? 'día' : 'días'}</span>
    ${ups ? `<br><br>¡<span class="hl">SUBISTE DE NIVEL</span>! Nivel ${S.level}.<br>Tienes <span class="hl">${S.points}</span> puntos de estadística para asignar.` : ''}`,
    [{ label: 'Aceptar', cls: 'big-btn' }]);
  render();
  $('#status').classList.add('flash');
  setTimeout(() => $('#status').classList.remove('flash'), 1300);
}

function claimBonus() {
  const t = today();
  const b = t.quest.bonus;
  if (!b || t.bonusDone || !isComplete([b], t.progress, 'bonus:')) return;
  t.bonusDone = true;
  S.points += 1;
  const ups = gainXp(50);
  save();
  vibrate([60, 40, 60]);
  showModal('MISIÓN OCULTA', `Has completado la misión oculta.<br><br>Recompensa: <span class="hl">+50 XP</span> y <span class="hl">+1 punto</span> de estadística.${ups ? `<br><br>¡Nivel ${S.level}!` : ''}`,
    [{ label: 'Aceptar', cls: 'big-btn' }]);
  render();
}

function claimPenalty() {
  if (!S.penalty || !isComplete(S.penalty.items, S.penalty.progress)) return;
  S.penalty = null;
  save();
  vibrate([80, 60, 160]);
  showModal('PENALIZACIÓN CUMPLIDA', 'Has salido de la zona de penalización.<br><br>La misión diaria ha sido <span class="hl">desbloqueada</span>.',
    [{ label: 'Continuar', cls: 'big-btn' }]);
  render();
}

function gainXp(n) {
  S.xp += n; S.totalXp += n;
  let ups = 0;
  while (S.xp >= xpNeeded(S.level)) { S.xp -= xpNeeded(S.level); S.level++; S.points += 3; ups++; }
  return ups;
}

/* ---------- render ---------- */
function render() {
  if (!S) return;
  const t = today();
  const rk = rankOf(S.level);
  const need = xpNeeded(S.level);
  $('#today-label').textContent = new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'short' });

  $('#status').innerHTML = `
    <div class="lvl"><div class="n">${S.level}</div><div class="l">NIVEL</div></div>
    <div class="who"><span class="title">${rk.title}</span><span class="rank" style="color:${rk.color}">RANGO ${rk.r}</span></div>
    <div><div class="bar"><i style="width:${(S.xp / need) * 100}%"></i></div>
      <div class="xpline"><span>XP ${S.xp} / ${need}</span><span>${S.points ? `<b style="color:var(--gold)">+${S.points} pts</b>` : ''}</span></div></div>
    <div class="streak"><span>Racha <b>${S.streak}</b></span><span>Mejor <b>${S.bestStreak}</b></span><span>Misiones <b>${S.completed}</b></span></div>`;

  renderQuest(t);
  renderStats();
  renderLog();
}

function exerciseHTML(scope, item, progress, prefix = '') {
  const v = progress[prefix + item.id] || 0;
  const done = v >= item.target;
  const step = item.target >= 30 ? [5, 10] : [1, 5];
  return `<div class="ex ${done ? 'done' : ''}">
    <div class="ex-row"><div class="ex-name">${item.name}${item.note ? `<small>${item.note}</small>` : ''}</div>
      <div class="ex-count ${done ? 'ok' : ''}">${done ? '✓ ' : ''}${v} / ${item.target}</div></div>
    <div class="bar"><i style="width:${(v / item.target) * 100}%"></i></div>
    ${done ? '' : `<div class="btns">
      <button class="minus" data-act="add" data-scope="${scope}" data-id="${item.id}" data-n="-${step[0]}">−${step[0]}</button>
      <button data-act="add" data-scope="${scope}" data-id="${item.id}" data-n="${step[0]}">+${step[0]}</button>
      <button data-act="add" data-scope="${scope}" data-id="${item.id}" data-n="${step[1]}">+${step[1]}</button>
      <button class="all" data-act="add" data-scope="${scope}" data-id="${item.id}" data-n="${item.target}">Hecho</button>
    </div>`}
  </div>`;
}

function countdown() {
  const now = new Date();
  const end = new Date(now); end.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((end - now) / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`;
}

function renderQuest(t) {
  const el = $('#view-quest');
  if (S.penalty) {
    const p = S.penalty;
    const ok = isComplete(p.items, p.progress);
    el.innerHTML = `<div class="panel penalty">
      <div class="quest-head"><div class="kicker"><span class="bang">!</span>ZONA DE PENALIZACIÓN</div>
        <h2>Misión de castigo</h2>
        <div class="timer">Días fallados: ${p.days} · La misión diaria está bloqueada</div></div>
      ${p.items.map(i => exerciseHTML('penalty', i, p.progress)).join('')}
      <div class="warn">Si hoy tampoco cumples, el castigo crecerá mañana.</div>
      <button class="big-btn red" data-act="claim-penalty" ${ok ? '' : 'disabled'}>Cumplir castigo</button>
    </div>`;
    return;
  }

  const q = t.quest;
  const ok = isComplete(q.items, t.progress);
  let html = `<div class="panel">
    <div class="quest-head"><div class="kicker"><span class="bang">!</span>MISIÓN DIARIA</div>
      <h2>${q.sunday ? 'Recuperación activa' : 'Entrenamiento del cazador'}</h2>
      <div class="timer">${t.done ? 'Completada' : `Tiempo restante <b id="cd">${countdown()}</b>`}</div></div>`;
  if (t.done) {
    html += `<div class="cleared"><div class="big">MISIÓN COMPLETADA</div><p>Descansa. Mañana el Sistema te asignará una nueva misión.</p></div>`;
  } else {
    html += q.items.map(i => exerciseHTML('daily', i, t.progress)).join('');
    html += `<div class="reward">Recompensa: <b>+${100 + Math.min(S.streak, 10) * 10} XP</b> · racha +1</div>
      <div class="warn">Si no completas la misión antes de medianoche recibirás una penalización.</div>
      <button class="big-btn" data-act="claim-daily" ${ok ? '' : 'disabled'}>Completar misión</button>`;
  }
  html += `</div>`;

  if (t.done && q.bonus && !t.bonusDone) {
    const bok = isComplete([q.bonus], t.progress, 'bonus:');
    html += `<div class="panel bonus"><div class="quest-head"><div class="kicker"><span class="bang">?</span>MISIÓN OCULTA DESBLOQUEADA</div>
      <div class="timer">Opcional · +50 XP y +1 punto</div></div>
      ${exerciseHTML('bonus', q.bonus, t.progress, 'bonus:')}
      <button class="big-btn" data-act="claim-bonus" ${bok ? '' : 'disabled'}>Reclamar</button></div>`;
  }
  el.innerHTML = html;
}

function renderStats() {
  const notifOn = 'Notification' in window && Notification.permission === 'granted';
  $('#view-stats').innerHTML = `<div class="panel">
    ${S.points ? `<div class="points">Puntos disponibles: ${S.points}</div>` : ''}
    <div class="stat-grid">${Object.keys(STAT_NAMES).map(k => `
      <div class="stat"><span class="k">${STAT_NAMES[k].toUpperCase()}</span>
        <span><span class="v">${S.stats[k]}</span>${S.points ? `<button data-act="stat" data-k="${k}" aria-label="Subir ${STAT_NAMES[k]}">+</button>` : ''}</span></div>`).join('')}
    </div>
    <div class="section-title">Totales</div>
    <div class="totals">
      <div class="kv"><span>Sentadillas</span><b>${S.totals.squat}</b></div>
      <div class="kv"><span>Flexiones</span><b>${S.totals.push}</b></div>
      <div class="kv"><span>Burpees</span><b>${S.totals.burpee}</b></div>
      <div class="kv"><span>Reps con mancuerna</span><b>${S.totals.db}</b></div>
      <div class="kv"><span>XP total</span><b>${S.totalXp}</b></div>
      <div class="kv"><span>Días fallados</span><b>${S.missed}</b></div>
    </div>
    <div class="section-title">Ajustes</div>
    <div class="settings">
      <label>Dificultad base
        <select data-act="diff">${Object.entries(DIFFS).map(([k, d]) => `<option value="${k}" ${k === S.diff ? 'selected' : ''}>${d.name}</option>`).join('')}</select></label>
      <label>Recordatorios <button data-act="notif">${notifOn ? 'Activados ✓' : 'Activar'}</button></label>
      <label>Copia de seguridad <span><button data-act="export">Exportar</button> <button data-act="import">Importar</button></span></label>
      <label>Reiniciar progreso <button class="danger" data-act="reset">Reiniciar</button></label>
    </div>
  </div>`;
}

function renderLog() {
  const k = dayKey();
  const cells = [];
  // 5 semanas que terminan hoy, alineadas a lunes
  const dow = (parseDay(k).getDay() + 6) % 7; // 0 = lunes
  let d = addDays(k, -(28 + dow));
  for (let i = 0; i < 35; i++, d = addDays(d, 1)) {
    if (d > k) { cells.push('<div></div>'); continue; }
    const rec = S.days[d];
    let cls = '';
    if (rec && rec.done) cls = 'ok';
    else if (d < k && d >= S.created) cls = 'miss';
    cells.push(`<div class="d ${cls} ${d === k ? 'today' : ''}">${parseDay(d).getDate()}</div>`);
  }
  $('#view-log').innerHTML = `<div class="panel">
    <div class="section-title" style="margin-top:0">Últimas 5 semanas</div>
    <div class="cal">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => `<div class="h">${x}</div>`).join('')}${cells.join('')}</div>
    <div class="legend"><span><i style="background:var(--green)"></i>Completada</span><span><i style="background:var(--red)"></i>Fallada</span></div>
  </div>`;
}

/* ---------- modal ---------- */
const modalQueue = [];
function showModal(title, body, actions, red = false) {
  modalQueue.push({ title, body, actions, red });
  if (modalQueue.length === 1) openNextModal();
}
function openNextModal() {
  const m = modalQueue[0];
  if (!m) { $('#modal').classList.add('hidden'); return; }
  $('#modal-title').textContent = m.title;
  $('#modal-body').innerHTML = m.body;
  $('.window').classList.toggle('penalty', !!m.red);
  const box = $('#modal-actions');
  box.innerHTML = '';
  (m.actions || []).forEach(a => {
    const b = document.createElement('button');
    b.className = a.cls || 'big-btn';
    b.textContent = a.label;
    b.onclick = () => { modalQueue.shift(); if (a.fn) a.fn(); openNextModal(); };
    box.appendChild(b);
  });
  $('#modal').classList.remove('hidden');
}

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const tab = e.target.closest('.tab');
  if (tab) {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === tab));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'view-' + tab.dataset.view));
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b || b.tagName === 'SELECT') return;
  const act = b.dataset.act;
  if (act === 'add') addProgress(b.dataset.scope, b.dataset.id, Number(b.dataset.n));
  else if (act === 'claim-daily') claimDaily();
  else if (act === 'claim-bonus') claimBonus();
  else if (act === 'claim-penalty') claimPenalty();
  else if (act === 'stat' && S.points > 0) { S.stats[b.dataset.k]++; S.points--; save(); render(); }
  else if (act === 'notif') enableNotifications();
  else if (act === 'export') exportData();
  else if (act === 'import') importData();
  else if (act === 'reset') showModal('REINICIAR', '¿Seguro? Se borrará <span class="red">todo</span> tu progreso.', [
    { label: 'Cancelar', cls: 'big-btn' },
    { label: 'Borrar', cls: 'big-btn red', fn: () => { localStorage.removeItem(STORE_KEY); location.reload(); } },
  ], true);
});

document.addEventListener('change', e => {
  if (e.target.dataset.act === 'diff') {
    S.diff = e.target.value;
    const t = today();
    // si aún no has empezado la misión de hoy, se regenera con la nueva dificultad
    if (!t.done && !Object.keys(t.progress).length) t.quest = buildQuest(dayKey());
    save(); render();
  }
});

async function enableNotifications() {
  if (!('Notification' in window)) {
    showModal('SISTEMA', 'Este navegador no permite notificaciones. Instala la app desde Chrome en Android para recibirlas.', [{ label: 'Entendido' }]);
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { render(); return; }
  S.notif = true; save();
  let periodic = false;
  try {
    const reg = await navigator.serviceWorker.ready;
    if ('periodicSync' in reg) {
      await reg.periodicSync.register('quest-reminder', { minInterval: 6 * 60 * 60 * 1000 });
      periodic = true;
    }
    reg.showNotification('[SISTEMA] Recordatorios activados', { body: 'El Sistema te avisará si tu misión diaria sigue pendiente.', icon: 'icons/icon-192.png' });
  } catch { /* sin soporte */ }
  if (!periodic) {
    showModal('SISTEMA', 'Notificaciones activadas. Tu navegador no permite avisos en segundo plano, así que el aviso aparecerá cuando abras la app.', [{ label: 'Entendido' }]);
  }
  render();
}

function exportData() {
  const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sistema-respaldo-${dayKey()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function importData() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    try {
      const data = JSON.parse(await inp.files[0].text());
      if (!data || data.v !== 1 || !data.days) throw new Error('formato');
      S = data; save(); boot();
    } catch {
      showModal('ERROR', 'El archivo no es un respaldo válido.', [{ label: 'Cerrar' }], true);
    }
  };
  inp.click();
}

/* ---------- arranque ---------- */
function onboarding() {
  showModal('NOTIFICACIÓN', `
    Has cumplido los requisitos para convertirte en <span class="hl">Jugador</span>.<br>
    Cada día recibirás una misión obligatoria. Si fallas, habrá penalización.<br><br>
    Elige tu condición física actual:
    <div class="choice">${Object.entries(DIFFS).map(([k, d]) => `<button data-diff="${k}"><b>${d.name}</b><span>${d.desc}</span></button>`).join('')}</div>`, []);
  document.querySelectorAll('[data-diff]').forEach(b => b.onclick = () => {
    S = freshState(b.dataset.diff);
    today().announced = true;
    save();
    modalQueue.shift();
    openNextModal();
    render();
    showModal('MISIÓN DIARIA', 'Tu primera misión ha llegado.<br>Complétala antes de la medianoche.', [{ label: 'Aceptar' }]);
  });
}

function boot() {
  if (!S) { onboarding(); return; }
  S.v = 1;
  const msgs = processDays();
  const t = today();
  save();
  render();
  msgs.forEach(m => showModal(m.title, m.body, [{ label: 'Aceptar', cls: 'big-btn red' }], m.red));
  if (!t.announced && !t.done) {
    t.announced = true; save();
    const q = t.quest;
    showModal('MISIÓN DIARIA HA LLEGADO', `
      ${q.items.map(i => `${i.name}: <span class="hl">${i.target}</span>`).join('<br>')}<br><br>
      ${S.penalty ? 'Primero debes cumplir tu <span class="red">penalización</span>.' : 'Complétala antes de medianoche.'}`, [{ label: 'Aceptar' }]);
  }
}

// reloj y cambio de día con la app abierta
let currentDay = dayKey();
setInterval(() => {
  if (!S) return;
  if (dayKey() !== currentDay) { currentDay = dayKey(); boot(); return; }
  const cd = $('#cd');
  if (cd) cd.textContent = countdown();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S && dayKey() !== currentDay) { currentDay = dayKey(); boot(); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
boot();
