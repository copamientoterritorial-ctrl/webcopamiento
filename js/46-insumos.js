/* ==================== 📦 INSUMOS · ENTREGAS A LAS EESS (07-12-2026, SQL 216) — SOLO ADMINISTRADOR ====================
 * Tablero web del módulo de insumos que se registra en la App Prevención (menú 📦 Insumos, v1.10.0):
 *   📦 Stock ............ disponible / prestado / entregado por insumo y talla (v_ins_stock) + KPI.
 *   🏢 Por empresa ...... lo entregado (neto de devoluciones) y lo prestado a cada EESS, por insumo.
 *   ⏳ Préstamos abiertos  préstamos con unidades por devolver (vencidos en rojo según la fecha comprometida).
 *   🗂️ Historial ........ todos los movimientos con filtros; ficha con fotos y firma (bucket privado ins-fotos, URL firmada 1 h) y ⛔ Anular.
 *   ⚙️ Stock y catálogo .. ingreso / ajuste de stock desde la web y catálogo de insumos (tallas, emoji, activo).
 * Escritura SOLO por RPC: ins_registrar (atómica, no deja stock negativo), ins_anular, ins_guardar_insumo. Excel con 5 hojas.
 * Menú: Planificador CMPC ▾ › 📦 Insumos (tab-insumos en MENU_MODULOS). Vista 'insumos' en mostrarVista_ (js/13). */

const INSW_BUCKET = 'ins-fotos';
const INSW_TIPOS = {
  ingreso:    { t: '➕ Ingreso', c: '#16A34A' },
  ajuste:     { t: '⚖️ Ajuste', c: '#64748B' },
  entrega:    { t: '📤 Entrega', c: '#2563EB' },
  prestamo:   { t: '🔁 Préstamo', c: '#D97706' },
  devolucion: { t: '↩️ Devolución', c: '#7C3AED' },
};
const INSW_VISTAS = [['stock', '📦 Stock'], ['empresas', '🏢 Por empresa'], ['prestamos', '⏳ Préstamos abiertos'], ['historial', '🗂️ Historial'], ['admin', '⚙️ Ingreso de stock y catálogo']];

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
        const m = e.target.closest('[data-inswmov]'); if (m) return inswAbrirFicha_(m.dataset.inswmov);
        const emp = e.target.closest('[data-inswemp]'); if (emp) { W.vista = 'historial'; W.f.empresa = emp.dataset.inswemp; W.f.tipo = ''; return renderInsumos_(); }
        if (e.target.closest('#insw-guardar-stock')) return inswGuardarStock_();
        if (e.target.closest('#insw-limpiar-stock')) { W.ajuste.cant = {}; return inswPintarAdmin_(); }
        const ed = e.target.closest('[data-inswcat]'); if (ed) return inswEditarInsumo_(ed.dataset.inswcat);
        if (e.target.closest('#insw-cat-nuevo')) return inswEditarInsumo_('');
      });
      c.addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.inswf) { W.f[t.dataset.inswf] = t.type === 'checkbox' ? t.checked : t.value; return inswPintarHistorial_(); }
        if (t.dataset.inswcant) { const v = parseInt(t.value, 10); if (v) W.ajuste.cant[t.dataset.inswcant] = v; else delete W.ajuste.cant[t.dataset.inswcant]; return inswPintarAdmin_(); }
        if (t.id === 'insw-aj-tipo') { W.ajuste.tipo = t.value; return inswPintarAdmin_(); }
        if (t.id === 'insw-aj-motivo') { W.ajuste.motivo = t.value; return; }
        const doc = { 'insw-doc-tipo': 'doc_tipo', 'insw-doc-num': 'doc_numero', 'insw-doc-prov': 'doc_proveedor', 'insw-doc-fecha': 'doc_fecha' }[t.id];
        if (doc) { W.ajuste[doc] = t.value; if (doc === 'doc_tipo') inswPintarAdmin_(); return; }
        if (t.id === 'insw-doc-arch') { W.ajuste.archivo = t.files && t.files[0] || null; return; }
      });
      c.addEventListener('input', e => {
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
    } finally { W.cargando = null; }
    renderInsumos_();
  })();
  return W.cargando;
}

function renderInsumos_() {
  const W = inswEstado_(), c = document.getElementById('insw-cuerpo'); if (!c || !W.datos) return;
  const est = document.getElementById('insw-estado');
  if (est) est.textContent = W.error ? '⚠️ Error' : 'Datos de las ' + inswFecha_(W.en).slice(11);
  c.innerHTML = '<div class="insw-tabs">' + INSW_VISTAS.map(([k, t]) => '<button data-inswv="' + k + '" class="' + (W.vista === k ? 'on' : '') + '">' + t +
      (k === 'prestamos' ? ' <span class="insw-bd">' + inswPrestamos_().length + '</span>' : '') + '</button>').join('') + '</div>' +
    (W.error ? '<div class="insw-aviso">' + inswEsc_(W.error) + '</div>' : '') + '<div id="insw-vista"></div>';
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
    '<div class="insw-nota">' + (esAj ? 'Escribe la diferencia: positiva suma, negativa resta (no puede quedar bajo 0).' : 'Escribe cuántas unidades llegan de cada talla.') + ' Las series de los GPS se registran en la App.</div>' +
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
    '<label>Tipo<select id="inswc-cat">' + [['ropa', 'Ropa'], ['botas', 'Botas'], ['gps', 'GPS'], ['otro', 'Otro']].map(([k, t]) => '<option value="' + k + '"' + (i.categoria === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label>Tallas (separadas por coma; vacío = sin talla)<input id="inswc-tallas" value="' + inswEsc_((i.tallas || []).join(', ')) + '" placeholder="S, M, L, XL"></label>' +
    '<label>Orden<input id="inswc-orden" type="number" value="' + (i.orden || 100) + '"></label>' +
    '<label class="chk"><input type="checkbox" id="inswc-serie"' + (i.usa_serie ? ' checked' : '') + '> Lleva número de serie (GPS)</label>' +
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
    XLSX.writeFile(wb, 'insumos_entregas_' + inswHoy_() + '.xlsx');
  } catch (e) { alert('No se pudo generar el Excel: ' + (e.message || e)); }
}
