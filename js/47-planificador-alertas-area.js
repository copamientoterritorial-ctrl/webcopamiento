/* ==================== 🧭 PLANIFICADOR DE ALERTAS POR ÁREA (Gestión SIG ▾, 13-12-2026) — SOLO ADMINISTRADOR ====================
 * Réplica de CONSULTA del Planificador de Alertas a nivel de ÁREA DE RELACIONAMIENTO (se elige el área, no una comuna), con la misma
 * lógica del Planificador por comuna: escenarios 🟢 Normal / 🟡 Amarilla / 🔴 Roja que se encienden y apagan, simbología, ventana de
 * cada ruta y nivel de copamiento.
 *   · 🌲 Rutas CMPC de TODAS las comunas del área (planes_contingencia ámbito comuna + planificacion_recursos_geojson), con color por
 *     TIPO DE RECURSO (el mismo del interruptor CMPC, colorTipoModoCmpc_) y filtro por tipo.
 *   · 🔗 Rutas de recursos internos: la línea asociada a cada recurso del área (planificacion_recursos.recurso_ref_id, SQL 79), aunque
 *     esté planificada en una comuna de otra área, y la lista de recursos SIN ruta en el escenario Normal.
 *   · 🚓 Rutas SIGEI del área (área homologada del catastro rutas_patrullaje, mismas reglas que Descargas geográficas: dgAreasVigentes_).
 *   · 🏛️ Otras instituciones (apagada al inicio), 📍 recursos (puntos) y 🏘️ comunas del área, con gris fuera del área.
 *   · Copamiento del área = kpi_copamiento_area (SQL 139) y de cada comuna = resumen_comunas_prevencion (SQL 145): el número de todo el sistema.
 * No edita: «📍 Abrir en el Planificador» lleva a la comuna y «✏️ Editar en modo Área» abre el Planificador de Alertas con el interruptor ÁREA.
 * Usa funciones de módulos anteriores: dgLeerTodo_, dgLotes_, dgGeom_, dgKmGeom_, dgAreasVigentes_ (js/34), featuresAreaRelacionamiento_ /
 * activarModoArea_ (js/15), colorTipoModoCmpc_ (js/26), esInstitucionCmpc_ (js/20), obtenerResumenCopamiento_ (js/02). */

const AA_ESC = [['Verde', '🟢'], ['Amarilla', '🟡'], ['Roja', '🔴']];
const AA_DASH = { Verde: null, Amarilla: '10,6', Roja: '2,7' };   // patrón de línea por escenario (se ven varios a la vez)
const AA_COLOR_SIGEI = '#C026D3';
const AA_COLOR_COMUNAS = ['#2563EB', '#D97706', '#059669', '#DB2777', '#0891B2', '#7C3AED', '#65A30D', '#DC2626', '#0D9488', '#9333EA', '#CA8A04', '#4F46E5'];
const AA_CAPAS = [
  { k: 'cmpc', nom: '🌲 Rutas CMPC (color por tipo)', color: '#16A34A', on: true },
  { k: 'recint', nom: '🔗 Rutas de recursos internos', color: '#0EA5E9', on: true },
  { k: 'sigei', nom: '🚓 Rutas SIGEI del área', color: AA_COLOR_SIGEI, on: true },
  { k: 'otras', nom: '🏛️ Otras instituciones', color: '#64748B', on: false },
  { k: 'recursos', nom: '📍 Recursos (puntos)', color: '#2563EB', on: false },
  { k: 'comunas', nom: '🏘️ Límites de las comunas', color: '#7C3AED', on: true },
];
const AA_SEL = 'id, plan_id, tipo_geometria, tipo_recurso, descripcion, geom_geojson, institucion_id, recurso_ref_id, recurso_ref_clave, recurso_ref_codigo, instituciones(nombre, color_hex)';
const AA_TTL_MS = 5 * 60e3;

function puedeAlertasArea_() { return !!(state.perfil && state.perfil.perfil === 'Administrador') && !state.simulacion; }

function aaEstado_() {
  if (!state.aa) state.aa = { area: '', esc: { Verde: true, Amarilla: false, Roja: false }, capas: {}, tiposOff: {}, base: null, datos: {},
    mapa: null, capasMapa: null, tok: 0, sinRutaTodos: false, comAbiertas: false };
  AA_CAPAS.forEach(c => { if (state.aa.capas[c.k] == null) state.aa.capas[c.k] = c.on; });
  return state.aa;
}
const aaNum_ = (n, d) => (Number(n) || 0).toLocaleString('es-CL', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
const aaPct_ = v => v == null || v === '' || isNaN(Number(v)) ? '—' : aaNum_(v, Number(v) % 1 ? 1 : 0) + ' %';
const aaEscIco_ = e => (AA_ESC.find(x => x[0] === e) || ['', '⚪'])[1];
const aaTipoK_ = t => normalizarTipoTexto_(t || '').toUpperCase().replace(/\s+/g, ' ').trim() || 'SIN TIPO';
function aaEstadoTxt_(t) { const el = document.getElementById('aa-estado'); if (el) el.textContent = t; }

/** Barra de carga sobre el mapa (null = ocultar). */
function aaProg_(pct, txt) {
  const el = document.getElementById('aa-prog'); if (!el) return;
  if (pct == null) { el.classList.remove('activo'); return; }
  el.classList.add('activo');
  const p = Math.max(1, Math.min(100, Math.round(pct)));
  el.querySelector('.aa-prog-pct').textContent = p + '%';
  el.querySelector('.aa-prog-barra em').style.width = p + '%';
  if (txt) el.querySelector('.aa-prog-txt').textContent = txt;
}

async function abrirAlertasArea_() {
  const A = aaEstado_();
  if (!document.getElementById('aa-mapa')) aaArmarPantalla_();
  setTimeout(() => { if (A.mapa) A.mapa.invalidateSize(); }, 80);
  try { await aaCargarBase_(); }
  catch (e) {
    console.error('Planificador por Área:', e);
    aaEstadoTxt_('Error');
    document.getElementById('aa-lado').innerHTML = '<div class="tb-vacio">⚠️ No se pudieron leer las áreas: ' + escapeHtml_(e.message || String(e)) + '</div>';
    return;
  }
  aaPoblarAreas_();
  if (A.area) aaSeleccionarArea_(A.area);
  else aaPintarInicio_();
}

function aaArmarPantalla_() {
  const A = aaEstado_(), panel = document.getElementById('alertasarea-panel');
  panel.innerHTML =
    '<div class="pat-toolbar"><div class="pat-toolbar-left"><strong>🧭 Planificador de Alertas por Área</strong>' +
      '<span class="turnos-estado">Solo Administrador · consulta</span>' +
      '<select id="aa-area" class="admin-search aa-area-sel" title="Área de relacionamiento"></select></div>' +
      '<div class="pat-toolbar-right" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<span class="turnos-estado" id="aa-estado">—</span>' +
        '<button class="turnos-btn" id="aa-recargar" title="Volver a leer el área desde la base">🔄 Actualizar</button>' +
        '<button class="turnos-btn" id="aa-modo-area" title="Abrir el Planificador de Alertas con el interruptor ÁREA encendido para editar">✏️ Editar en modo Área</button>' +
        '<button class="turnos-btn" id="aa-excel" title="Resumen por comuna y listado de rutas en Excel">⬇️ Descargar Excel</button>' +
      '</div></div>' +
    '<div class="aa-cuerpo"><div class="aa-mapa-caja"><div id="aa-mapa"></div>' +
      '<div class="aa-esc" id="aa-esc">' + AA_ESC.map(([e, i]) => '<button type="button" data-aa-esc="' + escapeHtml_(e) + '">' + i + ' ' + escapeHtml_(nombreEscenario_(e)) + '</button>').join('') + '</div>' +
      '<div class="aa-prog" id="aa-prog"><div class="aa-prog-fila"><span class="cc-spin"></span><b class="aa-prog-txt">Cargando…</b><span class="aa-prog-pct">0%</span></div>' +
      '<div class="aa-prog-barra"><em></em></div></div></div>' +
      '<div class="aa-lado" id="aa-lado"><div class="tb-vacio">Cargando…</div></div></div>';
  // Mapa propio (no comparte capas con el Planificador por comuna). Bases Esri (OSM bloquea y CARTO pide clave).
  const esri = s => 'https://server.arcgisonline.com/ArcGIS/rest/services/' + s + '/MapServer/tile/{z}/{y}/{x}';
  A.mapa = L.map('aa-mapa', { zoomControl: true, attributionControl: false }).setView([-37.8, -72.6], 7);
  const bases = {
    '🗺️ Topográfico': L.tileLayer(esri('World_Topo_Map'), { maxZoom: 19 }),
    '🛰️ Satélite': L.tileLayer(esri('World_Imagery'), { maxZoom: 19 }),
    '⬜ Gris claro': L.tileLayer(esri('Canvas/World_Light_Gray_Base'), { maxZoom: 16 }),
  };
  bases['🗺️ Topográfico'].addTo(A.mapa);
  L.control.layers(bases, null, { position: 'topright', collapsed: true }).addTo(A.mapa);
  [['aaMascara', 330, true], ['aaComunas', 360, true], ['aaOtras', 405, false], ['aaSigei', 410, false], ['aaCmpc', 420, false],
   ['aaRecint', 430, false], ['aaRecursos', 450, false]].forEach(([n, z, sinClic]) => {
    A.mapa.createPane(n); A.mapa.getPane(n).style.zIndex = z;
    if (sinClic) A.mapa.getPane(n).style.pointerEvents = 'none';
  });
  A.capasMapa = { mascara: L.layerGroup().addTo(A.mapa) };
  AA_CAPAS.forEach(c => { A.capasMapa[c.k] = L.layerGroup().addTo(A.mapa); });
  // Eventos (delegados: sin onclick en línea)
  document.getElementById('aa-area').addEventListener('change', e => aaSeleccionarArea_(e.target.value));
  document.getElementById('aa-recargar').addEventListener('click', async () => {
    try { await aaCargarBase_(true); } catch (e) { mostrarToast_('No se pudo actualizar: ' + (e.message || e)); return; }
    aaPoblarAreas_();
    if (A.area) aaSeleccionarArea_(A.area, true);
  });
  document.getElementById('aa-modo-area').addEventListener('click', aaAbrirModoArea_);
  document.getElementById('aa-excel').addEventListener('click', aaDescargarExcel_);
  document.getElementById('aa-esc').addEventListener('click', e => {
    const b = e.target.closest('[data-aa-esc]'); if (!b) return;
    A.esc[b.dataset.aaEsc] = !A.esc[b.dataset.aaEsc];
    aaPintar_(false);
  });
  A.mapa.getContainer().addEventListener('click', e => {
    const b = e.target.closest('[data-aa-ir]'); if (!b) return;
    e.preventDefault(); aaIrAComuna_(b.dataset.aaIr);
  });
  const lado = document.getElementById('aa-lado');
  lado.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.aaCapa) { A.capas[t.dataset.aaCapa] = t.checked; aaPintar_(false); return; }
    if (t.dataset.aaTipo) { if (t.checked) delete A.tiposOff[t.dataset.aaTipo]; else A.tiposOff[t.dataset.aaTipo] = true; aaPintar_(false); }
  });
  lado.addEventListener('click', e => {
    const b = e.target.closest('[data-aa-accion]'); if (!b) return;
    const acc = b.dataset.aaAccion, v = b.dataset.v || '';
    if (acc === 'area') aaSeleccionarArea_(v);
    else if (acc === 'ir') aaIrAComuna_(v);
    else if (acc === 'zoom') aaEncuadrarComuna_(v);
    else if (acc === 'tipos') { const D = A.datos[A.area]; A.tiposOff = {}; if (v === 'ninguno' && D) aaTiposCmpc_(D).forEach(t => { A.tiposOff[t.k] = true; }); aaPintar_(false); }
    else if (acc === 'sinruta') { A.sinRutaTodos = !A.sinRutaTodos; aaPintarLado_(); }
    else if (acc === 'encuadrar') aaEncuadrarArea_();
  });
  A.armado = true;
}

/** Áreas vigentes, comunas por área, catastro SIGEI y recursos (una vez; 10 min en memoria). */
async function aaCargarBase_(forzar) {
  const A = aaEstado_();
  if (A.base && !forzar && Date.now() - A.base.en < 10 * 60e3) return A.base;
  aaEstadoTxt_('Leyendo áreas…');
  const [areasH, ac, rutasCat, recursos] = await Promise.all([
    dgLeerTodo_(() => supabaseClient.from('area_homologacion').select('*').order('id_area')),
    dgLeerTodo_(() => supabaseClient.from('v_area_comunas_admin').select('area, area_norm, id_comuna')),
    dgLeerTodo_(() => supabaseClient.from('rutas_patrullaje').select('id, id_area, area_nombre, id_comuna').order('id')),
    dgLeerTodo_(() => supabaseClient.from('recursos_disponibles_area_geojson')
      .select('id, codigo_ref, clave_radial, nombre_recurso, tipo_recurso, empresa, area, sector, id_comuna, comuna, lat, lng')),
  ]);
  A.base = { V: dgAreasVigentes_(areasH), ac, rutasCat, recursos, en: Date.now() };
  if (forzar) A.datos = {};
  aaEstadoTxt_('—');
  return A.base;
}

function aaPoblarAreas_() {
  const A = state.aa, sel = document.getElementById('aa-area'); if (!sel || !A.base) return;
  const grupos = {};
  A.base.V.lista.forEach(a => { const s = String(a.subgerencia || 'Sin subgerencia').toUpperCase(); (grupos[s] = grupos[s] || []).push(a); });
  sel.innerHTML = '<option value="">🧭 Elige un área…</option>' + Object.keys(grupos).sort().map(s =>   // xss-ok: s y grupos[s] son claves internas; cada valor va con escapeHtml_
    '<optgroup label="Subgerencia ' + escapeHtml_(aTitulo_(s)) + '">' +
    grupos[s].sort((a, b) => String(a.area).localeCompare(String(b.area), 'es')).map(a =>
      '<option value="' + escapeHtml_(a.id_area) + '">' + escapeHtml_(aTitulo_(a.area)) + '</option>').join('') + '</optgroup>').join('');
  sel.value = A.area && A.base.V.porId[Number(A.area)] ? A.area : '';
}

/** Sin área elegida: botones por área (agrupados por subgerencia). */
function aaPintarInicio_() {
  const A = state.aa, lado = document.getElementById('aa-lado'); if (!lado || !A.base) return;
  Object.values(A.capasMapa || {}).forEach(g => g.clearLayers());
  const grupos = {};
  A.base.V.lista.forEach(a => { const s = String(a.subgerencia || 'Sin subgerencia').toUpperCase(); (grupos[s] = grupos[s] || []).push(a); });
  lado.innerHTML = '<div class="aa-bloque"><div class="aa-tit">Elige un área de relacionamiento<small>Verás las rutas CMPC de todas sus comunas, ' +
    'las rutas SIGEI del área y las rutas de los recursos internos, por escenario.</small></div></div>' +
    Object.keys(grupos).sort().map(s => '<div class="aa-bloque"><b>Subgerencia ' + escapeHtml_(aTitulo_(s)) + '</b><div class="aa-areas">' +   // xss-ok: s y grupos[s] son claves internas; cada valor va con escapeHtml_
      grupos[s].sort((a, b) => String(a.area).localeCompare(String(b.area), 'es')).map(a =>
        '<button type="button" data-aa-accion="area" data-v="' + escapeHtml_(a.id_area) + '">🧭 ' + escapeHtml_(aTitulo_(a.area)) + '</button>').join('') +
      '</div></div>').join('');
  aaPintarEscenarios_();
}

async function aaSeleccionarArea_(idArea, forzar) {
  const A = aaEstado_();
  A.area = String(idArea || '');
  const sel = document.getElementById('aa-area'); if (sel) sel.value = A.area;
  if (!A.area) { aaPintarInicio_(); return; }
  const h = A.base && A.base.V.porId[Number(A.area)];
  if (!h) { aaPintarInicio_(); return; }
  const tok = ++A.tok;
  const guardado = A.datos[A.area];
  if (guardado && !forzar && Date.now() - guardado.en < AA_TTL_MS) { aaPintar_(true); return; }
  document.getElementById('aa-lado').innerHTML = '<div class="tb-vacio">Leyendo el área ' + escapeHtml_(aTitulo_(h.area)) + '…</div>';
  Object.values(A.capasMapa).forEach(g => g.clearLayers());
  aaEstadoTxt_('Cargando…');
  try {
    const D = await aaCargarArea_(h, tok);
    if (!D || tok !== A.tok) return;
    A.datos[A.area] = D;
    A.tiposOff = {};
    aaPintar_(true);
    aaEstadoTxt_('Datos de ' + new Date(D.en).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }));
    aaCargarCopArea_(D, h);
  } catch (e) {
    console.error('Planificador por Área:', e);
    if (tok !== A.tok) return;
    aaProg_(null); aaEstadoTxt_('Error');
    document.getElementById('aa-lado').innerHTML = '<div class="tb-vacio">⚠️ ' + escapeHtml_(e.message || String(e)) + '</div>';
  }
}

/** Lee todo lo del área: comunas, planes, entidades planificadas, rutas de los recursos, SIGEI, límites y sectores. */
async function aaCargarArea_(h, tok) {
  const A = state.aa, B = A.base, vigente = () => tok === A.tok;
  const clave = h.clave || areaClave_(h.area);
  aaProg_(3, 'Comunas del área…');
  const nums = new Set(B.ac.filter(x => (x.area_norm || areaClave_(x.area)) === clave || areaClave_(x.area) === areaClave_(h.area)).map(x => Number(x.id_comuna)));
  const comunas = (state.comunas || []).filter(c => nums.has(Number(c.id_comuna))).sort((a, b) => String(a.comuna).localeCompare(String(b.comuna), 'es'));
  const slugs = comunas.map(c => c.id), enArea = new Set(slugs);
  const nomCom = slug => ((state.comunas || []).find(c => c.id === slug) || {}).comuna || slug || '';
  // Planes de las comunas del área (los 3 escenarios; activo = false NO significa sin uso: no se filtra por activo)
  const planes = slugs.length ? await dgLeerTodo_(() => supabaseClient.from('planes_contingencia').select('id, escenario, comuna_id').eq('ambito', 'comuna').in('comuna_id', slugs)) : [];
  if (!vigente()) return null;
  const planDe = {}; planes.forEach(p => { planDe[p.id] = p; });
  aaProg_(8, 'Rutas y entidades planificadas…');
  const ents = await dgLotes_(planes.map(p => p.id), 8,
    lote => supabaseClient.from('planificacion_recursos_geojson').select(AA_SEL).in('plan_id', lote),
    f => aaProg_(8 + f * 47, 'Rutas y entidades planificadas… ' + Math.round(f * 100) + '%'));
  if (!vigente()) return null;
  // Recursos internos del área (referencia_recursos con un área vigente = esta) y sus rutas asociadas en cualquier comuna
  const recursos = B.recursos.filter(r => { const a = B.V.deNombre(r.area); return a && Number(a.id_area) === Number(h.id_area); });
  aaProg_(56, 'Rutas de los recursos internos…');
  const idsEnt = new Set(ents.map(e => e.id));
  const deRecursos = recursos.length ? await dgLotes_(recursos.map(r => r.id), 25,
    lote => supabaseClient.from('planificacion_recursos_geojson').select(AA_SEL).in('recurso_ref_id', lote),
    f => aaProg_(56 + f * 14, 'Rutas de los recursos internos… ' + Math.round(f * 100) + '%')) : [];
  if (!vigente()) return null;
  const fuera = deRecursos.filter(e => !idsEnt.has(e.id));
  const planesFaltan = [...new Set(fuera.map(e => e.plan_id).filter(id => id && !planDe[id]))];
  if (planesFaltan.length) {
    (await dgLotes_(planesFaltan, 100, lote => supabaseClient.from('planes_contingencia').select('id, escenario, comuna_id').in('id', lote)))
      .forEach(p => { planDe[p.id] = p; });
  }
  // Rutas SIGEI del área (área homologada del catastro; sin área vigente quedan fuera, como en Descargas geográficas)
  aaProg_(72, 'Rutas SIGEI del área…');
  const idsSigei = B.rutasCat.filter(r => { const a = B.V.deRuta(r); return a && Number(a.id_area) === Number(h.id_area); }).map(r => r.id);
  const sigei = idsSigei.length ? await dgLotes_(idsSigei, 40,
    lote => supabaseClient.from('v_rutas_patrullaje').select('id, nombre_ruta, alias, tipo_recurso, actividad, tipo_movil, km, empresa, sector, comuna, id_comuna, geometry').in('id', lote),
    f => aaProg_(72 + f * 16, 'Rutas SIGEI del área… ' + Math.round(f * 100) + '%')) : [];
  if (!vigente()) return null;
  aaProg_(89, 'Límites de las comunas y del área…');
  const [limites, sectores, cop] = await Promise.all([
    slugs.length ? dgLotes_(slugs, 15, lote => supabaseClient.from('v_comunas_limite').select('id, comuna, geometry').in('id', lote)) : [],
    featuresAreaRelacionamiento_(h.area),
    obtenerResumenCopamiento_().catch(e => { console.warn('Planificador por Área: copamiento no disponible', e); return {}; }),
  ]);
  if (!vigente()) return null;
  // Normalización de las entidades planificadas
  const recPorId = {}; recursos.forEach(r => { recPorId[r.id] = r; });
  const items = ents.concat(fuera).map(e => {
    const g = dgGeom_(e.geom_geojson), p = planDe[e.plan_id];
    if (!g || !p || !p.escenario) return null;
    const inst = e.instituciones || {};
    const fig = /LineString/.test(g.type) ? 'ruta' : /Polygon/.test(g.type) ? 'area' : 'punto';
    const rec = e.recurso_ref_id != null ? recPorId[e.recurso_ref_id] || null : null;
    return { id: e.id, esc: p.escenario, comunaId: p.comuna_id, comuna: nomCom(p.comuna_id), enArea: enArea.has(p.comuna_id), g, fig,
      km: fig === 'ruta' ? dgKmGeom_(g) : 0, inst: inst.nombre || 'Institución', color: inst.color_hex || '#64748B',
      cmpc: esInstitucionCmpc_({ nombre: inst.nombre }), tipo: e.tipo_recurso || '', desc: e.descripcion || '', rec,
      interno: !!rec && fig === 'ruta',
      recClave: rec ? (rec.clave_radial || rec.codigo_ref || '') : (e.recurso_ref_clave || e.recurso_ref_codigo || '') };
  }).filter(Boolean);
  // Ruta Normal de cada recurso interno (SQL 79: la ruta de un recurso es su línea del escenario Normal)
  const rutaNormal = {};
  items.forEach(x => { if (x.interno && x.esc === 'Verde') (rutaNormal[x.rec.id] = rutaNormal[x.rec.id] || []).push(x); });
  const sigeiN = sigei.map(r => ({ r, g: dgGeom_(r.geometry), km: r.km != null ? Number(r.km) : 0 })).filter(x => x.g);
  sigeiN.forEach(x => { if (!x.km) x.km = dgKmGeom_(x.g); });
  aaProg_(100, '✅ Listo');
  setTimeout(() => aaProg_(null), 900);
  return { h, comunas, items, recursos, rutaNormal, sigei: sigeiN, limites, sectores, cop: cop || {}, copArea: null, en: Date.now() };
}

/** Copamiento del ÁREA (zona de incendios del trienio de todas sus comunas, misma REGLA A; SQL 139). En segundo plano. */
async function aaCargarCopArea_(D, h) {
  try {
    const { data, error } = await supabaseClient.rpc('kpi_copamiento_area', { p_area: h.area, p_nivel: 3, p_buffer_influencia_m: BUFFER_INFLUENCIA_M });
    D.copArea = error ? { error: error.message } : (data || []);
  } catch (e) { D.copArea = { error: e.message || String(e) }; }
  if (state.aa.datos[state.aa.area] === D) aaPintarLado_();
}

/* ---------- Dibujo ---------- */
function aaPintar_(encuadrar) {
  const A = state.aa, D = A.datos[A.area];
  aaPintarEscenarios_();
  if (!D) return;
  aaPintarMapa_(D);
  aaPintarLado_();
  if (encuadrar) aaEncuadrarArea_();
}
function aaPintarEscenarios_() {
  const A = state.aa;
  document.querySelectorAll('#aa-esc [data-aa-esc]').forEach(b => b.classList.toggle('on', !!A.esc[b.dataset.aaEsc]));
}

/** Capa Leaflet de una geometría (línea, área o punto) con el patrón del escenario. */
function aaCapa_(g, esc, color, peso, opac, pane, relleno, interactiva) {
  return L.geoJSON(g, {
    pane, interactive: interactiva !== false,
    style: { color, weight: peso, opacity: opac, dashArray: AA_DASH[esc] || null, fillColor: color, fillOpacity: relleno || 0, lineCap: 'round' },
    pointToLayer: (f, ll) => L.circleMarker(ll, { pane, radius: 6, color: '#fff', weight: 2, fillColor: color, fillOpacity: 0.95 }),
  });
}
function aaFigTxt_(x) { return x.fig === 'ruta' ? 'Ruta · ' + aaNum_(x.km, 1) + ' km' : x.fig === 'area' ? 'Área' : 'Punto'; }
function aaPopupItem_(x) {
  return '<div class="popup-title"><span class="aa-sw" style="background:' + colorSeguro_(x.color) + '"></span>' + escapeHtml_(x.inst) +
      ' <span class="aa-pop-esc">(' + escapeHtml_(aaEscIco_(x.esc) + ' ' + nombreEscenario_(x.esc)) + ')</span></div>' +
    '<div class="popup-row">🏷️ ' + escapeHtml_(aTitulo_(x.tipo || 'Sin tipo')) + ' · ' + escapeHtml_(aaFigTxt_(x)) + '</div>' +
    '<div class="popup-row">🏘️ Comuna: <b>' + escapeHtml_(x.comuna || '—') + '</b>' + (x.enArea ? '' : ' <small>(otra área)</small>') + '</div>' +
    (x.desc ? '<div class="popup-row" style="margin-top:4px;">' + escapeHtml_(x.desc) + '</div>' : '') +
    (x.recClave ? '<div class="popup-row">🔗 Recurso asociado: <b>' + escapeHtml_(x.recClave) + '</b>' +
      (x.rec ? ' · ' + escapeHtml_(aTitulo_(x.rec.tipo_recurso || '')) + (x.rec.empresa ? ' · ' + escapeHtml_(x.rec.empresa) : '') : '') + '</div>' : '') +
    (x.comunaId ? '<div class="popup-actions"><button class="popup-btn" data-aa-ir="' + escapeHtml_(x.comunaId) + '">📍 Abrir en el Planificador de ' + escapeHtml_(x.comuna) + '</button></div>' : '');
}
function aaPopupSigei_(s) {
  const r = s.r;
  return '<div class="popup-title"><span class="aa-sw" style="background:' + colorSeguro_(AA_COLOR_SIGEI) + '"></span>🚓 Ruta SIGEI</div>' +
    '<div class="popup-row"><b>' + escapeHtml_(r.nombre_ruta || r.alias || r.id) + '</b>' + (r.alias && r.nombre_ruta ? ' · ' + escapeHtml_(r.alias) : '') + '</div>' +
    '<div class="popup-row">🏘️ ' + escapeHtml_(r.comuna || '—') + ' · Sector: ' + escapeHtml_(r.sector || '—') + '</div>' +
    '<div class="popup-row">📏 ' + escapeHtml_(aaNum_(s.km, 1)) + ' km · ' + escapeHtml_(aTitulo_(r.tipo_recurso || r.actividad || '—')) +
      (r.tipo_movil ? ' · ' + escapeHtml_(r.tipo_movil) : '') + '</div>' +
    (r.empresa ? '<div class="popup-row">🏢 ' + escapeHtml_(r.empresa) + '</div>' : '');
}
function aaPopupRecurso_(r, conRuta) {
  return '<div class="popup-title"><span class="aa-sw" style="background:' + colorSeguro_(colorTipoModoCmpc_(r.tipo_recurso)) + '"></span>' +
      escapeHtml_(r.clave_radial || r.codigo_ref || 'Recurso') + '</div>' +
    '<div class="popup-row">' + escapeHtml_(aTitulo_(r.tipo_recurso || '')) + (r.codigo_ref ? ' · ' + escapeHtml_(r.codigo_ref) : '') + '</div>' +
    '<div class="popup-row">🏘️ ' + escapeHtml_(r.comuna || '—') + ' · Sector: ' + escapeHtml_(r.sector || '—') + '</div>' +
    (r.empresa ? '<div class="popup-row">🏢 ' + escapeHtml_(r.empresa) + '</div>' : '') +
    '<div class="popup-row" style="margin-top:4px;">' + (conRuta ? '🟢 Con ruta en el escenario Normal' : '🔴 Sin ruta en el escenario Normal') + '</div>';
}

function aaPintarMapa_(D) {
  const A = state.aa, M = A.capasMapa;
  Object.values(M).forEach(g => g.clearLayers());
  const escOn = e => !!A.esc[e];
  // Gris fuera del área (polígono del mundo con un hueco por cada sector del área; sin sectores, la unión de las comunas)
  const aLL = an => an.map(p => [p[1], p[0]]);
  let huecos = [];
  (D.sectores || []).forEach(ft => poligonosDeGeometria_(ft.geometry).forEach(p => { if (p && p[0]) huecos.push(aLL(p[0])); }));
  if (!huecos.length) D.limites.forEach(c => poligonosDeGeometria_(dgGeom_(c.geometry)).forEach(p => { if (p && p[0]) huecos.push(aLL(p[0])); }));
  if (huecos.length) {
    const mundo = [[-89, -179.9], [-89, 179.9], [89, 179.9], [89, -179.9]];
    L.polygon([mundo, ...huecos], { pane: 'aaMascara', interactive: false, stroke: false, fillColor: '#475569', fillOpacity: 0.25 }).addTo(M.mascara);
    (D.sectores || []).forEach(ft => L.geoJSON(ft.geometry, { pane: 'aaMascara', interactive: false,
      style: { color: '#0284C7', weight: 1.6, opacity: 0.7, fill: false } }).addTo(M.mascara));
  }
  // 🏘️ Comunas del área: un color por comuna y su nombre
  if (A.capas.comunas) D.limites.slice().sort((a, b) => String(a.comuna).localeCompare(String(b.comuna), 'es')).forEach((c, i) => {
    const g = dgGeom_(c.geometry); if (!g) return;
    const color = AA_COLOR_COMUNAS[i % AA_COLOR_COMUNAS.length];
    const capa = L.geoJSON(g, { pane: 'aaComunas', interactive: false, style: { color, weight: 1.3, opacity: 0.8, dashArray: '5,6', fillColor: color, fillOpacity: 0.05 } }).addTo(M.comunas);
    try {
      L.marker(capa.getBounds().getCenter(), { pane: 'aaComunas', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'aa-comuna-etq', html: '<span>' + escapeHtml_(aTitulo_(c.comuna)) + '</span>', iconSize: [0, 0] }) }).addTo(M.comunas);   // xss-ok: el nombre va con escapeHtml_; M.comunas es la capa
    } catch (e) {}
  });
  // 🏛️ Otras instituciones (color de la institución, más tenue)
  if (A.capas.otras) D.items.filter(x => x.enArea && !x.cmpc && !x.interno && escOn(x.esc)).forEach(x =>
    aaCapa_(x.g, x.esc, x.color, 2.4, 0.65, 'aaOtras', 0.1).bindPopup(aaPopupItem_(x)).addTo(M.otras));   // xss-ok: aaPopupItem_ escapa por dentro; x.g es la geometría
  // 🌲 CMPC por tipo de recurso. Con «Rutas de recursos internos» encendida, las rutas asociadas a un recurso se dibujan allí (no dos veces).
  if (A.capas.cmpc) D.items.filter(x => x.enArea && x.cmpc && escOn(x.esc) && !A.tiposOff[aaTipoK_(x.tipo)] && !(A.capas.recint && x.interno))
    .forEach(x => {
      const c = colorTipoModoCmpc_(x.tipo);
      aaCapa_(x.g, x.esc, c, 3.4, 0.92, 'aaCmpc', 0.14).bindPopup(aaPopupItem_(x))   // xss-ok: aaPopupItem_ escapa por dentro; x.g es la geometría
        .bindTooltip(escapeHtml_(aTitulo_(x.tipo || 'CMPC') + (x.km ? ' · ' + aaNum_(x.km, 1) + ' km' : '')), { sticky: true, direction: 'top', className: 'ruta-hover-tip', opacity: 1 })
        .addTo(M.cmpc);
    });
  // 🔗 Rutas de recursos internos: borde blanco + color del tipo del recurso, con su clave radial al pasar el mouse
  if (A.capas.recint) D.items.filter(x => x.interno && escOn(x.esc) && !A.tiposOff[aaTipoK_(x.rec.tipo_recurso || x.tipo)]).forEach(x => {
    const c = colorTipoModoCmpc_(x.rec.tipo_recurso || x.tipo);
    aaCapa_(x.g, null, '#FFFFFF', 7, 0.85, 'aaRecint', 0, false).addTo(M.recint);
    aaCapa_(x.g, x.esc, c, 4, 1, 'aaRecint').bindPopup(aaPopupItem_(x))   // xss-ok: aaPopupItem_ escapa por dentro; x.g es la geometría
      .bindTooltip(escapeHtml_((x.recClave || 'Recurso') + ' · ' + aTitulo_(x.rec.tipo_recurso || x.tipo || '') + ' · ' + aaNum_(x.km, 1) + ' km'), { sticky: true, direction: 'top', className: 'ruta-hover-tip', opacity: 1 })
      .addTo(M.recint);
  });
  // 🚓 Rutas SIGEI (no dependen del escenario)
  if (A.capas.sigei) D.sigei.forEach(s => {
    aaCapa_(s.g, null, AA_COLOR_SIGEI, 2.6, 0.85, 'aaSigei').bindPopup(aaPopupSigei_(s))   // xss-ok: aaPopupSigei_ escapa por dentro; s.g es la geometría
      .bindTooltip(escapeHtml_('🚓 ' + (s.r.nombre_ruta || s.r.alias || 'Ruta SIGEI') + ' · ' + aaNum_(s.km, 1) + ' km'), { sticky: true, direction: 'top', className: 'ruta-hover-tip', opacity: 1 })
      .addTo(M.sigei);
  });
  // 📍 Recursos (puntos): color del tipo; borde rojo = sin ruta en Normal
  if (A.capas.recursos) D.recursos.filter(r => r.lat != null && r.lng != null && !A.tiposOff[aaTipoK_(r.tipo_recurso)]).forEach(r => {
    const conRuta = !!D.rutaNormal[r.id];
    L.circleMarker([Number(r.lat), Number(r.lng)], { pane: 'aaRecursos', radius: 6.5, color: conRuta ? '#FFFFFF' : '#DC2626', weight: conRuta ? 2 : 3,
      fillColor: colorTipoModoCmpc_(r.tipo_recurso), fillOpacity: 0.95 })
      .bindPopup(aaPopupRecurso_(r, conRuta))
      .bindTooltip(escapeHtml_(r.clave_radial || r.codigo_ref || 'Recurso'), { direction: 'top', className: 'ruta-hover-tip', opacity: 1 })
      .addTo(M.recursos);
  });
}

function aaEncuadrarArea_() {
  const A = state.aa, D = A.datos[A.area]; if (!A.mapa || !D) return;
  let b = null;
  const sumar = g => { try { const lb = L.geoJSON(g).getBounds(); if (lb.isValid()) b = b ? b.extend(lb) : lb; } catch (e) {} };
  (D.sectores || []).forEach(ft => sumar(ft.geometry));
  if (!b) D.limites.forEach(c => sumar(dgGeom_(c.geometry)));
  if (b && b.isValid()) A.mapa.fitBounds(b, { padding: [30, 30] });
}
function aaEncuadrarComuna_(slug) {
  const A = state.aa, D = A.datos[A.area]; if (!A.mapa || !D) return;
  const c = D.limites.find(x => x.id === slug), g = c && dgGeom_(c.geometry);
  if (!g) { mostrarToast_('Esta comuna no tiene límite cargado.'); return; }
  try { A.mapa.fitBounds(L.geoJSON(g).getBounds(), { padding: [30, 30] }); } catch (e) {}
}

/* ---------- Panel lateral ---------- */
/** Tipos de recurso de CMPC (rutas en los escenarios encendidos + recursos internos), en el orden del sistema. */
function aaTiposCmpc_(D) {
  const A = state.aa, t = {};
  const sumar = (tipo, km, ruta) => {
    const k = aaTipoK_(tipo), e = t[k] = t[k] || { k, nombre: tipo || 'Sin tipo', rutas: 0, km: 0 };
    if (ruta) { e.rutas++; e.km += km; }
  };
  D.items.forEach(x => {
    if (!A.esc[x.esc]) return;
    if (x.interno) sumar(x.rec.tipo_recurso || x.tipo, x.km, true);
    else if (x.enArea && x.cmpc) sumar(x.tipo, x.km, x.fig === 'ruta');
  });
  D.recursos.forEach(r => sumar(r.tipo_recurso, 0, false));
  return Object.values(t).sort((a, b) => compararTipoRecurso_(a.nombre, b.nombre));
}
/** Totales de un escenario: rutas (n, km) de CMPC, de recursos internos y de otras instituciones, + puntos y áreas. */
function aaResumenEsc_(D, esc) {
  const it = D.items.filter(x => x.esc === esc);
  const suma = l => ({ n: l.length, km: l.reduce((s, x) => s + x.km, 0) });
  return {
    cmpc: suma(it.filter(x => x.enArea && x.cmpc && x.fig === 'ruta')),
    recint: suma(it.filter(x => x.interno)),
    otras: suma(it.filter(x => x.enArea && !x.cmpc && x.fig === 'ruta')),
    otrasFig: it.filter(x => x.enArea && x.fig !== 'ruta').length,
  };
}
function aaCopChips_(cop) {
  return '<span class="v" title="Normal">🟢 ' + escapeHtml_(aaPct_(cop.Verde)) + '</span><span class="a" title="Alerta Amarilla">🟡 ' + escapeHtml_(aaPct_(cop.Amarilla)) +
    '</span><span class="r" title="Alerta Roja">🔴 ' + escapeHtml_(aaPct_(cop.Roja)) + '</span>';
}

function aaPintarLado_() {
  const A = state.aa, D = A.datos[A.area], lado = document.getElementById('aa-lado');
  if (!lado || !D) return;
  const h = D.h, escOn = AA_ESC.filter(([e]) => A.esc[e]).map(([e]) => e);
  // Copamiento del área (SQL 139) y promedio simple de sus comunas
  let copHtml;
  if (D.copArea == null) copHtml = '<div class="aa-nota">Calculando el copamiento del área…</div>';
  else if (D.copArea.error) copHtml = '<div class="aa-nota">Copamiento del área no disponible: ' + escapeHtml_(D.copArea.error) + '</div>';   // xss-ok: condición; el texto va con escapeHtml_
  else {
    const c = {}; (D.copArea || []).forEach(k => { c[k.escenario] = k.pct_ameba; });
    copHtml = '<div class="aa-cop">' + aaCopChips_(c) + '</div><div class="aa-nota">Copamiento sobre la zona de incendios del trienio de todas las comunas del área (mismo cálculo del interruptor ÁREA).</div>';   // xss-ok: aaCopChips_ escapa por dentro
  }
  // Resumen por escenario
  const filasEsc = AA_ESC.map(([e, i]) => {
    const r = aaResumenEsc_(D, e);
    return '<tr' + (A.esc[e] ? ' class="on"' : '') + '><td>' + i + ' ' + escapeHtml_(nombreEscenario_(e)) + '</td>' +
      '<td class="num">' + escapeHtml_(aaNum_(r.cmpc.n)) + ' <small>' + escapeHtml_(aaNum_(r.cmpc.km, 1)) + ' km</small></td>' +
      '<td class="num">' + escapeHtml_(aaNum_(r.recint.n)) + ' <small>' + escapeHtml_(aaNum_(r.recint.km, 1)) + ' km</small></td>' +
      '<td class="num">' + escapeHtml_(aaNum_(r.otras.n)) + ' <small>' + escapeHtml_(aaNum_(r.otras.km, 1)) + ' km</small></td></tr>';
  }).join('');
  const kmSigei = D.sigei.reduce((s, x) => s + x.km, 0);
  // Conteos de capas para los escenarios encendidos
  const vis = x => A.esc[x.esc];
  const cuenta = {
    cmpc: D.items.filter(x => vis(x) && x.enArea && x.cmpc && x.fig === 'ruta').length,
    recint: D.items.filter(x => vis(x) && x.interno).length,
    sigei: D.sigei.length,
    otras: D.items.filter(x => vis(x) && x.enArea && !x.cmpc && !x.interno).length,
    recursos: D.recursos.filter(r => r.lat != null && r.lng != null).length,
    comunas: D.comunas.length,
  };
  // Tipos CMPC
  const tipos = aaTiposCmpc_(D);
  // Recursos internos con / sin ruta Normal
  const sinRuta = D.recursos.filter(r => !D.rutaNormal[r.id]).sort((a, b) => compararTipoRecurso_(a.tipo_recurso, b.tipo_recurso) ||
    String(a.clave_radial || a.codigo_ref || '').localeCompare(String(b.clave_radial || b.codigo_ref || ''), 'es'));
  const conRuta = D.recursos.length - sinRuta.length;
  const verSin = A.sinRutaTodos ? sinRuta : sinRuta.slice(0, 18);
  // Por comuna
  const porCom = aaPorComuna_(D);
  lado.innerHTML =
    '<div class="aa-bloque"><div class="aa-tit">🧭 ' + escapeHtml_(aTitulo_(h.area)) +
      '<small>Subgerencia ' + escapeHtml_(aTitulo_(h.subgerencia || '—')) + ' · ' + escapeHtml_(aaNum_(D.comunas.length)) + ' comuna(s) · ' +
      escapeHtml_(aaNum_(D.recursos.length)) + ' recurso(s) interno(s)</small></div>' + copHtml +   // xss-ok: copHtml ya viene armado con escapeHtml_
      '<div class="aa-acciones"><button type="button" class="aa-btn" data-aa-accion="encuadrar">🔍 Ver toda el área</button></div></div>' +
    '<div class="aa-bloque"><b>📊 Rutas por escenario</b><table class="aa-tabla"><thead><tr><th>Escenario</th><th class="num">CMPC</th>' +
      '<th class="num">Rec. internos</th><th class="num">Otras inst.</th></tr></thead><tbody>' + filasEsc + '</tbody></table>' +   // xss-ok: filasEsc ya viene armado con escapeHtml_
      '<div class="aa-nota">🚓 Rutas SIGEI del área: <b>' + escapeHtml_(aaNum_(D.sigei.length)) + '</b> · ' + escapeHtml_(aaNum_(kmSigei, 1)) + ' km (no dependen del escenario). ' +
      'Los escenarios se encienden arriba del mapa; con varios a la vez: Normal línea continua, Amarilla segmentada, Roja punteada.</div></div>' +
    '<div class="aa-bloque"><b>🗂️ Capas</b>' + (escOn.length ? '' : '<div class="aa-aviso">Enciende al menos un escenario arriba del mapa.</div>') +
      AA_CAPAS.map(c => '<label class="aa-capa"><input type="checkbox" data-aa-capa="' + escapeHtml_(c.k) + '"' + (A.capas[c.k] ? ' checked' : '') + '>' +   // xss-ok: variable del map; cada valor va con escapeHtml_ / colorSeguro_
        '<i style="background:' + colorSeguro_(c.color) + '"></i><span>' + escapeHtml_(c.nom) + '</span><em>' + escapeHtml_(aaNum_(cuenta[c.k])) + '</em></label>').join('') +
      '<div class="aa-nota">Con «Rutas de recursos internos» encendida, las rutas CMPC asociadas a un recurso se dibujan en esa capa (borde blanco), no dos veces.</div></div>' +
    '<div class="aa-bloque"><b>🌲 CMPC por tipo de recurso</b>' +
      (tipos.length ? tipos.map(t => '<label class="aa-capa"><input type="checkbox" data-aa-tipo="' + escapeHtml_(t.k) + '"' + (A.tiposOff[t.k] ? '' : ' checked') + '>' +   // xss-ok: variable del map; cada valor va con escapeHtml_ / colorSeguro_
        '<i style="background:' + colorSeguro_(colorTipoModoCmpc_(t.nombre)) + '"></i><span>' + escapeHtml_(aTitulo_(t.nombre)) + '</span><em>' +
        escapeHtml_(aaNum_(t.rutas)) + ' ruta' + (t.rutas === 1 ? '' : 's') + ' · ' + escapeHtml_(aaNum_(t.km, 1)) + ' km</em></label>').join('') +
        '<div class="aa-acciones"><button type="button" class="aa-btn" data-aa-accion="tipos" data-v="todos">Todos</button>' +
        '<button type="button" class="aa-btn" data-aa-accion="tipos" data-v="ninguno">Ninguno</button></div>'
        : '<div class="aa-nota">Sin rutas de CMPC en los escenarios encendidos.</div>') + '</div>' +
    '<div class="aa-bloque"><b>🔗 Recursos internos y su ruta (escenario Normal)</b>' +
      '<div class="aa-barra"><em style="width:' + escapeHtml_(String(D.recursos.length ? Math.round(conRuta * 100 / D.recursos.length) : 0)) + '%"></em></div>' +
      '<div class="aa-nota"><b>' + escapeHtml_(aaNum_(conRuta)) + '</b> de ' + escapeHtml_(aaNum_(D.recursos.length)) + ' recursos tienen ruta asociada en el escenario Normal.</div>' +
      (sinRuta.length ? '<div class="aa-sub">🔴 Sin ruta (' + escapeHtml_(aaNum_(sinRuta.length)) + ')</div><div class="aa-sinruta">' +
        verSin.map(r => '<span title="' + escapeHtml_(aTitulo_(r.tipo_recurso || '') + ' · ' + (r.comuna || '')) + '">' + escapeHtml_(r.clave_radial || r.codigo_ref || 'Recurso') + '</span>').join('') + '</div>' +
        (sinRuta.length > 18 ? '<div class="aa-acciones"><button type="button" class="aa-btn" data-aa-accion="sinruta">' + (A.sinRutaTodos ? 'Ver menos' : 'Ver los ' + escapeHtml_(aaNum_(sinRuta.length))) + '</button></div>' : '')
        : '') +
      '<div class="aa-nota">La ruta se asocia en el Planificador de la comuna › ✏️ Planificar › Escenario Normal › «Recurso asociado».</div></div>' +
    '<div class="aa-bloque"><b>🏘️ Por comuna</b><div class="aa-scroll"><table class="aa-tabla"><thead><tr><th>Comuna</th><th class="num" title="Copamiento Normal · Amarilla · Roja">Copamiento N · A · R</th>' +
      '<th class="num" title="Rutas CMPC Normal · Amarilla · Roja">CMPC N · A · R</th><th class="num">SIGEI</th><th></th></tr></thead><tbody>' +
      porCom.map(c => '<tr><td>' + escapeHtml_(c.comuna) + '</td>' +   // xss-ok: variable del map; cada valor va con escapeHtml_
        '<td class="num">' + escapeHtml_([c.cop.Verde, c.cop.Amarilla, c.cop.Roja].map(aaPct_).join(' · ')) + '</td>' +
        '<td class="num">' + escapeHtml_([c.cmpc.Verde, c.cmpc.Amarilla, c.cmpc.Roja].map(n => aaNum_(n)).join(' · ')) + '</td>' +
        '<td class="num">' + escapeHtml_(aaNum_(c.sigei)) + '</td>' +
        '<td class="aa-td-btn"><button type="button" class="aa-btn" data-aa-accion="zoom" data-v="' + escapeHtml_(c.id) + '" title="Acercar el mapa a la comuna">🔍</button>' +
        '<button type="button" class="aa-btn" data-aa-accion="ir" data-v="' + escapeHtml_(c.id) + '" title="Abrir en el Planificador de Alertas de la comuna">✏️</button></td></tr>').join('') +
      '</tbody></table></div><div class="aa-nota">Copamiento de cada comuna = el mismo número de Comunas Prioritarias y del Planificador. ✏️ abre el Planificador de la comuna para editar.</div></div>';
}

/** Filas por comuna del área: copamiento N·A·R, rutas CMPC por escenario y rutas SIGEI. */
function aaPorComuna_(D) {
  return D.comunas.map(c => {
    const copF = D.cop[c.id_comuna] || D.cop[Number(c.id_comuna)] || null;
    const cmpc = { Verde: 0, Amarilla: 0, Roja: 0 }, kmC = { Verde: 0, Amarilla: 0, Roja: 0 };
    D.items.forEach(x => { if (x.comunaId === c.id && x.cmpc && x.fig === 'ruta' && cmpc[x.esc] != null) { cmpc[x.esc]++; kmC[x.esc] += x.km; } });
    const sig = D.sigei.filter(s => Number(s.r.id_comuna) === Number(c.id_comuna));
    return { id: c.id, comuna: c.comuna, id_comuna: c.id_comuna,
      cop: copF ? { Verde: copF.pct_verde, Amarilla: copF.pct_amarilla, Roja: copF.pct_roja } : {},
      cmpc, kmC, sigei: sig.length, kmSigei: sig.reduce((s, x) => s + x.km, 0),
      recursos: D.recursos.filter(r => Number(r.id_comuna) === Number(c.id_comuna)).length };
  });
}

/* ---------- Navegación al Planificador por comuna ---------- */
async function aaIrAComuna_(slug) {
  if (!slug) return;
  if (hayModoTrabajoActivo_()) { mostrarToast_('🔒 Termina o cancela ' + nombreModoTrabajo_() + ' en el Planificador antes de cambiar de comuna.'); return; }
  try { if (state.areaActiva) await activarModoArea_(null); } catch (e) { console.warn(e); }
  mostrarVista_('mapa', 'planificador');
  if (state.activeComunaId !== slug) seleccionarComuna_(slug);
}
async function aaAbrirModoArea_() {
  const A = state.aa, D = A && A.datos[A.area];
  if (!D) { mostrarToast_('Elige primero un área.'); return; }
  if (hayModoTrabajoActivo_()) { mostrarToast_('🔒 Termina o cancela ' + nombreModoTrabajo_() + ' en el Planificador antes de cambiar de área.'); return; }
  if (!D.comunas.length) { mostrarToast_('Esta área no tiene comunas asignadas (Administración › Comunas por área).'); return; }
  // El texto del área tal como lo usa el selector 🧭 Área del encabezado (catálogo), para que el interruptor y el selector queden en sincronía
  const texto = areasDisponibles_().find(a => areaClave_(a) === areaClave_(D.h.area)) || D.h.area;
  mostrarVista_('mapa', 'planificador');
  try { await activarModoArea_(texto); }
  catch (e) { mostrarToast_('No se pudo abrir el modo Área: ' + (e.message || e)); }
}

/* ---------- Excel ---------- */
function aaDescargarExcel_() {
  const A = state.aa, D = A && A.datos[A.area];
  if (!D) { mostrarToast_('Elige primero un área.'); return; }
  if (typeof XLSX === 'undefined') { mostrarToast_('La librería de Excel no está disponible.'); return; }
  const r1 = n => Math.round((Number(n) || 0) * 10) / 10;
  const wb = XLSX.utils.book_new();
  const hoja = (filas, nombre) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.length ? filas : [{ Sin: 'datos' }]), nombre);
  hoja(aaPorComuna_(D).map(c => ({
    'Comuna': c.comuna,
    'Copamiento Normal %': c.cop.Verde != null ? Number(c.cop.Verde) : null,
    'Copamiento Amarilla %': c.cop.Amarilla != null ? Number(c.cop.Amarilla) : null,
    'Copamiento Roja %': c.cop.Roja != null ? Number(c.cop.Roja) : null,
    'Rutas CMPC Normal': c.cmpc.Verde, 'km CMPC Normal': r1(c.kmC.Verde),
    'Rutas CMPC Amarilla': c.cmpc.Amarilla, 'km CMPC Amarilla': r1(c.kmC.Amarilla),
    'Rutas CMPC Roja': c.cmpc.Roja, 'km CMPC Roja': r1(c.kmC.Roja),
    'Rutas SIGEI': c.sigei, 'km SIGEI': r1(c.kmSigei), 'Recursos internos': c.recursos,
  })), 'Por comuna');
  const filaItem = x => ({ 'Escenario': nombreEscenario_(x.esc), 'Comuna': x.comuna, 'Institución': x.inst, 'Tipo de recurso': x.tipo,
    'Figura': x.fig === 'ruta' ? 'Ruta' : x.fig === 'area' ? 'Área' : 'Punto', 'km': x.fig === 'ruta' ? r1(x.km) : null,
    'Recurso asociado': x.recClave || null, 'Descripción': x.desc || null });
  const ordenItem = (a, b) => AA_ESC.findIndex(e => e[0] === a.esc) - AA_ESC.findIndex(e => e[0] === b.esc) ||
    String(a.comuna).localeCompare(String(b.comuna), 'es') || compararTipoRecurso_(a.tipo, b.tipo);
  hoja(D.items.filter(x => x.enArea && x.cmpc).sort(ordenItem).map(filaItem), 'Rutas CMPC');
  hoja(D.recursos.slice().sort((a, b) => compararTipoRecurso_(a.tipo_recurso, b.tipo_recurso)).map(r => {
    const rutas = D.rutaNormal[r.id] || [];
    return { 'Clave radial': r.clave_radial || null, 'ID': r.codigo_ref || null, 'Tipo de recurso': r.tipo_recurso || null, 'Empresa': r.empresa || null,
      'Comuna': r.comuna || null, 'Sector': r.sector || null, 'Ruta en Normal': rutas.length ? 'Sí' : 'No',
      'km ruta Normal': rutas.length ? r1(rutas.reduce((s, x) => s + x.km, 0)) : null,
      'Comuna de la ruta': rutas.length ? [...new Set(rutas.map(x => x.comuna))].join(', ') : null };
  }), 'Recursos internos');
  hoja(D.sigei.map(s => ({ 'Ruta': s.r.nombre_ruta || null, 'Alias': s.r.alias || null, 'Comuna': s.r.comuna || null, 'Sector': s.r.sector || null,
    'Tipo de recurso': s.r.tipo_recurso || null, 'Actividad': s.r.actividad || null, 'Tipo de móvil': s.r.tipo_movil || null,
    'Empresa': s.r.empresa || null, 'km': r1(s.km) })), 'Rutas SIGEI');
  hoja(D.items.filter(x => x.enArea && !x.cmpc).sort(ordenItem).map(filaItem), 'Otras instituciones');
  XLSX.writeFile(wb, 'planificador_area_' + areaClave_(D.h.area).toLowerCase() + '_' + fechaISO_(new Date()) + '.xlsx');
}
