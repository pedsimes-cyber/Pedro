import { parseDictado } from './parser.js';
import { openStore, getSyncConfig, setSyncConfig, newHouseholdCode, DEFAULT_META } from './store.js';

// Proyecto Firebase de la familia (estos datos son públicos por diseño; la seguridad está en firestore.rules)
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCG1TzE1dtg5wF6jEDroM3j7cdvSQfdRro',
  authDomain: 'caja-familiar-8f309.firebaseapp.com',
  projectId: 'caja-familiar-8f309',
  storageBucket: 'caja-familiar-8f309.firebasestorage.app',
  messagingSenderId: '455125467752',
  appId: '1:455125467752:web:1ef7f246ef08d06f8ff1dd',
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

// ---------- Preferencias de este teléfono ----------
const DEV_KEY = 'caja.device';
const dev = (() => { try { return { autoSave: true, autoDictar: false, memberName: '', ...JSON.parse(localStorage.getItem(DEV_KEY) || '{}') }; } catch { return { autoSave: true }; } })();
const saveDev = () => { try { localStorage.setItem(DEV_KEY, JSON.stringify(dev)); } catch {} };

// ---------- Estado ----------
let store, movs = [], meta = { ...DEFAULT_META };
let month = today().slice(0, 7);
let editingId = null;

const fmt = (n) => {
  try {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: meta.moneda || 'ARS', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  } catch { return '$ ' + Math.round(n).toLocaleString('es-AR'); }
};
const parseMonto = (s) => {
  let t = String(s || '').replace(/[^\d.,-]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  const n = parseFloat(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

// ---------- Render ----------
function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function shiftMonth(delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  render();
}

function bars(el, entries, total) {
  if (!entries.length) { el.innerHTML = '<div class="empty">Sin datos este mes</div>'; return; }
  el.innerHTML = entries.map(([k, v]) => `
    <div class="bar"><div class="bar-top"><span>${esc(k)}</span><b>${fmt(v)}</b></div>
    <div class="track"><div class="fill" style="width:${total ? Math.max(2, (v / total) * 100) : 0}%"></div></div></div>`).join('');
}
const group = (arr, keyFn) => Object.entries(arr.reduce((acc, m) => { const k = keyFn(m) || 'Sin especificar'; acc[k] = (acc[k] || 0) + Number(m.monto || 0); return acc; }, {})).sort((a, b) => b[1] - a[1]);

function itemHTML(m) {
  const sign = m.tipo === 'ingreso' ? '+' : '−';
  const sub = [m.fecha?.split('-').reverse().join('/'), m.tipo === 'ingreso' ? m.origen : m.categoria, m.medio, m.integrante].filter(Boolean).map(esc).join(' · ');
  return `<li data-id="${esc(m.id)}"><div><div class="c">${esc(m.concepto || 'Sin concepto')}${m._pending ? ' ⏳' : ''}</div><div class="m">${sub}</div></div>
    <div class="amt ${m.tipo === 'ingreso' ? 'pos' : 'neg'}">${sign} ${fmt(Number(m.monto || 0))}</div></li>`;
}
const sortMovs = (a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.createdAt || 0) - (a.createdAt || 0);

function render() {
  $('#monthLabel').textContent = monthLabel(month);
  const mm = movs.filter((m) => (m.fecha || '').startsWith(month));
  const ing = mm.filter((m) => m.tipo === 'ingreso');
  const gas = mm.filter((m) => m.tipo !== 'ingreso');
  const sum = (a) => a.reduce((s, m) => s + Number(m.monto || 0), 0);
  const tI = sum(ing), tG = sum(gas);
  $('#totIng').textContent = fmt(tI);
  $('#totGas').textContent = fmt(tG);
  $('#saldo').textContent = fmt(tI - tG);
  $('#saldo').className = 'big ' + (tI - tG < 0 ? 'neg' : '');
  const hasta = movs.filter((m) => (m.fecha || '') <= month + '-31');
  const acum = sum(hasta.filter((m) => m.tipo === 'ingreso')) - sum(hasta.filter((m) => m.tipo !== 'ingreso'));
  $('#saldoAcum').textContent = `Saldo acumulado de la caja: ${fmt(acum)}`;

  bars($('#byCat'), group(gas, (m) => m.categoria), tG);
  bars($('#byOrigen'), group(ing, (m) => m.origen), tI);
  const byMem = Object.entries(mm.reduce((acc, m) => {
    const k = m.integrante || 'Sin especificar'; acc[k] = acc[k] || { g: 0, i: 0 };
    acc[k][m.tipo === 'ingreso' ? 'i' : 'g'] += Number(m.monto || 0); return acc; }, {}));
  $('#byMember').innerHTML = byMem.length ? byMem.map(([k, v]) => `<div class="bar"><div class="bar-top"><span>${esc(k)}</span>
    <span><span class="pos">+${fmt(v.i)}</span> &nbsp; <span class="neg">−${fmt(v.g)}</span></span></div></div>`).join('') : '<div class="empty">Sin datos este mes</div>';

  const sorted = [...mm].sort(sortMovs);
  $('#lastList').innerHTML = sorted.slice(0, 8).map(itemHTML).join('') || '<li class="empty">Todavía no hay movimientos este mes</li>';

  const q = $('#search').value.trim().toLowerCase(), ft = $('#filterType').value;
  const filtered = sorted.filter((m) => (!ft || (ft === 'gasto' ? m.tipo !== 'ingreso' : m.tipo === 'ingreso')) &&
    (!q || [m.concepto, m.categoria, m.origen, m.integrante, m.raw].join(' ').toLowerCase().includes(q)));
  $('#movList').innerHTML = filtered.map(itemHTML).join('') || '<li class="empty">No hay movimientos</li>';
}

function renderSettings() {
  $('#memberName').value = dev.memberName || '';
  $('#autoDictar').checked = !!dev.autoDictar;
  $('#autoSave').checked = dev.autoSave !== false;
  $('#currency').value = meta.moneda || 'ARS';
  const chips = (el, list, key) => {
    el.innerHTML = list.map((c, i) => `<span class="chip">${esc(c)}<button data-key="${key}" data-i="${i}" aria-label="Quitar">×</button></span>`).join('');
  };
  chips($('#catChips'), meta.categorias, 'categorias');
  chips($('#origChips'), meta.origenes, 'origenes');
  $('#membersList').innerHTML = (meta.integrantes || []).map((n) => `<option value="${esc(n)}">`).join('');
  const sync = getSyncConfig();
  const on = store?.kind === 'firebase';
  $('#syncSetup').hidden = on; $('#syncOn').hidden = !on;
  if (on) $('#hhCode').textContent = sync.household;
  $('#syncHint').textContent = on
    ? 'Todos los teléfonos vinculados ven la caja en tiempo real. Si no hay señal, se guarda igual y se sincroniza al volver.'
    : 'Ahora los datos están solo en este teléfono. Para compartir la caja en tiempo real, tocá «Crear hogar y sincronizar» en un teléfono y después invitá a los demás con un link.';
  const base = location.origin + location.pathname;
  $('#urlDictar').textContent = base + '?dictar=1';
  $('#urlTexto').textContent = base + '?texto=';
}

// ---------- Formulario ----------
function fillSelect(sel, list, value) {
  const opts = [...list];
  if (value && !opts.includes(value)) opts.push(value);
  sel.innerHTML = opts.map((o) => `<option ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('');
}
function setTipoUI(tipo) {
  $('#catWrap').hidden = tipo === 'ingreso';
  $('#origWrap').hidden = tipo !== 'ingreso';
  $('#formTitle').textContent = (editingId ? 'Editar ' : 'Nuevo ') + (tipo === 'ingreso' ? 'ingreso' : 'gasto');
}
function openForm(data = {}, { focus } = {}) {
  const f = $('#movForm');
  editingId = data.id || null;
  const tipo = data.tipo || 'gasto';
  f.tipo.value = tipo;
  f.monto.value = data.monto ? String(data.monto).replace('.', ',') : '';
  f.concepto.value = data.concepto || '';
  fillSelect(f.categoria, meta.categorias, data.categoria || 'Otros');
  fillSelect(f.origen, meta.origenes, data.origen || meta.origenes[0]);
  f.fecha.value = data.fecha || today();
  f.medio.value = data.medio || '';
  f.integrante.value = data.integrante || dev.memberName || '';
  $('#rawText').hidden = !data.raw;
  $('#rawText').textContent = data.raw ? `Dictado: "${data.raw}"` : '';
  $('#delMov').hidden = !editingId;
  setTipoUI(tipo);
  $('#movDialog').showModal();
  if (focus) setTimeout(() => { f[focus].focus(); f[focus].select?.(); }, 50);
}
function readForm() {
  const f = $('#movForm');
  const tipo = f.tipo.value;
  return {
    tipo, monto: parseMonto(f.monto.value), concepto: f.concepto.value.trim(),
    categoria: tipo === 'gasto' ? f.categoria.value : null, origen: tipo === 'ingreso' ? f.origen.value : null,
    fecha: f.fecha.value || today(), medio: f.medio.value, integrante: f.integrante.value.trim(),
  };
}

// ---------- Toast ----------
let toastTimer;
function toast(html, actions = []) {
  const t = $('#toast');
  t.innerHTML = `<span>${html}</span>` + actions.map((a, i) => `<button data-i="${i}">${a.label}</button>`).join('');
  t.hidden = false;
  t.onclick = (e) => { const b = e.target.closest('button'); if (b) { actions[b.dataset.i].fn(); t.hidden = true; } };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 6000);
}

// ---------- Dictado ----------
async function procesarDictado(text) {
  text = (text || '').trim();
  if (!text) return;
  const p = parseDictado(text, meta);
  const base = {
    tipo: p.tipo, monto: p.monto, concepto: p.concepto, fecha: today(), medio: p.medio,
    integrante: p.integrante || dev.memberName || '', raw: p.raw,
    categoria: p.tipo === 'gasto' ? (p.categoria && meta.categorias.includes(p.categoria) ? p.categoria : (p.categoria || 'Otros')) : null,
    origen: p.tipo === 'ingreso' ? (p.origen || meta.origenes[0] || 'Otros ingresos') : null,
  };
  if (p.categoria && !meta.categorias.includes(p.categoria)) base.categoria = meta.categorias.includes('Otros') ? 'Otros' : meta.categorias[0];
  $('#voiceDialog').open && $('#voiceDialog').close();

  if (p.entendido && dev.autoSave !== false) {
    const id = await store.add(base);
    toast(`✔ ${base.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'} ${fmt(base.monto)} · ${esc(base.concepto)}`, [
      { label: 'Editar', fn: () => openForm({ ...base, id }) },
      { label: 'Deshacer', fn: () => store.remove(id) },
    ]);
  } else if (p.monto) {
    // Se entendió el monto pero no el concepto: se guarda el monto y se pide el concepto a mano
    const id = await store.add({ ...base, concepto: base.concepto || 'Sin concepto' });
    openForm({ ...base, id, concepto: base.concepto }, { focus: 'concepto' });
    toast(`Monto ${fmt(base.monto)} cargado. Completá el concepto.`);
  } else {
    openForm({ ...base, monto: null, concepto: p.raw }, { focus: 'monto' });
    toast('No entendí el monto. Ingresalo a mano.');
  }
}

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false;
function startListening() {
  if (!SR) { $('#voiceStatus').innerHTML = 'Este navegador no permite dictado directo.<br>Usá el teclado con el 🎤 del teclado, o el Atajo de iPhone (ver README).'; $('#voiceManual').focus(); return; }
  if (listening) { rec.stop(); return; }
  rec = new SR();
  rec.lang = 'es-AR'; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
  let finalText = '';
  rec.onstart = () => { listening = true; $('#voiceBtn').classList.add('listening'); $('#voiceStatus').textContent = 'Escuchando… decí el gasto o ingreso'; };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        // Elegir la alternativa que tenga monto
        const alts = [...r].map((a) => a.transcript);
        finalText = alts.find((a) => parseDictado(a, meta).entendido) || alts.find((a) => parseDictado(a, meta).monto) || alts[0];
      } else interim += r[0].transcript;
    }
    $('#voiceText').textContent = finalText || interim;
  };
  rec.onerror = (e) => {
    $('#voiceStatus').textContent = e.error === 'not-allowed' ? 'Permiso de micrófono denegado. Habilitalo en los ajustes del navegador.' :
      e.error === 'no-speech' ? 'No escuché nada. Tocá el micrófono para reintentar.' : 'Error de dictado: ' + e.error;
  };
  rec.onend = () => {
    listening = false; $('#voiceBtn').classList.remove('listening');
    if (finalText) procesarDictado(finalText);
    else if (!/Error|Permiso/.test($('#voiceStatus').textContent)) $('#voiceStatus').textContent = 'Tocá el micrófono para hablar';
  };
  try { rec.start(); } catch (err) { $('#voiceStatus').textContent = 'Tocá el micrófono para hablar'; }
}
function openVoice(autostart = true) {
  $('#voiceText').textContent = ''; $('#voiceManual').value = '';
  $('#voiceStatus').innerHTML = 'Tocá el micrófono y decí, por ejemplo:<br><i>"Gasté 15 mil en el súper"</i>';
  if (!$('#voiceDialog').open) $('#voiceDialog').showModal();
  if (autostart) startListening();
}

// ---------- CSV ----------
function exportCsv() {
  const cols = ['fecha', 'tipo', 'monto', 'concepto', 'categoria', 'origen', 'medio', 'integrante'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [...movs].sort(sortMovs).map((m) => cols.map((c) => (c === 'monto' ? String(m.monto).replace('.', ',') : q(m[c]))).join(';'));
  const blob = new Blob(['﻿' + cols.join(';') + '\n' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `caja-familiar-${today()}.csv`; a.click();
}

// ---------- Eventos ----------
function bind() {
  $$('.tabs button').forEach((b) => b.addEventListener('click', () => {
    $$('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + b.dataset.view));
    window.scrollTo(0, 0);
  }));
  $('#prevMonth').onclick = () => shiftMonth(-1);
  $('#nextMonth').onclick = () => shiftMonth(1);
  $$('[data-new]').forEach((b) => (b.onclick = () => openForm({ tipo: b.dataset.new }, { focus: 'monto' })));
  $('#search').oninput = render; $('#filterType').onchange = render;
  document.addEventListener('click', (e) => {
    const li = e.target.closest('.list li[data-id]');
    if (li) { const m = movs.find((x) => x.id === li.dataset.id); if (m) openForm(m); }
  });

  const f = $('#movForm');
  f.addEventListener('change', (e) => { if (e.target.name === 'tipo') setTipoUI(f.tipo.value); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = readForm();
    if (!(data.monto > 0)) { f.monto.focus(); toast('Ingresá un monto válido'); return; }
    if (!data.concepto) data.concepto = data.tipo === 'ingreso' ? data.origen : data.categoria;
    if (data.integrante && !(meta.integrantes || []).includes(data.integrante)) store.setMeta({ integrantes: [...(meta.integrantes || []), data.integrante] });
    if (editingId) await store.update(editingId, data); else await store.add(data);
    $('#movDialog').close();
    toast('Guardado ✔');
  });
  $('#cancelMov').onclick = () => $('#movDialog').close();
  $('#delMov').onclick = async () => {
    if (editingId && confirm('¿Borrar este movimiento?')) { const old = movs.find((m) => m.id === editingId); await store.remove(editingId); $('#movDialog').close();
      toast('Borrado', [{ label: 'Deshacer', fn: () => { const { id, _pending, ...rest } = old; store.add(rest); } }]); }
  };

  $('#micFab').onclick = () => openVoice(true);
  $('#voiceBtn').onclick = startListening;
  $('#voiceClose').onclick = () => { if (listening) rec.abort(); $('#voiceDialog').close(); };
  const manual = () => procesarDictado($('#voiceManual').value);
  $('#voiceManualOk').onclick = manual;
  $('#voiceManual').onkeydown = (e) => { if (e.key === 'Enter') manual(); };

  // Ajustes del teléfono
  $('#memberName').onchange = (e) => {
    dev.memberName = e.target.value.trim(); saveDev();
    if (dev.memberName && !(meta.integrantes || []).includes(dev.memberName)) store.setMeta({ integrantes: [...(meta.integrantes || []), dev.memberName] });
  };
  $('#autoDictar').onchange = (e) => { dev.autoDictar = e.target.checked; saveDev(); };
  $('#autoSave').onchange = (e) => { dev.autoSave = e.target.checked; saveDev(); };
  $('#currency').onchange = (e) => store.setMeta({ moneda: e.target.value.trim().toUpperCase() || 'ARS' });
  const addChip = (key, input) => { const v = input.value.trim(); if (v && !meta[key].includes(v)) store.setMeta({ [key]: [...meta[key], v] }); input.value = ''; };
  $('#addCat').onclick = () => addChip('categorias', $('#newCat'));
  $('#addOrig').onclick = () => addChip('origenes', $('#newOrig'));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.chip button'); if (!b) return;
    const key = b.dataset.key; const list = [...meta[key]]; const [it] = list.splice(Number(b.dataset.i), 1);
    if (confirm(`¿Quitar "${it}"? (los movimientos existentes no se borran)`)) store.setMeta({ [key]: list });
  });
  $('#exportCsv').onclick = exportCsv;

  // Sincronización
  $('#createHousehold').onclick = async () => {
    // Si pegaron un link de invitación en este cuadro, unirse en lugar de crear otro hogar
    if (/unirse=/.test($('#fbConfig').value)) { $('#joinLink').value = $('#fbConfig').value; $('#joinHousehold').click(); return; }
    let cfg;
    try {
      let txt = $('#fbConfig').value.trim();
      if (!txt) cfg = { ...FIREBASE_CONFIG };
      else {
        // Acepta JSON, el objeto firebaseConfig o el fragmento entero que copia la consola de Firebase
        const blk = txt.match(/firebaseConfig\s*=\s*(\{[^}]*\})/);
        txt = blk ? blk[1] : txt.replace(/^[^{]*/, '').replace(/[^}]*$/, '');
        cfg = JSON.parse(txt.replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*}/, '}'));
      }
      if (!cfg.apiKey || !cfg.projectId) throw new Error('faltan apiKey/projectId');
    } catch (err) { alert('La configuración no es válida: ' + err.message); return; }
    const local = movs.map(({ id, _pending, ...m }) => m);
    setSyncConfig({ config: cfg, household: newHouseholdCode(), pendingUpload: local });
    location.reload();
  };
  $('#joinHousehold').onclick = () => {
    const txt = $('#joinLink').value.trim();
    const m = txt.match(/unirse=([A-Za-z0-9+/=%_-]+)/);
    try {
      if (!m) throw new Error();
      const data = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1])))));
      if (!data.config || !data.household) throw new Error();
      setSyncConfig({ config: data.config, household: data.household });
      location.reload();
    } catch { alert('No reconozco ese link. Copiá el link de invitación completo desde WhatsApp y pegalo de nuevo.'); }
  };
  $('#shareLink').onclick = async () => {
    const s = getSyncConfig();
    const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ config: s.config, household: s.household }))));
    const url = `${location.origin}${location.pathname}#unirse=${payload}`;
    if (navigator.share) { try { await navigator.share({ title: 'Caja Familiar', text: 'Unite a la caja del hogar:', url }); return; } catch {} }
    try { await navigator.clipboard.writeText(url); toast('Link copiado. Mandalo por WhatsApp a los otros teléfonos.'); } catch { prompt('Copiá este link:', url); }
  };
  $('#leaveHousehold').onclick = () => { if (confirm('¿Desvincular este teléfono? Los datos siguen en la nube para los demás.')) { setSyncConfig(null); location.reload(); } };
}

// ---------- Inicio ----------
function handleJoinHash() {
  const m = location.hash.match(/unirse=([^&]+)/);
  if (!m) return false;
  try {
    const data = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    if (data.config && data.household) {
      const cur = getSyncConfig();
      if (!cur || cur.household !== data.household) {
        if (confirm('¿Vincular este teléfono a la caja familiar compartida?')) setSyncConfig({ config: data.config, household: data.household });
      }
    }
  } catch { alert('El link de invitación no es válido'); }
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}

async function main() {
  handleJoinHash();
  bind();
  store = await openStore();

  const sync = getSyncConfig();
  if (store.kind === 'firebase' && sync?.pendingUpload?.length) {
    for (const m of sync.pendingUpload) await store.add(m);
    setSyncConfig({ config: sync.config, household: sync.household });
  }

  store.onStatus(({ online, text }) => { const el = $('#syncState'); el.textContent = text; el.className = 'sync ' + (online ? 'on' : 'off'); });
  store.onMeta((m) => { meta = { ...DEFAULT_META, ...m }; renderSettings(); render(); });
  store.onMovs((list) => { movs = list; render(); });

  // Entradas por URL (doble toque / atajos)
  const params = new URLSearchParams(location.search);
  const texto = params.get('texto');
  if (texto) procesarDictado(texto);
  else if (params.has('dictar') || dev.autoDictar) openVoice(true);
  else if (params.get('nuevo')) openForm({ tipo: params.get('nuevo') }, { focus: 'monto' });
  if (params.toString()) history.replaceState(null, '', location.pathname);

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Si la app vuelve a primer plano (p. ej. el doble toque la reabre) y está activado el dictado automático
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && dev.autoDictar && store && !$('#movDialog').open) openVoice(true);
});

main();
