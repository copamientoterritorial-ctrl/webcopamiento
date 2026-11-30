/* ==================== 🔎 AUDITORÍA Y CONTROL DEL SISTEMA (29-11-2026, SQL 206) — SOLO ADMINISTRADOR ====================
 * Panel de control del NIVEL DE INFORMACIÓN cargado, por Área de Relacionamiento › Comuna (ordenadas por prioridad comunal):
 *   · Prioridad = matriz de Comunas Prioritarias (comunas_prioridad + prioridad_parametros → calcularPrio_ de js/13)
 *   · Copamiento N·A·R = resumen_comunas_prevencion (obtenerResumenCopamiento_, js/02; el mismo número de todo el sistema)
 *   · Rutas y km por institución, rutas CMPC por pertenencia (Relacionamiento / Operaciones / Protección), Red de Prevención,
 *     recursos CMPC y usuarios que hicieron rutas = RPC auditoria_control_comunas() (SQL 206, solo Admin)
 *   · Nivel de información = 5 controles (copamiento, rutas CMPC, rutas de otras instituciones, Red de Prevención, recursos CMPC)
 * Área de cada comuna = v_area_comunas_admin (una comuna puede estar en 2 áreas: aparece en ambas). */

const AUD_ESCENARIOS = ['Verde', 'Amarilla', 'Roja'];
const AUD_PCT_CAMPO = { Verde: 'pct_verde', Amarilla: 'pct_amarilla', Roja: 'pct_roja' };
const AUD_PERTENENCIAS = ['Relacionamiento', 'Operaciones', 'Protección'];
const AUD_CONTROLES = [
  { k: 'cop', t: 'Copamiento planificado' },
  { k: 'cmpc', t: 'Rutas CMPC (planificadas o SIGEI)' },
  { k: 'otras', t: 'Rutas de otras instituciones' },
  { k: 'red', t: 'Rutas de la Red de Prevención' },
  { k: 'rec', t: 'Recursos CMPC en la comuna' },
];

function puedeAuditoriaControl_() { return !!(state.perfil && state.perfil.perfil === 'Administrador') && !state.simulacion; }

function audEstado_() {
  if (!state.aud) state.aud = { esc: 'Verde', subg: '', area: '', prio: '', q: '', brechas: false, abiertas: {}, datos: null, cargando: null };
  return state.aud;
}

function abrirAuditoriaControl_() {
  const A = audEstado_();
  if (!A.enlazado) {
    A.enlazado = true;
    const pon = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    pon('aud-recargar', 'click', () => cargarAuditoriaControl_(true));
    pon('aud-excel', 'click', () => descargarExcelAuditoria_());
    const cuerpo = document.getElementById('aud-cuerpo');
    if (cuerpo) {
      cuerpo.addEventListener('change', e => {
        const t = e.target; if (!t || !t.dataset || !t.dataset.audf) return;
        const k = t.dataset.audf;
        A[k] = t.type === 'checkbox' ? t.checked : t.value;
        if (k === 'subg') A.area = '';
        renderAuditoriaControl_();
      });
      cuerpo.addEventListener('input', e => {
        const t = e.target; if (!t || t.dataset.audf !== 'q') return;
        A.q = t.value; clearTimeout(A.tq); A.tq = setTimeout(() => renderAuditoriaControl_(true), 250);
      });
      cuerpo.addEventListener('click', e => {
        const esc = e.target.closest('[data-audesc]');
        if (esc) { A.esc = esc.dataset.audesc; renderAuditoriaControl_(); return; }
        const fila = e.target.closest('[data-audfila]');
        if (fila) { const k = fila.dataset.audfila; A.abiertas[k] = !A.abiertas[k]; renderAuditoriaControl_(); }
      });
    }
  }
  if (A.datos && Date.now() - (A.en || 0) < 5 * 60000) { renderAuditoriaControl_(); return; }
  cargarAuditoriaControl_();
}

async function cargarAuditoriaControl_(forzar) {
  const A = audEstado_();
  if (A.cargando) return A.cargando;
  const est = document.getElementById('aud-estado');
  const cuerpo = document.getElementById('aud-cuerpo');
  if (est) est.textContent = 'Cargando…';
  if (cuerpo && !A.datos) cuerpo.innerHTML = '<div class="tb-vacio">Leyendo rutas, recursos, usuarios y prioridad de las comunas…</div>';
  A.cargando = (async () => {
    try {
      const [rpc, mat, par, ac, ah, cop] = await Promise.all([
        supabaseClient.rpc('auditoria_control_comunas'),
        supabaseClient.from('comunas_prioridad').select('*').order('id_comuna'),
        supabaseClient.from('prioridad_parametros').select('id, parametros'),
        supabaseClient.from('v_area_comunas_admin').select('id_comuna, area'),
        supabaseClient.from('area_homologacion').select('*').order('id_area'),
        obtenerResumenCopamiento_(!!forzar).catch(e => { console.warn('Auditoría: copamiento no disponible', e); return {}; }),
      ]);
      if (rpc.error) throw new Error(/auditoria_control_comunas/.test(rpc.error.message || '') || rpc.error.code === 'PGRST202'
        ? 'Falta ejecutar 206_auditoria_control_sistema.sql en Supabase.' : rpc.error.message);
      const vigente = (par.data || []).find(f => f.id === 'vigente') || (par.data || []).find(f => f.id === 'excel');
      A.datos = {
        rpc: rpc.data || {},
        matriz: mat.data || [],
        params: paramsCompletosPrio_(vigente ? vigente.parametros : null),
        areaComunas: ac.data || [],
        areas: (ah.data || []).filter(a => a.vigente !== false),
        cop: cop || {},
      };
      A.en = Date.now();
      audIndexar_();
      if (est) est.textContent = 'Datos de ' + new Date(A.en).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
      renderAuditoriaControl_();
    } catch (e) {
      console.error('Auditoría y control:', e);
      if (est) est.textContent = 'Error';
      if (cuerpo) cuerpo.innerHTML = '<div class="tb-vacio">⚠️ ' + escapeHtml_(e.message || String(e)) + '</div>';
    } finally { A.cargando = null; }
  })();
  return A.cargando;
}

/** Arma los índices por comuna (id_comuna) a partir de la RPC. */
function audIndexar_() {
  const D = state.aud.datos, R = D.rpc;
  const ix = { inst: {}, cmpc: {}, red: {}, rec: {}, usr: {}, mat: {}, nombres: {}, fig: {}, sigei: {} };
  // 206c: figuras (punto / ruta / área) por comuna y escenario, y catastro de rutas SIGEI por comuna
  (R.figuras || []).forEach(x => {
    const c = ix.fig[x.id_comuna] = ix.fig[x.id_comuna] || {};
    const e = c[x.escenario] = c[x.escenario] || { punto: 0, ruta: 0, area: 0, otra: 0 };
    e[x.figura] = (e[x.figura] || 0) + (Number(x.n) || 0);
  });
  (R.sigei || []).forEach(x => {
    if (x.id_comuna == null) return;
    const e = ix.sigei[x.id_comuna] = ix.sigei[x.id_comuna] || { rutas: 0, km: 0, tipos: {} };
    e.rutas += Number(x.rutas) || 0; e.km += Number(x.km) || 0; e.tipos[x.tipo] = (e.tipos[x.tipo] || 0) + (Number(x.rutas) || 0);
  });
  const en = (o, id, esc) => { o[id] = o[id] || {}; o[id][esc] = o[id][esc] || []; return o[id][esc]; };
  (R.inst || []).forEach(x => en(ix.inst, x.id_comuna, x.escenario).push(x));
  (R.cmpc || []).forEach(x => en(ix.cmpc, x.id_comuna, x.escenario).push(x));
  (R.red || []).forEach(x => { ix.red[x.id_comuna] = ix.red[x.id_comuna] || {}; ix.red[x.id_comuna][x.escenario] = x; });
  (R.recursos || []).forEach(x => {
    const e = ix.rec[x.id_comuna] = ix.rec[x.id_comuna] || { total: 0, tipos: {} };
    e.total += Number(x.n) || 0; e.tipos[x.tipo] = (e.tipos[x.tipo] || 0) + (Number(x.n) || 0);
  });
  (R.usuarios || []).forEach(x => { (ix.usr[x.id_comuna] = ix.usr[x.id_comuna] || []).push(x); });
  Object.values(ix.usr).forEach(l => l.sort((a, b) => (b.rutas + b.cambios) - (a.rutas + a.cambios)));
  D.matriz.forEach(c => { ix.mat[c.id_comuna] = c; ix.nombres[c.id_comuna] = c.comuna; });
  Object.values(D.cop || {}).forEach(c => { if (c && c.id_comuna != null && !ix.nombres[c.id_comuna] && (c.comuna || c.nombre)) ix.nombres[c.id_comuna] = c.comuna || c.nombre; });
  D.ix = ix;
}

const audEsCmpc_ = n => /CMPC/i.test(n || '');
const audEsRed_ = n => /RED DE PREVENCI/i.test(n || '');
const audNum_ = (n, d) => (Number(n) || 0).toLocaleString('es-CL', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
const audPct_ = v => v == null || v === '' ? '—' : audNum_(v, Number(v) % 1 ? 1 : 0) + ' %';

/** Datos de una comuna en el escenario elegido. */
function audComuna_(id, esc) {
  const D = state.aud.datos, ix = D.ix;
  const inst = ((ix.inst[id] || {})[esc] || []).slice().sort((a, b) => (b.km || 0) - (a.km || 0) || b.rutas - a.rutas);
  const cmpcL = (ix.cmpc[id] || {})[esc] || [];
  const cmpc = {}; AUD_PERTENENCIAS.concat(['Sin clasificar']).forEach(p => { cmpc[p] = { rutas: 0, km: 0 }; });
  cmpcL.forEach(x => { const p = cmpc[x.pertenencia] || cmpc['Sin clasificar']; p.rutas += Number(x.rutas) || 0; p.km += Number(x.km) || 0; });
  // Todas las rutas CMPC planificadas (cualquier pertenencia) y, de ellas, las de tipo SIGEI
  const cmpcTot = { rutas: 0, km: 0, rutasSigei: 0, kmSigei: 0 };
  cmpcL.forEach(x => { cmpcTot.rutas += Number(x.rutas) || 0; cmpcTot.km += Number(x.km) || 0;
    cmpcTot.rutasSigei += Number(x.rutas_sigei) || 0; cmpcTot.kmSigei += Number(x.km_sigei) || 0; });
  const sigei = ix.sigei[id] || { rutas: 0, km: 0, tipos: {} };
  const fig = (ix.fig[id] || {})[esc] || { punto: 0, ruta: 0, area: 0, otra: 0 };
  const red = (ix.red[id] || {})[esc] || { rutas: 0, km: 0, entidades: 0 };
  const rec = ix.rec[id] || { total: 0, tipos: {} };
  const usr = ix.usr[id] || [];
  const c = ix.mat[id];
  const pr = c ? calcularPrio_(c, D.params) : null;
  const copF = (D.cop || {})[id] || null;
  const cop = copF ? { Verde: copF.pct_verde, Amarilla: copF.pct_amarilla, Roja: copF.pct_roja } : {};
  const rutasTot = inst.reduce((s, x) => s + (Number(x.rutas) || 0), 0);
  const kmTot = inst.reduce((s, x) => s + (Number(x.km) || 0), 0);
  const cmpcRutas = inst.filter(x => audEsCmpc_(x.institucion)).reduce((s, x) => s + (Number(x.rutas) || 0), 0);
  const otrasRutas = inst.filter(x => !audEsCmpc_(x.institucion) && !audEsRed_(x.institucion) && !/^RUTA OPERACION/i.test(x.institucion))
    .reduce((s, x) => s + (Number(x.rutas) || 0), 0);
  const ctl = {
    cop: Number(cop[esc]) > 0,
    cmpc: cmpcRutas > 0 || sigei.rutas > 0,
    otras: otrasRutas > 0,
    red: (Number(red.rutas) || 0) > 0,
    rec: rec.total > 0,
  };
  const nCtl = AUD_CONTROLES.filter(k => ctl[k.k]).length;
  return { id, nombre: aTitulo_(ix.nombres[id] || ('Comuna ' + id)), region: c && c.region, pr, cop, inst, cmpc, red, rec, usr,
    rutasTot, kmTot, cmpcRutas, otrasRutas, ctl, nCtl, cmpcTot, sigei, fig };
}

/** Lista de bloques Área › comunas, ya filtrada y ordenada por prioridad. */
function audBloques_() {
  const A = state.aud, D = A.datos, ix = D.ix;
  const areas = D.areas.slice().sort((a, b) => String(a.subgerencia).localeCompare(String(b.subgerencia), 'es') || a.id_area - b.id_area);
  const conArea = new Set();
  const bloques = areas.map(a => {
    const ids = [...new Set(D.areaComunas.filter(x => x.id_comuna != null && areaClave_(x.area) === areaClave_(a.area || a.nombre)).map(x => Number(x.id_comuna)))];
    ids.forEach(i => conArea.add(i));
    return { area: a.area || a.nombre, nombre: a.nombre || a.area, subg: a.subgerencia || '', ids };
  });
  // Comunas con datos que no están en ninguna área administrativa
  const conDatos = new Set([].concat(Object.keys(ix.inst), Object.keys(ix.rec), Object.keys(ix.usr), Object.keys(ix.sigei)).map(Number));
  const sinArea = [...conDatos].filter(i => !conArea.has(i));
  if (sinArea.length) bloques.push({ area: '(sin área)', nombre: 'Sin área de relacionamiento', subg: '', ids: sinArea });

  const q = normalizarBusqueda_(A.q || '');
  return bloques
    .filter(b => (!A.subg || b.subg === A.subg) && (!A.area || b.area === A.area))
    .map(b => {
      let filas = b.ids.map(id => audComuna_(id, A.esc));
      if (A.prio) filas = filas.filter(f => A.prio === 'sin' ? !f.pr : f.pr && String(f.pr.prio) === A.prio);
      if (A.brechas) filas = filas.filter(f => f.nCtl < AUD_CONTROLES.length);
      if (q) filas = filas.filter(f => normalizarBusqueda_(f.nombre + ' ' + f.id + ' ' + f.usr.map(u => u.nombre).join(' ')).includes(q));
      filas.sort((x, y) => (x.pr ? x.pr.prio : 9) - (y.pr ? y.pr.prio : 9) || (y.pr ? y.pr.nivel : -1) - (x.pr ? x.pr.nivel : -1) || x.nombre.localeCompare(y.nombre, 'es'));
      return Object.assign({}, b, { filas });
    })
    .filter(b => b.filas.length);
}

function audSemaforo_(n) {
  const t = AUD_CONTROLES.length;
  const c = n >= t ? '#10B981' : n >= 3 ? '#F59E0B' : '#EF4444';
  return '<span class="aud-nivel" style="--c:' + c + '">' + n + '/' + t + '</span>';
}
function audPrioBadge_(pr) {
  if (!pr) return '<span class="aud-prio aud-prio-sin">Sin matriz</span>';
  const n = prioInfo_(pr.prio);
  return '<span class="aud-prio" style="background:' + n.color + ';color:' + n.texto + ';">' + n.nombre + ' · ' + fmtNivelPrio_(pr.nivel) + '</span>';
}
/** 📍 puntos · 〰️ rutas · ⬠ áreas (grande = para la tarjeta KPI). */
function audFiguras_(g, grande) {
  g = g || {};
  const it = (ico, n, t) => '<span class="aud-f' + (Number(n) ? '' : ' cero') + '" title="' + t + '">' + ico + ' ' + audNum_(n) + '</span>';
  return '<span class="aud-figs' + (grande ? ' grande' : '') + '">' + it('📍', g.punto, 'Puntos') + it('〰️', g.ruta, 'Rutas (líneas)') + it('⬠', g.area, 'Áreas (polígonos)') + '</span>';
}
function audRk_(o) { return o && (o.rutas || o.km) ? '<b>' + audNum_(o.rutas) + '</b><small>' + audNum_(o.km, 1) + ' km</small>' : '<span class="aud-cero">0</span>'; }

function renderAuditoriaControl_(soloTabla) {
  const A = audEstado_(), cuerpo = document.getElementById('aud-cuerpo');
  if (!cuerpo || !A.datos) return;
  const D = A.datos;
  const bloques = audBloques_();
  const filas = bloques.flatMap(b => b.filas);
  const unicas = {}; filas.forEach(f => { unicas[f.id] = f; });
  const U = Object.values(unicas);
  const usuarios = new Set(); U.forEach(f => f.usr.forEach(u => usuarios.add(u.perfil_id)));
  const completas = U.filter(f => f.nCtl >= AUD_CONTROLES.length).length;
  const prom = U.length ? U.reduce((s, f) => s + (Number(f.cop[A.esc]) || 0), 0) / U.length : 0;

  const kpi = (v, t, c) => '<div class="aud-kpi"><b style="color:' + c + '">' + v + '</b><span>' + t + '</span></div>';
  const kpis = '<div class="aud-kpis">' +
    kpi(audNum_(U.length), 'Comunas', '#0F766E') +
    kpi(audNum_(completas) + ' <small>/ ' + audNum_(U.length) + '</small>', 'Con información completa (5/5)', '#10B981') +
    kpi(audPct_(Math.round(prom * 10) / 10), 'Copamiento ' + nombreEscenario_(A.esc) + ' promedio', '#2563EB') +
    kpi(audNum_(U.reduce((s, f) => s + f.rutasTot, 0)) + ' <small>· ' + audNum_(U.reduce((s, f) => s + f.kmTot, 0), 0) + ' km</small>', 'Rutas planificadas', '#7C3AED') +
    kpi(audNum_(U.reduce((s, f) => s + f.cmpcTot.rutas, 0)) + ' <small>· ' + audNum_(U.reduce((s, f) => s + f.cmpcTot.km, 0), 0) + ' km</small>', 'Rutas CMPC planificadas', '#15803D') +
    kpi(audNum_(U.reduce((s, f) => s + f.sigei.rutas, 0)) + ' <small>· ' + audNum_(U.reduce((s, f) => s + f.sigei.km, 0), 0) + ' km</small>', 'Rutas SIGEI (catastro)', '#DC2626') +
    kpi(audFiguras_(U.reduce((s, f) => ({ punto: s.punto + f.fig.punto, ruta: s.ruta + f.fig.ruta, area: s.area + f.fig.area }), { punto: 0, ruta: 0, area: 0 }), true), 'Figuras creadas', '#0F766E') +
    kpi(audNum_(U.reduce((s, f) => s + f.rec.total, 0)), 'Recursos CMPC', '#B45309') +
    kpi(audNum_(usuarios.size), 'Usuarios que hicieron rutas', '#DB2777') +
    '</div>';

  const subgs = [...new Set(D.areas.map(a => a.subgerencia).filter(Boolean))].sort();
  const areasOp = D.areas.filter(a => !A.subg || a.subgerencia === A.subg);
  const sel = (k, ops, todos) => '<select data-audf="' + k + '"><option value="">' + todos + '</option>' +
    ops.map(o => '<option value="' + escapeHtml_(o[0]) + '"' + (String(A[k]) === String(o[0]) ? ' selected' : '') + '>' + escapeHtml_(o[1]) + '</option>').join('') + '</select>';
  const filtros = '<div class="aud-filtros">' +
    '<div class="aud-esc">' + AUD_ESCENARIOS.map(e => '<button data-audesc="' + e + '" class="' + (A.esc === e ? 'on ' : '') + 'esc-' + e + '">' + escapeHtml_(nombreEscenario_(e)) + '</button>').join('') + '</div>' +
    sel('subg', subgs.map(s => [s, 'Subgerencia ' + s]), 'Todas las subgerencias') +
    sel('area', areasOp.map(a => [a.area || a.nombre, a.nombre || a.area]), 'Todas las áreas') +
    sel('prio', [['1', 'Prioridad Alta'], ['2', 'Prioridad Media'], ['3', 'Prioridad Baja'], ['sin', 'Sin matriz de prioridad']], 'Todas las prioridades') +
    '<label class="aud-chk"><input type="checkbox" data-audf="brechas"' + (A.brechas ? ' checked' : '') + '> Solo con información incompleta</label>' +
    '<input type="search" data-audf="q" placeholder="🔎 Comuna o usuario" value="' + escapeHtml_(A.q || '') + '">' +
    '</div>';

  const cab = '<tr><th>Comuna</th><th>Prioridad</th><th title="Copamiento planificado sobre la zona de incendios del trienio">Copamiento<br><small>N · A · R</small></th>' +
    '<th title="' + escapeHtml_(AUD_CONTROLES.map(c => c.t).join(' · ')) + '">Nivel de<br>información</th>' +
    '<th title="Figuras planificadas en el escenario, todas las instituciones">Figuras<br><small>📍 punto · 〰️ ruta · ⬠ área</small></th>' +
    '<th>Rutas y km por institución</th><th>Recursos<br>CMPC</th>' +
    '<th class="aud-th-cmpc" title="Todas las rutas CMPC planificadas en el escenario (cualquier pertenencia); debajo, cuántas son de tipo SIGEI">CMPC rutas<br>TOTAL</th>' +
    '<th class="aud-th-cmpc">CMPC rutas<br>Relacionamiento</th><th class="aud-th-cmpc">CMPC rutas<br>Operaciones</th><th class="aud-th-cmpc">CMPC rutas<br>Protección</th>' +
    '<th class="aud-th-sigei" title="Catastro de rutas de patrullaje SIGEI (Gestión Patrullajes SIGEI), no depende del escenario">Rutas<br>SIGEI</th>' +
    '<th>Rutas Red de<br>Prevención</th><th>Usuarios que hicieron rutas</th></tr>';
  const NCOL = 15;

  const fila = (f, b) => {
    const key = b.area + '|' + f.id, abierta = !!A.abiertas[key];
    const cop = AUD_ESCENARIOS.map(e => '<span class="' + (e === A.esc ? 'on' : '') + '">' + audPct_(f.cop[e] == null ? null : Math.round(Number(f.cop[e]) * 10) / 10) + '</span>').join('<i>·</i>');
    const chips = f.inst.filter(x => Number(x.rutas) > 0).slice(0, 4).map(x =>
      '<span class="aud-chip" style="--c:' + (x.color || '#64748B') + '" title="' + escapeHtml_(x.institucion + ': ' + x.rutas + ' rutas · ' + audNum_(x.km, 1) + ' km · ' + x.entidades + ' entidades') + '">' +
      escapeHtml_(x.institucion) + ' <b>' + audNum_(x.rutas) + '</b> · ' + audNum_(x.km, 0) + ' km</span>').join('');
    const masI = f.inst.filter(x => Number(x.rutas) > 0).length - 4;
    const inst = f.rutasTot ? '<div class="aud-tot">' + audNum_(f.rutasTot) + ' rutas · ' + audNum_(f.kmTot, 1) + ' km</div>' + chips + (masI > 0 ? '<span class="aud-mas">+' + masI + '</span>' : '')
      : '<span class="aud-cero">Sin rutas</span>';
    const sc = f.cmpc['Sin clasificar'];
    const usr = f.usr.length ? f.usr.slice(0, 3).map(u => '<span class="aud-usr" title="' + escapeHtml_((u.perfil || '') + ' · ' + u.rutas + ' rutas creadas · ' + u.cambios + ' cambios' + (u.ultima ? ' · último ' + new Date(u.ultima).toLocaleDateString('es-CL') : '')) + '">' +
      escapeHtml_(u.nombre) + ' <b>' + audNum_(u.rutas + u.cambios) + '</b></span>').join('') + (f.usr.length > 3 ? '<span class="aud-mas">+' + (f.usr.length - 3) + '</span>' : '')
      : '<span class="aud-cero">Nadie</span>';
    let h = '<tr class="aud-fila' + (abierta ? ' abierta' : '') + '" data-audfila="' + escapeHtml_(key) + '">' +
      '<td><b>' + (abierta ? '▾ ' : '▸ ') + escapeHtml_(f.nombre) + '</b></td>' +
      '<td>' + audPrioBadge_(f.pr) + '</td>' +
      '<td class="aud-cop">' + cop + '</td>' +
      '<td>' + audSemaforo_(f.nCtl) + '</td>' +
      '<td class="aud-fig">' + audFiguras_(f.fig) + '</td>' +
      '<td class="aud-inst">' + inst + '</td>' +
      '<td class="num">' + (f.rec.total ? '<b>' + audNum_(f.rec.total) + '</b>' : '<span class="aud-cero">0</span>') + '</td>' +
      '<td class="num aud-td-cmpc">' + audRk_(f.cmpcTot) + (f.cmpcTot.rutasSigei ? '<small class="aud-sig">de ellas ' + audNum_(f.cmpcTot.rutasSigei) + ' SIGEI</small>' : '') + '</td>' +
      AUD_PERTENENCIAS.map(p => '<td class="num">' + audRk_(f.cmpc[p]) + (p === 'Protección' && sc.rutas ? '<small class="aud-sc" title="Rutas CMPC con un tipo sin pertenencia en el catálogo">+' + sc.rutas + ' sin clasif.</small>' : '') + '</td>').join('') +
      '<td class="num aud-td-sigei">' + audRk_(f.sigei) + '</td>' +
      '<td class="num">' + audRk_(f.red) + '</td>' +
      '<td class="aud-usrs">' + usr + '</td></tr>';
    if (abierta) h += '<tr class="aud-det"><td colspan="' + NCOL + '">' + audDetalle_(f) + '</td></tr>';
    return h;
  };

  const tabla = bloques.length ? '<div class="aud-tabla-wrap"><table class="aud-tabla">' + cab + bloques.map(b => {
    const n = b.filas.length, comp = b.filas.filter(f => f.nCtl >= AUD_CONTROLES.length).length;
    const ru = b.filas.reduce((s, f) => s + f.rutasTot, 0), km = b.filas.reduce((s, f) => s + f.kmTot, 0);
    const re = b.filas.reduce((s, f) => s + f.rec.total, 0);
    const cm = b.filas.reduce((s, f) => s + f.cmpcTot.rutas, 0), sg = b.filas.reduce((s, f) => s + f.sigei.rutas, 0);
    const us = new Set(); b.filas.forEach(f => f.usr.forEach(u => us.add(u.perfil_id)));
    const cp = n ? b.filas.reduce((s, f) => s + (Number(f.cop[A.esc]) || 0), 0) / n : 0;
    return '<tr class="aud-area"><td colspan="' + NCOL + '"><b>🧭 ' + escapeHtml_(b.nombre) + '</b>' + (b.subg ? ' <span class="aud-subg">' + escapeHtml_(b.subg) + '</span>' : '') +
      '<span class="aud-area-res">' + n + ' comuna(s) · ' + comp + ' completas · copamiento ' + nombreEscenario_(A.esc) + ' prom. ' + audPct_(Math.round(cp * 10) / 10) +
      ' · ' + audNum_(ru) + ' rutas · ' + audNum_(km, 0) + ' km · CMPC ' + audNum_(cm) + ' · SIGEI ' + audNum_(sg) + ' · ' + audNum_(re) + ' recursos · ' + us.size + ' usuario(s)</span></td></tr>' +
      b.filas.map(f => fila(f, b)).join('');
  }).join('') + '</table></div>' : '<div class="tb-vacio">Ninguna comuna con esos filtros.</div>';

  const sin = Number((D.rpc || {}).sin_comuna) || 0;
  const nota = '<div class="aud-nota">Prioridad = matriz de Comunas Prioritarias · Copamiento = zona de incendios del trienio (el mismo % de todo el sistema) · ' +
    'Nivel de información = ' + AUD_CONTROLES.map(c => c.t).join(', ') + ' (escenario ' + escapeHtml_(nombreEscenario_(A.esc)) + ') · ' +
    'Usuarios = rutas creadas + cambios en la auditoría.' + (sin ? ' ⚠️ ' + sin + ' entidad(es) planificadas sin comuna no se cuentan.' : '') + '</div>';

  if (soloTabla) {
    const t = cuerpo.querySelector('.aud-tabla-wrap, .tb-vacio'); const k = cuerpo.querySelector('.aud-kpis');
    if (t) t.outerHTML = tabla; if (k) k.outerHTML = kpis;
    return;
  }
  cuerpo.innerHTML = filtros + kpis + tabla + nota;
}

function audDetalle_(f) {
  const inst = f.inst.length ? '<table class="aud-mini"><tr><th>Institución</th><th>〰️ Rutas</th><th>Km</th><th>📍 Puntos</th><th>⬠ Áreas</th><th>Total</th></tr>' +
    f.inst.map(x => '<tr><td><span class="aud-pt" style="background:' + (x.color || '#64748B') + '"></span>' + escapeHtml_(x.institucion) + '</td><td>' + audNum_(x.rutas) +
      '</td><td>' + audNum_(x.km, 1) + '</td><td>' + audNum_(x.puntos) + '</td><td>' + audNum_(x.areas) + '</td><td>' + audNum_(x.entidades) + '</td></tr>').join('') + '</table>'
    : '<i>Sin entidades planificadas en este escenario.</i>';
  const sigTipos = Object.entries(f.sigei.tipos).sort((a, b) => b[1] - a[1]).map(([t, n]) => escapeHtml_(t) + ' <b>' + n + '</b>').join(' · ');
  const sigei = f.sigei.rutas ? '<b>' + audNum_(f.sigei.rutas) + '</b> rutas · ' + audNum_(f.sigei.km, 1) + ' km' + (sigTipos ? '<br><small>' + sigTipos + '</small>' : '') : '<i>Sin rutas SIGEI en el catastro.</i>';
  const ctl = '<ul class="aud-ctl">' + AUD_CONTROLES.map(c => '<li class="' + (f.ctl[c.k] ? 'ok' : 'no') + '">' + (f.ctl[c.k] ? '✅ ' : '❌ ') + c.t + '</li>').join('') + '</ul>';
  const tipos = Object.entries(f.rec.tipos).sort((a, b) => b[1] - a[1]).map(([t, n]) => escapeHtml_(t) + ' <b>' + n + '</b>').join(' · ') || '<i>Sin recursos CMPC.</i>';
  const cmpc = AUD_PERTENENCIAS.concat(['Sin clasificar']).map(p => p + ': <b>' + f.cmpc[p].rutas + '</b> (' + audNum_(f.cmpc[p].km, 1) + ' km)').join(' · ');
  const usr = f.usr.length ? '<table class="aud-mini"><tr><th>Usuario</th><th>Perfil</th><th>Rutas creadas</th><th>Cambios</th><th>Último</th></tr>' +
    f.usr.map(u => '<tr><td>' + escapeHtml_(u.nombre) + '</td><td>' + escapeHtml_(u.perfil || '—') + '</td><td>' + u.rutas + '</td><td>' + u.cambios + '</td><td>' +
      (u.ultima ? new Date(u.ultima).toLocaleDateString('es-CL') : '—') + '</td></tr>').join('') + '</table>' : '<i>Nadie ha hecho rutas en esta comuna.</i>';
  return '<div class="aud-det-grid"><div><h5>Controles · ' + escapeHtml_(nombreEscenario_(state.aud.esc)) + '</h5>' + ctl +
    '<h5>Rutas CMPC planificadas</h5><div>Total: <b>' + f.cmpcTot.rutas + '</b> (' + audNum_(f.cmpcTot.km, 1) + ' km) · tipo SIGEI: <b>' + f.cmpcTot.rutasSigei + '</b> (' +
      audNum_(f.cmpcTot.kmSigei, 1) + ' km)<br>' + cmpc + '</div>' +
    '<h5>Rutas SIGEI (catastro de patrullaje)</h5><div>' + sigei + '</div>' +
    '<h5>Figuras · ' + escapeHtml_(nombreEscenario_(state.aud.esc)) + '</h5><div>' + audFiguras_(f.fig) + '</div><h5>Recursos CMPC por tipo</h5><div>' + tipos + '</div></div>' +
    '<div><h5>Rutas y km por institución</h5>' + inst + '</div><div><h5>Usuarios que hicieron rutas (todos los escenarios)</h5>' + usr + '</div></div>';
}

async function descargarExcelAuditoria_() {
  const A = audEstado_();
  if (!A.datos) return mostrarToast_('Aún no hay datos.');
  const bloques = audBloques_();
  if (!bloques.length) return mostrarToast_('No hay comunas con esos filtros.');
  const control = [], inst = [], usr = [], sig = [];
  bloques.forEach(b => b.filas.forEach(f => {
    const base = { 'Subgerencia': b.subg, 'Área': b.nombre, 'Comuna': f.nombre, 'ID comuna': f.id,
      'Prioridad': f.pr ? prioInfo_(f.pr.prio).nombre : 'Sin matriz', 'Nivel prioridad': f.pr ? f.pr.nivel : '' };
    const o = Object.assign({}, base, {
      'Copamiento Normal %': f.cop.Verde == null ? '' : Number(f.cop.Verde),
      'Copamiento Amarilla %': f.cop.Amarilla == null ? '' : Number(f.cop.Amarilla),
      'Copamiento Roja %': f.cop.Roja == null ? '' : Number(f.cop.Roja),
      ['Nivel de información (' + nombreEscenario_(A.esc) + ')']: f.nCtl + '/' + AUD_CONTROLES.length,
      'Rutas (todas)': f.rutasTot, 'Km (todas)': Math.round(f.kmTot * 10) / 10,
      'Puntos': f.fig.punto, 'Rutas (líneas)': f.fig.ruta, 'Áreas (polígonos)': f.fig.area,
      'Recursos CMPC': f.rec.total,
      'CMPC rutas TOTAL': f.cmpcTot.rutas, 'CMPC km TOTAL': Math.round(f.cmpcTot.km * 10) / 10,
      'CMPC rutas tipo SIGEI': f.cmpcTot.rutasSigei,
      'Rutas SIGEI (catastro)': f.sigei.rutas, 'Km SIGEI (catastro)': Math.round(f.sigei.km * 10) / 10,
    });
    AUD_PERTENENCIAS.concat(['Sin clasificar']).forEach(p => { o['CMPC rutas ' + p] = f.cmpc[p].rutas; o['CMPC km ' + p] = Math.round(f.cmpc[p].km * 10) / 10; });
    o['Red de Prevención rutas'] = Number(f.red.rutas) || 0; o['Red de Prevención km'] = Number(f.red.km) || 0;
    o['Usuarios que hicieron rutas'] = f.usr.map(u => u.nombre).join(', ');
    control.push(o);
    AUD_ESCENARIOS.forEach(e => audComuna_(f.id, e).inst.forEach(x => inst.push(Object.assign({}, base, {
      'Escenario': nombreEscenario_(e), 'Institución': x.institucion, 'Rutas': Number(x.rutas) || 0, 'Km': Number(x.km) || 0,
      'Puntos': Number(x.puntos) || 0, 'Áreas': Number(x.areas) || 0, 'Entidades': Number(x.entidades) || 0 }))));
    Object.entries(f.sigei.tipos).forEach(([t, n]) => sig.push(Object.assign({}, base, { 'Tipo de recurso': t, 'Rutas SIGEI': n })));
    f.usr.forEach(u => usr.push(Object.assign({}, base, { 'Usuario': u.nombre, 'Perfil': u.perfil || '', 'Rutas creadas': u.rutas, 'Cambios (auditoría)': u.cambios,
      'Último': u.ultima ? new Date(u.ultima).toLocaleString('es-CL') : '' })));
  }));
  try {
    mostrarToast_('Generando Excel…');
    const XLSX = await tbCargarSheetJs_();
    const wb = XLSX.utils.book_new();
    const hoja = (datos, nom) => { if (!datos.length) return; const ws = XLSX.utils.json_to_sheet(datos);
      ws['!cols'] = Object.keys(datos[0]).map(k => ({ wch: Math.max(10, Math.min(36, k.length + 3)) })); XLSX.utils.book_append_sheet(wb, ws, nom); };
    hoja(control, 'Control por comuna');
    hoja(inst, 'Rutas por institución');
    hoja(sig, 'Rutas SIGEI');
    hoja(usr, 'Usuarios');
    XLSX.writeFile(wb, 'auditoria_control_' + new Date().toISOString().slice(0, 10) + '.xlsx');
    mostrarToast_('✅ Descargado: ' + control.length + ' fila(s).');
  } catch (e) {
    mostrarToast_('No se pudo generar el Excel: ' + (e.message || e));
  }
}
