/* ==================== 🚨 ALERTAS GPS (18-12-2026, SQL 246 sobre el SQL 245) ====================
 * 🛰️ Monitor de Patrullaje ▾ › 🚨 Alertas GPS (vista 'gpsalertas', panel #gpsalertas-panel).
 * Posiciones de los GPS que llegan desde Nexe cada minuto (Edge Function gps-nexe, SQL 245) y las alertas que la base arma sola
 * cada minuto (pg_cron «gps-alertas», SQL 246):
 *   🚀 Exceso de velocidad: posiciones seguidas sobre el límite (80 km/h por defecto) = UN episodio con su velocidad máxima.
 *   📵 Sin señal: GPS operativo y asignado a un recurso que no reporta hace más de N minutos (30 por defecto) y que IBA EN RUTA al cortarse
 *      (Nexe hg_navstate 5 / 4 o velocidad ≥ 5 km/h, SQL 247): un vehículo estacionado con el motor apagado no es alerta.
 * Ven y atienden (decisión del usuario): Administrador (todo), Jefe de Área / Subgerente / GRT (sus áreas) y Supervisor EESS (su empresa
 * en sus áreas). La base filtra (gps_ve_recurso_): la web solo muestra lo que recibe. Límites: solo el Administrador (⚙️ Límites).
 * El navegador NUNCA consulta Nexe (bloqueo de 1 hora sobre 8 consultas por minuto): solo lee la base (RPC gps_alertas_panel).
 * RPC: gps_alertas_panel(p_dias), gps_alerta_atender(p_ids, p_comentario), gps_alerta_rastro(p_id), gps_rastro_unidad(p_esn, p_horas),
 *      gps_alerta_config_guardar(p). Se refresca cada GPA_REFRESCO_MS con la vista abierta y la pestaña visible. */

const GPA_REFRESCO_MS = 30000;
const GPA_EN_LINEA_MIN = 10;   // una posición de hace menos de esto = «en línea» (KPI y color del punto)
const GPA_TIPOS = {
  velocidad: { ico: '🚀', nombre: 'Exceso de velocidad', color: '#DC2626' },
  sin_senal: { ico: '📵', nombre: 'Sin señal', color: '#64748B' },
};

function puedeAlertasGps_() {
  const p = state.perfil && state.perfil.perfil;
  return p === 'Administrador' || esJefeAreaPerfil_(p) || esSupervisor_();
}

function gpaEstado_() {
  if (!state.gpa) state.gpa = {
    dias: 3, tipo: '', estado: 'nueva', area: '', empresa: '', q: '', lista: 'alertas', sonido: localStorage.getItem('gpa-sonido') !== '0',
    datos: null, conocidas: null, sel: new Set(), mapa: null, capaUnid: null, capaRastro: null, timer: null, cargando: false,
  };
  return state.gpa;
}

// ── Formatos ──────────────────────────────────────────────────────────────
function gpaHora_(t) {
  if (!t) return '—';
  const d = new Date(t), hoy = new Date();
  const h = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === hoy.toDateString() ? h : d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' }) + ' ' + h;
}
function gpaHace_(t) {
  if (!t) return 'sin datos';
  const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
  if (m < 1) return 'recién';
  if (m < 60) return 'hace ' + m + ' min';
  const h = Math.floor(m / 60);
  return h < 48 ? 'hace ' + h + ' h ' + (m % 60) + ' min' : 'hace ' + Math.floor(h / 24) + ' días';
}
function gpaDuracion_(a) {
  const fin = a.en_curso ? Date.now() : new Date(a.fin || a.ultima_t).getTime();
  const m = Math.max(0, Math.round((fin - new Date(a.inicio).getTime()) / 60000));
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
}
function gpaNombreUnidad_(u) {
  return u.clave || u.recurso_clave || u.equipo_id || u.alias || u.esn;
}
function gpaKmh_(v) { return v == null ? '—' : Math.round(Number(v)) + ' km/h'; }

// ── Abrir y cargar ────────────────────────────────────────────────────────
function abrirAlertasGps_() {
  const S = gpaEstado_(), p = document.getElementById('gpsalertas-panel');
  if (!p) return;
  if (!p.dataset.armado) { gpaArmar_(p); p.dataset.armado = '1'; }
  setTimeout(() => { try { if (S.mapa) S.mapa.invalidateSize(); } catch (e) {} }, 80);
  cargarAlertasGps_();
  if (!S.timer) S.timer = setInterval(() => {
    if (document.hidden || state.vistaActual !== 'gpsalertas') return;
    cargarAlertasGps_(true);
  }, GPA_REFRESCO_MS);
}

function gpaArmar_(p) {
  const S = gpaEstado_();
  p.innerHTML =
    '<div class="gpa-barra">' +
      '<h2 class="gpa-tit">🚨 Alertas GPS</h2>' +
      '<label>Período <select id="gpa-dias"><option value="1">Hoy y ayer</option><option value="3">3 días</option><option value="7">7 días</option><option value="30">30 días</option></select></label>' +
      '<label>Tipo <select id="gpa-tipo"><option value="">Todas</option><option value="velocidad">🚀 Exceso de velocidad</option><option value="sin_senal">📵 Sin señal</option></select></label>' +
      '<label>Estado <select id="gpa-est"><option value="nueva">Por atender</option><option value="curso">En curso</option><option value="">Todas</option><option value="atendida">Atendidas</option></select></label>' +
      '<label>Área <select id="gpa-area"><option value="">Todas</option></select></label>' +
      '<label id="gpa-emp-wrap">Empresa <select id="gpa-emp"><option value="">Todas</option></select></label>' +
      '<input id="gpa-q" type="search" placeholder="🔍 Clave, GPS, patente…">' +
      '<span class="gpa-acc">' +
        '<button id="gpa-sonido" class="gpa-btn" title="Sonido al llegar una alerta nueva"></button>' +
        '<button id="gpa-recargar" class="gpa-btn" title="Actualizar ahora">🔄</button>' +
        '<button id="gpa-excel" class="gpa-btn" title="Descargar las alertas filtradas">⬇️ Excel</button>' +
        '<button id="gpa-config" class="gpa-btn" style="display:none;" title="Límites de las alertas (solo Administrador)">⚙️ Límites</button>' +
      '</span>' +
    '</div>' +
    '<div id="gpa-conexion" class="gpa-conexion"></div>' +
    '<div id="gpa-kpis" class="gpa-kpis"></div>' +
    '<div class="gpa-grid">' +
      '<div class="gpa-mapa-wrap"><div id="gpa-mapa" class="gpa-mapa"></div>' +
        '<div class="gpa-leyenda"><span><i style="background:#DC2626"></i>Exceso en curso</span><span><i style="background:#16A34A"></i>En movimiento</span>' +
        '<span><i style="background:#2563EB"></i>Detenido</span><span><i style="background:#94A3B8"></i>Sin señal</span></div></div>' +
      '<div class="gpa-lado">' +
        '<div class="gpa-tabs"><button data-gpa-lista="alertas">🚨 Alertas</button><button data-gpa-lista="gps">🛰️ GPS</button></div>' +
        '<div id="gpa-sel" class="gpa-sel" style="display:none;"></div>' +
        '<div id="gpa-lista" class="gpa-lista"><div class="gpa-vacio">Cargando…</div></div>' +
      '</div>' +
    '</div>' +
    '<div id="gpa-modal" class="gpa-modal" style="display:none;"></div>';

  document.getElementById('gpa-dias').value = String(S.dias);
  document.getElementById('gpa-est').value = S.estado;
  const alCambiar = (id, k, recarga) => document.getElementById(id).addEventListener('change', ev => {
    S[k] = k === 'dias' ? Number(ev.target.value) : ev.target.value;
    S.sel.clear();
    if (recarga) cargarAlertasGps_(); else gpaPintar_();
  });
  alCambiar('gpa-dias', 'dias', true);
  alCambiar('gpa-tipo', 'tipo');
  alCambiar('gpa-est', 'estado');
  alCambiar('gpa-area', 'area');
  alCambiar('gpa-emp', 'empresa');
  document.getElementById('gpa-q').addEventListener('input', ev => { S.q = ev.target.value; gpaPintar_(); });
  document.getElementById('gpa-recargar').addEventListener('click', () => cargarAlertasGps_());
  document.getElementById('gpa-excel').addEventListener('click', gpaExcel_);
  document.getElementById('gpa-config').addEventListener('click', gpaAbrirConfig_);
  document.getElementById('gpa-sonido').addEventListener('click', () => {
    S.sonido = !S.sonido; localStorage.setItem('gpa-sonido', S.sonido ? '1' : '0'); gpaBotonSonido_();
    if (S.sonido) gpaPitido_();
  });
  gpaBotonSonido_();
  p.querySelectorAll('[data-gpa-lista]').forEach(b => b.addEventListener('click', () => { S.lista = b.dataset.gpaLista; gpaPintarLista_(); }));
  document.getElementById('gpa-lista').addEventListener('click', gpaClicLista_);
  document.getElementById('gpa-lista').addEventListener('change', ev => {
    const c = ev.target.closest('input[data-gpa-check]'); if (!c) return;
    const id = Number(c.dataset.gpaCheck);
    if (c.checked) S.sel.add(id); else S.sel.delete(id);
    gpaPintarSel_();
  });
  document.getElementById('gpa-sel').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-gpa-sel]'); if (!b) return;
    if (b.dataset.gpaSel === 'atender') gpaAbrirAtender_([...S.sel]);
    else { S.sel.clear(); gpaPintarLista_(); }
  });
  gpaCrearMapa_();
}

function gpaBotonSonido_() {
  const b = document.getElementById('gpa-sonido');
  if (b) b.textContent = gpaEstado_().sonido ? '🔔' : '🔕';
}

async function cargarAlertasGps_(refresco) {
  const S = gpaEstado_();
  if (S.cargando) return;
  S.cargando = true;
  try {
    const { data, error } = await supabaseClient.rpc('gps_alertas_panel', { p_dias: S.dias });
    if (error) throw error;
    const nuevas = gpaAlertasNuevas_(data);
    S.datos = data || {};
    gpaPoblarFiltros_();
    gpaPintar_();
    if (refresco && nuevas.length) gpaAvisar_(nuevas);
  } catch (e) {
    console.error('Alertas GPS', e);
    const l = document.getElementById('gpa-lista');
    const msg = String(e && e.message || e);
    const falta = /gps_alertas_panel|function|does not exist|schema cache/i.test(msg);
    if (l && !refresco) l.innerHTML = '<div class="gpa-vacio">⚠️ ' + escapeHtml_(falta ? 'Falta ejecutar el SQL 246 (alertas GPS) en Supabase.' : msg) + '</div>';
  } finally {
    S.cargando = false;
  }
}

/** Alertas que no se conocían en la lectura anterior (para el aviso). La primera lectura no avisa. */
function gpaAlertasNuevas_(data) {
  const S = gpaEstado_(), al = (data && data.alertas) || [];
  const ids = new Set(al.map(a => a.id));
  const previas = S.conocidas;
  S.conocidas = ids;
  if (!previas) return [];
  return al.filter(a => !previas.has(a.id) && a.estado === 'nueva');
}

function gpaAvisar_(nuevas) {
  const S = gpaEstado_();
  const vel = nuevas.filter(a => a.tipo === 'velocidad').length, ss = nuevas.length - vel;
  const partes = [];
  if (vel) partes.push('🚀 ' + vel + ' exceso' + (vel > 1 ? 's' : '') + ' de velocidad');
  if (ss) partes.push('📵 ' + ss + ' sin señal');
  mostrarToast_('🚨 Alerta GPS nueva: ' + partes.join(' · '));
  if (S.sonido) gpaPitido_(vel > 0);
}

function gpaPitido_(urgente) {
  try {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = new C();
    const tonos = urgente ? [880, 660, 880] : [740];
    tonos.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.2);
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.22); o.stop(ctx.currentTime + i * 0.22 + 0.21);
    });
    setTimeout(() => { try { ctx.close(); } catch (e) {} }, 1200);
  } catch (e) { /* sin audio */ }
}

// ── Filtros ───────────────────────────────────────────────────────────────
function gpaPoblarFiltros_() {
  const S = gpaEstado_(), D = S.datos || {};
  const areas = new Set(), emps = new Set();
  (D.unidades || []).forEach(u => { if (u.area) areas.add(u.area); if (u.empresa) emps.add(u.empresa); });
  (D.alertas || []).forEach(a => { if (a.area_nombre) areas.add(a.area_nombre); if (a.empresa_nombre) emps.add(a.empresa_nombre); });
  const llenar = (id, set, val) => {
    const sel = document.getElementById(id); if (!sel) return;
    const lista = [...set].sort((x, y) => x.localeCompare(y, 'es'));
    sel.innerHTML = '<option value="">Todas</option>' + lista.map(x => '<option value="' + escapeHtml_(x) + '">' + escapeHtml_(x) + '</option>').join('');
    sel.value = lista.includes(val) ? val : '';
  };
  llenar('gpa-area', areas, S.area);
  llenar('gpa-emp', emps, S.empresa);
  if (!(document.getElementById('gpa-area').value)) S.area = '';
  if (!(document.getElementById('gpa-emp').value)) S.empresa = '';
  const ew = document.getElementById('gpa-emp-wrap'); if (ew) ew.style.display = esSupervisor_() ? 'none' : '';
  const cb = document.getElementById('gpa-config'); if (cb) cb.style.display = D.es_admin ? '' : 'none';
}

function gpaTexto_(...xs) {
  return xs.filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
function gpaQ_() {
  return String(gpaEstado_().q || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function gpaAlertasFiltradas_() {
  const S = gpaEstado_(), q = gpaQ_();
  return ((S.datos && S.datos.alertas) || []).filter(a =>
    (!S.tipo || a.tipo === S.tipo) &&
    (!S.estado || (S.estado === 'curso' ? a.en_curso : a.estado === S.estado)) &&
    (!S.area || areaClave_(a.area_nombre || '') === areaClave_(S.area)) &&
    (!S.empresa || a.empresa_nombre === S.empresa) &&
    (!q || gpaTexto_(a.recurso_clave, a.equipo_id, a.esn, a.empresa_nombre, a.area_nombre).includes(q)));
}

function gpaUnidadesFiltradas_() {
  const S = gpaEstado_(), q = gpaQ_();
  return ((S.datos && S.datos.unidades) || []).filter(u =>
    (!S.area || areaClave_(u.area || '') === areaClave_(S.area)) &&
    (!S.empresa || u.empresa === S.empresa) &&
    (!q || gpaTexto_(u.clave, u.equipo_id, u.esn, u.alias, u.patente_nexe, u.empresa, u.area, u.codigo).includes(q)));
}

/** Estado visual de un GPS: exceso (alerta de velocidad en curso), sin señal, en movimiento o detenido. */
function gpaEstadoUnidad_(u) {
  const D = gpaEstado_().datos || {};
  const enCurso = (D.alertas || []).filter(a => a.esn === u.esn && a.en_curso);
  if (enCurso.some(a => a.tipo === 'velocidad')) return { k: 'exceso', color: '#DC2626', txt: 'Exceso de velocidad' };
  const min = u.t ? (Date.now() - new Date(u.t).getTime()) / 60000 : 1e9;
  if (enCurso.some(a => a.tipo === 'sin_senal')) return { k: 'sinsenal', color: '#94A3B8', txt: 'Sin señal' };
  // SQL 247: si al cortarse estaba detenido (Nexe navstate 2) es un vehículo estacionado, no una alerta
  if (min > GPA_EN_LINEA_MIN) return { k: 'sinsenal', color: '#94A3B8',
    txt: String(u.navstate || '').trim() === '2' && !(Number(u.vel_kmh) >= 5) ? 'Estacionado (sin reportar)' : 'Sin señal' };
  if (Number(u.vel_kmh) >= 5) return { k: 'mov', color: '#16A34A', txt: 'En movimiento' };
  return { k: 'det', color: '#2563EB', txt: 'Detenido' };
}

// ── Pintar ────────────────────────────────────────────────────────────────
function gpaPintar_() {
  gpaPintarConexion_();
  gpaPintarKpis_();
  gpaPintarLista_();
  gpaPintarMapa_();
}

function gpaPintarConexion_() {
  const el = document.getElementById('gpa-conexion'); if (!el) return;
  const D = gpaEstado_().datos || {}, c = D.conexion || {}, cfg = D.config || {};
  const ok = c.ultima_ok && (Date.now() - new Date(c.ultima_ok).getTime()) < 5 * 60000;
  const pausa = c.pausado_hasta && new Date(c.pausado_hasta).getTime() > Date.now();
  let txt;
  if (pausa) txt = '⏸️ Lectura de Nexe en pausa hasta las ' + gpaHora_(c.pausado_hasta) + ' (protección por exceso de consultas o clave rechazada).';
  else if (ok) txt = '🟢 Nexe: última lectura ' + gpaHace_(c.ultima_ok) + '.';
  else txt = '🔴 Nexe: sin lecturas ' + gpaHace_(c.ultima_ok) + '. Las alertas «Sin señal» no se generan mientras la conexión falle.';
  const lim = (cfg.velocidad_activa === false ? 'Velocidad: apagada' : 'Límite de velocidad: ' + gpaKmh_(cfg.umbral_kmh)) + ' · ' +
    (cfg.sin_senal_activa === false ? 'Sin señal: apagada' : 'Sin señal desde ' + (cfg.sin_senal_min || 30) + ' min');
  el.className = 'gpa-conexion ' + (pausa || !ok ? 'mal' : 'bien');
  el.innerHTML = '<span>' + escapeHtml_(txt) + '</span><span class="gpa-lim">' + escapeHtml_(lim) + '</span>' +
    (D.es_admin && c.ultimo_error ? '<span class="gpa-err" title="Último error (solo Administrador)">⚠️ ' + escapeHtml_(String(c.ultimo_error).slice(0, 140)) + ' · ' + escapeHtml_(gpaHora_(c.ultimo_error_en)) + '</span>' : '');
}

function gpaPintarKpis_() {
  const el = document.getElementById('gpa-kpis'); if (!el) return;
  const S = gpaEstado_(), D = S.datos || {};
  const unid = gpaUnidadesFiltradas_();
  const conTodo = ((D.alertas) || []).filter(a => (!S.area || areaClave_(a.area_nombre || '') === areaClave_(S.area)) && (!S.empresa || a.empresa_nombre === S.empresa));
  const enLinea = unid.filter(u => u.t && (Date.now() - new Date(u.t).getTime()) / 60000 <= GPA_EN_LINEA_MIN).length;
  const excCurso = conTodo.filter(a => a.tipo === 'velocidad' && a.en_curso).length;
  const ssCurso = conTodo.filter(a => a.tipo === 'sin_senal' && a.en_curso).length;
  const porAtender = conTodo.filter(a => a.estado === 'nueva').length;
  const vels = conTodo.filter(a => a.tipo === 'velocidad');
  const vmax = vels.reduce((m, a) => Math.max(m, Number(a.vel_max_kmh) || 0), 0);
  const k = (ico, n, t, cls, f) => '<button class="gpa-kpi ' + cls + '" data-gpa-kpi="' + f + '"><b>' + escapeHtml_(String(n)) + '</b><span>' + ico + ' ' + t + '</span></button>';   // xss-ok: ico, t, cls y f son constantes del código; n va escapado
  el.innerHTML =
    k('🛰️', enLinea + ' / ' + unid.length, 'GPS en línea', '', 'gps') +
    k('🚀', excCurso, 'Excesos en curso', excCurso ? 'rojo' : '', 'curso-vel') +
    k('📵', ssCurso, 'Sin señal ahora', ssCurso ? 'gris' : '', 'curso-ss') +
    k('🔔', porAtender, 'Por atender', porAtender ? 'ambar' : '', 'nueva') +
    k('📈', vels.length, 'Excesos en el período', '', 'todas-vel') +
    k('🏁', vmax ? Math.round(vmax) + ' km/h' : '—', 'Velocidad máxima', '', 'todas-vel');
  el.querySelectorAll('[data-gpa-kpi]').forEach(b => b.addEventListener('click', () => {
    const f = b.dataset.gpaKpi;
    if (f === 'gps') S.lista = 'gps';
    else {
      S.lista = 'alertas';
      S.tipo = /vel$/.test(f) ? 'velocidad' : /ss$/.test(f) ? 'sin_senal' : '';
      S.estado = /^curso/.test(f) ? 'curso' : f === 'nueva' ? 'nueva' : '';
      document.getElementById('gpa-tipo').value = S.tipo;
      document.getElementById('gpa-est').value = S.estado;
    }
    S.sel.clear();
    gpaPintarLista_(); gpaPintarMapa_();
  }));
}

function gpaPintarLista_() {
  const S = gpaEstado_(), el = document.getElementById('gpa-lista'); if (!el) return;
  document.querySelectorAll('[data-gpa-lista]').forEach(b => b.classList.toggle('activo', b.dataset.gpaLista === S.lista));
  const D = S.datos || {};
  if (S.lista === 'gps') {
    const us = gpaUnidadesFiltradas_().slice().sort((a, b) => {
      const ea = gpaEstadoUnidad_(a).k, eb = gpaEstadoUnidad_(b).k, ord = { exceso: 0, mov: 1, det: 2, sinsenal: 3 };
      return (ord[ea] - ord[eb]) || String(gpaNombreUnidad_(a)).localeCompare(String(gpaNombreUnidad_(b)), 'es');
    });
    el.innerHTML = us.length ? us.map(gpaHtmlUnidad_).join('') :   // xss-ok: gpaHtmlUnidad_ escapa cada dato
      '<div class="gpa-vacio">' + escapeHtml_(D.unidades ? 'No hay GPS con posición para este filtro.' : 'Cargando…') + '</div>';
    gpaPintarSel_();
    return;
  }
  const al = gpaAlertasFiltradas_();
  if (!al.length) {
    el.innerHTML = '<div class="gpa-vacio">' + escapeHtml_(D.alertas ? (S.estado === 'nueva' ? '✅ No hay alertas por atender.' : 'Sin alertas para este filtro.') : 'Cargando…') + '</div>';
  } else {
    const max = 300;
    el.innerHTML = al.slice(0, max).map(gpaHtmlAlerta_).join('') +   // xss-ok: gpaHtmlAlerta_ escapa cada dato
      (al.length > max ? '<div class="gpa-vacio">Se muestran las ' + max + ' más recientes de ' + al.length + '. Usa los filtros o el ⬇️ Excel.</div>' : '');
  }
  gpaPintarSel_();
}

function gpaHtmlAlerta_(a) {
  const S = gpaEstado_(), T = GPA_TIPOS[a.tipo] || GPA_TIPOS.velocidad;
  const quien = a.recurso_clave || a.equipo_id || a.esn;
  const sub = [a.equipo_id && a.recurso_clave ? a.equipo_id : '', a.empresa_nombre, a.area_nombre].filter(Boolean).join(' · ') || ('GPS ' + a.esn + ' (sin enlazar a un equipo)');
  const detalle = a.tipo === 'velocidad'
    ? '<b>' + escapeHtml_(gpaKmh_(a.vel_max_kmh)) + '</b> (límite ' + escapeHtml_(gpaKmh_(a.umbral)) + ') · ' + escapeHtml_(String(a.n_posiciones || 1)) + ' posición(es) · ' + escapeHtml_(gpaDuracion_(a))
    : 'Última señal ' + escapeHtml_(gpaHora_(a.inicio)) + ' · ' + escapeHtml_(a.en_curso ? 'lleva ' + gpaDuracion_(a) : 'volvió a las ' + gpaHora_(a.fin));
  const cuando = a.tipo === 'velocidad'
    ? gpaHora_(a.inicio) + (a.en_curso ? ' · en curso' : ' – ' + gpaHora_(a.fin || a.ultima_t))
    : (a.en_curso ? 'en curso' : 'terminada');
  const est = a.estado === 'atendida'
    ? '<span class="gpa-chip ok" title="' + escapeHtml_((a.comentario || '') ) + '">✅ ' + escapeHtml_(a.atendida_por_nombre || 'Atendida') + ' · ' + escapeHtml_(gpaHora_(a.atendida_en)) + '</span>'
    : '<span class="gpa-chip nueva">🔔 Por atender</span>';
  return '<div class="gpa-al ' + (a.en_curso ? 'curso ' : '') + escapeHtml_(a.tipo) + '" data-gpa-al="' + escapeHtml_(String(a.id)) + '">' +
    (a.estado === 'nueva' ? '<input type="checkbox" data-gpa-check="' + escapeHtml_(String(a.id)) + '"' + (S.sel.has(a.id) ? ' checked' : '') + ' title="Seleccionar">' : '<span class="gpa-al-esp"></span>') +
    '<div class="gpa-al-ico" style="background:' + colorSeguro_(T.color) + '">' + T.ico + '</div>' +   // xss-ok: T.ico es constante (GPA_TIPOS)
    '<div class="gpa-al-txt">' +
      '<div class="gpa-al-t"><b>' + escapeHtml_(quien) + '</b> <span>' + escapeHtml_(T.nombre) + '</span>' + (a.en_curso ? ' <span class="gpa-vivo">● en curso</span>' : '') + '</div>' +
      '<div class="gpa-al-s">' + escapeHtml_(sub) + '</div>' +
      '<div class="gpa-al-d">' + detalle + '</div>' +   // xss-ok: detalle se arma con escapeHtml_
      '<div class="gpa-al-d">🕒 ' + escapeHtml_(cuando) + ' ' + est + '</div>' +   // xss-ok: est se arma con escapeHtml_
      (a.comentario ? '<div class="gpa-al-c">💬 ' + escapeHtml_(a.comentario) + '</div>' : '') +
    '</div>' +
    '<div class="gpa-al-b">' +
      (a.lat != null ? '<button data-gpa-ver="' + escapeHtml_(String(a.id)) + '" title="Ver en el mapa con su recorrido">📍</button>' : '') +
      (a.estado === 'nueva' ? '<button data-gpa-atender="' + escapeHtml_(String(a.id)) + '" title="Marcar como atendida">✅</button>' : '') +
    '</div></div>';
}

function gpaHtmlUnidad_(u) {
  const E = gpaEstadoUnidad_(u);
  const sub = [u.equipo_id, u.empresa, u.area].filter(Boolean).join(' · ') || 'GPS sin enlazar a un equipo de 📦 Insumos › 🛰️ GPS';
  return '<div class="gpa-un" data-gpa-un="' + escapeHtml_(u.esn) + '">' +
    '<span class="gpa-punto" style="background:' + colorSeguro_(E.color) + '"></span>' +
    '<div class="gpa-al-txt"><div class="gpa-al-t"><b>' + escapeHtml_(gpaNombreUnidad_(u)) + '</b> <span>' + escapeHtml_(E.txt) + '</span></div>' +
    '<div class="gpa-al-s">' + escapeHtml_(sub) + '</div>' +
    '<div class="gpa-al-d">' + escapeHtml_(gpaKmh_(u.vel_kmh)) + ' · ' + escapeHtml_(gpaHace_(u.t)) + (u.patente_nexe ? ' · ' + escapeHtml_(u.patente_nexe) : '') + '</div></div>' +
    '<div class="gpa-al-b"><button data-gpa-ruta="' + escapeHtml_(u.esn) + '" title="Recorrido de las últimas 2 horas">〰️</button></div></div>';
}

function gpaPintarSel_() {
  const S = gpaEstado_(), el = document.getElementById('gpa-sel'); if (!el) return;
  if (S.lista !== 'alertas' || !S.sel.size) { el.style.display = 'none'; return; }
  el.style.display = '';
  el.innerHTML = '<span>' + escapeHtml_(String(S.sel.size)) + ' seleccionada(s)</span>' +
    '<button data-gpa-sel="atender">✅ Atender seleccionadas</button><button data-gpa-sel="limpiar">Quitar selección</button>';
}

function gpaClicLista_(ev) {
  const S = gpaEstado_(), D = S.datos || {};
  const b = ev.target.closest('button');
  if (b && b.dataset.gpaAtender) { gpaAbrirAtender_([Number(b.dataset.gpaAtender)]); return; }
  if (b && b.dataset.gpaVer) { gpaVerAlerta_(Number(b.dataset.gpaVer)); return; }
  if (b && b.dataset.gpaRuta) { gpaVerRutaUnidad_(b.dataset.gpaRuta); return; }
  if (ev.target.closest('input')) return;
  const al = ev.target.closest('[data-gpa-al]');
  if (al) { gpaVerAlerta_(Number(al.dataset.gpaAl)); return; }
  const un = ev.target.closest('[data-gpa-un]');
  if (un) {
    const u = (D.unidades || []).find(x => x.esn === un.dataset.gpaUn);
    if (u && S.mapa && u.lat != null) S.mapa.setView([u.lat, u.lng], Math.max(S.mapa.getZoom(), 14));
  }
}

// ── Mapa ──────────────────────────────────────────────────────────────────
function gpaCrearMapa_() {
  const S = gpaEstado_();
  if (S.mapa || typeof L === 'undefined') return;
  const map = L.map('gpa-mapa', { attributionControl: false });
  const bases = {};
  MON_BASES.forEach(([k, n]) => { bases[n] = monBase_(k); });
  bases[MON_BASES.find(x => x[0] === 'blanco')[1]].addTo(map);
  S.capaUnid = L.layerGroup().addTo(map);
  S.capaRastro = L.layerGroup().addTo(map);
  L.control.layers(bases, { '🛰️ GPS': S.capaUnid, '〰️ Recorrido': S.capaRastro }, { position: 'topright', collapsed: true }).addTo(map);
  map.setView([-37.8, -72.7], 8);
  S.mapa = map;
  S.encuadrado = false;
}

function gpaIcono_(u, E) {
  const mov = E.k === 'mov' || E.k === 'exceso';
  const giro = mov && u.cog != null ? Number(u.cog) || 0 : null;
  const flecha = giro != null ? '<i class="gpa-flecha" style="transform:rotate(' + giro + 'deg)"></i>' : '';   // xss-ok: giro es un número (Number)
  const etq = '<span class="gpa-mk-etq">' + escapeHtml_(gpaNombreUnidad_(u)) + (mov ? ' · ' + escapeHtml_(gpaKmh_(u.vel_kmh)) : '') + '</span>';
  return L.divIcon({
    className: 'gpa-mk ' + E.k,
    html: '<span class="gpa-mk-pt" style="background:' + colorSeguro_(E.color) + '">' + flecha + '</span>' + etq,   // xss-ok: flecha y etq se arman con escapeHtml_ / números
    iconSize: [18, 18], iconAnchor: [9, 9],
  });
}

function gpaPintarMapa_() {
  const S = gpaEstado_();
  if (!S.mapa) return;
  S.capaUnid.clearLayers();
  const us = gpaUnidadesFiltradas_().filter(u => u.lat != null && u.lng != null);
  const pts = [];
  us.forEach(u => {
    const E = gpaEstadoUnidad_(u);
    const m = L.marker([u.lat, u.lng], { icon: gpaIcono_(u, E), zIndexOffset: E.k === 'exceso' ? 1000 : 0 });
    m.bindPopup(() => gpaPopupUnidad_(u, E));   // xss-ok: gpaPopupUnidad_ escapa cada dato
    m.on('popupopen', ev => {
      const btn = ev.popup.getElement() && ev.popup.getElement().querySelector('[data-gpa-ruta]');
      if (btn) btn.addEventListener('click', () => gpaVerRutaUnidad_(btn.dataset.gpaRuta));
    });
    m.addTo(S.capaUnid);
    pts.push([u.lat, u.lng]);
  });
  if (!S.encuadrado && pts.length) {
    S.mapa.invalidateSize();   // el panel recién se mostró: sin esto encuadra con el tamaño anterior
    S.mapa.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 13 });
    S.encuadrado = true;
  }
}

function gpaPopupUnidad_(u, E) {
  const D = gpaEstado_().datos || {};
  const al = (D.alertas || []).filter(a => a.esn === u.esn).slice(0, 3);
  const fila = (k, v) => v ? '<tr><td>' + k + '</td><td>' + escapeHtml_(v) + '</td></tr>' : '';
  return '<div class="gpa-pop"><b>' + escapeHtml_(gpaNombreUnidad_(u)) + '</b> <span style="color:' + colorSeguro_(E.color) + '">● ' + escapeHtml_(E.txt) + '</span>' +
    '<table>' + fila('Velocidad', gpaKmh_(u.vel_kmh)) + fila('Posición', gpaHora_(u.t) + ' (' + gpaHace_(u.t) + ')') +   // xss-ok: fila() escapa el valor
    fila('GPS', [u.equipo_id, u.esn].filter(Boolean).join(' · ')) + fila('Tipo', u.tipo_recurso) + fila('Empresa', u.empresa) + fila('Área', u.area) +
    fila('Patente (Nexe)', u.patente_nexe) + '</table>' +
    (al.length ? '<div class="gpa-pop-al">' + al.map(a => (GPA_TIPOS[a.tipo] || {}).ico + ' ' + escapeHtml_(gpaHora_(a.inicio)) +   // xss-ok: ico constante (GPA_TIPOS) y el resto escapado
      (a.tipo === 'velocidad' ? ' · ' + escapeHtml_(gpaKmh_(a.vel_max_kmh)) : '') + (a.en_curso ? ' · en curso' : '')).join('<br>') + '</div>' : '') +
    '<button class="gpa-btn" data-gpa-ruta="' + escapeHtml_(u.esn) + '">〰️ Recorrido 2 h</button></div>';
}

/** Recorrido coloreado: tramos sobre el límite en rojo. */
function gpaDibujarRastro_(puntos, umbral) {
  const S = gpaEstado_();
  S.capaRastro.clearLayers();
  if (!puntos || puntos.length < 1) return null;
  const lim = Number(umbral) || Number(((S.datos || {}).config || {}).umbral_kmh) || 80;
  for (let i = 1; i < puntos.length; i++) {
    const a = puntos[i - 1], b = puntos[i];
    const rojo = Number(b.vel_kmh) >= lim || Number(a.vel_kmh) >= lim;
    L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: rojo ? '#DC2626' : '#2563EB', weight: rojo ? 5 : 3, opacity: 0.85 })
      .bindTooltip(gpaHora_(b.t) + ' · ' + gpaKmh_(b.vel_kmh), { sticky: true }).addTo(S.capaRastro);   // xss-ok: hora y km/h formateados (fecha y número)
  }
  const ini = puntos[0], fin = puntos[puntos.length - 1];
  L.circleMarker([ini.lat, ini.lng], { radius: 5, color: '#fff', weight: 2, fillColor: '#0F172A', fillOpacity: 1 })
    .bindTooltip('Inicio ' + gpaHora_(ini.t)).addTo(S.capaRastro);   // xss-ok: hora formateada
  L.circleMarker([fin.lat, fin.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#F59E0B', fillOpacity: 1 })
    .bindTooltip('Fin ' + gpaHora_(fin.t)).addTo(S.capaRastro);   // xss-ok: hora formateada
  return L.latLngBounds(puntos.map(p => [p.lat, p.lng]));
}

async function gpaVerAlerta_(id) {
  const S = gpaEstado_(), a = ((S.datos || {}).alertas || []).find(x => x.id === id);
  if (!a || !S.mapa) return;
  document.querySelectorAll('.gpa-al.sel').forEach(x => x.classList.remove('sel'));
  const fila = document.querySelector('.gpa-al[data-gpa-al="' + id + '"]'); if (fila) fila.classList.add('sel');
  if (a.lat != null) S.mapa.setView([a.lat, a.lng], Math.max(S.mapa.getZoom(), 14));
  S.capaRastro.clearLayers();
  if (a.lat != null) {
    L.circleMarker([a.lat, a.lng], { radius: 10, color: '#DC2626', weight: 3, fillOpacity: 0.15 })
      .bindTooltip((a.tipo === 'velocidad' ? '🚀 ' + gpaKmh_(a.vel_max_kmh) : '📵 Última señal ' + gpaHora_(a.inicio)), { permanent: true, direction: 'top' })   // xss-ok: hora y km/h formateados
      .addTo(S.capaRastro);
  }
  if (a.tipo !== 'velocidad') return;
  try {
    const { data, error } = await supabaseClient.rpc('gps_alerta_rastro', { p_id: id });
    if (error) throw error;
    const b = gpaDibujarRastro_(data || [], a.umbral);
    L.circleMarker([a.lat, a.lng], { radius: 10, color: '#DC2626', weight: 3, fillOpacity: 0.15 })
      .bindTooltip('🚀 ' + gpaKmh_(a.vel_max_kmh), { permanent: true, direction: 'top' }).addTo(S.capaRastro);   // xss-ok: km/h formateado (número)
    if (b && b.isValid()) S.mapa.fitBounds(b, { padding: [40, 40], maxZoom: 16 });
  } catch (e) { console.error('Recorrido de la alerta', e); mostrarToast_('No se pudo leer el recorrido: ' + (e.message || e)); }
}

async function gpaVerRutaUnidad_(esn) {
  const S = gpaEstado_();
  if (!S.mapa) return;
  try {
    const { data, error } = await supabaseClient.rpc('gps_rastro_unidad', { p_esn: esn, p_horas: 2 });
    if (error) throw error;
    if (!data || !data.length) { mostrarToast_('Sin posiciones en las últimas 2 horas.'); return; }
    const b = gpaDibujarRastro_(data);
    if (b && b.isValid()) S.mapa.fitBounds(b, { padding: [40, 40], maxZoom: 16 });
  } catch (e) { console.error('Recorrido del GPS', e); mostrarToast_('No se pudo leer el recorrido: ' + (e.message || e)); }
}

// ── Atender ───────────────────────────────────────────────────────────────
function gpaModal_(html) {
  const m = document.getElementById('gpa-modal'); if (!m) return null;
  m.innerHTML = '<div class="gpa-modal-caja">' + html + '</div>';
  m.style.display = 'flex';
  m.onclick = ev => { if (ev.target === m || ev.target.closest('[data-gpa-cerrar]')) m.style.display = 'none'; };
  return m;
}

function gpaAbrirAtender_(ids) {
  ids = (ids || []).filter(Boolean);
  if (!ids.length) return;
  const m = gpaModal_(
    '<h3>✅ Atender ' + escapeHtml_(ids.length === 1 ? 'alerta' : ids.length + ' alertas') + '</h3>' +
    '<p class="gpa-nota">Queda registrado quién la atendió y cuándo. El comentario es opcional (por ejemplo: «se llamó al conductor»).</p>' +
    '<textarea id="gpa-com" maxlength="500" rows="3" placeholder="Comentario (opcional)"></textarea>' +
    '<div class="gpa-modal-b"><button data-gpa-cerrar class="gpa-btn">Cancelar</button><button id="gpa-ok" class="gpa-btn pri">✅ Marcar como atendida</button></div>');
  if (!m) return;
  const ta = document.getElementById('gpa-com'); if (ta) ta.focus();
  document.getElementById('gpa-ok').addEventListener('click', async ev => {
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const { data, error } = await supabaseClient.rpc('gps_alerta_atender', { p_ids: ids, p_comentario: (ta && ta.value) || null });
      if (error) throw error;
      m.style.display = 'none';
      const S = gpaEstado_(); ids.forEach(i => S.sel.delete(i));
      mostrarToast_('✅ ' + (data || 0) + ' alerta(s) atendida(s)');
      cargarAlertasGps_(true);
    } catch (e) {
      btn.disabled = false;
      mostrarToast_('No se pudo guardar: ' + (e.message || e));
    }
  });
}

// ── ⚙️ Límites (solo Administrador; la base lo vuelve a revisar) ─────────
function gpaAbrirConfig_() {
  const c = ((gpaEstado_().datos || {}).config) || {};
  const m = gpaModal_(
    '<h3>⚙️ Límites de las alertas GPS</h3>' +
    '<label class="gpa-ck"><input type="checkbox" id="gpa-c-vel"' + (c.velocidad_activa !== false ? ' checked' : '') + '> 🚀 Alertar exceso de velocidad</label>' +
    '<label class="gpa-campo">Límite de velocidad (km/h) <input type="number" id="gpa-c-umbral" min="10" max="200" step="1" value="' + escapeHtml_(String(c.umbral_kmh || 80)) + '"></label>' +
    '<label class="gpa-campo">Unir posiciones del mismo exceso si están a menos de (min) <input type="number" id="gpa-c-epi" min="1" max="60" value="' + escapeHtml_(String(c.episodio_min || 5)) + '"></label>' +
    '<label class="gpa-campo">Ignorar velocidades mayores a (km/h, saltos del GPS) <input type="number" id="gpa-c-valida" min="60" max="400" value="' + escapeHtml_(String(c.vel_max_valida || 200)) + '"></label>' +
    '<label class="gpa-ck"><input type="checkbox" id="gpa-c-ss"' + (c.sin_senal_activa !== false ? ' checked' : '') + '> 📵 Alertar GPS sin señal</label>' +
    '<label class="gpa-campo">Sin señal después de (min) <input type="number" id="gpa-c-ssmin" min="5" max="1440" value="' + escapeHtml_(String(c.sin_senal_min || 30)) + '"></label>' +
    '<p class="gpa-nota">Rige para todos los recursos desde el próximo minuto. «Sin señal» solo cuenta GPS operativos y asignados a un recurso en 📦 Insumos › 🛰️ GPS, y solo si iban en ruta al cortarse (estacionado = sin alerta).</p>' +
    '<div class="gpa-modal-b"><button data-gpa-cerrar class="gpa-btn">Cancelar</button><button id="gpa-c-ok" class="gpa-btn pri">💾 Guardar</button></div>');
  if (!m) return;
  document.getElementById('gpa-c-ok').addEventListener('click', async ev => {
    const btn = ev.currentTarget, v = id => document.getElementById(id);
    const p = {
      velocidad_activa: v('gpa-c-vel').checked, umbral_kmh: v('gpa-c-umbral').value, episodio_min: v('gpa-c-epi').value,
      vel_max_valida: v('gpa-c-valida').value, sin_senal_activa: v('gpa-c-ss').checked, sin_senal_min: v('gpa-c-ssmin').value,
    };
    btn.disabled = true;
    try {
      const { error } = await supabaseClient.rpc('gps_alerta_config_guardar', { p });
      if (error) throw error;
      m.style.display = 'none';
      mostrarToast_('💾 Límites guardados');
      cargarAlertasGps_(true);
    } catch (e) {
      btn.disabled = false;
      mostrarToast_('No se pudo guardar: ' + (e.message || e));
    }
  });
}

// ── Excel ─────────────────────────────────────────────────────────────────
async function gpaExcel_() {
  const S = gpaEstado_();
  let XLSX;
  try { XLSX = await tbCargarSheetJs_(); } catch (e) { mostrarToast_('No se pudo cargar la librería de Excel.'); return; }
  const f = t => t ? new Date(t).toLocaleString('es-CL') : '';
  const al = gpaAlertasFiltradas_().map(a => ({
    'Tipo': (GPA_TIPOS[a.tipo] || {}).nombre || a.tipo, 'Clave radial': a.recurso_clave || '', 'GPS': a.equipo_id || '', 'ESN Nexe': a.esn,
    'Empresa': a.empresa_nombre || '', 'Área': a.area_nombre || '', 'Inicio': f(a.inicio), 'Fin': a.en_curso ? 'En curso' : f(a.fin),
    'Duración': gpaDuracion_(a), 'Velocidad máxima (km/h)': a.vel_max_kmh != null ? Math.round(a.vel_max_kmh) : '',
    'Límite': a.umbral != null ? Number(a.umbral) : '', 'Posiciones': a.n_posiciones || '', 'Latitud': a.lat, 'Longitud': a.lng,
    'Estado': a.estado === 'atendida' ? 'Atendida' : 'Por atender', 'Atendida por': a.atendida_por_nombre || '', 'Atendida el': f(a.atendida_en),
    'Comentario': a.comentario || '',
  }));
  const us = gpaUnidadesFiltradas_().map(u => ({
    'Clave radial': u.clave || '', 'GPS': u.equipo_id || '', 'ESN Nexe': u.esn, 'Alias Nexe': u.alias || '', 'Patente (Nexe)': u.patente_nexe || '',
    'Empresa': u.empresa || '', 'Área': u.area || '', 'Estado': gpaEstadoUnidad_(u).txt, 'Velocidad (km/h)': u.vel_kmh != null ? Math.round(u.vel_kmh) : '',
    'Última posición': f(u.t), 'Latitud': u.lat, 'Longitud': u.lng,
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(al.length ? al : [{ 'Sin alertas': '' }]), 'Alertas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(us.length ? us : [{ 'Sin GPS': '' }]), 'GPS');
  XLSX.writeFile(wb, 'alertas_gps_' + new Date().toISOString().slice(0, 10) + '.xlsx');
}
