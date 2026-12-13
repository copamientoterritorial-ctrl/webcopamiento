/* ==================== 📦 INSUMOS · ENTREGAS A LAS EESS (07-12-2026, SQL 216) — SOLO ADMINISTRADOR ====================
 * Tablero web del módulo de insumos que se registra en la App Prevención (menú 📦 Insumos, v1.10.0):
 *   📦 Stock ............ disponible / prestado / entregado por insumo y talla (v_ins_stock) + KPI.
 *   🏢 Por empresa ...... lo entregado (neto de devoluciones) y lo prestado a cada EESS, por insumo.
 *   ⏳ Préstamos abiertos  préstamos con unidades por devolver (vencidos en rojo según la fecha comprometida).
 *   🗂️ Historial ........ todos los movimientos con filtros; ficha con fotos y firma (bucket privado ins-fotos, URL firmada 1 h) y ⛔ Anular.
 *   ⚙️ Stock y catálogo .. ingreso / ajuste de stock desde la web y catálogo de insumos (tallas, emoji, activo).
 *   🛰️ GPS ............. (10-12-2026, SQL 222) gestión APARTE de los GPS Teltonika / Spot como el Excel TELTONIKAS_SPOTS.xlsx: una ficha por
 *                        equipo (gps_equipo), asignación vigente a una EESS (+ recurso opcional), devolución, cambio de estado e historial
 *                        (gps_movimiento). RPC gps_registrar / gps_guardar_equipo. Ya no son un insumo con serie (GPS_SPOT / GPS_TELTONIKA inactivos).
 * Escritura SOLO por RPC: ins_registrar (atómica, no deja stock negativo), ins_anular, ins_guardar_insumo. Excel con 5 hojas + 3 de GPS.
 * Menú: Planificador CMPC ▾ › 📦 Insumos (tab-insumos en MENU_MODULOS). Vista 'insumos' en mostrarVista_ (js/13). */

const INSW_BUCKET = 'ins-fotos';
const INSW_TIPOS = {
  ingreso:    { t: '➕ Ingreso', c: '#16A34A' },
  ajuste:     { t: '⚖️ Ajuste', c: '#64748B' },
  entrega:    { t: '📤 Entrega', c: '#2563EB' },
  prestamo:   { t: '🔁 Préstamo', c: '#D97706' },
  devolucion: { t: '↩️ Devolución', c: '#7C3AED' },
};
const INSW_VISTAS = [['stock', '📦 Stock'], ['gps', '🛰️ GPS'], ['empresas', '🏢 Por empresa'], ['prestamos', '⏳ Préstamos abiertos'], ['historial', '🗂️ Historial'], ['admin', '⚙️ Ingreso de stock y catálogo']];

const inswAjusteNuevo_ = () => ({ tipo: 'ingreso', cant: {}, motivo: '', doc_tipo: 'guia', doc_numero: '', doc_proveedor: '', doc_fecha: '', archivo: null });
function puedeInsumos_() { return !!(state.perfil && state.perfil.perfil === 'Administrador') && !state.simulacion; }

function inswEstado_() {
  if (!state.insw) state.insw = { vista: 'stock', datos: null, cargando: null, en: 0, f: { tipo: '', empresa: '', desde: '', hasta: '', q: '', anulados: false }, urls: {}, ajuste: inswAjusteNuevo_() };
  return state.insw;
}
const inswEsc_ = s => escapeHtml_(s == null ? '' : String(s));
const inswFecha_ = ts => {
  if (!ts) return '—'; const d = new Date(ts); if (isNaN(d)) return '—';
  return String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
const inswDia_ = iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : '';
const inswHoy_ = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const inswTallas_ = i => i.usa_talla && (i.tallas || []).length ? i.tallas : [''];
function inswUuid_() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
}
// «🧾 Guía N° 123 · Proveedor» (documento de respaldo del ingreso)
const inswDocTxt_ = m => m && m.doc_tipo ? '🧾 ' + (m.doc_tipo === 'factura' ? 'Factura' : 'Guía') + ' N° ' + (m.doc_numero || '—') + (m.doc_proveedor ? ' · ' + m.doc_proveedor : '') : '';
function inswItemsTxt_(items) {
  return (items || []).map(x => (x.emoji || '') + ' ' + x.nombre + (x.talla ? ' ' + x.talla : '') + ' ×' + x.cantidad + (x.serie ? ' (' + x.serie + ')' : '')).join(' · ');
}

function abrirInsumos_() {
  const W = inswEstado_();
  if (!W.enlazado) {
    W.enlazado = true;
    const pon = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    pon('insw-recargar', 'click', () => cargarInsumos_(true));
    pon('insw-excel', 'click', () => descargarExcelInsumos_());
    const c = document.getElementById('insw-cuerpo');
    if (c) {
      c.addEventListener('click', e => {
        const v = e.target.closest('[data-inswv]'); if (v) { W.vista = v.dataset.inswv; return renderInsumos_(); }
        if (gpswClick_(e)) return;   // 🛰️ GPS (SQL 222)
        const m = e.target.closest('[data-inswmov]'); if (m) return inswAbrirFicha_(m.dataset.inswmov);
        const emp = e.target.closest('[data-inswemp]'); if (emp) { W.vista = 'historial'; W.f.empresa = emp.dataset.inswemp; W.f.tipo = ''; return renderInsumos_(); }
        if (e.target.closest('#insw-guardar-stock')) return inswGuardarStock_();
        if (e.target.closest('#insw-limpiar-stock')) { W.ajuste.cant = {}; return inswPintarAdmin_(); }
        const ed = e.target.closest('[data-inswcat]'); if (ed) return inswEditarInsumo_(ed.dataset.inswcat);
        if (e.target.closest('#insw-cat-nuevo')) return inswEditarInsumo_('');
      });
      c.addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.gpswf) { gpswEstado_().f[t.dataset.gpswf] = t.value; return gpswPintar_(true); }
        if (t.dataset.gpswsel) { const G = gpswEstado_(); if (Object.keys(G.ed).length && !confirm('Hay cambios sin guardar. ¿Descartarlos?')) { t.value = G.emp; return; } G.ed = {}; G.emp = t.value; return gpswPintarEmpresa_(); }
        if (t.dataset.gpswsolo) { gpswEstado_().soloSin = t.checked; return gpswPintarEmpresa_(); }
        if (t.dataset.gpswed) return gpswEditar_(t);   // 🏢 GPS por empresa: recurso / patente / contacto de cada GPS
        if (t.dataset.inswf) { W.f[t.dataset.inswf] = t.type === 'checkbox' ? t.checked : t.value; return inswPintarHistorial_(); }
        if (t.dataset.inswcant) { const v = parseInt(t.value, 10); if (v) W.ajuste.cant[t.dataset.inswcant] = v; else delete W.ajuste.cant[t.dataset.inswcant]; return inswPintarAdmin_(); }
        if (t.id === 'insw-aj-tipo') { W.ajuste.tipo = t.value; return inswPintarAdmin_(); }
        if (t.id === 'insw-aj-motivo') { W.ajuste.motivo = t.value; return; }
        const doc = { 'insw-doc-tipo': 'doc_tipo', 'insw-doc-num': 'doc_numero', 'insw-doc-prov': 'doc_proveedor', 'insw-doc-fecha': 'doc_fecha' }[t.id];
        if (doc) { W.ajuste[doc] = t.value; if (doc === 'doc_tipo') inswPintarAdmin_(); return; }
        if (t.id === 'insw-doc-arch') { W.ajuste.archivo = t.files && t.files[0] || null; return; }
      });
      c.addEventListener('input', e => {
        if (e.target.dataset.gpswq) { const G = gpswEstado_(); G.f.q = e.target.value; clearTimeout(G.tq); G.tq = setTimeout(() => gpswPintar_(true), 250); return; }
        if (e.target.dataset.inswf !== 'q') return;
        W.f.q = e.target.value; clearTimeout(W.tq); W.tq = setTimeout(() => inswPintarHistorial_(true), 250);
      });
    }
  }
  if (W.datos && Date.now() - W.en < 2 * 60000) { renderInsumos_(); return; }
  cargarInsumos_();
}

async function cargarInsumos_(forzar) {
  const W = inswEstado_();
  if (W.cargando) return W.cargando;
  const est = document.getElementById('insw-estado'), c = document.getElementById('insw-cuerpo');
  if (est) est.textContent = 'Cargando…';
  if (c && !W.datos) c.innerHTML = '<div class="tb-vacio">Leyendo stock, entregas y préstamos…</div>';
  W.cargando = (async () => {
    const gpsP = cargarGpsWeb_();   // 🛰️ GPS en paralelo (si falta el SQL 222, Insumos sigue funcionando)
    try {
      const movs = [];
      for (let d = 0; ; d += 1000) {
        const { data, error } = await supabaseClient.from('v_ins_movimientos').select('*').order('fecha', { ascending: false }).range(d, d + 999);
        if (error) throw error;
        movs.push(...(data || [])); if (!data || data.length < 1000) break;
      }
      const [cat, stock, emp, ser] = await Promise.all([
        supabaseClient.from('ins_insumo').select('*').order('orden'),
        supabaseClient.from('v_ins_stock').select('*').order('orden'),
        supabaseClient.from('empresas').select('id, nombre, activo').order('nombre'),
        supabaseClient.from('ins_serie').select('*').order('insumo_id'),
      ]);
      for (const r of [cat, stock, emp, ser]) if (r.error) throw r.error;
      W.datos = { cat: cat.data || [], stock: stock.data || [], empresas: emp.data || [], series: ser.data || [], movs };
      W.en = Date.now(); W.error = '';
    } catch (e) {
      W.error = /ins_insumo|v_ins_|schema cache|does not exist|PGRST20/i.test((e && (e.message || e.code)) || '') ? 'Falta ejecutar 216_insumos_entregas.sql en Supabase.' : (e.message || String(e));
      if (!W.datos) W.datos = { cat: [], stock: [], empresas: [], series: [], movs: [] };
    } finally { await gpsP; W.cargando = null; }
    renderInsumos_();
  })();
  return W.cargando;
}

function renderInsumos_() {
  const W = inswEstado_(), c = document.getElementById('insw-cuerpo'); if (!c || !W.datos) return;
  const est = document.getElementById('insw-estado');
  if (est) est.textContent = W.error ? '⚠️ Error' : 'Datos de las ' + inswFecha_(W.en).slice(11);
  c.innerHTML = '<div class="insw-tabs">' + INSW_VISTAS.map(([k, t]) => '<button data-inswv="' + k + '" class="' + (W.vista === k ? 'on' : '') + '">' + t +
      (k === 'prestamos' ? ' <span class="insw-bd">' + inswPrestamos_().length + '</span>' : '') +
      (k === 'gps' && gpswPorDevolver_() ? ' <span class="insw-bd">' + Number(gpswPorDevolver_()) + '</span>' : '') + '</button>').join('') + '</div>' +
    (W.error && W.vista !== 'gps' ? '<div class="insw-aviso">' + inswEsc_(W.error) + '</div>' : '') + '<div id="insw-vista"></div>';
  if (W.vista === 'gps') return gpswPintar_();
  if (W.vista === 'empresas') return inswPintarEmpresas_();
  if (W.vista === 'prestamos') return inswPintarPrestamos_();
  if (W.vista === 'historial') return inswPintarHistorial_();
  if (W.vista === 'admin') return inswPintarAdmin_();
  inswPintarStock_();
}
const inswVista_ = html => { const v = document.getElementById('insw-vista'); if (v) v.innerHTML = html; };
const inswActivos_ = () => (inswEstado_().datos.movs || []).filter(m => !m.anulado);
const inswPrestamos_ = () => { const W = inswEstado_(); return W.datos ? (W.datos.movs || []).filter(m => m.tipo === 'prestamo' && !m.anulado && Number(m.pendiente_devolver) > 0) : []; };
const inswVencido_ = m => !!m.fecha_compromiso && String(m.fecha_compromiso).slice(0, 10) < inswHoy_();

// ── 📦 Stock
function inswPintarStock_() {
  const D = inswEstado_().datos, st = D.stock || [];
  const sum = k => st.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const pres = inswPrestamos_(), venc = pres.filter(inswVencido_).length;
  const kpi = (n, t, c) => '<div class="mon-kpi" style="--c:' + c + '"><b>' + n + '</b><span>' + t + '</span></div>';
  let h = '<div class="mon-kpis">' + kpi(sum('disponible'), 'Unidades disponibles en bodega', '#16A34A') + kpi(sum('entregado'), 'Entregadas a EESS (netas)', '#2563EB') +
    kpi(sum('prestado'), 'Prestadas sin devolver', '#D97706') + kpi(pres.length, 'Préstamos abiertos', '#7C3AED') + kpi(venc, 'Préstamos vencidos', venc ? '#DC2626' : '#94A3B8') + '</div>';
  const porIns = new Map(); st.forEach(r => { if (!porIns.has(r.insumo_id)) porIns.set(r.insumo_id, []); porIns.get(r.insumo_id).push(r); });
  h += '<div class="insw-grid">' + (D.cat || []).filter(i => i.activo || (porIns.get(i.id) || []).some(r => r.disponible || r.prestado || r.entregado)).map(i => {
    const filas = (porIns.get(i.id) || []).sort((a, b) => inswTallas_(i).indexOf(a.talla) - inswTallas_(i).indexOf(b.talla));
    const tot = k => filas.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    const serDisp = (D.series || []).filter(s => s.insumo_id === i.id && s.estado === 'disponible').length;
    return '<div class="insw-card"><div class="insw-card-h"><b>' + inswEsc_((i.emoji || '📦') + ' ' + i.nombre) + '</b>' + (i.activo ? '' : ' <span class="insw-chip">inactivo</span>') +
      '<span class="insw-tot' + (tot('disponible') ? '' : ' cero') + '">' + tot('disponible') + ' disp.</span></div>' +
      '<table class="insw-tabla"><thead><tr><th>' + (i.usa_talla ? 'Talla' : '') + '</th><th>Disponible</th><th>Prestado</th><th>Entregado</th></tr></thead><tbody>' +
      filas.map(r => '<tr><td><b>' + inswEsc_(r.talla || 'Unidades') + '</b></td><td class="' + (r.disponible ? 'ok' : 'cero') + '">' + r.disponible + '</td><td>' + (r.prestado || '') + '</td><td>' + (r.entregado || '') + '</td></tr>').join('') +
      (filas.length > 1 ? '<tr class="tot"><td>Total</td><td>' + tot('disponible') + '</td><td>' + tot('prestado') + '</td><td>' + tot('entregado') + '</td></tr>' : '') + '</tbody></table>' +
      (i.usa_serie ? '<div class="insw-nota">🔢 ' + serDisp + ' con serie disponible · ' + (D.series || []).filter(s => s.insumo_id === i.id && s.estado !== 'disponible' && s.estado !== 'baja').length + ' con serie en EESS</div>' : '') + '</div>';
  }).join('') + '</div>';
  inswVista_(h || '<div class="tb-vacio">Sin insumos.</div>');
}

// ── 🏢 Por empresa (entregado neto + prestado abierto)
function inswResumenEmpresas_() {
  const D = inswEstado_().datos, out = new Map();
  inswActivos_().filter(m => m.tipo === 'entrega' || m.tipo === 'prestamo').forEach(m => {
    const k = m.empresa_nombre || '(sin empresa)';
    if (!out.has(k)) out.set(k, { empresa: k, entregas: 0, prestamos: 0, abiertos: 0, ult: null, ins: {} });
    const e = out.get(k);
    if (m.tipo === 'entrega') e.entregas++; else { e.prestamos++; if (Number(m.pendiente_devolver) > 0) e.abiertos++; }
    if (!e.ult || m.fecha > e.ult) e.ult = m.fecha;
    (m.items || []).forEach(x => {
      const n = (Number(x.cantidad) || 0) - (Number(x.devuelto) || 0); if (!n) return;
      const r = e.ins[x.insumo_id] = e.ins[x.insumo_id] || { ent: 0, pre: 0 };
      if (m.tipo === 'entrega') r.ent += n; else r.pre += n;
    });
  });
  return { lista: [...out.values()].sort((a, b) => a.empresa.localeCompare(b.empresa, 'es')), cat: D.cat || [] };
}
function inswPintarEmpresas_() {
  const { lista, cat } = inswResumenEmpresas_();
  const cols = cat.filter(i => lista.some(e => e.ins[i.id]));
  if (!lista.length) return inswVista_('<div class="tb-vacio">Aún no hay entregas ni préstamos a empresas.</div>');
  inswVista_('<div class="insw-nota" style="margin-bottom:8px;">Unidades en poder de cada EESS (entregadas − devueltas; entre paréntesis, prestadas sin devolver). Toca una empresa para ver su historial.</div>' +
    '<div class="insw-scroll"><table class="insw-tabla insw-ancha"><thead><tr><th>Empresa</th><th>Entregas</th><th>Préstamos abiertos</th>' +
    cols.map(i => '<th title="' + inswEsc_(i.nombre) + '">' + inswEsc_((i.emoji || '') + ' ' + i.nombre) + '</th>').join('') + '<th>Último movimiento</th></tr></thead><tbody>' +
    lista.map(e => '<tr class="clic" data-inswemp="' + inswEsc_(e.empresa) + '"><td><b>' + inswEsc_(e.empresa) + '</b></td><td>' + e.entregas + '</td><td>' + (e.abiertos ? '<b style="color:#D97706">' + e.abiertos + '</b>' : '') + '</td>' +
      cols.map(i => { const r = e.ins[i.id]; return '<td>' + (r ? (r.ent || '') + (r.pre ? ' <span style="color:#D97706">(' + r.pre + ')</span>' : '') : '') + '</td>'; }).join('') +
      '<td>' + inswFecha_(e.ult) + '</td></tr>').join('') + '</tbody></table></div>');
}

// ── ⏳ Préstamos abiertos
function inswPintarPrestamos_() {
  const l = inswPrestamos_().sort((a, b) => (inswVencido_(b) - inswVencido_(a)) || String(a.fecha_compromiso || '9').localeCompare(String(b.fecha_compromiso || '9')));
  if (!l.length) return inswVista_('<div class="tb-vacio">No hay préstamos abiertos. ✅</div>');
  inswVista_('<div class="insw-scroll"><table class="insw-tabla insw-ancha"><thead><tr><th>Fecha</th><th>Empresa</th><th>Recurso que recibe</th><th>Por devolver</th><th>Retiró</th><th>Devolver a más tardar</th><th></th></tr></thead><tbody>' +
    l.map(m => '<tr class="clic' + (inswVencido_(m) ? ' venc' : '') + '" data-inswmov="' + inswEsc_(m.id) + '"><td>' + inswFecha_(m.fecha) + '</td><td>' + inswEsc_(m.empresa_nombre) + '</td><td>' + inswEsc_(m.recurso_txt || '') + '</td>' +
      '<td>' + inswEsc_(inswItemsTxt_((m.items || []).map(x => Object.assign({}, x, { cantidad: x.cantidad - (x.devuelto || 0) })).filter(x => x.cantidad > 0))) + '</td>' +
      '<td>' + inswEsc_(m.retira_nombre || '') + '<div class="insw-nota">' + inswEsc_(m.retira_rut || '') + '</div></td><td>' + (m.fecha_compromiso ? (inswVencido_(m) ? '⚠️ ' : '') + inswDia_(m.fecha_compromiso) : '—') + '</td><td>🔍</td></tr>').join('') +
    '</tbody></table></div><div class="insw-nota">La devolución se registra en la App Prevención (📦 Insumos › ↩️ Devolución).</div>');
}

// ── 🗂️ Historial
function inswFiltrados_() {
  const W = inswEstado_(), f = W.f, q = String(f.q || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return (W.datos.movs || []).filter(m => (f.anulados || !m.anulado) && (!f.tipo || m.tipo === f.tipo) && (!f.empresa || (m.empresa_nombre || '') === f.empresa) &&
    (!f.desde || String(m.fecha).slice(0, 10) >= f.desde) && (!f.hasta || String(m.fecha).slice(0, 10) <= f.hasta) &&
    (!q || [m.empresa_nombre, m.recurso_txt, m.retira_nombre, m.retira_rut, m.observacion, m.doc_numero, m.doc_proveedor, inswItemsTxt_(m.items)].join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)));
}
function inswPintarHistorial_(soloTabla) {
  const W = inswEstado_(), f = W.f, l = inswFiltrados_();
  const tabla = '<div class="insw-nota" style="margin:6px 0;">' + l.length + ' movimiento(s)</div><div class="insw-scroll"><table class="insw-tabla insw-ancha"><thead><tr><th>Fecha</th><th>Tipo</th><th>Empresa / recurso</th><th>Insumos</th><th>Unid.</th><th>Retira / devuelve</th><th>📷</th><th>✍️</th><th>Registró</th></tr></thead><tbody>' +
    (l.map(m => { const T = INSW_TIPOS[m.tipo] || { t: m.tipo, c: '#64748B' };
      return '<tr class="clic' + (m.anulado ? ' anul' : '') + '" data-inswmov="' + inswEsc_(m.id) + '"><td>' + inswFecha_(m.fecha) + '</td><td><span class="insw-tipo" style="--c:' + T.c + '">' + T.t + '</span>' + (m.anulado ? ' ⛔' : '') + '</td>' +
        '<td>' + inswEsc_(m.empresa_nombre || (m.tipo === 'ingreso' || m.tipo === 'ajuste' ? 'Bodega' : '')) + '<div class="insw-nota">' + inswEsc_(m.recurso_txt || inswDocTxt_(m)) + '</div></td><td>' + inswEsc_(inswItemsTxt_(m.items)) + '</td><td>' + m.total_unidades + '</td>' +
        '<td>' + inswEsc_(m.retira_nombre || '') + '<div class="insw-nota">' + inswEsc_(m.retira_rut || '') + '</div></td><td>' + ((m.fotos || []).length || '') + '</td><td>' + (m.firma_ruta ? '✔' : '') + '</td>' +
        '<td>' + inswEsc_(m.creado_por_nombre || '') + '<div class="insw-nota">' + (m.origen_app === 'web' ? 'web' : 'app') + '</div></td></tr>'; }).join('') ||
      '<tr><td colspan="9" class="insw-nota" style="text-align:center;padding:20px;">Sin movimientos con esos filtros.</td></tr>') + '</tbody></table></div>';
  if (soloTabla && document.getElementById('insw-hist-tabla')) { document.getElementById('insw-hist-tabla').innerHTML = tabla; return; }
  const emps = [...new Set((W.datos.movs || []).map(m => m.empresa_nombre).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  inswVista_('<div class="insw-filtros">' +
    '<select data-inswf="tipo"><option value="">Todos los tipos</option>' + Object.entries(INSW_TIPOS).map(([k, v]) => '<option value="' + k + '"' + (f.tipo === k ? ' selected' : '') + '>' + v.t + '</option>').join('') + '</select>' +
    '<select data-inswf="empresa"><option value="">Todas las empresas</option>' + emps.map(e => '<option' + (f.empresa === e ? ' selected' : '') + '>' + inswEsc_(e) + '</option>').join('') + '</select>' +
    '<label>Desde <input type="date" data-inswf="desde" value="' + inswEsc_(f.desde) + '"></label><label>Hasta <input type="date" data-inswf="hasta" value="' + inswEsc_(f.hasta) + '"></label>' +
    '<input type="search" data-inswf="q" placeholder="Buscar nombre, RUT, recurso…" value="' + inswEsc_(f.q) + '">' +
    '<label><input type="checkbox" data-inswf="anulados"' + (f.anulados ? ' checked' : '') + '> Ver anulados</label></div><div id="insw-hist-tabla">' + tabla + '</div>');
}

// ── Ficha de un movimiento (modal) con fotos y firma
function inswModal_(html) {
  let ov = document.getElementById('insw-modal');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'insw-modal'; ov.className = 'insw-modal';
    ov.innerHTML = '<div class="insw-modal-c"></div>';
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-inswcerrar]')) ov.classList.remove('show'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') ov.classList.remove('show'); });
    document.body.appendChild(ov);
  }
  ov.querySelector('.insw-modal-c').innerHTML = html; ov.classList.add('show');
  return ov;
}
async function inswAbrirFicha_(id) {
  const W = inswEstado_(), m = (W.datos.movs || []).find(x => x.id === id); if (!m) return;
  const T = INSW_TIPOS[m.tipo] || { t: m.tipo, c: '#64748B' };
  const dato = (k, v) => v ? '<div class="insw-dato"><span>' + k + '</span><b>' + v + '</b></div>' : '';
  const ref = m.referencia_id ? (W.datos.movs || []).find(x => x.id === m.referencia_id) : null;
  const devs = (W.datos.movs || []).filter(x => x.referencia_id === m.id && !x.anulado);
  const ov = inswModal_('<div class="insw-modal-h" style="border-left:6px solid ' + T.c + ';"><div><b style="font-size:17px;">' + T.t + '</b><div class="insw-nota">' + inswFecha_(m.fecha) + ' · ' +
      inswEsc_(m.creado_por_nombre || '') + ' (' + (m.origen_app === 'web' ? 'web' : 'app') + ')</div></div><button class="turnos-btn" data-inswcerrar="1">✕</button></div>' +
    (m.anulado ? '<div class="insw-aviso">⛔ Anulado el ' + inswFecha_(m.anulado_en) + ': ' + inswEsc_(m.anulado_motivo || '') + '</div>' : '') +
    dato('Documento', inswEsc_(inswDocTxt_(m))) + dato('Fecha del documento', m.doc_fecha ? inswDia_(m.doc_fecha) : '') +
    dato('Empresa', inswEsc_(m.empresa_nombre || '')) + dato('Recurso', inswEsc_(m.recurso_txt || '')) + dato('Retira / devuelve', inswEsc_(m.retira_nombre || '') + (m.retira_rol === 'supervisor' ? ' (supervisor)' : '')) +
    dato('RUT', inswEsc_(m.retira_rut || '')) + dato('Devolver a más tardar', m.fecha_compromiso ? inswDia_(m.fecha_compromiso) : '') + dato('Observación', inswEsc_(m.observacion || '')) +
    dato('Devuelve', ref ? (INSW_TIPOS[ref.tipo] || {}).t + ' del ' + inswFecha_(ref.fecha) : '') +
    '<table class="insw-tabla" style="margin-top:8px;"><thead><tr><th>Insumo</th><th>Talla</th><th>Cant.</th><th>Serie</th>' + (m.tipo === 'prestamo' || m.tipo === 'entrega' ? '<th>Devuelto</th>' : '') + '</tr></thead><tbody>' +
    (m.items || []).map(x => '<tr><td>' + inswEsc_((x.emoji || '') + ' ' + x.nombre) + '</td><td>' + inswEsc_(x.talla || '') + '</td><td>' + x.cantidad + '</td><td>' + inswEsc_(x.serie || '') + '</td>' +
      (m.tipo === 'prestamo' || m.tipo === 'entrega' ? '<td>' + (x.devuelto || '') + '</td>' : '') + '</tr>').join('') + '</tbody></table>' +
    (devs.length ? '<div class="insw-nota" style="margin-top:6px;">↩️ Devoluciones: ' + devs.map(d => inswFecha_(d.fecha) + ' (' + d.total_unidades + ')').join(' · ') + '</div>' : '') +
    '<div id="insw-media" class="insw-nota" style="margin-top:10px;">' + ((m.fotos || []).length || m.firma_ruta ? 'Cargando fotos y firma…' : 'Sin fotos ni firma.') + '</div>' +
    (m.anulado ? '' : '<div style="text-align:right;margin-top:12px;"><button class="turnos-btn insw-rojo" id="insw-anular">⛔ Anular movimiento</button></div>'));
  const an = ov.querySelector('#insw-anular'); if (an) an.onclick = () => inswAnular_(m);
  const rutas = [...(m.fotos || []), m.firma_ruta].filter(Boolean); if (!rutas.length) return;
  try {
    const faltan = rutas.filter(r => !W.urls[r] || Date.now() - W.urls[r].en > 50 * 60000);
    if (faltan.length) {
      const { data, error } = await supabaseClient.storage.from(INSW_BUCKET).createSignedUrls(faltan, 3600);
      if (error) throw error;
      (data || []).forEach(d => { if (d.signedUrl) W.urls[d.path] = { u: d.signedUrl, en: Date.now() }; });
    }
    const u = r => W.urls[r] ? W.urls[r].u : '';
    const box = document.getElementById('insw-media'); if (!box) return;
    box.innerHTML = ((m.fotos || []).length ? '<b>📷 ' + (m.doc_tipo ? 'Documento / fotos' : 'Fotos') + '</b><div class="insw-gal">' + m.fotos.map(r => !u(r) ? '' : /\.pdf$/i.test(r)
      ? '<a href="' + inswEsc_(u(r)) + '" target="_blank" rel="noopener" class="turnos-btn">📄 Abrir PDF</a>'
      : '<a href="' + inswEsc_(u(r)) + '" target="_blank" rel="noopener"><img src="' + inswEsc_(u(r)) + '" alt="Foto"></a>').join('') + '</div>' : '') +
      (m.firma_ruta && u(m.firma_ruta) ? '<b>✍️ Firma</b><div><img class="insw-firma" src="' + inswEsc_(u(m.firma_ruta)) + '" alt="Firma"></div>' : '');
  } catch (e) { const box = document.getElementById('insw-media'); if (box) box.textContent = 'No se pudieron abrir las fotos: ' + (e.message || e); }
}
async function inswAnular_(m) {
  const motivo = prompt('Anular «' + (INSW_TIPOS[m.tipo] || {}).t + '» del ' + inswFecha_(m.fecha) + '.\nEl stock se revierte. Escribe el motivo:');
  if (motivo == null) return;
  if (!motivo.trim()) { mostrarToast_('Escribe el motivo de la anulación'); return; }
  const { error } = await supabaseClient.rpc('ins_anular', { p_id: m.id, p_motivo: motivo.trim() });
  if (error) { alert('No se pudo anular: ' + error.message); return; }
  mostrarToast_('⛔ Movimiento anulado y stock revertido');
  const ov = document.getElementById('insw-modal'); if (ov) ov.classList.remove('show');
  cargarInsumos_(true);
}

// ── ⚙️ Ingreso / ajuste de stock desde la web + catálogo
function inswPintarAdmin_() {
  const W = inswEstado_(), D = W.datos, A = W.ajuste, esAj = A.tipo === 'ajuste';
  const tot = Object.values(A.cant).reduce((s, v) => s + Math.abs(v), 0);
  const disp = new Map((D.stock || []).map(r => [r.insumo_id + '|' + (r.talla || ''), r.disponible]));
  let h = '<div class="insw-card" style="margin-bottom:12px;"><div class="insw-card-h"><b>➕ Ingreso / ⚖️ ajuste de stock</b></div>' +
    '<div class="insw-filtros"><select id="insw-aj-tipo"><option value="ingreso"' + (esAj ? '' : ' selected') + '>➕ Ingreso (suma a bodega)</option><option value="ajuste"' + (esAj ? ' selected' : '') + '>⚖️ Ajuste (± corrige un conteo)</option></select>' +
    '<input id="insw-aj-motivo" placeholder="' + (esAj ? 'Motivo del ajuste (obligatorio)' : 'Observación (opcional)') + '" value="' + inswEsc_(A.motivo) + '" style="flex:1;min-width:240px;"></div>' +
    (esAj ? '' : '<div class="insw-filtros insw-doc"><b>🧾 Documento:</b>' +
      '<select id="insw-doc-tipo">' + [['guia', 'Guía de despacho'], ['factura', 'Factura'], ['', 'Sin documento']].map(([k, t]) => '<option value="' + k + '"' + (A.doc_tipo === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
      (A.doc_tipo ? '<input id="insw-doc-num" placeholder="N° de ' + (A.doc_tipo === 'factura' ? 'factura' : 'guía') + ' *" value="' + inswEsc_(A.doc_numero) + '" style="width:150px;">' +
        '<input id="insw-doc-prov" placeholder="Proveedor (opcional)" value="' + inswEsc_(A.doc_proveedor) + '" style="width:200px;">' +
        '<label>Fecha <input type="date" id="insw-doc-fecha" max="' + inswHoy_() + '" value="' + inswEsc_(A.doc_fecha || inswHoy_()) + '"></label>' +
        '<label title="Foto o PDF del documento">📎 <input type="file" id="insw-doc-arch" accept="image/*,application/pdf" style="max-width:210px;"></label>' +
        (A.archivo ? '<span class="insw-nota">(' + inswEsc_(A.archivo.name) + ')</span>' : '') : '') + '</div>') +
    '<div class="insw-nota">' + (esAj ? 'Escribe la diferencia: positiva suma, negativa resta (no puede quedar bajo 0).' : 'Escribe cuántas unidades llegan de cada talla.') + ' Los GPS se gestionan en la pestaña 🛰️ GPS.</div>' +
    '<div class="insw-grid" style="margin-top:8px;">' + (D.cat || []).filter(i => i.activo).map(i => '<div class="insw-card"><b>' + inswEsc_((i.emoji || '📦') + ' ' + i.nombre) + '</b><div class="insw-tallas">' +
      inswTallas_(i).map(t => { const k = i.id + '|' + t, v = A.cant[k] || ''; return '<label class="' + (v ? 'on' : '') + '"><span>' + inswEsc_(t || 'Unid.') + '</span><small>hay ' + (disp.get(k) || 0) + '</small>' +
        '<input type="number" step="1"' + (esAj ? '' : ' min="0"') + ' data-inswcant="' + inswEsc_(k) + '" value="' + v + '"></label>'; }).join('') + '</div></div>').join('') + '</div>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;"><span class="insw-nota" style="margin-right:auto;align-self:center;">' + tot + ' unidad(es)</span>' +
    '<button class="turnos-btn" id="insw-limpiar-stock">Limpiar</button><button class="turnos-btn insw-azul" id="insw-guardar-stock"' + (tot ? '' : ' disabled') + '>💾 Guardar ' + (esAj ? 'ajuste' : 'ingreso') + '</button></div></div>';
  h += '<div class="insw-card"><div class="insw-card-h"><b>🏷️ Catálogo de insumos</b><button class="turnos-btn" id="insw-cat-nuevo" style="margin-left:auto;">➕ Nuevo insumo</button></div>' +
    '<table class="insw-tabla insw-ancha"><thead><tr><th></th><th>Código</th><th>Nombre</th><th>Tipo</th><th>Tallas</th><th>Serie</th><th>Activo</th><th></th></tr></thead><tbody>' +
    (D.cat || []).map(i => '<tr><td>' + inswEsc_(i.emoji || '') + '</td><td><code>' + inswEsc_(i.id) + '</code></td><td>' + inswEsc_(i.nombre) + '</td><td>' + inswEsc_(i.categoria) + '</td><td>' + inswEsc_((i.tallas || []).join(', ')) + '</td>' +
      '<td>' + (i.usa_serie ? '✔' : '') + '</td><td>' + (i.activo ? '✔' : '—') + '</td><td><button class="turnos-btn" data-inswcat="' + inswEsc_(i.id) + '">✏️ Editar</button></td></tr>').join('') + '</tbody></table></div>';
  inswVista_(h);
}
async function inswGuardarStock_() {
  const W = inswEstado_(), A = W.ajuste, esAj = A.tipo === 'ajuste';
  const items = Object.entries(A.cant).filter(([, n]) => n).map(([k, n]) => { const [insumo_id, talla] = k.split('|'); return { insumo_id, talla: talla || '', cantidad: n }; });
  if (!items.length) return;
  if (!esAj && items.some(x => x.cantidad < 0)) { mostrarToast_('En un ingreso las cantidades deben ser positivas'); return; }
  if (esAj && !String(A.motivo || '').trim()) { mostrarToast_('Escribe el motivo del ajuste'); return; }
  const conDoc = !esAj && !!A.doc_tipo, docNom = A.doc_tipo === 'factura' ? 'factura' : 'guía de despacho';
  if (conDoc && !String(A.doc_numero || '').trim()) { mostrarToast_('Escribe el número de la ' + docNom + ' (o elige «Sin documento»)'); return; }
  if (!confirm('¿Registrar ' + (esAj ? 'el ajuste' : 'el ingreso') + ' de ' + items.reduce((s, x) => s + Math.abs(x.cantidad), 0) + ' unidad(es)' +
    (conDoc ? ' con la ' + docNom + ' N° ' + String(A.doc_numero).trim().toUpperCase() + (A.archivo ? '' : ' (sin archivo adjunto)') : '') + '?')) return;
  const b = document.getElementById('insw-guardar-stock'); if (b) { b.disabled = true; b.textContent = 'Guardando…'; }
  const id = inswUuid_(), p = { id, tipo: A.tipo, observacion: String(A.motivo || '').trim() || null, origen_app: 'web', items, fotos: [] };
  try {
    if (conDoc) {
      Object.assign(p, { doc_tipo: A.doc_tipo, doc_numero: String(A.doc_numero).trim().toUpperCase(), doc_proveedor: String(A.doc_proveedor || '').trim() || null, doc_fecha: A.doc_fecha || inswHoy_() });
      if (A.archivo) {   // foto o PDF de la guía / factura → bucket privado ins-fotos
        const esPdf = /pdf$/i.test(A.archivo.type || A.archivo.name), ruta = id + '/documento.' + (esPdf ? 'pdf' : 'jpg');
        if (!esPdf && !/^image\//.test(A.archivo.type || '')) throw new Error('El documento debe ser una foto o un PDF.');
        if (A.archivo.size > 5 * 1024 * 1024) throw new Error('El archivo supera 5 MB.');
        const { error: eUp } = await supabaseClient.storage.from(INSW_BUCKET).upload(ruta, A.archivo, { contentType: esPdf ? 'application/pdf' : A.archivo.type, upsert: true });
        if (eUp) throw new Error('No se pudo subir el documento: ' + eUp.message);
        p.fotos.push(ruta);
      }
    }
    const { error } = await supabaseClient.rpc('ins_registrar', { p });
    if (error) throw error;
  } catch (e) { alert('No se pudo guardar: ' + (e.message || e)); if (b) { b.disabled = false; b.textContent = '💾 Guardar'; } return; }
  mostrarToast_('✅ Stock actualizado');
  W.ajuste = inswAjusteNuevo_();
  await cargarInsumos_(true);
}
async function inswEditarInsumo_(id) {
  const D = inswEstado_().datos, i = (D.cat || []).find(x => x.id === id) || { id: '', nombre: '', categoria: 'ropa', tallas: [], emoji: '📦', usa_serie: false, activo: true, orden: ((D.cat || []).length + 1) * 10 };
  const ov = inswModal_('<div class="insw-modal-h"><b style="font-size:17px;">' + (id ? '✏️ Editar insumo' : '➕ Nuevo insumo') + '</b><button class="turnos-btn" data-inswcerrar="1">✕</button></div>' +
    '<div class="insw-form"><label>Código<input id="inswc-id" value="' + inswEsc_(i.id) + '"' + (id ? ' disabled' : '') + ' placeholder="EJ: CHAQUETA_ROJA"></label>' +
    '<label>Nombre<input id="inswc-nom" value="' + inswEsc_(i.nombre) + '"></label>' +
    '<label>Emoji<input id="inswc-emoji" value="' + inswEsc_(i.emoji || '') + '" maxlength="4"></label>' +
    '<label>Tipo<select id="inswc-cat">' + [['ropa', 'Ropa'], ['botas', 'Botas'], ['otro', 'Otro']].concat(i.categoria === 'gps' ? [['gps', 'GPS (antiguo)']] : []).map(([k, t]) => '<option value="' + k + '"' + (i.categoria === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label>Tallas (separadas por coma; vacío = sin talla)<input id="inswc-tallas" value="' + inswEsc_((i.tallas || []).join(', ')) + '" placeholder="S, M, L, XL"></label>' +
    '<label>Orden<input id="inswc-orden" type="number" value="' + (i.orden || 100) + '"></label>' +
    '<label class="chk"><input type="checkbox" id="inswc-serie"' + (i.usa_serie ? ' checked' : '') + '> Lleva número de serie</label>' +
    '<label class="chk"><input type="checkbox" id="inswc-activo"' + (i.activo ? ' checked' : '') + '> Activo (se ofrece en la App)</label></div>' +
    '<div class="insw-nota">Quitar una talla no borra su stock: sigue apareciendo en el tablero mientras tenga unidades.</div>' +
    '<div style="text-align:right;margin-top:12px;"><button class="turnos-btn insw-azul" id="inswc-guardar">💾 Guardar</button></div>');
  ov.querySelector('#inswc-guardar').onclick = async () => {
    const v = s => ov.querySelector(s).value.trim();
    const tallas = v('#inswc-tallas').split(',').map(t => t.trim().toUpperCase()).filter(Boolean);
    const p = { id: id || v('#inswc-id'), nombre: v('#inswc-nom'), emoji: v('#inswc-emoji') || null, categoria: v('#inswc-cat'), tallas, usa_talla: tallas.length > 0,
      usa_serie: ov.querySelector('#inswc-serie').checked, activo: ov.querySelector('#inswc-activo').checked, orden: Number(v('#inswc-orden')) || 100 };
    if (!p.id || !p.nombre) { mostrarToast_('Falta el código o el nombre'); return; }
    const { error } = await supabaseClient.rpc('ins_guardar_insumo', { p });
    if (error) { alert('No se pudo guardar: ' + error.message); return; }
    ov.classList.remove('show'); mostrarToast_('✅ Insumo guardado'); cargarInsumos_(true);
  };
}

// ── ⬇️ Excel (Stock · Movimientos · Préstamos abiertos · Por empresa · Series)
async function descargarExcelInsumos_() {
  const W = inswEstado_(), D = W.datos;
  if (!D) { mostrarToast_('Aún no hay datos para descargar'); return; }
  try {
    const XLSX = await tbCargarSheetJs_();   // SheetJS se carga solo al descargar (js/06)
    const wb = XLSX.utils.book_new();
    const hoja = (datos, nom) => { if (!datos.length) datos = [{ '(sin datos)': '' }]; const ws = XLSX.utils.json_to_sheet(datos);
      ws['!cols'] = Object.keys(datos[0]).map(k => ({ wch: Math.max(10, Math.min(40, k.length + 4)) })); XLSX.utils.book_append_sheet(wb, ws, nom); };
    hoja((D.stock || []).map(r => ({ Insumo: r.nombre, Talla: r.talla || '', Disponible: r.disponible, Prestado: r.prestado, 'Entregado (neto)': r.entregado, Activo: r.activo ? 'Sí' : 'No' })), 'Stock');
    const movs = [];
    (D.movs || []).forEach(m => (m.items || []).forEach(x => movs.push({ Fecha: inswFecha_(m.fecha), Tipo: (INSW_TIPOS[m.tipo] || {}).t || m.tipo, Anulado: m.anulado ? 'Sí' : '', Empresa: m.empresa_nombre || '',
      Recurso: m.recurso_txt || '', Insumo: x.nombre, Talla: x.talla || '', Cantidad: x.cantidad, Serie: x.serie || '', Devuelto: x.devuelto || '', 'Retira / devuelve': m.retira_nombre || '',
      RUT: m.retira_rut || '', Rol: m.retira_rol || '', 'Devolver a más tardar': m.fecha_compromiso ? inswDia_(m.fecha_compromiso) : '', Fotos: (m.fotos || []).length, Firma: m.firma_ruta ? 'Sí' : '',
      Documento: m.doc_tipo === 'factura' ? 'Factura' : m.doc_tipo === 'guia' ? 'Guía de despacho' : '', 'N° documento': m.doc_numero || '', Proveedor: m.doc_proveedor || '',
      'Fecha documento': m.doc_fecha ? inswDia_(m.doc_fecha) : '', Observación: m.observacion || '', Registró: m.creado_por_nombre || '', Origen: m.origen_app, 'ID movimiento': m.id })));
    hoja(movs, 'Movimientos');
    const pres = [];
    inswPrestamos_().forEach(m => (m.items || []).filter(x => x.cantidad - (x.devuelto || 0) > 0).forEach(x => pres.push({ Fecha: inswFecha_(m.fecha), Empresa: m.empresa_nombre || '', Recurso: m.recurso_txt || '',
      Insumo: x.nombre, Talla: x.talla || '', 'Por devolver': x.cantidad - (x.devuelto || 0), Serie: x.serie || '', Retiró: m.retira_nombre || '', RUT: m.retira_rut || '',
      'Devolver a más tardar': m.fecha_compromiso ? inswDia_(m.fecha_compromiso) : '', Vencido: inswVencido_(m) ? 'Sí' : '' })));
    hoja(pres, 'Préstamos abiertos');
    const { lista, cat } = inswResumenEmpresas_();
    hoja(lista.map(e => { const o = { Empresa: e.empresa, Entregas: e.entregas, 'Préstamos abiertos': e.abiertos };
      cat.forEach(i => { const r = e.ins[i.id]; if (r) { o[i.nombre + ' (entregado)'] = r.ent; o[i.nombre + ' (prestado)'] = r.pre; } }); return o; }), 'Por empresa');
    hoja((D.series || []).map(s => ({ Insumo: ((D.cat || []).find(i => i.id === s.insumo_id) || {}).nombre || s.insumo_id, Serie: s.serie, Estado: s.estado, Actualizado: inswFecha_(s.actualizado_en) })), 'Series GPS');
    gpswHojasExcel_(hoja);   // 🛰️ GPS-Teltonikas · GPS-Spots (mismas columnas que el Excel de control) · GPS historial
    XLSX.writeFile(wb, 'insumos_entregas_' + inswHoy_() + '.xlsx');
  } catch (e) { alert('No se pudo generar el Excel: ' + (e.message || e)); }
}

/* ==================== 🛰️ GPS · GESTIÓN APARTE (10-12-2026, SQL 222) — SOLO ADMINISTRADOR ====================
 * Replica el Excel de control TELTONIKAS_SPOTS.xlsx (hojas GPS-Teltonikas y GPS-Spots): una fila por equipo con su código CMPC
 * (TK-### / SP-###), serie (código HG / N° identificación), estado, ubicación, condición y la asignación vigente (EESS, clave del
 * recurso, área, cargo, contacto, celular, patente). Ficha con historial (gps_movimiento) y acciones: 📤 Asignar / 🔁 Reasignar,
 * ↩️ Devolver, 🔄 Cambiar estado, ✏️ Corregir datos, ➕ Nuevo GPS. Desde la web la firma de quien recibe es opcional (en la App es
 * obligatoria: la entrega en terreno se firma). La App Prevención tiene su propio menú 🛰️ GPS con las mismas RPC. */
const GPSW_ESTADOS = {
  disponible:   { t: 'Disponible', c: '#16A34A' },
  operativo:    { t: 'Operativo', c: '#2563EB' },
  por_devolver: { t: 'Por devolver', c: '#D97706' },
  siniestrado:  { t: 'Siniestrado', c: '#DC2626' },
  baja:         { t: 'De baja', c: '#64748B' },
};
const GPSW_TIPOS = { teltonika: '🚙 Teltonika', spot: '🧍 Spot' };
const GPSW_MOVS = { alta: '🆕 Alta', asignacion: '📤 Asignación', devolucion: '↩️ Devolución', estado: '🔄 Cambio de estado', edicion: '✏️ Corrección', recurso: '🎯 Recurso asignado' };
// Sub-vistas de la pestaña 🛰️ GPS (12-12-2026, SQL 223)
const GPSW_VISTAS = [['equipos', '🛰️ Equipos'], ['empresa', '🏢 GPS por empresa'], ['tablero', '📊 Tablero por empresa']];
const GPSW_CONDICIONES = ['COMPLETO', 'SIN GANCHO', 'SIN CORREA', 'SIN CORREA Y SIN GANCHO', 'SIN NADA', 'CON DAÑO'];
const GPSW_UBICACIONES = ['GUARDADO EN CAJA', 'FAENA DE RELACIONAMIENTO', 'EN SU PODER', 'CONTACTADO Y AVISADO', 'EN REVISIÓN HELIGRAFICS', 'PERDIDO POR ENTREGA'];

function gpswEstado_() {
  const W = inswEstado_();
  if (!W.gps) W.gps = { f: { tipo: '', estado: '', area: '', empresa: '', q: '' }, equipos: [], movs: [], recursos: [], error: '', urls: {},
    vista: 'equipos', emp: '', soloSin: false, empDatos: {}, ed: {}, sups: [] };
  return W.gps;
}
// ¿El GPS está entregado a la empresa e? (por id o, en los del Excel, por nombre)
const gpswMayus_ = s => String(s || '').trim().toUpperCase();
const gpswEsDeEmpresa_ = (g, e) => !!e && gpswAsignado_(g) && (g.empresa_id === e.id || (!g.empresa_id && gpswMayus_(g.empresa_nombre) === gpswMayus_(e.nombre)));
// Supervisores activos de una empresa (SQL 223, gps_supervisores_empresas): se proponen como contacto y quien recibe
const gpswSupsDe_ = empId => (gpswEstado_().sups || []).filter(s => s.empresa_id === empId);
const gpswNumero_ = id => { const m = String(id || '').match(/(\d+)\s*$/); return m ? Number(m[1]) : NaN; };
const gpswAsignado_ = g => !!g && (g.estado === 'operativo' || g.estado === 'por_devolver');
const gpswPorDevolver_ = () => (gpswEstado_().equipos || []).filter(g => g.estado === 'por_devolver').length;
const gpswNorm_ = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const gpswRecTxt_ = r => r ? [r.alias || r.codigo_ref, r.tipo_recurso, r.area_nombre].filter(Boolean).join(' · ') : '';
function gpswChip_(estado) {
  const E = GPSW_ESTADOS[estado] || { t: estado || '—', c: '#64748B' };
  return '<span class="insw-tipo" style="--c:' + colorSeguro_(E.c) + '">' + inswEsc_(E.t) + '</span>';
}

async function cargarGpsWeb_() {
  const G = gpswEstado_();
  const todo = async (vista, sel, orden, asc, filtro) => {
    const out = [];
    for (let d = 0; ; d += 1000) {
      let q = supabaseClient.from(vista).select(sel).order(orden, { ascending: asc }).range(d, d + 999);
      if (filtro) q = filtro(q);
      const { data, error } = await q;
      if (error) throw error;
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  };
  try {
    const [equipos, movs, recursos] = await Promise.all([
      todo('v_gps_equipos', '*', 'id', true),
      todo('v_gps_movimientos', '*', 'fecha', false),
      todo('referencia_recursos', 'id, codigo_ref, alias, tipo_recurso, empresa, area_nombre, patente', 'codigo_ref', true, q => q.not('empresa', 'is', null)),
    ]);
    Object.assign(G, { equipos, movs, recursos, error: '', empDatos: {} });
    // Supervisores por empresa (SQL 223): si falta el SQL, la entrega funciona igual sin datos por defecto
    const sp = await supabaseClient.rpc('gps_supervisores_empresas');
    G.sups = sp.error ? [] : (sp.data || []);
  } catch (e) {
    G.error = /gps_|v_gps|schema cache|does not exist|PGRST20/i.test((e && (e.message || e.code)) || '') ? 'Falta ejecutar 222_insumos_camisas_y_gps.sql y la carga 222b_gps_carga_inicial.sql en Supabase.' : (e.message || String(e));
  }
}

function gpswFiltrados_() {
  const G = gpswEstado_(), f = G.f, q = gpswNorm_(f.q);
  return (G.equipos || []).filter(g => (!f.tipo || g.tipo === f.tipo) && (!f.estado || g.estado === f.estado) &&
    (!f.area || (g.area_nombre || '') === f.area) && (!f.empresa || (g.empresa_nombre || '') === f.empresa) &&
    (!q || gpswNorm_([g.id, g.serie, g.modelo, g.empresa_nombre, g.recurso_clave, g.recurso_codigo, g.area_nombre, g.contacto_nombre, g.contacto_telefono, g.patente, g.ubicacion, g.condicion].join(' ')).includes(q)))
    .sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === 'teltonika' ? -1 : 1) || (Number(a.numero) || 9999) - (Number(b.numero) || 9999) || String(a.id).localeCompare(String(b.id)));
}
// Pestañas internas de 🛰️ GPS: Equipos · GPS por empresa · Tablero por empresa (12-12-2026)
function gpswSubTabs_() {
  const G = gpswEstado_(), sin = (G.equipos || []).filter(g => gpswAsignado_(g) && !g.recurso_id).length;
  return '<div class="gpsw-chips gpsw-sub">' + GPSW_VISTAS.map(([k, t]) => '<button data-gpswvista="' + inswEsc_(k) + '" class="' + (G.vista === k ? 'on' : '') + '">' + inswEsc_(t) +   // xss-ok: condición de la clase on; textos con inswEsc_
    (k === 'tablero' && sin ? ' <span class="insw-bd" title="GPS entregados sin recurso">' + Number(sin) + '</span>' : '') + '</button>').join('') + '</div>';
}
function gpswPintar_(soloTabla) {
  const G = gpswEstado_(), f = G.f, todos = G.equipos || [];
  if (G.error && !todos.length) return inswVista_('<div class="insw-aviso">' + inswEsc_(G.error) + '</div>');
  if (G.vista === 'empresa') return gpswPintarEmpresa_();
  if (G.vista === 'tablero') return gpswPintarTablero_();
  const l = gpswFiltrados_(), esTel = f.tipo !== 'spot';
  const tabla = '<div class="insw-nota" style="margin:6px 0;">' + Number(l.length) + ' de ' + Number(todos.length) + ' equipo(s) · toca uno para ver su ficha, asignarlo o devolverlo</div>' +
    '<div class="insw-scroll" style="max-height:62vh;"><table class="insw-tabla insw-ancha"><thead><tr><th>Código CMPC</th><th>Tipo</th><th>Código HG / N° ident.</th><th>Área</th><th>EESS</th><th>Clave</th><th>Estado</th>' +
    '<th>Ubicación / obs.</th><th>Condición</th>' + (esTel ? '<th>Cargo</th><th>Contacto</th><th>Celular</th><th>Patente</th>' : '') + '<th>Desde</th></tr></thead><tbody>' +
    (l.map(g => '<tr class="clic" data-gpsweq="' + inswEsc_(g.id) + '"><td><b>' + inswEsc_(g.id) + '</b></td><td>' + inswEsc_(GPSW_TIPOS[g.tipo] || g.tipo) + '</td><td>' + inswEsc_(g.serie) + '</td>' +   // xss-ok: todo pasa por inswEsc_
      '<td>' + inswEsc_(g.area_nombre || '') + '</td><td>' + inswEsc_(g.empresa_nombre || '') + '</td><td>' + inswEsc_(g.recurso_clave || '') +
      (g.recurso_clave && !g.recurso_id ? ' <span class="insw-chip" title="La clave no calza con un recurso del sistema">sin recurso</span>' : '') + '</td><td>' + gpswChip_(g.estado) + '</td>' +   // xss-ok: condición; gpswChip_ escapa por dentro
      '<td>' + inswEsc_(g.ubicacion || '') + '</td><td>' + inswEsc_(g.condicion || '') + '</td>' +
      (esTel ? '<td>' + inswEsc_(g.cargo || '') + '</td><td>' + inswEsc_(g.contacto_nombre || '') + '</td><td>' + inswEsc_(g.contacto_telefono || '') + '</td><td>' + inswEsc_(g.patente || '') + '</td>' : '') +
      '<td>' + (g.asignado_en ? inswEsc_(inswDia_(g.asignado_en)) : '') + '</td></tr>').join('') ||
      '<tr><td colspan="14" class="insw-nota" style="text-align:center;padding:20px;">Sin equipos con esos filtros.</td></tr>') + '</tbody></table></div>';
  if (soloTabla && document.getElementById('gpsw-tabla')) { document.getElementById('gpsw-tabla').innerHTML = tabla; gpswPintarKpis_(); return; }
  const unicos = k => [...new Set(todos.map(g => g[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  inswVista_(gpswSubTabs_() + (G.error ? '<div class="insw-aviso">' + inswEsc_(G.error) + '</div>' : '') +
    '<div class="insw-filtros"><div class="gpsw-chips">' + [['', 'Todos'], ['teltonika', GPSW_TIPOS.teltonika], ['spot', GPSW_TIPOS.spot]]
      .map(([k, t]) => '<button data-gpswtipo="' + inswEsc_(k) + '" class="' + (f.tipo === k ? 'on' : '') + '">' + inswEsc_(t) + '</button>').join('') + '</div>' +
    '<button class="turnos-btn insw-azul" id="gpsw-lote" style="margin-left:auto;" title="Entregar varios GPS disponibles a una empresa (ej.: TK-137 al TK-146)">📦 Entrega masiva</button>' +
    '<button class="turnos-btn" id="gpsw-nuevo">➕ Nuevo GPS</button></div>' +
    '<div id="gpsw-kpis"></div>' +
    '<div class="insw-filtros"><select data-gpswf="estado"><option value="">Todos los estados</option>' + Object.entries(GPSW_ESTADOS).map(([k, v]) => '<option value="' + inswEsc_(k) + '"' + (f.estado === k ? ' selected' : '') + '>' + inswEsc_(v.t) + '</option>').join('') + '</select>' +
    '<select data-gpswf="area"><option value="">Todas las áreas</option>' + unicos('area_nombre').map(a => '<option' + (f.area === a ? ' selected' : '') + '>' + inswEsc_(a) + '</option>').join('') + '</select>' +   // xss-ok: condición del selected; el valor va con inswEsc_
    '<select data-gpswf="empresa"><option value="">Todas las EESS</option>' + unicos('empresa_nombre').map(a => '<option' + (f.empresa === a ? ' selected' : '') + '>' + inswEsc_(a) + '</option>').join('') + '</select>' +   // xss-ok: condición del selected; el valor va con inswEsc_
    '<input type="search" data-gpswq="1" placeholder="Buscar código, serie, clave, contacto, patente…" value="' + inswEsc_(f.q) + '" style="flex:1;min-width:240px;"></div>' +
    '<div id="gpsw-tabla">' + tabla + '</div>');   // xss-ok: tabla ya armada con inswEsc_
  gpswPintarKpis_();
}
function gpswPintarKpis_() {
  const G = gpswEstado_(), box = document.getElementById('gpsw-kpis'); if (!box) return;
  const base = (G.equipos || []).filter(g => !G.f.tipo || g.tipo === G.f.tipo), n = e => base.filter(g => g.estado === e).length;
  const kpi = (e, v, t, c) => '<div class="mon-kpi clic' + (G.f.estado === e ? ' on' : '') + '" data-gpswkpi="' + inswEsc_(e) + '" style="--c:' + colorSeguro_(c) + '"><b>' + Number(v) + '</b><span>' + inswEsc_(t) + '</span></div>';   // xss-ok: condición de la clase on; valores con Number / inswEsc_
  box.innerHTML = '<div class="mon-kpis">' + kpi('', base.length, 'Equipos' + (G.f.tipo ? ' ' + (G.f.tipo === 'spot' ? 'Spot' : 'Teltonika') : ''), '#0F172A') +
    kpi('operativo', n('operativo'), 'Operativos (asignados)', GPSW_ESTADOS.operativo.c) + kpi('disponible', n('disponible'), 'Disponibles en bodega', GPSW_ESTADOS.disponible.c) +
    kpi('por_devolver', n('por_devolver'), 'Por devolver', GPSW_ESTADOS.por_devolver.c) + kpi('siniestrado', n('siniestrado'), 'Siniestrados', GPSW_ESTADOS.siniestrado.c) +
    (n('baja') ? kpi('baja', n('baja'), 'De baja', GPSW_ESTADOS.baja.c) : '') + '</div>';
}
function gpswClick_(e) {
  const G = gpswEstado_();
  const tp = e.target.closest('[data-gpswtipo]'); if (tp) { G.f.tipo = tp.dataset.gpswtipo; gpswPintar_(); return true; }
  const kp = e.target.closest('[data-gpswkpi]'); if (kp) { G.f.estado = G.f.estado === kp.dataset.gpswkpi ? '' : kp.dataset.gpswkpi; gpswPintar_(); return true; }
  const vs = e.target.closest('[data-gpswvista]'); if (vs) { G.vista = vs.dataset.gpswvista; gpswPintar_(); return true; }
  const ie = e.target.closest('[data-gpswiremp]'); if (ie) { G.vista = 'empresa'; G.emp = ie.dataset.gpswiremp; G.soloSin = !!ie.dataset.solosin; gpswPintar_(); return true; }
  const gr = e.target.closest('[data-gpswguardar]'); if (gr) { gpswGuardarRecursos_([gr.dataset.gpswguardar]); return true; }
  if (e.target.closest('#gpsw-guardar-todo')) { gpswGuardarRecursos_(Object.keys(G.ed || {})); return true; }
  if (e.target.closest('#gpsw-descartar')) { G.ed = {}; gpswPintarEmpresa_(); return true; }
  const eq = e.target.closest('[data-gpsweq]'); if (eq) { e.preventDefault(); gpswFicha_(eq.dataset.gpsweq); return true; }
  if (e.target.closest('#gpsw-nuevo')) { gpswFormEquipo_(null); return true; }
  if (e.target.closest('#gpsw-lote')) { gpswFormLote_(); return true; }
  return false;
}

// ── Ficha del equipo: datos, asignación vigente, acciones e historial
function gpswFicha_(id) {
  const G = gpswEstado_(), g = (G.equipos || []).find(x => x.id === id); if (!g) return;
  const dato = (k, v) => v ? '<div class="insw-dato"><span>' + inswEsc_(k) + '</span><b>' + inswEsc_(v) + '</b></div>' : '';
  const hist = (G.movs || []).filter(m => m.equipo_id === id);
  const asig = gpswAsignado_(g);
  const ov = inswModal_('<div class="insw-modal-h" style="border-left:6px solid ' + colorSeguro_((GPSW_ESTADOS[g.estado] || {}).c || '#64748B') + ';"><div><b style="font-size:18px;">' + inswEsc_(GPSW_TIPOS[g.tipo] || g.tipo) + ' · ' + inswEsc_(g.id) + '</b> ' + gpswChip_(g.estado) +   // xss-ok: gpswChip_ escapa por dentro
      '<div class="insw-nota">' + inswEsc_((g.modelo || '') + ' · ' + (g.tipo === 'spot' ? 'N° ' : '') + g.serie) + '</div></div><button class="turnos-btn" data-inswcerrar="1">✕</button></div>' +
    dato('Ubicación / observación', g.ubicacion) + dato('Condición', g.condicion) + dato('Validación Heligrafics', g.validacion_hg) + dato('Nota', g.observacion) + dato('Temporada', g.temporada) +
    (asig ? '<div class="insw-card" style="margin:10px 0;background:#EFF6FF;"><b>📌 Asignación vigente</b>' + dato('EESS', g.empresa_nombre) +
      dato('Recurso (clave)', [g.recurso_clave, g.recurso_tipo, g.recurso_codigo].filter(Boolean).join(' · ') + (g.recurso_clave && !g.recurso_id ? ' (no calza con un recurso del sistema)' : '')) +
      dato('Área', g.area_nombre) + dato('Cargo', g.cargo) + dato('Contacto', g.contacto_nombre) + dato('Celular', g.contacto_telefono) + dato('Patente', g.patente) +
      dato('Desde', g.asignado_en ? inswDia_(g.asignado_en) + (g.dias_asignado != null ? ' (' + Number(g.dias_asignado) + ' días)' : '') : '') + '</div>' :   // xss-ok: dato() escapa; Number
      '<div class="insw-nota" style="margin:8px 0;">Sin asignación vigente.</div>') +
    '<div class="gpsw-acc">' +
      (g.estado === 'siniestrado' || g.estado === 'baja' ? '' : '<button class="turnos-btn insw-azul" data-gpswacc="asignacion">' + (asig ? '🔁 Reasignar' : '📤 Asignar') + '</button>') +
      (asig ? '<button class="turnos-btn" data-gpswacc="devolucion">↩️ Devolver</button>' : '') +
      '<button class="turnos-btn" data-gpswacc="estado">🔄 Cambiar estado</button><button class="turnos-btn" data-gpswacc="editar">✏️ Corregir datos</button></div>' +
    '<b style="display:block;margin-top:12px;">🗂️ Historial (' + Number(hist.length) + ')</b>' +
    (hist.map(m => '<div class="gpsw-hist"><div style="display:flex;justify-content:space-between;gap:8px;"><b>' + inswEsc_(GPSW_MOVS[m.tipo] || m.tipo) + '</b><span class="insw-nota">' + inswEsc_(inswFecha_(m.fecha)) + '</span></div>' +   // xss-ok: todo pasa por inswEsc_
      '<div class="insw-nota">' + (m.estado_antes && m.estado_antes !== m.estado_despues ? gpswChip_(m.estado_antes) + ' → ' : '') + gpswChip_(m.estado_despues) + ' ' +   // xss-ok: gpswChip_ escapa por dentro
        inswEsc_([m.empresa_nombre, m.recurso_clave, m.area_nombre].filter(Boolean).join(' · ')) + '</div>' +
      (m.recibe_nombre ? '<div class="insw-nota">✍️ ' + inswEsc_((m.tipo === 'devolucion' ? 'Devolvió: ' : 'Recibió: ') + m.recibe_nombre + (m.recibe_rut ? ' · ' + m.recibe_rut : '')) + '</div>' : '') +
      (m.condicion || m.observacion ? '<div class="insw-nota">' + inswEsc_([m.condicion, m.observacion].filter(Boolean).join(' · ')) + '</div>' : '') +   // xss-ok: condición; el texto va con inswEsc_
      '<div class="insw-nota">' + inswEsc_((m.creado_por_nombre || (m.origen_app === 'excel' ? 'Carga del Excel' : '')) + ' · ' + (m.origen_app === 'web' ? 'web' : m.origen_app === 'excel' ? 'Excel' : 'app')) +
        ((m.fotos || []).length || m.firma_ruta ? ' · <a href="#" data-gpswmedia="' + inswEsc_(m.id) + '">📷 Ver fotos / firma</a>' : '') + '</div>' +   // xss-ok: condición; el id va con inswEsc_
      '<div id="gpsw-media-' + inswEsc_(m.id) + '"></div></div>').join('') || '<div class="insw-nota">Sin movimientos.</div>'));
  ov.querySelector('.insw-modal-c').onclick = ev => {
    const a = ev.target.closest('[data-gpswacc]');
    if (a) return a.dataset.gpswacc === 'editar' ? gpswFormEquipo_(g) : gpswFormAccion_(g, a.dataset.gpswacc);
    const md = ev.target.closest('[data-gpswmedia]'); if (md) { ev.preventDefault(); gpswVerMedia_(md.dataset.gpswmedia); }
  };
}
async function gpswVerMedia_(movId) {
  const G = gpswEstado_(), m = (G.movs || []).find(x => x.id === movId), box = document.getElementById('gpsw-media-' + movId); if (!m || !box) return;
  const rutas = [...(m.fotos || []), m.firma_ruta].filter(Boolean);
  box.innerHTML = '<div class="insw-nota">Cargando…</div>';
  try {
    const faltan = rutas.filter(r => !G.urls[r] || Date.now() - G.urls[r].en > 50 * 60000);
    if (faltan.length) {
      const { data, error } = await supabaseClient.storage.from(INSW_BUCKET).createSignedUrls(faltan, 3600);
      if (error) throw error;
      (data || []).forEach(d => { if (d.signedUrl) G.urls[d.path] = { u: d.signedUrl, en: Date.now() }; });
    }
    const u = r => G.urls[r] ? G.urls[r].u : '';
    box.innerHTML = ((m.fotos || []).length ? '<div class="insw-gal">' + m.fotos.map(r => u(r) ? '<a href="' + inswEsc_(u(r)) + '" target="_blank" rel="noopener"><img src="' + inswEsc_(u(r)) + '" alt="Foto"></a>' : '').join('') + '</div>' : '') +   // xss-ok: condición; las URL van con inswEsc_
      (m.firma_ruta && u(m.firma_ruta) ? '<div><img class="insw-firma" src="' + inswEsc_(u(m.firma_ruta)) + '" alt="Firma"></div>' : '');   // xss-ok: condición; la URL va con inswEsc_
  } catch (e) { box.innerHTML = '<div class="insw-nota">No se pudieron abrir: ' + inswEsc_(e.message || e) + '</div>'; }   // xss-ok: el error va con inswEsc_
}

// ── Asignar / devolver / cambiar estado (RPC gps_registrar)
function gpswFormAccion_(g, accion) {
  const W = inswEstado_(), G = gpswEstado_(), asig = gpswAsignado_(g);
  const emps = ((W.datos && W.datos.empresas) || []).filter(e => e.activo !== false);
  const dl = (id, lista) => '<datalist id="' + inswEsc_(id) + '">' + lista.map(x => '<option value="' + inswEsc_(x) + '">').join('') + '</datalist>';
  const titulo = accion === 'asignacion' ? (asig ? '🔁 Reasignar ' : '📤 Asignar ') : accion === 'devolucion' ? '↩️ Devolución de ' : '🔄 Cambiar estado de ';
  let cuerpo = '';
  if (accion === 'asignacion') {
    cuerpo = (asig ? '<div class="insw-aviso">Hoy está asignado a ' + inswEsc_([g.recurso_clave, g.empresa_nombre].filter(Boolean).join(' · ')) + '. Al guardar se reemplaza esa asignación (queda en el historial).</div>' : '') +
      '<div class="insw-form"><label>EESS (empresa) *<select id="gpswa-emp"><option value="">Elige la empresa…</option>' + emps.map(e => '<option value="' + inswEsc_(e.id) + '"' + (asig && g.empresa_id === e.id ? ' selected' : '') + '>' + inswEsc_(e.nombre) + '</option>').join('') + '</select></label>' +   // xss-ok: condición del selected; el nombre va con inswEsc_
      '<label>Recurso (clave, opcional)<select id="gpswa-rec"></select></label>' +
      '<label>Cargo<input id="gpswa-cargo" list="gpsw-dl-cargo" value="' + inswEsc_(asig ? g.cargo || '' : 'Supervisor') + '"></label>' +
      '<label>Nombre contacto<input id="gpswa-cont" value="' + inswEsc_(asig ? g.contacto_nombre || '' : '') + '"></label>' +
      '<label>Contacto celular<input id="gpswa-tel" inputmode="tel" value="' + inswEsc_(asig ? g.contacto_telefono || '' : '') + '"></label>' +
      (g.tipo === 'teltonika' ? '<label>Patente del vehículo<input id="gpswa-pat" value="' + inswEsc_(asig ? g.patente || '' : '') + '" placeholder="ABCD-12"></label>' : '<label></label>') +
      '<label>Quién recibe (opcional en la web)<input id="gpswa-nom" autocomplete="off"></label><label>RUT de quien recibe<input id="gpswa-rut" autocomplete="off" placeholder="12.345.678-9"></label>' +
      '<label>Fecha de entrega<input type="date" id="gpswa-fecha" max="' + inswHoy_() + '" value="' + inswHoy_() + '"></label>' +
      '<label>Ubicación<input id="gpswa-ubic" list="gpsw-dl-ubic" value="FAENA DE RELACIONAMIENTO"></label></div>' +
      dl('gpsw-dl-cargo', ['Supervisor', 'Jefe de Brigada', 'Conductor', 'Vigía', 'Jefe de Faena']);
  } else if (accion === 'devolucion') {
    cuerpo = '<div class="insw-nota" style="margin-bottom:6px;">Lo tenía: ' + inswEsc_([g.recurso_clave, g.empresa_nombre, g.contacto_nombre].filter(Boolean).join(' · ') || '—') + '</div>' +
      '<div class="insw-form"><label>Queda *<select id="gpswa-est"><option value="disponible">Disponible (vuelve a bodega)</option><option value="siniestrado">Siniestrado (perdido / dañado)</option><option value="baja">De baja</option></select></label>' +
      '<label>Ubicación<input id="gpswa-ubic" list="gpsw-dl-ubic" value="GUARDADO EN CAJA"></label>' +
      '<label>Condición<input id="gpswa-cond" list="gpsw-dl-cond" value="' + inswEsc_(g.condicion || '') + '"></label><label></label>' +
      '<label>Quién devuelve (opcional)<input id="gpswa-nom" autocomplete="off"></label><label>RUT de quien devuelve<input id="gpswa-rut" autocomplete="off"></label>' +
      '<label>Fecha<input type="date" id="gpswa-fecha" max="' + inswHoy_() + '" value="' + inswHoy_() + '"></label></div>';
  } else {
    const ops = [['disponible', 'Disponible (en bodega)'], ...(asig ? [['por_devolver', 'Por devolver (sigue asignado)']] : []), ['siniestrado', 'Siniestrado'], ['baja', 'De baja']];
    cuerpo = '<div class="insw-form"><label>Nuevo estado *<select id="gpswa-est">' + ops.map(([k, t]) => '<option value="' + inswEsc_(k) + '"' + (g.estado === k ? ' selected' : '') + '>' + inswEsc_(t) + '</option>').join('') + '</select></label>' +
      '<label>Ubicación / observación<input id="gpswa-ubic" list="gpsw-dl-ubic" value="' + inswEsc_(g.ubicacion || '') + '"></label>' +
      '<label>Condición<input id="gpswa-cond" list="gpsw-dl-cond" value="' + inswEsc_(g.condicion || '') + '"></label><label></label></div>' +
      (asig ? '<div class="insw-nota" style="margin-top:6px;">Disponible, siniestrado o de baja cierran la asignación vigente (queda en el historial).</div>' : '');
  }
  const ov = inswModal_('<div class="insw-modal-h"><b style="font-size:17px;">' + inswEsc_(titulo + g.id) + '</b><button class="turnos-btn" data-inswcerrar="1">✕</button></div>' + cuerpo +
    '<div class="insw-form" style="grid-template-columns:1fr;margin-top:8px;"><label>Observación<input id="gpswa-obs" maxlength="300"></label></div>' +
    dl('gpsw-dl-ubic', GPSW_UBICACIONES) + dl('gpsw-dl-cond', GPSW_CONDICIONES) +
    '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;"><button class="turnos-btn" data-gpswvolver="1">← Volver a la ficha</button><button class="turnos-btn insw-azul" id="gpswa-guardar">💾 Guardar</button></div>');
  const $o = s => ov.querySelector(s);
  const pintarRecursos = () => {
    const sel = $o('#gpswa-rec'); if (!sel) return;
    const emp = emps.find(e => e.id === $o('#gpswa-emp').value), clave = s => String(s || '').trim().toUpperCase();
    const recs = (G.recursos || []).filter(r => !emp || clave(r.empresa) === clave(emp.nombre))
      .sort((a, b) => (typeof compararTipoRecurso_ === 'function' ? compararTipoRecurso_(a.tipo_recurso, b.tipo_recurso) : 0) || String(a.alias || a.codigo_ref).localeCompare(String(b.alias || b.codigo_ref), 'es'));
    const actual = sel.value || (asig ? g.recurso_id || '' : '');
    sel.innerHTML = '<option value="">' + (emp ? 'Sin recurso (a la empresa)' : 'Elige un recurso (o primero la empresa)') + '</option>' +
      recs.map(r => '<option value="' + inswEsc_(r.id) + '"' + (r.id === actual ? ' selected' : '') + '>' + inswEsc_(gpswRecTxt_(r) + (emp ? '' : ' · ' + (r.empresa || ''))) + '</option>').join('');
  };
  // Supervisor de la empresa por defecto (SQL 223): contacto y quien recibe, solo si están vacíos
  const ponSup = () => {
    const s = gpswSupsDe_($o('#gpswa-emp').value)[0]; if (!s) return;
    [['#gpswa-cont', s.nombre], ['#gpswa-tel', s.telefono], ['#gpswa-nom', s.nombre]].forEach(([q, val]) => { if ($o(q) && !$o(q).value && val) $o(q).value = val; });
  };
  if (accion === 'asignacion') {
    pintarRecursos();
    $o('#gpswa-emp').onchange = () => { pintarRecursos(); ponSup(); };
    $o('#gpswa-rec').onchange = () => {   // el recurso define la empresa y propone la patente
      const r = (G.recursos || []).find(x => x.id === $o('#gpswa-rec').value); if (!r) return;
      const e = emps.find(x => String(x.nombre).trim().toUpperCase() === String(r.empresa || '').trim().toUpperCase());
      if (e && $o('#gpswa-emp').value !== e.id) { $o('#gpswa-emp').value = e.id; pintarRecursos(); $o('#gpswa-rec').value = r.id; ponSup(); }
      if ($o('#gpswa-pat') && !$o('#gpswa-pat').value && r.patente) $o('#gpswa-pat').value = r.patente;
    };
  }
  $o('[data-gpswvolver]').onclick = () => gpswFicha_(g.id);
  $o('#gpswa-guardar').onclick = async () => {
    const v = s => ($o(s) ? $o(s).value.trim() : '');
    const p = { id: inswUuid_(), accion, equipo_id: g.id, origen_app: 'web', observacion: v('#gpswa-obs') || null, ubicacion: v('#gpswa-ubic') || null, condicion: v('#gpswa-cond') || null };
    const fecha = v('#gpswa-fecha'); if (fecha) p.fecha = fecha === inswHoy_() ? new Date().toISOString() : new Date(fecha + 'T12:00:00').toISOString();
    if (v('#gpswa-nom')) p.recibe_nombre = v('#gpswa-nom');
    if (v('#gpswa-rut')) p.recibe_rut = v('#gpswa-rut');
    if (accion === 'asignacion') {
      Object.assign(p, { empresa_id: v('#gpswa-emp') || null, recurso_id: v('#gpswa-rec') || null, cargo: v('#gpswa-cargo') || null, contacto_nombre: v('#gpswa-cont') || null,
        contacto_telefono: v('#gpswa-tel') || null, patente: v('#gpswa-pat') || null, reasignar: asig });
      if (!p.empresa_id && !p.recurso_id) { mostrarToast_('Elige la empresa (EESS) o el recurso'); return; }
    } else p.estado = v('#gpswa-est');
    const b = $o('#gpswa-guardar'); b.disabled = true; b.textContent = 'Guardando…';
    const { error } = await supabaseClient.rpc('gps_registrar', { p });
    if (error) { alert('No se pudo guardar: ' + error.message); b.disabled = false; b.textContent = '💾 Guardar'; return; }
    mostrarToast_('✅ ' + (accion === 'asignacion' ? 'GPS asignado' : accion === 'devolucion' ? 'Devolución registrada' : 'Estado actualizado'));
    await cargarGpsWeb_(); renderInsumos_(); gpswFicha_(g.id);
  };
}

// ── Alta de un GPS nuevo y corrección de datos (RPC gps_guardar_equipo)
function gpswFormEquipo_(g) {
  const nuevo = !g, asig = gpswAsignado_(g), x = g || { tipo: 'teltonika', modelo: 'TELTONIKA FMC 880' };
  const ov = inswModal_('<div class="insw-modal-h"><b style="font-size:17px;">' + (nuevo ? '➕ Nuevo GPS' : '✏️ Corregir datos de ' + inswEsc_(g.id)) + '</b><button class="turnos-btn" data-inswcerrar="1">✕</button></div>' +
    '<div class="insw-form">' +
      (nuevo ? '<label>Tipo *<select id="gpswe-tipo"><option value="teltonika">🚙 Teltonika</option><option value="spot">🧍 Spot</option></select></label>' +
        '<label>Código CMPC *<input id="gpswe-id" placeholder="TK-171 o SP-103"></label>' : '') +
      '<label>Modelo<input id="gpswe-modelo" value="' + inswEsc_(x.modelo || '') + '"></label>' +
      '<label>' + (x.tipo === 'spot' && !nuevo ? 'N° identificación' : 'Código HG / N° identificación') + ' *<input id="gpswe-serie" value="' + inswEsc_(x.serie || '') + '"></label>' +
      '<label>Ubicación / observación<input id="gpswe-ubic" list="gpsw-dl-ubic2" value="' + inswEsc_(x.ubicacion || (nuevo ? 'GUARDADO EN CAJA' : '')) + '"></label>' +
      '<label>Condición<input id="gpswe-cond" list="gpsw-dl-cond2" value="' + inswEsc_(x.condicion || '') + '"></label>' +
      '<label>Validación Heligrafics<input id="gpswe-val" value="' + inswEsc_(x.validacion_hg || '') + '"></label>' +
      '<label>Nota<input id="gpswe-obs" value="' + inswEsc_(x.observacion || '') + '"></label>' +
      (asig ? '<label>Cargo<input id="gpswe-cargo" value="' + inswEsc_(g.cargo || '') + '"></label><label>Nombre contacto<input id="gpswe-cont" value="' + inswEsc_(g.contacto_nombre || '') + '"></label>' +
        '<label>Contacto celular<input id="gpswe-tel" value="' + inswEsc_(g.contacto_telefono || '') + '"></label><label>Patente<input id="gpswe-pat" value="' + inswEsc_(g.patente || '') + '"></label>' : '') +
    '</div><datalist id="gpsw-dl-ubic2">' + GPSW_UBICACIONES.map(u => '<option value="' + inswEsc_(u) + '">').join('') + '</datalist>' +   // xss-ok: parámetro de map; valor con inswEsc_
    '<datalist id="gpsw-dl-cond2">' + GPSW_CONDICIONES.map(u => '<option value="' + inswEsc_(u) + '">').join('') + '</datalist>' +   // xss-ok: parámetro de map; valor con inswEsc_
    (asig ? '<div class="insw-nota" style="margin-top:6px;">Para cambiar la empresa o el recurso usa 🔁 Reasignar.</div>' : '') +
    '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">' + (nuevo ? '' : '<button class="turnos-btn" data-gpswvolver="1">← Volver a la ficha</button>') +
    '<button class="turnos-btn insw-azul" id="gpswe-guardar">💾 Guardar</button></div>');
  const $o = s => ov.querySelector(s), v = s => ($o(s) ? $o(s).value.trim() : '');
  if (nuevo) $o('#gpswe-tipo').onchange = () => { $o('#gpswe-modelo').value = $o('#gpswe-tipo').value === 'spot' ? 'SPOT GEN 4' : 'TELTONIKA FMC 880'; };
  if (!nuevo) $o('[data-gpswvolver]').onclick = () => gpswFicha_(g.id);
  $o('#gpswe-guardar').onclick = async () => {
    const p = { id: nuevo ? v('#gpswe-id').toUpperCase() : g.id, modelo: v('#gpswe-modelo'), serie: v('#gpswe-serie'), ubicacion: v('#gpswe-ubic'), condicion: v('#gpswe-cond'),
      validacion_hg: v('#gpswe-val'), observacion: v('#gpswe-obs') };
    if (nuevo) Object.assign(p, { nuevo: true, tipo: v('#gpswe-tipo') });
    if (asig) Object.assign(p, { cargo: v('#gpswe-cargo'), contacto_nombre: v('#gpswe-cont'), contacto_telefono: v('#gpswe-tel'), patente: v('#gpswe-pat') });
    if (!p.id || !p.serie) { mostrarToast_('Falta el código CMPC o la serie'); return; }
    const b = $o('#gpswe-guardar'); b.disabled = true; b.textContent = 'Guardando…';
    const { error } = await supabaseClient.rpc('gps_guardar_equipo', { p });
    if (error) { alert('No se pudo guardar: ' + error.message); b.disabled = false; b.textContent = '💾 Guardar'; return; }
    mostrarToast_(nuevo ? '✅ GPS creado' : '✅ Datos corregidos');
    await cargarGpsWeb_(); renderInsumos_(); gpswFicha_(p.id);
  };
}

/* ── 🏢 GPS POR EMPRESA (12-12-2026, SQL 223) ─────────────────────────────────────────────────────────────────────────
 * Elegir una EESS → todos los GPS que tiene entregados, con el recurso de cada uno (lista de los recursos de esa empresa), patente,
 * contacto, celular y cargo. Al elegir el recurso se completan solos con lo cargado en el recurso (referencia_recursos.patente y el titular
 * de recurso_contacto). Los sin recurso van primero y destacados. Guarda con gps_actualizar_recurso (movimiento 'recurso', sin firma).
 * Datos: RPC gps_empresa_datos(empresa) (los mismos que ve el Supervisor en la App Bitácora). */
async function gpswCargarEmpresa_(empId, forzar) {
  const G = gpswEstado_(), c = G.empDatos[empId];
  if (c && !forzar && Date.now() - c.en < 2 * 60000) return c;
  const { data, error } = await supabaseClient.rpc('gps_empresa_datos', { p_empresa: empId });
  if (error) throw error;
  return (G.empDatos[empId] = { d: data || { equipos: [], recursos: [] }, en: Date.now() });
}
function gpswOrigEd_(g) { return { recurso_id: g.recurso_id || '', patente: g.patente || '', contacto_nombre: g.contacto_nombre || '', contacto_telefono: g.contacto_telefono || '', cargo: g.cargo || '' }; }
async function gpswPintarEmpresa_() {
  const W = inswEstado_(), G = gpswEstado_();
  const emps = ((W.datos && W.datos.empresas) || []).filter(e => e.activo !== false);
  const nDe = e => (G.equipos || []).filter(g => gpswEsDeEmpresa_(g, e)).length;
  const conGps = emps.filter(e => nDe(e)), sinGps = emps.filter(e => !nDe(e));
  const opt = e => '<option value="' + inswEsc_(e.id) + '"' + (G.emp === e.id ? ' selected' : '') + '>' + inswEsc_(e.nombre + ' · ' + nDe(e) + ' GPS') + '</option>';   // xss-ok: condición del selected; valores con inswEsc_
  const cab = gpswSubTabs_() + '<div class="insw-filtros"><select data-gpswsel="1" style="min-width:260px;"><option value="">Elige la empresa (EESS)…</option>' +
    (conGps.length ? '<optgroup label="Con GPS entregados">' + conGps.map(opt).join('') + '</optgroup>' : '') +   // xss-ok: kpi/opt: opciones armadas con inswEsc_
    (sinGps.length ? '<optgroup label="Sin GPS">' + sinGps.map(opt).join('') + '</optgroup>' : '') + '</select>' +   // xss-ok: opciones armadas con inswEsc_
    '<label><input type="checkbox" data-gpswsolo="1"' + (G.soloSin ? ' checked' : '') + '> Solo los sin recurso</label>' +
    '<button class="turnos-btn insw-azul" id="gpsw-lote" style="margin-left:auto;">📦 Entrega masiva</button></div>';
  if (!G.emp) return inswVista_(cab + '<div class="tb-vacio">Elige una empresa para ver los GPS que tiene y asignar el recurso de cada uno.</div>');
  let C;
  try {
    if (!G.empDatos[G.emp]) inswVista_(cab + '<div class="tb-vacio">Leyendo los GPS y los recursos de la empresa…</div>');
    C = await gpswCargarEmpresa_(G.emp);
  } catch (e) {
    const falta = /gps_empresa_datos|schema cache|does not exist|PGRST20/i.test((e && (e.message || e.code)) || '');
    return inswVista_(cab + '<div class="insw-aviso">' + inswEsc_(falta ? 'Falta ejecutar 223_gps_entrega_masiva_y_recursos.sql en Supabase.' : (e.message || String(e))) + '</div>');
  }
  if (G.vista !== 'empresa') return;
  const D = C.d, eqs = D.equipos || [], recs = D.recursos || [];
  const gpsDeRec = new Map(); eqs.forEach(g => { if (g.recurso_id) { if (!gpsDeRec.has(g.recurso_id)) gpsDeRec.set(g.recurso_id, []); gpsDeRec.get(g.recurso_id).push(g.id); } });
  const sin = eqs.filter(g => !g.recurso_id).length, l = G.soloSin ? eqs.filter(g => !(G.ed[g.id] || gpswOrigEd_(g)).recurso_id) : eqs;
  const porArea = new Map(); recs.forEach(r => { const a = r.area_nombre || 'Sin área'; if (!porArea.has(a)) porArea.set(a, []); porArea.get(a).push(r); });
  const opcionesRec = (g, actual) => '<option value="">— Sin recurso (solo la empresa) —</option>' + [...porArea.entries()].map(([a, rs]) => '<optgroup label="' + inswEsc_(a) + '">' +   // xss-ok: parámetros de la flecha; textos con inswEsc_
    rs.map(r => { const otros = (gpsDeRec.get(r.id) || []).filter(x => x !== g.id);
      return '<option value="' + inswEsc_(r.id) + '"' + (r.id === actual ? ' selected' : '') + '>' + inswEsc_(r.clave + ' · ' + (r.tipo_recurso || '') + (otros.length ? ' (ya tiene ' + otros.join(', ') + ')' : '')) + '</option>'; }).join('') + '</optgroup>').join('');   // xss-ok: condición del selected; textos con inswEsc_
  const nEd = Object.keys(G.ed).length;
  const kpi = (v, t, c) => '<div class="mon-kpi" style="--c:' + colorSeguro_(c) + '"><b>' + Number(v) + '</b><span>' + inswEsc_(t) + '</span></div>';   // xss-ok: parámetros de la flecha; Number / inswEsc_ / colorSeguro_
  const sups = D.supervisores || [];
  let h = cab + '<div class="mon-kpis">' + kpi(eqs.length, 'GPS entregados a ' + D.empresa.nombre, '#0F172A') + kpi(eqs.length - sin, 'Con recurso', '#16A34A') +   // xss-ok: argumentos de kpi(), que escapa por dentro
    kpi(sin, 'Sin recurso (por actualizar)', sin ? '#DC2626' : '#94A3B8') + kpi(recs.length, 'Recursos de la empresa', '#2563EB') + '</div>' +   // xss-ok: argumentos de kpi(), que escapa por dentro
    '<div class="insw-nota" style="margin:4px 0 8px;">👷 Supervisor: ' + inswEsc_(sups.map(s => s.nombre + (s.telefono ? ' (' + s.telefono + ')' : '')).join(' · ') || 'sin supervisor registrado') +
    ' · Al elegir el recurso se completan la patente y el contacto con lo cargado en el recurso (puedes corregirlos). El supervisor también puede hacerlo desde la App Bitácora.</div>';
  if (!eqs.length) return inswVista_(h + '<div class="tb-vacio">Esta empresa no tiene GPS entregados. Usa 📦 Entrega masiva.</div>');
  h += '<div class="insw-scroll" style="max-height:60vh;"><table class="insw-tabla insw-ancha gpsw-emp-tabla"><thead><tr><th>Código</th><th>Serie</th><th>Recurso asignado</th><th>Área</th><th>Patente</th><th>Contacto</th><th>Celular</th><th>Cargo</th><th>Estado</th><th></th></tr></thead><tbody>' +
    (l.map(g => { const e = G.ed[g.id] || gpswOrigEd_(g), mod = !!G.ed[g.id], rec = recs.find(r => r.id === e.recurso_id);
      return '<tr data-gpswfila="' + inswEsc_(g.id) + '" class="' + (!e.recurso_id ? 'gpsw-sin' : '') + (mod ? ' gpsw-mod' : '') + '">' +   // xss-ok: clases fijas según condición; id con inswEsc_
        '<td><a href="#" data-gpsweq="' + inswEsc_(g.id) + '"><b>' + inswEsc_((g.tipo === 'spot' ? '🧍 ' : '🚙 ') + g.id) + '</b></a></td><td>' + inswEsc_(g.serie) + '</td>' +
        '<td><select data-gpswed="recurso_id" data-eq="' + inswEsc_(g.id) + '">' + opcionesRec(g, e.recurso_id) + '</select>' + (!e.recurso_id ? '<div class="gpsw-falta">⚠️ Falta el recurso</div>' : '') + '</td>' +   // xss-ok: opciones armadas con inswEsc_
        '<td class="gpsw-area">' + inswEsc_(rec ? rec.area_nombre || '' : (e.recurso_id ? g.area_nombre || '' : '')) + '</td>' +
        '<td>' + (g.tipo === 'teltonika' ? '<input data-gpswed="patente" data-eq="' + inswEsc_(g.id) + '" value="' + inswEsc_(e.patente) + '" placeholder="ABCD-12" style="width:90px;">' : '<span class="insw-nota">—</span>') + '</td>' +   // xss-ok: condición; valores con inswEsc_
        '<td><input data-gpswed="contacto_nombre" data-eq="' + inswEsc_(g.id) + '" value="' + inswEsc_(e.contacto_nombre) + '" style="width:150px;"></td>' +
        '<td><input data-gpswed="contacto_telefono" data-eq="' + inswEsc_(g.id) + '" value="' + inswEsc_(e.contacto_telefono) + '" inputmode="tel" style="width:110px;"></td>' +
        '<td><input data-gpswed="cargo" data-eq="' + inswEsc_(g.id) + '" value="' + inswEsc_(e.cargo) + '" list="gpsw-dl-cargo-emp" style="width:110px;"></td>' +
        '<td>' + gpswChip_(g.estado) + '</td>' +   // xss-ok: gpswChip_ escapa por dentro
        '<td><button class="turnos-btn insw-azul" data-gpswguardar="' + inswEsc_(g.id) + '"' + (mod ? '' : ' disabled') + '>💾</button></td></tr>'; }).join('') ||   // xss-ok: condición del disabled; id con inswEsc_
      '<tr><td colspan="10" class="insw-nota" style="text-align:center;padding:20px;">Todos los GPS de la empresa tienen recurso. ✅</td></tr>') + '</tbody></table></div>' +
    '<datalist id="gpsw-dl-cargo-emp"><option value="Supervisor"><option value="Jefe de Brigada"><option value="Conductor"><option value="Vigía"><option value="Jefe de Faena"></datalist>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;"><span class="insw-nota" id="gpsw-ed-n" style="margin-right:auto;align-self:center;">' + (nEd ? Number(nEd) + ' GPS con cambios sin guardar' : 'Sin cambios') + '</span>' +   // xss-ok: condición; número con Number
    '<button class="turnos-btn" id="gpsw-descartar"' + (nEd ? '' : ' disabled') + '>Descartar</button><button class="turnos-btn insw-azul" id="gpsw-guardar-todo"' + (nEd ? '' : ' disabled') + '>💾 Guardar cambios</button></div>';   // xss-ok: condiciones del disabled
  inswVista_(h);
}
// Cambio en una fila: al elegir el recurso se proponen patente / contacto del recurso; la fila queda marcada hasta guardar
function gpswEditar_(t) {
  const G = gpswEstado_(), C = G.empDatos[G.emp]; if (!C) return;
  const id = t.dataset.eq, campo = t.dataset.gpswed, g = (C.d.equipos || []).find(x => x.id === id); if (!g) return;
  const e = G.ed[id] || gpswOrigEd_(g);
  e[campo] = t.value.trim();
  const fila = document.querySelector('tr[data-gpswfila="' + CSS.escape(id) + '"]');
  if (campo === 'recurso_id') {
    const r = (C.d.recursos || []).find(x => x.id === e.recurso_id);
    if (r) {
      if (g.tipo === 'teltonika' && r.patente) e.patente = r.patente;
      if (r.contacto_nombre) e.contacto_nombre = r.contacto_nombre;
      if (r.contacto_telefono) e.contacto_telefono = r.contacto_telefono;
    }
    if (fila) {
      ['patente', 'contacto_nombre', 'contacto_telefono'].forEach(k => { const inp = fila.querySelector('[data-gpswed="' + k + '"]'); if (inp) inp.value = e[k] || ''; });
      const ar = fila.querySelector('.gpsw-area'); if (ar) ar.textContent = r ? r.area_nombre || '' : '';
      const fa = fila.querySelector('.gpsw-falta'); if (fa) fa.style.display = e.recurso_id ? 'none' : '';
      fila.classList.toggle('gpsw-sin', !e.recurso_id);
    }
  }
  const o = gpswOrigEd_(g), igual = Object.keys(o).every(k => String(o[k] || '') === String(e[k] || ''));
  if (igual) delete G.ed[id]; else G.ed[id] = e;
  if (fila) { fila.classList.toggle('gpsw-mod', !igual); const b = fila.querySelector('[data-gpswguardar]'); if (b) b.disabled = igual; }
  const n = Object.keys(G.ed).length, tx = document.getElementById('gpsw-ed-n');
  if (tx) tx.textContent = n ? n + ' GPS con cambios sin guardar' : 'Sin cambios';
  ['gpsw-guardar-todo', 'gpsw-descartar'].forEach(k => { const b = document.getElementById(k); if (b) b.disabled = !n; });
}
async function gpswGuardarRecursos_(ids) {
  const G = gpswEstado_(), C = G.empDatos[G.emp]; ids = (ids || []).filter(id => G.ed[id]); if (!ids.length || !C) return;
  const bt = document.getElementById('gpsw-guardar-todo'); if (bt) { bt.disabled = true; bt.textContent = 'Guardando…'; }
  const malos = []; let ok = 0;
  for (const id of ids) {
    const e = G.ed[id], g = (C.d.equipos || []).find(x => x.id === id);
    const p = { id: inswUuid_(), equipo_id: id, recurso_id: e.recurso_id || null, contacto_nombre: e.contacto_nombre || null, contacto_telefono: e.contacto_telefono || null,
      cargo: e.cargo || null, origen_app: 'web' };
    if (g && g.tipo === 'teltonika') p.patente = e.patente || null;
    const { error } = await supabaseClient.rpc('gps_actualizar_recurso', { p });
    if (error) malos.push(id + ': ' + error.message); else { ok++; delete G.ed[id]; }
  }
  if (ok) mostrarToast_('✅ ' + ok + ' GPS actualizado' + (ok === 1 ? '' : 's'));
  if (malos.length) alert('No se pudieron guardar:\n' + malos.join('\n'));
  delete G.empDatos[G.emp];
  await cargarGpsWeb_(); renderInsumos_();
}

/* ── 📊 TABLERO POR EMPRESA (12-12-2026) ───────────────────────────────────────────────────────────────────────────────
 * GPS entregados a cada EESS (operativos + por devolver), cuántos ya tienen recurso y cuántos no. Los sin recurso se destacan y se listan
 * abajo; «Actualizar →» abre 🏢 GPS por empresa con esa empresa. Sale de v_gps_equipos (no necesita el SQL 223 para mostrarse). */
function gpswResumenEmpresas_() {
  const W = inswEstado_(), G = gpswEstado_(), emps = (W.datos && W.datos.empresas) || [], m = new Map();
  (G.equipos || []).filter(gpswAsignado_).forEach(g => {
    const k = gpswMayus_(g.empresa_nombre) || '(SIN EMPRESA)';
    if (!m.has(k)) { const e = emps.find(x => x.id === g.empresa_id) || emps.find(x => gpswMayus_(x.nombre) === k);
      m.set(k, { nombre: e ? e.nombre : (g.empresa_nombre || '(sin empresa)'), id: e ? e.id : '', total: 0, tel: 0, spot: 0, con: 0, sin: 0, dev: 0, sinLista: [] }); }
    const r = m.get(k); r.total++; r[g.tipo === 'spot' ? 'spot' : 'tel']++; if (g.estado === 'por_devolver') r.dev++;
    if (g.recurso_id) r.con++; else { r.sin++; r.sinLista.push(g); }
  });
  return [...m.values()].sort((a, b) => b.sin - a.sin || a.nombre.localeCompare(b.nombre, 'es'));
}
function gpswPintarTablero_() {
  const lista = gpswResumenEmpresas_(), tot = k => lista.reduce((s, r) => s + r[k], 0);
  const T = tot('total'), con = tot('con'), sin = tot('sin'), pct = T ? Math.round(con * 100 / T) : 0;
  const kpi = (v, t, c) => '<div class="mon-kpi" style="--c:' + colorSeguro_(c) + '"><b>' + inswEsc_(v) + '</b><span>' + inswEsc_(t) + '</span></div>';   // xss-ok: parámetros de la flecha; inswEsc_ / colorSeguro_
  let h = gpswSubTabs_() + '<div class="mon-kpis">' + kpi(T, 'GPS entregados a empresas', '#0F172A') + kpi(con, 'Con recurso asignado', '#16A34A') +   // xss-ok: argumentos de kpi(), que escapa por dentro
    kpi(sin, 'Sin recurso · por actualizar', sin ? '#DC2626' : '#94A3B8') + kpi(pct + ' %', 'Con recurso', pct >= 90 ? '#16A34A' : pct >= 60 ? '#D97706' : '#DC2626') + kpi(lista.length, 'Empresas con GPS', '#2563EB') + '</div>';   // xss-ok: argumentos de kpi(), que escapa por dentro
  if (!lista.length) return inswVista_(h + '<div class="tb-vacio">Aún no hay GPS entregados a empresas.</div>');
  h += '<div class="insw-scroll"><table class="insw-tabla insw-ancha"><thead><tr><th>Empresa (EESS)</th><th>Entregados</th><th>🚙 Teltonika</th><th>🧍 Spot</th><th>✅ Con recurso</th><th>⚠️ Sin recurso</th><th style="min-width:140px;">Avance</th><th>Por devolver</th><th></th></tr></thead><tbody>' +
    lista.map(r => { const p = r.total ? Math.round(r.con * 100 / r.total) : 0;
      return '<tr class="' + (r.sin ? 'gpsw-sin' : '') + '"><td><b>' + inswEsc_(r.nombre) + '</b></td><td>' + Number(r.total) + '</td><td>' + Number(r.tel) + '</td><td>' + Number(r.spot) + '</td>' +   // xss-ok: clase fija según condición; números con Number
        '<td>' + Number(r.con) + '</td><td>' + (r.sin ? '<b class="gpsw-rojo">' + Number(r.sin) + '</b>' : '0') + '</td>' +   // xss-ok: condición; número con Number
        '<td><div class="gpsw-barra"><i style="width:' + Number(p) + '%;"></i></div><span class="insw-nota">' + Number(p) + ' %</span></td><td>' + (r.dev ? Number(r.dev) : '') + '</td>' +   // xss-ok: condición; números con Number
        '<td>' + (r.id ? '<button class="turnos-btn' + (r.sin ? ' insw-azul' : '') + '" data-gpswiremp="' + inswEsc_(r.id) + '"' + (r.sin ? ' data-solosin="1"' : '') + '>' + (r.sin ? 'Actualizar →' : 'Ver →') + '</button>' : '<span class="insw-nota">no está en el catálogo de empresas</span>') + '</td></tr>'; }).join('') +   // xss-ok: condiciones; id con inswEsc_
    '<tr class="tot"><td>Total</td><td>' + Number(T) + '</td><td>' + Number(tot('tel')) + '</td><td>' + Number(tot('spot')) + '</td><td>' + Number(con) + '</td><td>' + Number(sin) + '</td><td>' + Number(pct) + ' %</td><td>' + Number(tot('dev')) + '</td><td></td></tr></tbody></table></div>';
  const sinL = []; lista.forEach(r => r.sinLista.forEach(g => sinL.push({ g, r })));
  if (sinL.length) {
    sinL.sort((a, b) => a.r.nombre.localeCompare(b.r.nombre, 'es') || (Number(b.g.dias_asignado) || 0) - (Number(a.g.dias_asignado) || 0));
    h += '<b style="display:block;margin:14px 0 6px;color:#B91C1C;">⚠️ GPS entregados que aún no tienen recurso (' + Number(sinL.length) + ') · hay que actualizarlos</b>' +
      '<div class="insw-scroll" style="max-height:40vh;"><table class="insw-tabla insw-ancha"><thead><tr><th>Código</th><th>Serie</th><th>Empresa</th><th>Área</th><th>Contacto</th><th>Entregado</th><th>Días</th><th></th></tr></thead><tbody>' +
      sinL.map(({ g, r }) => '<tr class="gpsw-sin"><td><a href="#" data-gpsweq="' + inswEsc_(g.id) + '"><b>' + inswEsc_((g.tipo === 'spot' ? '🧍 ' : '🚙 ') + g.id) + '</b></a></td><td>' + inswEsc_(g.serie) + '</td>' +
        '<td>' + inswEsc_(r.nombre) + '</td><td>' + inswEsc_(g.area_nombre || '') + '</td><td>' + inswEsc_([g.contacto_nombre, g.contacto_telefono].filter(Boolean).join(' · ')) + '</td>' +
        '<td>' + inswEsc_(g.asignado_en ? inswDia_(g.asignado_en) : '') + '</td><td>' + (g.dias_asignado != null ? Number(g.dias_asignado) : '') + '</td>' +   // xss-ok: condición; número con Number
        '<td>' + (r.id ? '<button class="turnos-btn" data-gpswiremp="' + inswEsc_(r.id) + '" data-solosin="1">Asignar recurso →</button>' : '') + '</td></tr>').join('') + '</tbody></table></div>';   // xss-ok: condición; id con inswEsc_
  }
  inswVista_(h);
}

/* ── 📦 ENTREGA MASIVA (12-12-2026, SQL 223) ───────────────────────────────────────────────────────────────────────────
 * Varios GPS DISPONIBLES a una empresa en un paso: rango «TK-137 al TK-146» o casillas. Contacto y quien recibe = supervisor de la
 * empresa por defecto. RPC gps_asignar_lote (todos o ninguno). El recurso de cada GPS se informa después en 🏢 GPS por empresa. */
function gpswFormLote_() {
  const W = inswEstado_(), G = gpswEstado_();
  const emps = ((W.datos && W.datos.empresas) || []).filter(e => e.activo !== false);
  const L = { tipo: 'teltonika', sel: new Set(), tocado: {} };
  const ov = inswModal_('<div class="insw-modal-h"><b style="font-size:17px;">📦 Entrega masiva de GPS a una empresa</b><button class="turnos-btn" data-inswcerrar="1">✕</button></div>' +
    '<div class="insw-form"><label>EESS (empresa) *<select id="gpswl-emp"><option value="">Elige la empresa…</option>' + emps.map(e => '<option value="' + inswEsc_(e.id) + '">' + inswEsc_(e.nombre) + '</option>').join('') + '</select></label>' +   // xss-ok: valores con inswEsc_
    '<label>Tipo de GPS<select id="gpswl-tipo"><option value="teltonika">🚙 Teltonika (TK)</option><option value="spot">🧍 Spot (SP)</option></select></label></div>' +
    '<div class="insw-filtros" style="margin-top:8px;"><b>Rango:</b><label>Desde <input id="gpswl-desde" placeholder="TK-137" style="width:100px;"></label><label>Hasta <input id="gpswl-hasta" placeholder="TK-146" style="width:100px;"></label>' +
    '<button class="turnos-btn" id="gpswl-rango">✔ Marcar el rango</button><button class="turnos-btn" id="gpswl-todos">Todos los disponibles</button><button class="turnos-btn" id="gpswl-ninguno">Ninguno</button></div>' +
    '<div class="insw-nota" id="gpswl-cuenta" style="margin:4px 0;"></div><div class="gpsw-lote-grid" id="gpswl-lista"></div>' +
    '<div class="insw-form" style="margin-top:10px;"><label id="gpswl-sup-w" style="display:none;">Supervisor de la empresa<select id="gpswl-sup"></select></label>' +
    '<label>Cargo del contacto<input id="gpswl-cargo" value="Supervisor"></label><label>Nombre contacto<input id="gpswl-cont"></label><label>Contacto celular<input id="gpswl-tel" inputmode="tel"></label>' +
    '<label>Quién recibe (opcional en la web)<input id="gpswl-nom" autocomplete="off"></label><label>RUT de quien recibe<input id="gpswl-rut" autocomplete="off" placeholder="12.345.678-9"></label>' +
    '<label>Fecha de entrega<input type="date" id="gpswl-fecha" max="' + inswHoy_() + '" value="' + inswHoy_() + '"></label><label>Ubicación<input id="gpswl-ubic" value="FAENA DE RELACIONAMIENTO"></label></div>' +
    '<div class="insw-form" style="grid-template-columns:1fr;margin-top:8px;"><label>Observación<input id="gpswl-obs" maxlength="300"></label></div>' +
    '<div class="insw-nota" style="margin-top:6px;">Solo se entregan GPS disponibles. El recurso de cada uno se asigna después en 🏢 GPS por empresa (o lo hace el supervisor en la App Bitácora).</div>' +
    '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;"><button class="turnos-btn" data-inswcerrar="1">Cancelar</button><button class="turnos-btn insw-azul" id="gpswl-guardar" disabled>💾 Entregar</button></div>');
  const $o = s => ov.querySelector(s), c = ov.querySelector('.insw-modal-c');
  const disp = () => (G.equipos || []).filter(g => g.tipo === L.tipo && g.estado === 'disponible').sort((a, b) => gpswNumero_(a.id) - gpswNumero_(b.id) || String(a.id).localeCompare(String(b.id)));
  const pintarLista = () => {
    const l = disp();
    $o('#gpswl-lista').innerHTML = l.map(g => '<label class="' + (L.sel.has(g.id) ? 'on' : '') + '"><input type="checkbox" data-gpswl="' + inswEsc_(g.id) + '"' + (L.sel.has(g.id) ? ' checked' : '') + '>' + inswEsc_(g.id) + '</label>').join('') ||   // xss-ok: condiciones de clase / checked; id con inswEsc_
      '<div class="insw-nota">No hay ' + inswEsc_(L.tipo === 'spot' ? 'Spot' : 'Teltonika') + ' disponibles.</div>';
    contar();
  };
  const contar = () => {
    const s = [...L.sel].sort((a, b) => gpswNumero_(a) - gpswNumero_(b)), emp = emps.find(e => e.id === $o('#gpswl-emp').value);
    $o('#gpswl-cuenta').textContent = disp().length + ' disponible(s) · ' + s.length + ' elegido(s)' + (s.length ? ': ' + (s.length > 12 ? s.slice(0, 6).join(', ') + ' … ' + s.slice(-3).join(', ') : s.join(', ')) : '');
    const b = $o('#gpswl-guardar'); b.disabled = !s.length || !emp; b.textContent = '💾 Entregar ' + (s.length || '') + ' GPS' + (emp ? ' a ' + emp.nombre : '');
  };
  const ponSup = idx => {   // supervisor idx (0 = el primero) de la empresa elegida: contacto y quien recibe, salvo lo que el usuario ya escribió
    const sups = gpswSupsDe_($o('#gpswl-emp').value), w = $o('#gpswl-sup-w'), sel = $o('#gpswl-sup');
    idx = Math.min(Number(idx) || 0, Math.max(0, sups.length - 1));
    w.style.display = sups.length > 1 ? '' : 'none';
    sel.innerHTML = sups.map((s, j) => '<option value="' + Number(j) + '"' + (j === idx ? ' selected' : '') + '>' + inswEsc_(s.nombre + (s.telefono ? ' · ' + s.telefono : '')) + '</option>').join('');   // xss-ok: condición del selected; texto con inswEsc_
    const s = sups[idx] || null;
    [['#gpswl-cont', s && s.nombre], ['#gpswl-tel', s && s.telefono], ['#gpswl-nom', s && s.nombre]].forEach(([q, val]) => { if (!L.tocado[q]) $o(q).value = val || ''; });
  };
  pintarLista();
  c.onchange = ev => {
    const t = ev.target;
    if (t.dataset.gpswl) { if (t.checked) L.sel.add(t.dataset.gpswl); else L.sel.delete(t.dataset.gpswl); t.parentElement.classList.toggle('on', t.checked); return contar(); }
    if (t.id === 'gpswl-tipo') { L.tipo = t.value; L.sel.clear(); $o('#gpswl-desde').placeholder = L.tipo === 'spot' ? 'SP-001' : 'TK-137'; $o('#gpswl-hasta').placeholder = L.tipo === 'spot' ? 'SP-010' : 'TK-146'; return pintarLista(); }
    if (t.id === 'gpswl-emp') { ponSup(0); return contar(); }
    if (t.id === 'gpswl-sup') { L.tocado = {}; return ponSup(t.value); }
  };
  c.oninput = ev => { if (['gpswl-cont', 'gpswl-tel', 'gpswl-nom'].includes(ev.target.id)) L.tocado['#' + ev.target.id] = !!ev.target.value; };
  c.onclick = async ev => {
    const t = ev.target;
    if (t.closest('#gpswl-todos')) { disp().forEach(g => L.sel.add(g.id)); return pintarLista(); }
    if (t.closest('#gpswl-ninguno')) { L.sel.clear(); return pintarLista(); }
    if (t.closest('#gpswl-rango')) {
      const a = gpswNumero_($o('#gpswl-desde').value), b = gpswNumero_($o('#gpswl-hasta').value || $o('#gpswl-desde').value);
      if (isNaN(a) || isNaN(b)) { mostrarToast_('Escribe el rango, ej.: desde TK-137 hasta TK-146'); return; }
      const lo = Math.min(a, b), hi = Math.max(a, b), pref = L.tipo === 'spot' ? 'SP' : 'TK';
      const enRango = (G.equipos || []).filter(g => g.tipo === L.tipo && gpswNumero_(g.id) >= lo && gpswNumero_(g.id) <= hi);
      const ok = enRango.filter(g => g.estado === 'disponible'), no = enRango.filter(g => g.estado !== 'disponible');
      ok.forEach(g => L.sel.add(g.id)); pintarLista();
      const faltan = []; for (let n = lo; n <= hi && faltan.length < 20; n++) if (!enRango.some(g => gpswNumero_(g.id) === n)) faltan.push(pref + '-' + String(n).padStart(3, '0'));
      if (no.length || faltan.length) alert('Rango ' + pref + '-' + lo + ' a ' + pref + '-' + hi + ': se marcaron ' + ok.length + ' disponible(s).' +
        (no.length ? '\nNo disponibles (no se incluyen): ' + no.map(g => g.id + ' (' + ((GPSW_ESTADOS[g.estado] || {}).t || g.estado) + (g.empresa_nombre ? ' · ' + g.empresa_nombre : '') + ')').join(', ') : '') +
        (faltan.length ? '\nNo existen: ' + faltan.join(', ') : ''));
      else mostrarToast_('✔ ' + ok.length + ' GPS marcados');
      return;
    }
    if (t.closest('#gpswl-guardar')) {
      const v = s => $o(s).value.trim(), emp = emps.find(e => e.id === v('#gpswl-emp')), ids = [...L.sel].sort((x, y) => gpswNumero_(x) - gpswNumero_(y));
      if (!emp || !ids.length) return;
      if (!confirm('¿Entregar ' + ids.length + ' GPS a ' + emp.nombre + '?\n' + ids.join(', '))) return;
      const fecha = v('#gpswl-fecha');
      const p = { lote_id: inswUuid_(), empresa_id: emp.id, items: ids.map(id => ({ id: inswUuid_(), equipo_id: id })), cargo: v('#gpswl-cargo') || null,
        contacto_nombre: v('#gpswl-cont') || null, contacto_telefono: v('#gpswl-tel') || null, recibe_nombre: v('#gpswl-nom') || null, recibe_rut: v('#gpswl-rut') || null,
        ubicacion: v('#gpswl-ubic') || null, observacion: v('#gpswl-obs') || null, origen_app: 'web',
        fecha: !fecha || fecha === inswHoy_() ? new Date().toISOString() : new Date(fecha + 'T12:00:00').toISOString() };
      const b = $o('#gpswl-guardar'); b.disabled = true; b.textContent = 'Entregando…';
      const { data, error } = await supabaseClient.rpc('gps_asignar_lote', { p });
      if (error) {
        alert('No se pudo entregar: ' + (/gps_asignar_lote|schema cache|PGRST20/i.test(error.message || '') ? 'falta ejecutar 223_gps_entrega_masiva_y_recursos.sql en Supabase.' : error.message));
        contar(); return;
      }
      ov.classList.remove('show');
      mostrarToast_('✅ ' + ((data && data.asignados) || ids.length) + ' GPS entregados a ' + emp.nombre);
      G.vista = 'empresa'; G.emp = emp.id; G.soloSin = false; G.ed = {};
      await cargarGpsWeb_(); renderInsumos_();
    }
  };
}

// ── Hojas del Excel: las mismas columnas que el Excel de control (TELTONIKAS_SPOTS.xlsx) + historial
function gpswHojasExcel_(hoja) {
  const G = gpswEstado_(), eqs = (G.equipos || []).slice().sort((a, b) => (Number(a.numero) || 9999) - (Number(b.numero) || 9999) || String(a.id).localeCompare(String(b.id)));
  const est = g => ((GPSW_ESTADOS[g.estado] || {}).t || g.estado || '').toUpperCase();
  hoja(eqs.filter(g => g.tipo === 'teltonika').map(g => ({ 'N°': g.numero || '', 'TIPO DE GPS': g.modelo || '', 'CÓDIGO HG': g.serie, 'CODIFICACIÓN CMPC': g.id,
    'ÁREA RELACIONAMIENTO': g.area_nombre || '', 'EESS T 26-27': g.empresa_nombre || '', 'CLAVE T 26-27': g.recurso_clave || '', 'ESTADO': est(g), 'OBSERVACIONES': g.ubicacion || '',
    'CARGO': g.cargo || '', 'NOMBRE CONTACTO': g.contacto_nombre || '', 'CONTACTO CELULAR': g.contacto_telefono || '', 'PATENTE': g.patente || '', 'VALIDACIÓN HELIGRAFICS': g.validacion_hg || '',
    'ASIGNADO DESDE': g.asignado_en ? inswDia_(g.asignado_en) : '' })), 'GPS-Teltonikas');
  hoja(eqs.filter(g => g.tipo === 'spot').map(g => ({ 'TIPO DE GPS': g.modelo || '', 'N° IDENTIFICACIÓN': g.serie, 'CODIFICACIÓN CMPC': g.id, 'ÁREA RELACIONAMIENTO': g.area_nombre || '',
    'EESS T 26-27': g.empresa_nombre || '', 'CLAVE T 26-27': g.recurso_clave || '', 'ESTADO': est(g), 'OBS': g.ubicacion || '', 'OBS ESTADO': g.condicion || '',
    'ACTUALIZACIÓN': g.ultimo_movimiento ? inswFecha_(g.ultimo_movimiento) : '' })), 'GPS-Spots');
  hoja((G.movs || []).map(m => ({ Fecha: inswFecha_(m.fecha), 'Código CMPC': m.equipo_id, Tipo: GPSW_TIPOS[m.equipo_tipo] || m.equipo_tipo || '', Serie: m.equipo_serie || '',
    Movimiento: GPSW_MOVS[m.tipo] || m.tipo, 'Estado antes': (GPSW_ESTADOS[m.estado_antes] || {}).t || '', 'Estado después': (GPSW_ESTADOS[m.estado_despues] || {}).t || '',
    EESS: m.empresa_nombre || '', Clave: m.recurso_clave || '', Área: m.area_nombre || '', Cargo: m.cargo || '', Contacto: m.contacto_nombre || '', Celular: m.contacto_telefono || '',
    Patente: m.patente || '', 'Recibe / devuelve': m.recibe_nombre || '', RUT: m.recibe_rut || '', Firma: m.firma_ruta ? 'Sí' : '', Fotos: (m.fotos || []).length,
    Condición: m.condicion || '', Ubicación: m.ubicacion || '', Observación: m.observacion || '', Registró: m.creado_por_nombre || '', Origen: m.origen_app })), 'GPS historial');
  // 📊 Tablero por empresa (12-12-2026): entregados, con recurso y sin recurso
  hoja(gpswResumenEmpresas_().map(r => ({ Empresa: r.nombre, Entregados: r.total, Teltonika: r.tel, Spot: r.spot, 'Con recurso': r.con, 'Sin recurso': r.sin,
    '% con recurso': r.total ? Math.round(r.con * 100 / r.total) : 0, 'Por devolver': r.dev, 'GPS sin recurso': r.sinLista.map(g => g.id).join(', ') })), 'GPS por empresa');
}
