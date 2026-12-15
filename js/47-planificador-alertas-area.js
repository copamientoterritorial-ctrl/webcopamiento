/* ==================== 🧭 PLANIFICADOR DE ALERTAS POR ÁREA (Gestión SIG ▾) — VISOR DE PATRULLAJE SIGEI · SOLO ADMINISTRADOR ====================
 * 13-12-2026 (v2, pedido del usuario): visor del panorama de patrullaje con las rutas SIGEI.
 *   · Alcance: 🌐 todas las áreas (por defecto) · una subgerencia · un área de relacionamiento.
 *   · UN escenario a la vez (🟢 Normal / 🟡 Alerta Amarilla / 🔴 Alerta Roja). En el mapa cada ruta SIGEI se ve ✅ ACTIVADA (color del escenario)
 *     o ⚪ SIN ACTIVAR (gris punteado) en ese escenario. Panel lateral simple: cuántas se activan, por subgerencia / área / sector y la lista.
 *   · ⏫ Sumar al copamiento desde el mismo mapa: a la comuna donde cae la ruta (la de mayor parte del recorrido; se puede cambiar).
 *     Mismo resultado que «⏫ Sumar ruta al copamiento» del Planificador por comuna (js/19 confirmarTraspasoRuta_).
 *   · 🌲 Fundos CMPC de fondo (v_fundos_cmpc por área) y límites de los sectores.
 *   · 📊 Resumen: siempre TODAS las áreas (subgerencia › área › sector) con las activadas en cada escenario; Excel.
 * Una ruta está ACTIVADA en un escenario cuando está en el plan de ese escenario: por nombre (descripción «Ruta de patrullaje: NOMBRE · SECTOR»
 * que escribe js/19) o por trazado (líneas planificadas del escenario cubren ≥ AA_SIG_COBERTURA del recorrido a ≤ AA_SIG_TOL_M).
 * Usa funciones de módulos anteriores: dgLeerTodo_, dgLotes_, dgGeom_, dgKmGeom_, dgAreasVigentes_ (js/34), featuresAreaRelacionamiento_,
 * poligonosDeGeometria_, activarModoArea_ (js/15), esInstitucionCmpc_ (js/20), poblarSelectTiposRecurso_ / cargarTiposRecurso_ (js/17). */

const AA_ESC = [['Verde', '🟢'], ['Amarilla', '🟡'], ['Roja', '🔴']];
const AA_ESC_COLOR = { Verde: '#16A34A', Amarilla: '#F59E0B', Roja: '#DC2626' };
const AA_COLOR_SIN = '#94A3B8';
const AA_SEL = 'id, plan_id, tipo_geometria, tipo_recurso, descripcion, geom_geojson, institucion_id, instituciones(nombre, color_hex)';
const AA_TTL_MS = 5 * 60e3;
const AA_LISTA_MAX = 80;

function puedeAlertasArea_() { return !!(state.perfil && state.perfil.perfil === 'Administrador') && !state.simulacion; }

function aaEstado_() {
  if (!state.aa) state.aa = { alc: 'todas', esc: 'Verde', ver: { act: true, sin: true, fundos: true, sect: true, plan: false },
    lista: 'sin', listaTodas: false, base: null, datos: {}, cargando: {}, fundos: {}, fundosCargando: {}, mapa: null, capasMapa: null,
    capaRuta: {}, rutaIdx: {}, sigAbiertas: {}, fijas: new Set() };
  return state.aa;
}
const aaNum_ = (n, d) => (Number(n) || 0).toLocaleString('es-CL', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
const aaEscIco_ = e => (AA_ESC.find(x => x[0] === e) || ['', '⚪'])[1];
const aaEscTxt_ = e => aaEscIco_(e) + ' ' + nombreEscenario_(e);
const aaSg_ = h => String((h && h.subgerencia) || 'Sin subgerencia').toUpperCase();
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
  aaPoblarAlcance_();
  aaCambiarAlcance_(A.alc);
}

function aaArmarPantalla_() {
  const A = aaEstado_(), panel = document.getElementById('alertasarea-panel');
  panel.innerHTML =
    '<div class="pat-toolbar"><div class="pat-toolbar-left"><strong>🧭 Planificador de Alertas por Área</strong>' +
      '<span class="turnos-estado">Visor de patrullaje SIGEI · solo Administrador</span>' +
      '<select id="aa-alc" class="admin-search aa-area-sel" title="Qué mirar: todas las áreas, una subgerencia o un área"></select></div>' +
      '<div class="pat-toolbar-right" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<span class="turnos-estado" id="aa-estado">—</span>' +
        '<button class="turnos-btn" id="aa-recargar" title="Volver a leer desde la base">🔄 Actualizar</button>' +
        '<button class="turnos-btn" id="aa-sigei" title="Rutas SIGEI activadas en cada escenario, de todas las áreas">📊 Resumen de todas las áreas</button>' +
        '<button class="turnos-btn" id="aa-modo-area" title="Abrir el Planificador de Alertas con el interruptor ÁREA encendido" style="display:none;">✏️ Editar en modo Área</button>' +
        '<button class="turnos-btn" id="aa-excel" title="Rutas SIGEI de lo que estás mirando, con su estado en cada escenario">⬇️ Excel</button>' +
      '</div></div>' +
    '<div class="aa-cuerpo"><div class="aa-mapa-caja"><div id="aa-mapa"></div>' +
      '<div class="aa-esc" id="aa-esc"><span class="aa-esc-tit">Escenario:</span>' + AA_ESC.map(([e, i]) => '<button type="button" data-aa-esc="' + escapeHtml_(e) + '">' + i + ' ' + escapeHtml_(nombreEscenario_(e)) + '</button>').join('') + '</div>' +
      '<div class="aa-prog" id="aa-prog"><div class="aa-prog-fila"><span class="cc-spin"></span><b class="aa-prog-txt">Cargando…</b><span class="aa-prog-pct">0%</span></div>' +
      '<div class="aa-prog-barra"><em></em></div></div></div>' +
      '<div class="aa-lado" id="aa-lado"><div class="tb-vacio">Cargando…</div></div></div>';
  // Mapa propio. Bases Esri (OSM bloquea y CARTO pide clave). Gris claro por defecto: resaltan las rutas y los fundos.
  const esri = s => 'https://server.arcgisonline.com/ArcGIS/rest/services/' + s + '/MapServer/tile/{z}/{y}/{x}';
  A.mapa = L.map('aa-mapa', { zoomControl: true, attributionControl: false }).setView([-37.8, -72.6], 7);
  const bases = {
    '⬜ Gris claro': L.tileLayer(esri('Canvas/World_Light_Gray_Base'), { maxZoom: 16 }),
    '🗺️ Topográfico': L.tileLayer(esri('World_Topo_Map'), { maxZoom: 19 }),
    '🛰️ Satélite': L.tileLayer(esri('World_Imagery'), { maxZoom: 19 }),
  };
  bases['⬜ Gris claro'].addTo(A.mapa);
  L.control.layers(bases, null, { position: 'topright', collapsed: true }).addTo(A.mapa);
  [['aaMascara', 330, true], ['aaFundos', 340, false], ['aaSect', 360, true], ['aaPlan', 400, false], ['aaSin', 410, false], ['aaAct', 420, false], ['aaHalo', 430, true]]
    .forEach(([n, z, sinClic]) => {
      A.mapa.createPane(n); A.mapa.getPane(n).style.zIndex = z;
      if (sinClic) A.mapa.getPane(n).style.pointerEvents = 'none';
    });
  A.rendFundos = L.canvas({ pane: 'aaFundos', padding: 0.3 });
  A.capasMapa = {};
  ['mascara', 'fundos', 'sect', 'plan', 'sin', 'act', 'halo'].forEach(k => { A.capasMapa[k] = L.layerGroup().addTo(A.mapa); });
  // Eventos (delegados: sin onclick en línea)
  document.getElementById('aa-alc').addEventListener('change', e => aaCambiarAlcance_(e.target.value));
  document.getElementById('aa-recargar').addEventListener('click', async () => {
    try { await aaCargarBase_(true); } catch (e) { mostrarToast_('No se pudo actualizar: ' + (e.message || e)); return; }
    aaPoblarAlcance_();
    aaCambiarAlcance_(A.alc);
  });
  document.getElementById('aa-modo-area').addEventListener('click', aaAbrirModoArea_);
  document.getElementById('aa-sigei').addEventListener('click', aaAbrirResumenSigei_);
  document.getElementById('aa-excel').addEventListener('click', () => aaExcelSigei_(aaAreasAlcance_(A.alc), aaNombreAlcance_(A.alc)));
  document.getElementById('aa-esc').addEventListener('click', e => {
    const b = e.target.closest('[data-aa-esc]'); if (!b) return;
    A.esc = b.dataset.aaEsc;
    A.mapa.closePopup();
    aaPintar_(false);
  });
  A.mapa.getContainer().addEventListener('click', e => {
    const ir = e.target.closest('[data-aa-ir]');
    if (ir) { e.preventDefault(); aaIrAComuna_(ir.dataset.aaIr); return; }
    const su = e.target.closest('[data-aa-sumar]');
    if (su) { e.preventDefault(); aaAbrirSumar_(su.dataset.aaSumar); return; }
    const sa = e.target.closest('[data-aa-sacar]');
    if (sa) { e.preventDefault(); aaAbrirSacar_(sa.dataset.aaSacar); }
  });
  const lado = document.getElementById('aa-lado');
  lado.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.aaVer) { A.ver[t.dataset.aaVer] = t.checked; aaPintarMapa_(); aaPintarLado_(); if (t.dataset.aaVer === 'fundos' && t.checked) aaCargarFundosAlcance_(); }
  });
  lado.addEventListener('click', e => {
    const b = e.target.closest('[data-aa-accion]'); if (!b) return;
    const acc = b.dataset.aaAccion, v = b.dataset.v || '';
    if (acc === 'alc') aaCambiarAlcance_(v);
    else if (acc === 'sector') aaEncuadrarSector_(v);
    else if (acc === 'ruta') aaEnfocarRuta_(v);
    else if (acc === 'sumar') aaAbrirSumar_(v);
    else if (acc === 'sacar') aaAbrirSacar_(v);
    else if (acc === 'lista') { A.lista = v; A.listaTodas = false; aaPintarLado_(); }
    else if (acc === 'lista-todas') { A.listaTodas = !A.listaTodas; aaPintarLado_(); }
    else if (acc === 'encuadrar') aaEncuadrar_();
  });
  // Pasar el mouse por una ruta de la lista = la ruta late en el mapa
  lado.addEventListener('mouseover', e => {
    const b = e.target.closest('[data-aa-accion="ruta"]');
    if (b && !b.contains(e.relatedTarget)) aaLatirRuta_(b.dataset.v);
  });
  lado.addEventListener('mouseout', e => {
    const b = e.target.closest('[data-aa-accion="ruta"]');
    if (b && !b.contains(e.relatedTarget)) aaQuitarLatido_(b.dataset.v);
  });
  A.mapa.on('popupclose', () => { A.popRuta = null; aaQuitarLatido_(); });
}

/** Áreas vigentes, comunas por área y catastro SIGEI (una vez; 10 min en memoria). */
async function aaCargarBase_(forzar) {
  const A = aaEstado_();
  if (A.base && !forzar && Date.now() - A.base.en < 10 * 60e3) return A.base;
  aaEstadoTxt_('Leyendo áreas…');
  const [areasH, ac, rutasCat] = await Promise.all([
    dgLeerTodo_(() => supabaseClient.from('area_homologacion').select('*').order('id_area')),
    dgLeerTodo_(() => supabaseClient.from('v_area_comunas_admin').select('area, area_norm, id_comuna')),
    dgLeerTodo_(() => supabaseClient.from('rutas_patrullaje').select('id, id_area, area_nombre, id_comuna').order('id')),
  ]);
  A.base = { V: dgAreasVigentes_(areasH), ac, rutasCat, en: Date.now() };
  if (forzar) { A.datos = {}; A.cargando = {}; }
  aaEstadoTxt_('—');
  return A.base;
}

/* ---------- Alcance: todas / subgerencia / área ---------- */
function aaGrupos_() {
  const grupos = {};
  state.aa.base.V.lista.forEach(h => { (grupos[aaSg_(h)] = grupos[aaSg_(h)] || []).push(h); });
  Object.values(grupos).forEach(l => l.sort((a, b) => String(a.area).localeCompare(String(b.area), 'es')));
  return grupos;
}
function aaPoblarAlcance_() {
  const A = state.aa, sel = document.getElementById('aa-alc'); if (!sel || !A.base) return;
  const grupos = aaGrupos_(), sgs = Object.keys(grupos).sort();
  sel.innerHTML = '<option value="todas">🌐 Todas las áreas</option>' +
    '<optgroup label="Por subgerencia">' + sgs.map(s => '<option value="' + escapeHtml_('sg:' + s) + '">🏢 Subgerencia ' + escapeHtml_(aTitulo_(s)) + '</option>').join('') + '</optgroup>' +   // xss-ok: cada valor va con escapeHtml_
    sgs.map(s => '<optgroup label="Áreas · Subgerencia ' + escapeHtml_(aTitulo_(s)) + '">' +   // xss-ok: s y grupos[s] son claves internas; cada valor va con escapeHtml_
      grupos[s].map(h => '<option value="' + escapeHtml_('a:' + h.id_area) + '">🧭 ' + escapeHtml_(aTitulo_(h.area)) + '</option>').join('') + '</optgroup>').join('');
  if (!aaAreasAlcance_(A.alc).length) A.alc = 'todas';
  sel.value = A.alc;
}
function aaAreasAlcance_(alc) {
  const B = state.aa.base; if (!B) return [];
  if (!alc || alc === 'todas') return B.V.lista.slice();
  if (alc.indexOf('sg:') === 0) return B.V.lista.filter(h => aaSg_(h) === alc.slice(3));
  if (alc.indexOf('a:') === 0) { const h = B.V.porId[Number(alc.slice(2))]; return h ? [h] : []; }
  return [];
}
function aaNombreAlcance_(alc) {
  if (!alc || alc === 'todas') return 'Todas las áreas';
  if (alc.indexOf('sg:') === 0) return 'Subgerencia ' + aTitulo_(alc.slice(3));
  const h = aaAreasAlcance_(alc)[0];
  return h ? aTitulo_(h.area) : '—';
}
const aaEsArea_ = alc => String(alc || '').indexOf('a:') === 0;

/** Datos de un área: de la memoria (5 min) o leyéndolos (una sola lectura aunque la pidan dos veces). */
function aaDatosArea_(h, prog) {
  const A = state.aa, id = String(h.id_area), D = A.datos[id];
  if (D && Date.now() - D.en < AA_TTL_MS) return Promise.resolve(D);
  if (A.cargando[id]) return A.cargando[id];
  const p = aaCargarArea_(h, prog).then(d => { A.datos[id] = d; delete A.cargando[id]; return d; },
    e => { delete A.cargando[id]; throw e; });
  A.cargando[id] = p;
  return p;
}
/** Lee las áreas que falten, una tras otra. alPaso(i, n, h, error) después de cada una. */
async function aaAsegurarAreas_(lista, prog, alPaso) {
  const faltan = lista.filter(h => { const D = state.aa.datos[String(h.id_area)]; return !D || Date.now() - D.en > AA_TTL_MS; });
  for (let i = 0; i < faltan.length; i++) {
    let err = null;
    try { await aaDatosArea_(faltan[i], (p, t) => prog && prog((i + p / 100) / faltan.length * 100, aTitulo_(faltan[i].area) + ' (' + (i + 1) + ' de ' + faltan.length + ') · ' + (t || ''))); }
    catch (e) { err = e.message || String(e); console.warn('Planificador por Área', faltan[i].area, e); }
    if (alPaso) alPaso(i, faltan.length, faltan[i], err);
  }
  return faltan.length;
}

async function aaCambiarAlcance_(alc) {
  const A = aaEstado_();
  A.alc = alc || 'todas';
  A.listaTodas = false;
  const sel = document.getElementById('aa-alc'); if (sel) sel.value = A.alc;
  document.getElementById('aa-modo-area').style.display = aaEsArea_(A.alc) ? '' : 'none';
  const lista = aaAreasAlcance_(A.alc), miAlc = A.alc;
  A.errores = {};
  aaPintar_(true);
  aaEstadoTxt_('Cargando…');
  await aaAsegurarAreas_(lista, (p, t) => { if (A.alc === miAlc) aaProg_(p, 'Leyendo ' + t); }, (i, n, h, err) => {
    if (err) A.errores[String(h.id_area)] = err;
    if (A.alc !== miAlc) return;
    aaPintar_(i === 0 || i === n - 1);   // se ve aparecer cada área; se encuadra al empezar y al terminar
  });
  if (A.alc !== miAlc) return;
  aaProg_(100, '✅ Listo'); setTimeout(() => aaProg_(null), 700);
  aaPintar_(false);
  const fechas = lista.map(h => (A.datos[String(h.id_area)] || {}).en).filter(Boolean);
  aaEstadoTxt_(fechas.length ? 'Datos de ' + new Date(Math.min(...fechas)).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : '—');
  aaCargarFundosAlcance_();
}

/** Lee lo del área: comunas y sus límites, rutas planificadas de los 3 escenarios, catastro SIGEI y sectores. */
async function aaCargarArea_(h, prog) {
  const B = state.aa.base, P = prog || (() => {});
  const clave = h.clave || areaClave_(h.area);
  P(3, 'comunas…');
  const nums = new Set(B.ac.filter(x => (x.area_norm || areaClave_(x.area)) === clave || areaClave_(x.area) === areaClave_(h.area)).map(x => Number(x.id_comuna)));
  const comunas = (state.comunas || []).filter(c => nums.has(Number(c.id_comuna))).sort((a, b) => String(a.comuna).localeCompare(String(b.comuna), 'es'));
  const slugs = comunas.map(c => c.id);
  const nomCom = slug => ((state.comunas || []).find(c => c.id === slug) || {}).comuna || slug || '';
  // Planes de las comunas (activo = false NO significa sin uso: no se filtra por activo)
  const planes = slugs.length ? await dgLeerTodo_(() => supabaseClient.from('planes_contingencia').select('id, escenario, comuna_id').eq('ambito', 'comuna').in('comuna_id', slugs)) : [];
  const planDe = {}; planes.forEach(p => { planDe[p.id] = p; });
  P(10, 'rutas planificadas…');
  const ents = await dgLotes_(planes.map(p => p.id), 8,
    lote => supabaseClient.from('planificacion_recursos_geojson').select(AA_SEL).in('plan_id', lote),
    f => P(10 + f * 55, 'rutas planificadas… ' + Math.round(f * 100) + '%'));
  P(66, 'rutas SIGEI…');
  const idsSigei = B.rutasCat.filter(r => { const a = B.V.deRuta(r); return a && Number(a.id_area) === Number(h.id_area); }).map(r => r.id);
  const sigei = idsSigei.length ? await dgLotes_(idsSigei, 40,
    lote => supabaseClient.from('v_rutas_patrullaje').select('id, nombre_ruta, alias, tipo_recurso, actividad, tipo_movil, km, empresa, sector, comuna, id_comuna, geometry').in('id', lote),
    f => P(66 + f * 22, 'rutas SIGEI… ' + Math.round(f * 100) + '%')) : [];
  P(90, 'límites…');
  const [limites, sectores] = await Promise.all([
    slugs.length ? dgLotes_(slugs, 15, lote => supabaseClient.from('v_comunas_limite').select('id, comuna, geometry').in('id', lote)) : [],
    featuresAreaRelacionamiento_(h.area),
  ]);
  // Solo las LÍNEAS planificadas (son las que activan una ruta SIGEI)
  const items = ents.map(e => {
    const g = dgGeom_(e.geom_geojson), p = planDe[e.plan_id];
    if (!g || !p || !p.escenario || !/LineString/.test(g.type)) return null;
    const inst = e.instituciones || {};
    return { id: e.id, esc: p.escenario, comunaId: p.comuna_id, comuna: nomCom(p.comuna_id), g, fig: 'ruta', km: dgKmGeom_(g),
      inst: inst.nombre || 'Institución', color: inst.color_hex || '#64748B', cmpc: esInstitucionCmpc_({ nombre: inst.nombre }),
      tipo: e.tipo_recurso || '', desc: e.descripcion || '' };
  }).filter(Boolean);
  const sigeiN = sigei.map(r => ({ r, g: dgGeom_(r.geometry), km: r.km != null ? Number(r.km) : 0 })).filter(x => x.g);
  sigeiN.forEach(x => { if (!x.km) x.km = dgKmGeom_(x.g); });
  limites.forEach(c => { c._polys = poligonosDeGeometria_(dgGeom_(c.geometry)); c._caja = aaCaja_(c._polys.map(p => p[0] || [])); });
  P(100, 'listo');
  return { h, comunas, items, sigei: sigeiN, limites, sectores, en: Date.now() };
}

/* ---------- 🌲 Fundos CMPC (capa de fondo, por área, en segundo plano) ---------- */
function aaVariantesArea_(area) {
  const sinTilde = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const k = areaClave_(area);
  return [...new Set([area, String(area).toUpperCase(), sinTilde(area), sinTilde(area).toUpperCase(), aTitulo_(area),
    ...(state.areasCatalogo || []).filter(a => areaClave_(a) === k)].filter(Boolean))];
}
async function aaCargarFundosAlcance_() {
  const A = state.aa; if (!A.ver.fundos) return;
  for (const h of aaAreasAlcance_(A.alc)) {
    const id = String(h.id_area);
    if (A.fundos[id] || A.fundosCargando[id]) continue;
    A.fundosCargando[id] = true;
    try {
      const filas = await dgLeerTodo_(() => supabaseClient.from('v_fundos_cmpc').select('id, nombre_fundo, sup_ha, sector, geometry').in('area', aaVariantesArea_(h.area)));
      A.fundos[id] = filas.map(f => ({ f, g: dgGeom_(f.geometry) })).filter(x => x.g);
    } catch (e) { console.warn('Planificador por Área: fundos de', h.area, e); A.fundos[id] = []; }
    delete A.fundosCargando[id];
    if (aaAreasAlcance_(A.alc).some(x => String(x.id_area) === id)) aaPintarFundos_();
  }
}
function aaPintarFundos_() {
  const A = state.aa, M = A.capasMapa; if (!M) return;
  M.fundos.clearLayers();
  if (!A.ver.fundos) return;
  aaAreasAlcance_(A.alc).forEach(h => (A.fundos[String(h.id_area)] || []).forEach(x => {
    L.geoJSON(x.g, { renderer: A.rendFundos, pane: 'aaFundos', style: { color: '#4D7C0F', weight: 0.7, opacity: 0.55, fillColor: '#84CC16', fillOpacity: 0.13 } })
      .bindTooltip(escapeHtml_('🌲 ' + (x.f.nombre_fundo || 'Fundo CMPC') + (x.f.sup_ha ? ' · ' + aaNum_(x.f.sup_ha, 0) + ' ha' : '') + (x.f.sector ? ' · ' + x.f.sector : '')),
        { sticky: true, direction: 'top', className: 'ruta-hover-tip', opacity: 1 })
      .addTo(M.fundos);
  }));
}

/* ---------- Activación de las rutas SIGEI por escenario ----------
 * ACTIVADA en un escenario = está en el plan de ese escenario:
 *   1) por nombre: «Sumar ruta al copamiento» (js/19) la copia con la descripción «Ruta de patrullaje: NOMBRE · SECTOR», o
 *   2) por trazado: líneas planificadas del escenario cubren ≥ AA_SIG_COBERTURA de su recorrido a menos de AA_SIG_TOL_M
 *      (rutas dibujadas a mano o traspasadas antes de esa descripción; misma idea que ruta_superpuesta_en_plan, SQL 80). */
const AA_SIG_TOL_M = 60, AA_SIG_COBERTURA = 0.85, AA_SIG_MUESTRAS = 30;

function aaPartes_(g) { return !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []; }
function aaCaja_(partes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  partes.forEach(p => p.forEach(c => { if (c[0] < x0) x0 = c[0]; if (c[0] > x1) x1 = c[0]; if (c[1] < y0) y0 = c[1]; if (c[1] > y1) y1 = c[1]; }));
  return [x0, y0, x1, y1];
}
/** Hasta n puntos repartidos a lo largo de la ruta (por distancia, no por vértices: un tramo con muchos vértices no pesa más). */
function aaMuestras_(partes, n) {
  const segs = []; let total = 0;
  partes.forEach(p => { for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], k = Math.cos(a[1] * Math.PI / 180);
    const d = Math.hypot((b[0] - a[0]) * k, b[1] - a[1]); segs.push([a, b, total, d]); total += d; } });
  if (!segs.length) return partes.length && partes[0].length ? [partes[0][0]] : [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = total * (n === 1 ? 0.5 : i / (n - 1));
    const s = segs.find(x => t <= x[2] + x[3]) || segs[segs.length - 1];
    const f = s[3] ? Math.min(1, Math.max(0, (t - s[2]) / s[3])) : 0;
    out.push([s[0][0] + (s[1][0] - s[0][0]) * f, s[0][1] + (s[1][1] - s[0][1]) * f]);
  }
  return out;
}
/** Distancia en metros de un punto a un segmento (proyección local equirectangular: basta para decenas de metros). */
function aaDistSeg_(p, a, b) {
  const k = Math.cos(p[1] * Math.PI / 180) * 111320, m = 110540;
  const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * m, dx = (b[0] - a[0]) * k, dy = (b[1] - a[1]) * m, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}
function aaCercaDeLinea_(p, x, tLat, tLng) {
  const c = x._caja;
  if (p[0] < c[0] - tLng || p[0] > c[2] + tLng || p[1] < c[1] - tLat || p[1] > c[3] + tLat) return false;
  for (const parte of x._partes) for (let i = 1; i < parte.length; i++) {
    const a = parte[i - 1], b = parte[i];
    if (p[0] < Math.min(a[0], b[0]) - tLng || p[0] > Math.max(a[0], b[0]) + tLng || p[1] < Math.min(a[1], b[1]) - tLat || p[1] > Math.max(a[1], b[1]) + tLat) continue;
    if (aaDistSeg_(p, a, b) <= AA_SIG_TOL_M) return true;
  }
  return false;
}
/** Nombre de la ruta SIGEI escrito por «Sumar ruta al copamiento» en la descripción de la línea planificada ('' si no es una). */
function aaNombreDesc_(desc) {
  const m = /^\s*ruta de patrullaje\s*:\s*(.+)$/i.exec(String(desc || ''));
  return m ? areaClave_(m[1].split(' · ')[0]) : '';
}
/** { id ruta SIGEI → { act: { Verde|Amarilla|Roja: 'nombre'|'trazado'|null } } } (en memoria por área; se borra al sumar una ruta). */
function aaSigeiActivas_(D) {
  if (D.sigAct) return D.sigAct;
  const lineas = {}, nombres = {};
  AA_ESC.forEach(([e]) => { lineas[e] = []; nombres[e] = new Set(); });
  D.items.forEach(x => {
    if (x.fig !== 'ruta' || !lineas[x.esc]) return;
    if (!x._partes) { x._partes = aaPartes_(x.g); x._caja = aaCaja_(x._partes); }
    lineas[x.esc].push(x);
    const n = aaNombreDesc_(x.desc); if (n) nombres[x.esc].add(n);
  });
  const res = {};
  D.sigei.forEach(s => {
    const partes = aaPartes_(s.g), caja = aaCaja_(partes);
    const tLat = AA_SIG_TOL_M / 110540, tLng = AA_SIG_TOL_M / (Math.cos(((caja[1] + caja[3]) / 2) * Math.PI / 180) * 111320);
    const pts = aaMuestras_(partes, AA_SIG_MUESTRAS), k = areaClave_(s.r.nombre_ruta || s.r.id), act = {};
    AA_ESC.forEach(([e]) => {
      act[e] = null;
      if (k && nombres[e].has(k)) { act[e] = 'nombre'; return; }
      const cand = lineas[e].filter(x => !(x._caja[2] < caja[0] - tLng || x._caja[0] > caja[2] + tLng || x._caja[3] < caja[1] - tLat || x._caja[1] > caja[3] + tLat));
      if (!cand.length || !pts.length) return;
      let ok = 0; pts.forEach(p => { if (cand.some(x => aaCercaDeLinea_(p, x, tLat, tLng))) ok++; });
      if (ok / pts.length >= AA_SIG_COBERTURA) act[e] = 'trazado';
    });
    res[s.r.id] = { act, alguna: !!(act.Verde || act.Amarilla || act.Roja) };
  });
  D.sigAct = res;
  return res;
}
function aaSigVacio_(k, nombre) { return { k, nombre, total: 0, km: 0, act: { Verde: 0, Amarilla: 0, Roja: 0 }, kmAct: { Verde: 0, Amarilla: 0, Roja: 0 }, sin: 0, rutas: [] }; }
function aaSigSumar_(dest, f) {
  dest.total += f.total; dest.km += f.km; dest.sin += f.sin;
  AA_ESC.forEach(([e]) => { dest.act[e] += f.act[e]; dest.kmAct[e] += f.kmAct[e]; });
  return dest;
}
/** Resumen de un área por sector: { filas: [por sector], tot }. «sin» = no se activa en ningún escenario. */
function aaSigeiResumen_(D) {
  const act = aaSigeiActivas_(D), sect = {};
  D.sigei.forEach(s => {
    const nom = String(s.r.sector || '').trim(), k = areaClave_(nom) || 'SIN';
    const f = sect[k] = sect[k] || aaSigVacio_(k, nom || 'Sin sector');
    const a = act[s.r.id] || { act: {}, alguna: false };
    f.total++; f.km += s.km;
    AA_ESC.forEach(([e]) => { if (a.act[e]) { f.act[e]++; f.kmAct[e] += s.km; } });
    if (!a.alguna) f.sin++;
    f.rutas.push({ s, a, D });
  });
  const filas = Object.values(sect).sort((x, y) => (x.k === 'SIN') - (y.k === 'SIN') ||
    String(x.nombre).localeCompare(String(y.nombre), 'es', { numeric: true }));
  filas.forEach(f => f.rutas.sort((x, y) => String(x.s.r.nombre_ruta || '').localeCompare(String(y.s.r.nombre_ruta || ''), 'es', { numeric: true })));
  return { filas, tot: filas.reduce((t, f) => aaSigSumar_(t, f), aaSigVacio_('TOT', 'Total')) };
}

/* ---------- Dibujo ---------- */
function aaPintar_(encuadrar) {
  const A = state.aa;
  document.querySelectorAll('#aa-esc [data-aa-esc]').forEach(b => b.classList.toggle('on', b.dataset.aaEsc === A.esc));
  aaPintarMapa_();
  aaPintarLado_();
  if (encuadrar) aaEncuadrar_();
}
/** Áreas del alcance que ya tienen datos. */
function aaDatosAlcance_() { const A = state.aa; return aaAreasAlcance_(A.alc).map(h => A.datos[String(h.id_area)]).filter(Boolean); }

function aaPintarMapa_() {
  const A = state.aa, M = A.capasMapa; if (!M) return;
  ['mascara', 'sect', 'plan', 'sin', 'act', 'halo'].forEach(k => M[k].clearLayers());
  A.capaRuta = {}; A.rutaIdx = {}; A.latiendo = null; A.popRuta = null;
  const Ds = aaDatosAlcance_(), E = A.esc, col = AA_ESC_COLOR[E];
  // Gris fuera de lo que se mira (un hueco por cada sector de las áreas; sin sectores, sus comunas) + borde de los sectores
  const aLL = an => an.map(p => [p[1], p[0]]), huecos = [];
  Ds.forEach(D => {
    const antes = huecos.length;
    (D.sectores || []).forEach(ft => poligonosDeGeometria_(ft.geometry).forEach(p => { if (p && p[0]) huecos.push(aLL(p[0])); }));
    if (huecos.length === antes) D.limites.forEach(c => (c._polys || []).forEach(p => { if (p && p[0]) huecos.push(aLL(p[0])); }));
    if (A.ver.sect) (D.sectores || []).forEach(ft => L.geoJSON(ft.geometry, { pane: 'aaSect', interactive: false,
      style: { color: '#0284C7', weight: 1.4, opacity: 0.65, fill: false, dashArray: '4,4' } }).addTo(M.sect));
  });
  if (huecos.length) {
    const mundo = [[-89, -179.9], [-89, 179.9], [89, 179.9], [89, -179.9]];
    L.polygon([mundo, ...huecos], { pane: 'aaMascara', interactive: false, stroke: false, fillColor: '#475569', fillOpacity: 0.22 }).addTo(M.mascara);
  }
  // Otras rutas del plan de este escenario (CMPC e instituciones), apagada al inicio
  if (A.ver.plan) Ds.forEach(D => D.items.filter(x => x.esc === E).forEach(x =>
    L.geoJSON(x.g, { pane: 'aaPlan', style: { color: x.color, weight: 2, opacity: 0.55, lineCap: 'round' } })
      .bindTooltip(escapeHtml_(x.inst + ' · ' + aTitulo_(x.tipo || 'Sin tipo') + ' · ' + x.comuna), { sticky: true, direction: 'top', className: 'ruta-hover-tip', opacity: 1 })
      .addTo(M.plan)));
  // 🚓 Rutas SIGEI: activada en el escenario (color del escenario, con borde blanco) o sin activar (gris punteado)
  Ds.forEach(D => {
    const act = aaSigeiActivas_(D);
    D.sigei.forEach(s => {
      const id = String(s.r.id), on = !!(act[s.r.id] && act[s.r.id].act[E]);
      A.rutaIdx[id] = { s, D };
      if ((on ? !A.ver.act : !A.ver.sin) && !A.fijas.has(id)) return;   // fijas = recién sacadas del copamiento: siguen a la vista
      const tip = escapeHtml_((on ? '✅ ' : '⚪ ') + (s.r.nombre_ruta || s.r.alias || 'Ruta SIGEI') + ' · ' + aaNum_(s.km, 1) + ' km');
      if (on) L.geoJSON(s.g, { pane: 'aaAct', interactive: false, style: { color: '#FFFFFF', weight: 7.5, opacity: 0.9, lineCap: 'round' } }).addTo(M.act);
      const capa = L.geoJSON(s.g, { pane: on ? 'aaAct' : 'aaSin',
        style: on ? { color: col, weight: 4.5, opacity: 1, lineCap: 'round' } : { color: AA_COLOR_SIN, weight: 2.6, opacity: 0.9, dashArray: '6,6', lineCap: 'round' } })
        .bindPopup(() => aaPopupSigei_(id), { maxWidth: 320 })
        .bindTooltip(tip, { sticky: true, direction: 'top', className: 'ruta-hover-tip', opacity: 1 })   // xss-ok: tip ya viene con escapeHtml_
        .on('mouseover', () => aaLatirRuta_(id))
        .on('mouseout', () => aaQuitarLatido_(id))
        .on('popupopen', () => { A.popRuta = id; aaLatirRuta_(id); })
        .addTo(on ? M.act : M.sin);
      A.capaRuta[id] = capa;
    });
  });
  aaPintarFundos_();
}

/** 💓 Ruta seleccionada que late: halo ancho + la ruta encima (pane aaHalo, sin clics: el mouse sigue sobre la ruta de abajo).
 *  Activada = color del escenario; sin activar = gris oscuro. Una sola a la vez; la de la ventana abierta sigue latiendo. */
function aaLatirRuta_(id) {
  const A = state.aa, M = A.capasMapa, x = A.rutaIdx[id]; if (!M || !x) return;
  if (A.latiendo === id) return;
  M.halo.clearLayers(); A.latiendo = id;
  const a = (aaSigeiActivas_(x.D)[x.s.r.id] || { act: {} }).act, col = a[A.esc] ? AA_ESC_COLOR[A.esc] : '#475569';
  L.geoJSON(x.s.g, { pane: 'aaHalo', interactive: false,
    style: { color: col, weight: 14, opacity: 0.5, lineCap: 'round', lineJoin: 'round', className: 'aa-latido-halo' } }).addTo(M.halo);
  L.geoJSON(x.s.g, { pane: 'aaHalo', interactive: false,
    style: { color: col, weight: 5, opacity: 1, lineCap: 'round', lineJoin: 'round', className: 'aa-latido' } }).addTo(M.halo);
}
/** Deja de latir (si se indica id, solo si es esa); vuelve a la de la ventana abierta, si hay. */
function aaQuitarLatido_(id) {
  const A = state.aa, M = A.capasMapa; if (!M) return;
  if (id && (A.latiendo !== id || A.popRuta === id)) return;
  M.halo.clearLayers(); A.latiendo = null;
  if (A.popRuta) aaLatirRuta_(A.popRuta);
}

function aaPopupSigei_(id) {
  const A = state.aa, x = A.rutaIdx[id]; if (!x) return '';
  const r = x.s.r, a = (aaSigeiActivas_(x.D)[r.id] || { act: {} }).act, faltan = AA_ESC.filter(([e]) => !a[e]).length;
  const comunas = aaComunasDeRuta_(x.D, x.s);
  return '<div class="popup-title">🚓 ' + escapeHtml_(r.nombre_ruta || r.alias || r.id) + '</div>' +
    '<div class="popup-row">🧭 ' + escapeHtml_(aTitulo_(x.D.h.area)) + ' · 🧩 Sector: ' + escapeHtml_(r.sector || '—') + '</div>' +
    '<div class="popup-row">🏘️ ' + escapeHtml_(comunas.length ? comunas.map(c => c.comuna).join(', ') : (r.comuna || '—')) + ' · 📏 ' + escapeHtml_(aaNum_(x.s.km, 1)) + ' km</div>' +
    '<div class="popup-row">' + escapeHtml_(aTitulo_(r.tipo_recurso || r.actividad || '—')) + (r.empresa ? ' · 🏢 ' + escapeHtml_(r.empresa) : '') + '</div>' +
    '<div class="aa-pop-est">' + AA_ESC.map(([e, i]) => '<span class="' + (a[e] ? 'si' : 'no') + '">' + i + ' ' + escapeHtml_(nombreEscenario_(e)) + ': <b>' + (a[e] ? 'activada' : 'no') + '</b></span>').join('') + '</div>' +   // xss-ok: textos constantes; el nombre del escenario va con escapeHtml_
    '<div class="popup-actions">' +
      (faltan ? '<button class="popup-btn" data-aa-sumar="' + escapeHtml_(id) + '">⏫ Sumar al copamiento</button>' : '') +
      (faltan < AA_ESC.length ? '<button class="popup-btn aa-pop-sacar" data-aa-sacar="' + escapeHtml_(id) + '">⏬ Sacar del copamiento</button>' : '') +
      (comunas[0] ? '<button class="popup-btn" data-aa-ir="' + escapeHtml_(comunas[0].slug) + '">📍 Abrir ' + escapeHtml_(comunas[0].comuna) + ' en el Planificador</button>' : '') +
    '</div>';
}

function aaEncuadrar_() {
  const A = state.aa; if (!A.mapa) return;
  let b = null;
  const sumar = g => { try { const lb = L.geoJSON(g).getBounds(); if (lb.isValid()) b = b ? b.extend(lb) : lb; } catch (e) {} };
  aaDatosAlcance_().forEach(D => {
    if ((D.sectores || []).length) D.sectores.forEach(ft => sumar(ft.geometry));
    else D.limites.forEach(c => sumar(dgGeom_(c.geometry)));
  });
  if (b && b.isValid()) A.mapa.fitBounds(b, { padding: [30, 30] });
}
function aaEncuadrarSector_(v) {
  const A = state.aa, [idArea, k] = String(v).split('|'), D = A.datos[idArea]; if (!D) return;
  let b = null;
  D.sigei.filter(s => (areaClave_(String(s.r.sector || '').trim()) || 'SIN') === k).forEach(s => {
    try { const lb = L.geoJSON(s.g).getBounds(); if (lb.isValid()) b = b ? b.extend(lb) : lb; } catch (e) {}
  });
  if (b) A.mapa.fitBounds(b, { padding: [40, 40], maxZoom: 13 });
}
/** Punto en la mitad del recorrido (sobre la línea, para abrir la ventana encima de la ruta). */
function aaPuntoMedio_(g) { const p = aaMuestras_(aaPartes_(g), 3)[1]; return p ? L.latLng(p[1], p[0]) : null; }
function aaEnfocarRuta_(id) {
  const A = state.aa, x = A.rutaIdx[id]; if (!x) return;
  let centro = null;
  try { const b = L.geoJSON(x.s.g).getBounds(); A.mapa.fitBounds(b, { padding: [50, 50], maxZoom: 14 }); centro = aaPuntoMedio_(x.s.g) || b.getCenter(); } catch (e) {}
  const capa = A.capaRuta[id];
  setTimeout(() => {
    if (!centro) return;
    if (capa) capa.openPopup(centro);
    else L.popup({ maxWidth: 320 }).setLatLng(centro).setContent(aaPopupSigei_(id)).openOn(A.mapa);   // xss-ok: aaPopupSigei_ escapa por dentro
  }, 350);
}

/* ---------- Panel lateral (simple) ---------- */
/** Cuenta de un conjunto de rutas para el escenario E: total, activadas, sin activar. */
function aaCuentaEsc_(rutas, E) {
  const c = { total: 0, km: 0, act: 0, kmAct: 0, sin: 0 };
  rutas.forEach(({ s, a }) => { c.total++; c.km += s.km; if (a && a.act[E]) { c.act++; c.kmAct += s.km; } else c.sin++; });
  return c;
}
function aaRutasDe_(D) { const act = aaSigeiActivas_(D); return D.sigei.map(s => ({ s, a: act[s.r.id] || { act: {} }, D })); }
function aaMiniBarra_(c) {
  const p = c.total ? Math.round(c.act * 100 / c.total) : 0;
  return '<span class="aa-mini" title="' + escapeHtml_(p + ' % activadas') + '"><em style="width:' + escapeHtml_(String(p)) + '%;background:' + colorSeguro_(AA_ESC_COLOR[state.aa.esc]) + '"></em></span>';   // xss-ok: número y color escapados
}
function aaFilaRes_(etq, c, accion, v, clase) {
  return '<tr class="' + escapeHtml_(clase || '') + (accion ? ' aa-clic' : '') + '"' + (accion ? ' data-aa-accion="' + escapeHtml_(accion) + '" data-v="' + escapeHtml_(v) + '"' : '') + '>' +   // xss-ok: atributos escapados
    '<td>' + etq + '</td><td class="num">' + escapeHtml_(aaNum_(c.total)) + '</td><td class="num aa-n-act"><b>' + escapeHtml_(aaNum_(c.act)) + '</b></td>' +   // xss-ok: etq se arma con escapeHtml_ en quien llama
    '<td class="num aa-n-sin">' + escapeHtml_(aaNum_(c.sin)) + '</td><td>' + aaMiniBarra_(c) + '</td></tr>';   // xss-ok: aaMiniBarra_ escapa por dentro
}

function aaPintarLado_() {
  const A = state.aa, lado = document.getElementById('aa-lado'); if (!lado || !A.base) return;
  const E = A.esc, col = AA_ESC_COLOR[E], areas = aaAreasAlcance_(A.alc), Ds = aaDatosAlcance_();
  const todas = [].concat(...Ds.map(aaRutasDe_)), c = aaCuentaEsc_(todas, E);
  const faltan = areas.length - Ds.length, errores = A.errores || {};
  const pct = c.total ? Math.round(c.act * 100 / c.total) : 0;
  // 1) Lo que se mira y el número del escenario
  let html = '<div class="aa-bloque"><div class="aa-tit">' + escapeHtml_((aaEsArea_(A.alc) ? '🧭 ' : A.alc === 'todas' ? '🌐 ' : '🏢 ') + aaNombreAlcance_(A.alc)) +
      '<small>' + escapeHtml_(aaNum_(areas.length)) + ' área(s)' + (faltan ? ' · leyendo ' + escapeHtml_(aaNum_(faltan)) + '…' : '') + '</small></div>' +
    '<div class="aa-esc-chip" style="border-color:' + colorSeguro_(col) + '">' + escapeHtml_(aaEscTxt_(E)) + '</div>' +   // xss-ok: color con colorSeguro_, texto escapado
    '<div class="aa-frase">En <b>' + escapeHtml_(nombreEscenario_(E)) + '</b> se activan <b>' + escapeHtml_(aaNum_(c.act)) + '</b> de <b>' + escapeHtml_(aaNum_(c.total)) + '</b> rutas SIGEI.</div>' +
    '<div class="aa-k2">' +
      '<label class="aa-k2-c act" style="border-color:' + colorSeguro_(col) + '"><input type="checkbox" data-aa-ver="act"' + (A.ver.act ? ' checked' : '') + '>' +   // xss-ok: color con colorSeguro_
        '<i style="background:' + colorSeguro_(col) + '"></i><b>' + escapeHtml_(aaNum_(c.act)) + '</b><span>✅ Activadas</span><small>' + escapeHtml_(aaNum_(c.kmAct, 1)) + ' km</small></label>' +
      '<label class="aa-k2-c sin"><input type="checkbox" data-aa-ver="sin"' + (A.ver.sin ? ' checked' : '') + '>' +
        '<i class="gris"></i><b>' + escapeHtml_(aaNum_(c.sin)) + '</b><span>⚪ Sin activar</span><small>' + escapeHtml_(aaNum_(c.km - c.kmAct, 1)) + ' km</small></label>' +
    '</div>' +
    '<div class="aa-barra-g"><em style="width:' + escapeHtml_(String(pct)) + '%;background:' + colorSeguro_(col) + '"></em></div>' +   // xss-ok: número escapado y color con colorSeguro_
    '<div class="aa-nota">Activada = la ruta está en el plan de este escenario. Toca una ruta del mapa para ver su estado o sumarla al copamiento.</div></div>';
  // 2) Desglose: por subgerencia y área (todas / subgerencia) o por sector (un área)
  let filas = '';
  if (aaEsArea_(A.alc)) {
    const D = Ds[0];
    if (D) aaSigeiResumen_(D).filas.forEach(f => {
      filas += aaFilaRes_('🧩 ' + escapeHtml_(aTitulo_(f.nombre)), aaCuentaEsc_(f.rutas, E), 'sector', D.h.id_area + '|' + f.k);
    });
  } else {
    const grupos = {};
    areas.forEach(h => { (grupos[aaSg_(h)] = grupos[aaSg_(h)] || []).push(h); });
    Object.keys(grupos).sort().forEach(sg => {
      const lista = grupos[sg].sort((a, b) => String(a.area).localeCompare(String(b.area), 'es'));
      const rutasSg = [].concat(...lista.map(h => A.datos[String(h.id_area)]).filter(Boolean).map(aaRutasDe_));
      if (A.alc === 'todas') filas += aaFilaRes_('🏢 <b>Subgerencia ' + escapeHtml_(aTitulo_(sg)) + '</b>', aaCuentaEsc_(rutasSg, E), 'alc', 'sg:' + sg, 'aa-fila-sg');   // xss-ok: aaFilaRes_ escapa los números; el nombre va con escapeHtml_
      lista.forEach(h => {
        const D = A.datos[String(h.id_area)], etq = '<span class="aa-ind">🧭 ' + escapeHtml_(aTitulo_(h.area)) + '</span>';
        if (D) filas += aaFilaRes_(etq, aaCuentaEsc_(aaRutasDe_(D), E), 'alc', 'a:' + h.id_area);
        else filas += '<tr><td>' + etq + '</td><td colspan="4" class="aa-nota">' + escapeHtml_(errores[String(h.id_area)] ? '⚠️ ' + errores[String(h.id_area)] : 'Leyendo…') + '</td></tr>';   // xss-ok: etq armado con escapeHtml_
      });
    });
  }
  html += '<div class="aa-bloque"><b>' + escapeHtml_(aaEsArea_(A.alc) ? '🧩 Por sector' : A.alc === 'todas' ? '🏢 Por subgerencia y área' : '🧭 Por área') + '</b>' +
    '<div class="aa-scroll"><table class="aa-tabla aa-res"><thead><tr><th></th><th class="num">Rutas</th><th class="num">✅ Activadas</th><th class="num">⚪ Sin activar</th><th></th></tr></thead>' +
    '<tbody>' + (filas || '<tr><td colspan="5" class="aa-nota">Sin rutas SIGEI.</td></tr>') + '</tbody></table></div>' +   // xss-ok: filas armadas con escapeHtml_
    '<div class="aa-nota">' + escapeHtml_(aaEsArea_(A.alc) ? 'Toca un sector para acercar el mapa.' : 'Toca una subgerencia o un área para mirarla sola.') + '</div></div>';
  // 3) Lista de rutas: sin activar (para sumarlas) o activadas
  const esSin = A.lista !== 'act';
  const lista = todas.filter(x => esSin ? !x.a.act[E] : !!x.a.act[E]).sort((x, y) =>
    String(x.D.h.area).localeCompare(String(y.D.h.area), 'es') || String(x.s.r.sector || '').localeCompare(String(y.s.r.sector || ''), 'es', { numeric: true }) ||
    String(x.s.r.nombre_ruta || '').localeCompare(String(y.s.r.nombre_ruta || ''), 'es', { numeric: true }));
  const ver = A.listaTodas ? lista : lista.slice(0, AA_LISTA_MAX), varias = Ds.length > 1;
  html += '<div class="aa-bloque"><div class="aa-tabs">' +
      '<button type="button" class="' + (esSin ? 'on' : '') + '" data-aa-accion="lista" data-v="sin">⚪ Sin activar (' + escapeHtml_(aaNum_(c.sin)) + ')</button>' +
      '<button type="button" class="' + (esSin ? '' : 'on') + '" data-aa-accion="lista" data-v="act">✅ Activadas (' + escapeHtml_(aaNum_(c.act)) + ')</button></div>' +
    (ver.length ? '<div class="aa-lista">' + ver.map(x => '<div class="aa-li">' +   // xss-ok: cada valor va con escapeHtml_
      '<button type="button" class="aa-li-n" data-aa-accion="ruta" data-v="' + escapeHtml_(String(x.s.r.id)) + '"><i style="background:' + colorSeguro_(esSin ? AA_COLOR_SIN : col) + '"></i>' +   // xss-ok: color con colorSeguro_
        '<b>' + escapeHtml_(x.s.r.nombre_ruta || x.s.r.alias || x.s.r.id) + '</b><small>' +
        escapeHtml_([varias ? aTitulo_(x.D.h.area) : '', x.s.r.sector ? 'Sector ' + x.s.r.sector : '', aaNum_(x.s.km, 1) + ' km'].filter(Boolean).join(' · ')) + '</small></button>' +
      (esSin ? '<button type="button" class="aa-btn aa-li-s" data-aa-accion="sumar" data-v="' + escapeHtml_(String(x.s.r.id)) + '" title="Sumar al copamiento">⏫</button>'
        : '<button type="button" class="aa-btn aa-li-s aa-li-sacar" data-aa-accion="sacar" data-v="' + escapeHtml_(String(x.s.r.id)) + '" title="Sacar del copamiento">⏬</button>') +
      '</div>').join('') + '</div>' : '<div class="aa-nota">' + escapeHtml_(esSin ? 'Todas las rutas están activadas en este escenario.' : 'Ninguna ruta está activada en este escenario.') + '</div>') +
    (lista.length > AA_LISTA_MAX ? '<div class="aa-acciones"><button type="button" class="aa-btn" data-aa-accion="lista-todas">' + escapeHtml_(A.listaTodas ? 'Ver menos' : 'Ver las ' + aaNum_(lista.length)) + '</button></div>' : '') +
    '</div>';
  // 4) Capas de fondo
  const capa = (k, txt, extra) => '<label class="aa-capa"><input type="checkbox" data-aa-ver="' + escapeHtml_(k) + '"' + (A.ver[k] ? ' checked' : '') + '><span>' + escapeHtml_(txt) + '</span>' + (extra || '') + '</label>';   // xss-ok: extra es una constante escapada
  const nFundos = areas.reduce((s, h) => s + ((A.fundos[String(h.id_area)] || []).length), 0);
  html += '<div class="aa-bloque"><b>🗂️ Capas de fondo</b>' +
    capa('fundos', '🌲 Fundos CMPC', '<em>' + escapeHtml_(A.ver.fundos ? aaNum_(nFundos) : '') + '</em>') +
    capa('sect', '🧩 Límites de los sectores') +
    capa('plan', '🏛️ Otras rutas del plan de este escenario') +
    '<div class="aa-acciones"><button type="button" class="aa-btn" data-aa-accion="encuadrar">🔍 Ver todo</button></div></div>';
  lado.innerHTML = html;
}

/* ---------- ⏫ Sumar al copamiento desde el mapa ---------- */
function aaEnAnillo_(p, an) {
  let d = false;
  for (let i = 0, j = an.length - 1; i < an.length; j = i++) {
    const xi = an[i][0], yi = an[i][1], xj = an[j][0], yj = an[j][1];
    if (((yi > p[1]) !== (yj > p[1])) && (p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi)) d = !d;
  }
  return d;
}
/** Comunas donde cae la ruta, de mayor a menor parte del recorrido: [{ slug, comuna, pct }]. Sin límites: la comuna del catastro. */
function aaComunasDeRuta_(D, s) {
  if (s._comunas) return s._comunas;
  const pts = aaMuestras_(aaPartes_(s.g), AA_SIG_MUESTRAS), cuenta = {};
  pts.forEach(p => {
    const c = D.limites.find(c => c._caja && p[0] >= c._caja[0] && p[0] <= c._caja[2] && p[1] >= c._caja[1] && p[1] <= c._caja[3] &&
      c._polys.some(pl => pl[0] && aaEnAnillo_(p, pl[0]) && !pl.slice(1).some(hh => aaEnAnillo_(p, hh))));
    if (c) cuenta[c.id] = (cuenta[c.id] || 0) + 1;
  });
  let out = Object.keys(cuenta).map(slug => ({ slug, comuna: (D.limites.find(c => c.id === slug) || {}).comuna || slug, pct: Math.round(cuenta[slug] * 100 / pts.length) }))
    .sort((a, b) => b.pct - a.pct);
  if (!out.length) {
    const c = (state.comunas || []).find(x => Number(x.id_comuna) === Number(s.r.id_comuna)) || (state.comunas || []).find(x => areaClave_(x.comuna) === areaClave_(s.r.comuna));
    if (c) out = [{ slug: c.id, comuna: c.comuna, pct: null }];
  }
  s._comunas = out;
  return out;
}

async function aaAbrirSumar_(id) {
  const A = state.aa, x = A.rutaIdx[id]; if (!x) return;
  A.mapa.closePopup();
  const r = x.s.r, a = (aaSigeiActivas_(x.D)[r.id] || { act: {} }).act, comunas = aaComunasDeRuta_(x.D, x.s);
  if (!comunas.length) { mostrarToast_('No se pudo saber en qué comuna cae esta ruta.'); return; }
  if (!(state.instituciones || []).length) {
    const { data } = await supabaseClient.from('instituciones').select('id, nombre').order('nombre');
    state.instituciones = data || [];
  }
  let m = document.getElementById('aa-sum-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'aa-sum-modal'; m.className = 'aa-modal';
    document.getElementById('alertasarea-panel').appendChild(m);
    m.addEventListener('click', e => {
      if (e.target === m || e.target.closest('[data-aa-sum="cerrar"]')) { m.classList.remove('show'); return; }
      if (e.target.closest('[data-aa-sum="ok"]')) aaConfirmarSumar_();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('show')) m.classList.remove('show'); });
  }
  A.sumando = id;
  const iE = AA_ESC.findIndex(([e]) => e === A.esc);
  m.innerHTML = '<div class="aa-modal-caja aa-modal-chica"><div class="aa-modal-h"><b>⏫ Sumar al copamiento</b>' +
      '<button type="button" class="aa-btn aa-modal-x" data-aa-sum="cerrar" title="Cerrar (Esc)">✕</button></div>' +
    '<div class="aa-modal-cuerpo aa-form">' +
      '<div class="aa-sum-ruta">🚓 <b>' + escapeHtml_(r.nombre_ruta || r.alias || r.id) + '</b><small>' +
        escapeHtml_([aTitulo_(x.D.h.area), r.sector ? 'Sector ' + r.sector : '', aaNum_(x.s.km, 1) + ' km'].filter(Boolean).join(' · ')) + '</small></div>' +
      '<label>🏘️ Comuna<select id="aa-sum-comuna">' + comunas.map(c => '<option value="' + escapeHtml_(c.slug) + '">' +   // xss-ok: cada valor va con escapeHtml_
        escapeHtml_(c.comuna + (c.pct != null ? ' · ' + c.pct + ' % del recorrido' : '')) + '</option>').join('') + '</select>' +
        '<small>Se propone la comuna donde cae la mayor parte de la ruta.</small></label>' +
      '<label>🏛️ Institución<select id="aa-sum-inst"></select></label>' +
      '<label>🏷️ Tipo de recurso<select id="aa-sum-tipo"></select></label>' +
      '<div class="aa-sum-esc"><span>Escenarios</span>' + AA_ESC.map(([e, i], k) => {   // xss-ok: cada valor va con escapeHtml_
        const ya = !!a[e];
        return '<label class="' + (ya ? 'ya' : '') + '"><input type="checkbox" data-aa-sum-esc="' + escapeHtml_(e) + '"' + (ya ? ' checked disabled' : (k >= iE ? ' checked' : '')) + '>' +
          i + ' ' + escapeHtml_(nombreEscenario_(e)) + (ya ? ' <small>(ya está)</small>' : '') + '</label>';
      }).join('') + '</div>' +
      '<div class="aa-sum-err" id="aa-sum-err"></div>' +
      '<div class="aa-acciones aa-sum-acc"><button type="button" class="aa-btn" data-aa-sum="cerrar">Cancelar</button>' +
        '<button type="button" class="turnos-btn aa-sum-ok" data-aa-sum="ok" id="aa-sum-ok">⏫ Sumar al copamiento</button></div>' +
    '</div></div>';
  // Institución: CMPC por defecto; si la ruta declara otra empresa que existe como institución, esa (igual que js/19)
  const fInst = document.getElementById('aa-sum-inst');
  (state.instituciones || []).forEach(i => { const o = document.createElement('option'); o.value = i.id; o.textContent = i.nombre; fInst.appendChild(o); });
  const cmpc = (state.instituciones || []).find(i => String(i.nombre).toUpperCase().indexOf('CMPC') !== -1);
  if (cmpc) fInst.value = cmpc.id;
  const emp = String(r.empresa || '').trim().toUpperCase();
  const igual = emp && (state.instituciones || []).find(i => String(i.nombre).toUpperCase().indexOf(emp) !== -1);
  if (igual) fInst.value = igual.id;
  const fTipo = document.getElementById('aa-sum-tipo');
  poblarSelectTiposRecurso_(fTipo, r.tipo_recurso || null);
  cargarTiposRecurso_().then(() => poblarSelectTiposRecurso_(fTipo, r.tipo_recurso || null)).catch(() => {});
  m.classList.add('show');
}

/* ---------- ⏬ Sacar del copamiento (14-12-2026, v3: sin restricciones) ----------
 * Saca la ruta SIGEI elegida del plan de los escenarios marcados, SIN bloqueos: se quita del plan el TRAMO que coincide con esa ruta
 * (a ≤ AA_SIG_TOL_M y de al menos AA_REC_MIN_M seguidos: un cruce o un empalme no se corta) en toda línea planificada que pase por él.
 *  · Copia de la ruta (sumada con su nombre): se elimina; si estaba unida a otros tramos, queda solo lo demás y pierde el nombre.
 *  · Otra línea del plan que pasa por el mismo camino: se le quita ese tramo (lo demás queda igual); si no le queda nada, se elimina.
 * Recortar = eliminar la fila y volver a insertarla con la forma nueva y el MISMO id (restaurar_entidad_planificada, SQL 135): un UPDATE
 * de la geometría se copiaría a la misma ruta en las otras alertas (trigger SQL 106 / 152) y tocaría escenarios que no se marcaron.
 * Lo eliminado queda en la papelera del Planificador (js/26); todo se puede deshacer en el aviso. La ruta SIGEI sigue en el mapa. */
const AA_REC_MIN_M = 200, AA_REC_PASO_M = 10, AA_REC_RESTO_M = 30, AA_REC_AVISO_MS = 30000;

function aaMetros_(a, b) { const k = Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180) * 111320; return Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * 110540); }
function aaKmPartes_(partes) { let m = 0; partes.forEach(p => { for (let i = 1; i < p.length; i++) m += aaMetros_(p[i - 1], p[i]); }); return m / 1000; }
function aaTolGrados_(caja) { return { tLat: AA_SIG_TOL_M / 110540, tLng: AA_SIG_TOL_M / (Math.cos(((caja[1] + caja[3]) / 2) * Math.PI / 180) * 111320) }; }

/** Forma de la línea g SIN el tramo que coincide con la ruta yo ({ _partes, _caja }).
 *  { cambia: false } si no comparte camino con ella; { cambia: true, g: null } si no le queda nada. */
function aaRecortarLinea_(g, yo) {
  const { tLat, tLng } = aaTolGrados_(yo._caja), out = []; let cambia = false;
  aaPartes_(g).forEach(parte => {
    if (parte.length < 2) return;
    // Puntos cada ~AA_REC_PASO_M (o = vértice original) y si están sobre la ruta
    const pts = [];
    for (let i = 1; i < parte.length; i++) {
      const a = parte[i - 1], b = parte[i], n = Math.max(1, Math.ceil(aaMetros_(a, b) / AA_REC_PASO_M));
      for (let j = 0; j < n; j++) { const f = j / n; pts.push({ c: j ? [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] : a, o: !j }); }
    }
    pts.push({ c: parte[parte.length - 1], o: true });
    pts.forEach(p => { p.en = aaCercaDeLinea_(p.c, yo, tLat, tLng); });
    // Solo se quitan los tramos sobre la ruta de al menos AA_REC_MIN_M seguidos
    for (let i = 0; i < pts.length;) {
      if (!pts[i].en) { i++; continue; }
      let j = i, m = 0;
      while (j + 1 < pts.length && pts[j + 1].en) { m += aaMetros_(pts[j].c, pts[j + 1].c); j++; }
      if (m < AA_REC_MIN_M) { for (let q = i; q <= j; q++) pts[q].en = false; } else cambia = true;
      i = j + 1;
    }
    // Lo que queda: cada tramo fuera de la ruta con sus vértices originales y sus dos puntas
    for (let i = 0; i < pts.length;) {
      if (pts[i].en) { i++; continue; }
      let j = i;
      while (j + 1 < pts.length && !pts[j + 1].en) j++;
      const seg = pts.slice(i, j + 1).filter((p, q, arr) => p.o || q === 0 || q === arr.length - 1).map(p => p.c);
      if (seg.length >= 2 && aaKmPartes_([seg]) * 1000 >= AA_REC_RESTO_M) out.push(seg);
      i = j + 1;
    }
  });
  if (!cambia) return { cambia: false };
  if (!out.length) return { cambia: true, g: null, km: 0 };
  return { cambia: true, km: aaKmPartes_(out), g: out.length === 1 ? { type: 'LineString', coordinates: out[0] } : { type: 'MultiLineString', coordinates: out } };
}

/** Activación de las rutas del área con esos cambios aplicados (simulación: no toca nada). */
function aaActivasCon_(D, ops) {
  const items = D.items, cache = D.sigAct, por = {};
  ops.forEach(o => { por[String(o.it.id)] = o; });
  D.items = items.map(i => {
    const o = por[String(i.id)];
    if (!o) return i;
    return o.accion === 'eliminar' ? null : Object.assign({}, i, { g: o.g, desc: o.desc != null ? o.desc : i.desc, _partes: null, _caja: null });
  }).filter(Boolean);
  D.sigAct = null;
  const res = aaSigeiActivas_(D);
  D.items = items; D.sigAct = cache;
  return res;
}
/** Qué se hace en cada escenario: { esc: { activa, ops: [{ it, accion 'eliminar'|'recortar', g, km, desc }], otras (rutas que también dejan
 *  de contar porque comparten ese camino), queda (seguiría activada) } }. */
function aaPlanSacar_(D, s) {
  const base = aaSigeiActivas_(D), out = {};   // deja _partes / _caja en cada línea
  const partes = aaPartes_(s.g), yo = { _partes: partes, _caja: aaCaja_(partes) }, caja = yo._caja, { tLat, tLng } = aaTolGrados_(caja);
  const nombre = r => r.nombre_ruta || r.alias || r.id, k = areaClave_(s.r.nombre_ruta || s.r.id);
  AA_ESC.forEach(([e]) => {
    const activa = !!((base[s.r.id] || { act: {} }).act[e]), ops = [];
    D.items.forEach(x => {
      if (x.esc !== e || x.fig !== 'ruta' || String(x.id).indexOf('ya-') === 0 || !x._caja) return;
      const porNombre = !!k && aaNombreDesc_(x.desc) === k;
      const cerca = !(x._caja[2] < caja[0] - tLng || x._caja[0] > caja[2] + tLng || x._caja[3] < caja[1] - tLat || x._caja[1] > caja[3] + tLat);
      if (!porNombre && !cerca) return;
      const rc = cerca ? aaRecortarLinea_(x.g, yo) : { cambia: false };
      if (porNombre) {
        // Copia de esta ruta: se elimina, salvo que estuviera unida a otros tramos (queda lo demás, sin el nombre de esta ruta)
        if (rc.cambia && rc.g && rc.km >= 0.25 * (x.km || 0)) ops.push({ it: x, accion: 'recortar', g: rc.g, km: rc.km, desc: 'Recorrido de patrullaje (sin ' + nombre(s.r) + ')' });
        else ops.push({ it: x, accion: 'eliminar' });
      } else if (rc.cambia) ops.push(rc.g ? { it: x, accion: 'recortar', g: rc.g, km: rc.km } : { it: x, accion: 'eliminar' });
    });
    let otras = [], queda = false;
    if (ops.length) {
      const r = aaActivasCon_(D, ops);
      queda = activa && !!((r[s.r.id] || { act: {} }).act[e]);
      otras = D.sigei.filter(o => o.r.id !== s.r.id && !!((base[o.r.id] || { act: {} }).act[e]) && !((r[o.r.id] || { act: {} }).act[e])).map(o => nombre(o.r));
    }
    out[e] = { activa, ops, otras: [...new Set(otras)], queda };
  });
  return out;
}

function aaAbrirSacar_(id) {
  const A = state.aa, x = A.rutaIdx[id]; if (!x) return;
  A.mapa.closePopup();
  const r = x.s.r, plan = aaPlanSacar_(x.D, x.s);
  if (!AA_ESC.some(([e]) => plan[e].activa)) { mostrarToast_('Esta ruta no está en el copamiento de ningún escenario.'); return; }
  let m = document.getElementById('aa-sac-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'aa-sac-modal'; m.className = 'aa-modal';
    document.getElementById('alertasarea-panel').appendChild(m);
    m.addEventListener('click', e => {
      if (e.target === m || e.target.closest('[data-aa-sac="cerrar"]')) { m.classList.remove('show'); return; }
      if (e.target.closest('[data-aa-sac="ok"]')) aaConfirmarSacar_();
    });
    m.addEventListener('change', aaContarSacar_);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('show')) m.classList.remove('show'); });
  }
  A.sacando = id; A.sacPlan = plan;
  const comunas = [...new Set(x.D.items.filter(i => plan[i.esc] && plan[i.esc].ops.some(o => o.it === i)).map(i => i.comuna).filter(Boolean))];
  const lista = n => n.length > 3 ? n.slice(0, 3).join(', ') + ' y ' + (n.length - 3) + ' más' : n.join(', ');
  const fila = (e, ico) => {
    const p = plan[e], puede = p.activa && p.ops.length > 0;
    const el = p.ops.filter(o => o.accion === 'eliminar').length, rec = p.ops.length - el;
    let estado, info = '', ojo = '';
    if (!p.activa) estado = 'No está en el copamiento';
    else if (!puede) { estado = 'En el copamiento'; ojo = '⚠️ No se encontró en el plan un tramo que coincida con esta ruta: se revisa en el Planificador de la comuna.'; }
    else {
      estado = 'En el copamiento';
      info = 'Se quita del plan el tramo de esta ruta' + (rec ? '; el resto del plan queda igual.' : '.');
      if (p.otras.length) ojo = '⚠️ También deja de contar ' + lista(p.otras) + ': comparte ese mismo camino.';
      else if (p.queda) ojo = '⚠️ Aun así seguiría activada: otras líneas del plan la cubren en tramos cortos. Se revisa en el Planificador de la comuna.';
    }
    return '<label class="aa-sac-e' + (puede ? '' : ' off') + '"><input type="checkbox" data-aa-sac-esc="' + escapeHtml_(e) + '"' +
      (puede ? (e === A.esc ? ' checked' : '') : ' disabled') + '>' +
      '<span><b>' + ico + ' ' + escapeHtml_(nombreEscenario_(e)) + '</b><small>' + escapeHtml_(estado) + '</small>' +   // xss-ok: ico es constante de AA_ESC
      (info ? '<em class="info">' + escapeHtml_(info) + '</em>' : '') + (ojo ? '<em class="ojo">' + escapeHtml_(ojo) + '</em>' : '') + '</span></label>';
  };
  m.innerHTML = '<div class="aa-modal-caja aa-modal-chica"><div class="aa-modal-h"><b>⏬ Sacar del copamiento</b>' +
      '<button type="button" class="aa-btn aa-modal-x" data-aa-sac="cerrar" title="Cerrar (Esc)">✕</button></div>' +
    '<div class="aa-modal-cuerpo aa-form">' +
      '<div class="aa-sum-ruta">🚓 <b>' + escapeHtml_(r.nombre_ruta || r.alias || r.id) + '</b><small>' +
        escapeHtml_(['Ruta SIGEI', aTitulo_(x.D.h.area), r.sector ? 'Sector ' + r.sector : '', aaNum_(x.s.km, 1) + ' km', comunas.length ? 'copamiento de ' + comunas.join(', ') : ''].filter(Boolean).join(' · ')) + '</small></div>' +
      '<div class="aa-nota">Esta ruta sale del plan de los escenarios que marques y deja de contar en el copamiento. Sigue en el mapa, en la capa de rutas SIGEI.</div>' +
      '<div class="aa-sac-g">' + AA_ESC.map(([e, i]) => fila(e, i)).join('') + '</div>' +   // xss-ok: fila() escapa cada valor
      '<div class="aa-sum-err" id="aa-sac-err"></div>' +
      '<div class="aa-acciones aa-sum-acc"><button type="button" class="aa-btn" data-aa-sac="cerrar">Cancelar</button>' +
        '<button type="button" class="turnos-btn aa-sac-ok" data-aa-sac="ok" id="aa-sac-ok">⏬ Sacar</button></div>' +
    '</div></div>';
  aaContarSacar_();
  m.classList.add('show');
}
function aaContarSacar_() {
  const n = document.querySelectorAll('#aa-sac-modal [data-aa-sac-esc]:checked').length, b = document.getElementById('aa-sac-ok');
  if (b) { b.disabled = !n; b.textContent = '⏬ Sacar' + (n ? (n === 1 ? ' de 1 escenario' : ' de ' + n + ' escenarios') : ''); }
}

async function aaConfirmarSacar_() {
  const A = state.aa, x = A.rutaIdx[A.sacando], plan = A.sacPlan; if (!x || !plan) return;
  const err = document.getElementById('aa-sac-err'), btn = document.getElementById('aa-sac-ok');
  err.classList.remove('show');
  const escs = [...document.querySelectorAll('#aa-sac-modal [data-aa-sac-esc]:checked')].map(c => c.dataset.aaSacEsc).filter(e => plan[e] && plan[e].ops.length);
  const ops = [].concat(...escs.map(e => plan[e].ops));
  if (!ops.length) return;
  const r = x.s.r, k = areaClave_(r.nombre_ruta || r.id), hechas = [], fallos = [];
  btn.disabled = true;
  try {
    for (const op of ops) {
      const it = op.it;
      btn.textContent = 'Sacando de ' + nombreEscenario_(it.esc) + '…';
      // .select('*') = filas realmente borradas (un DELETE que el RLS no deja responde éxito con cero filas)
      const { data, error } = await supabaseClient.from('planificacion_recursos').delete().eq('id', it.id).select('*');
      if (error) { fallos.push(error.message); continue; }
      if (!data || !data.length) { fallos.push('sin permiso sobre esa línea o ya no existe'); continue; }
      const fila = data[0], antes = { g: it.g, desc: it.desc, km: it.km };
      if (op.accion === 'recortar') {
        // Misma fila (mismo id, plan, institución…) con la forma sin el tramo de esta ruta
        const nueva = Object.assign({}, fila, { geom: op.g }, op.desc != null ? { descripcion: op.desc } : {});
        const { error: e2 } = await supabaseClient.rpc('restaurar_entidad_planificada', { p_fila: nueva });
        if (e2) {
          const { error: e3 } = await supabaseClient.rpc('restaurar_entidad_planificada', { p_fila: fila });
          fallos.push(e2.message + (e3 ? ' · y no se pudo devolver la línea original: queda en 🗑️ Recuperar' : ''));
          if (e3) hechas.push({ fila, it, accion: 'eliminar', antes });
          continue;
        }
        it.g = op.g; it.km = op.km; if (op.desc != null) it.desc = op.desc;
        delete it._partes; delete it._caja;
      }
      hechas.push({ fila, it, accion: op.accion, antes });
    }
    if (!hechas.length) { err.textContent = 'No se pudo sacar: ' + (fallos[0] || 'error'); err.classList.add('show'); return; }
    // Papelera del Planificador (js/26): las líneas eliminadas también se recuperan con «🗑️ Recuperar» de esa comuna
    const elim = hechas.filter(q => q.accion === 'eliminar'), idsE = new Set(elim.map(q => String(q.fila.id))), hechos = new Set(hechas.map(q => q.it.esc));
    if (elim.length) {
      const papel = elim.map(q => ({ fila: q.fila, eliminada_en: new Date().toISOString(), comuna: q.it.comunaId || null,
        texto: [q.it.inst, q.it.tipo, q.antes.desc].filter(Boolean).join(' · ') || 'Entidad planificada', tipo: q.fila.tipo_geometria || '' }));
      guardarPapelera_(papel.concat(leerPapelera_().filter(p => !idsE.has(String(p.fila.id)))));
    }
    // Al día sin volver a leer: fuera las líneas eliminadas y las marcas «ya estaba» de esa ruta en esos escenarios
    x.D.items = x.D.items.filter(i => !idsE.has(String(i.id)) && !(String(i.id).indexOf('ya-') === 0 && hechos.has(i.esc) && aaNombreDesc_(i.desc) === k));
    x.D.sigAct = null;
    A.fijas.add(String(r.id));   // la ruta sacada se sigue dibujando aunque la capa «Sin activar» esté apagada
    document.getElementById('aa-sac-modal').classList.remove('show');
    aaPintarMapa_(); aaPintarLado_();
    const act = aaSigeiActivas_(x.D), sigue = [...hechos].filter(e => (act[r.id] || { act: {} }).act[e]);
    const otras = [...new Set([].concat(...[...hechos].map(e => plan[e].otras)))];
    aaAvisoDeshacerSacar_(x.D, hechas, '«' + (r.nombre_ruta || r.id) + '» sacada del copamiento en ' + [...hechos].map(e => nombreEscenario_(e)).join(', ') +
      (otras.length ? ' · también dejó de contar ' + otras.join(', ') : '') +
      (sigue.length ? ' · sigue activada en ' + sigue.map(e => nombreEscenario_(e)).join(', ') : '') + (fallos.length ? ' · falló: ' + fallos[0] : ''));
  } catch (e) {
    err.textContent = 'No se pudo sacar: ' + (e.message || e); err.classList.add('show');
  } finally {
    btn.disabled = false; aaContarSacar_();
  }
}

/** Aviso con «↶ Deshacer» (AA_REC_AVISO_MS): devuelve cada línea tal como estaba (restaurar_entidad_planificada, SQL 135, mismo id). */
function aaAvisoDeshacerSacar_(D, hechas, texto) {
  let av = document.getElementById('aa-aviso-sacar');
  if (!av) { av = document.createElement('div'); av.id = 'aa-aviso-sacar'; av.className = 'aa-aviso'; document.body.appendChild(av); }
  clearTimeout(av._t);
  av.innerHTML = '<span>⏬ ' + escapeHtml_(texto) + '</span><button type="button" class="aa-aviso-des">↶ Deshacer</button><button type="button" class="aa-aviso-x" title="Cerrar">✕</button>';
  av.classList.add('show');
  const [bDes, bCer] = av.querySelectorAll('button');
  bCer.addEventListener('click', () => av.classList.remove('show'));
  bDes.addEventListener('click', async () => {
    bDes.disabled = true; bDes.textContent = 'Recuperando…';
    const vuelven = [], fallos = [];
    for (const q of hechas.slice().reverse()) {
      if (q.accion === 'recortar') {
        // Fuera la forma recortada y vuelve la original (sin UPDATE: no se copia a las otras alertas)
        const { error: e1 } = await supabaseClient.from('planificacion_recursos').delete().eq('id', q.fila.id);
        if (e1) { fallos.push(e1.message); continue; }
      }
      const { error } = await supabaseClient.rpc('restaurar_entidad_planificada', { p_fila: q.fila });
      if (error) fallos.push(error.message); else vuelven.push(q);
    }
    if (vuelven.length) {
      const idsV = new Set(vuelven.map(q => String(q.fila.id)));
      guardarPapelera_(leerPapelera_().filter(p => !idsV.has(String(p.fila.id))));
      vuelven.forEach(q => {
        q.it.g = q.antes.g; q.it.desc = q.antes.desc; q.it.km = q.antes.km;
        delete q.it._partes; delete q.it._caja;
        if (D.items.indexOf(q.it) === -1) D.items.push(q.it);
      });
      D.sigAct = null;
      aaPintarMapa_(); aaPintarLado_();
    }
    av.classList.remove('show');
    mostrarToast_(fallos.length ? '⚠️ No se pudo deshacer todo: ' + fallos[0] : '↶ Ruta devuelta al copamiento.');
  });
  av._t = setTimeout(() => av.classList.remove('show'), AA_REC_AVISO_MS);
}

/** Plan de la comuna para el escenario (lo crea si falta, como planEscenarioTraspaso_ de js/19). */
async function aaPlanEscenario_(planes, slug, esc) {
  const ya = planes.find(p => p.escenario === esc);
  if (ya) return { plan: ya };
  const { data, error } = await supabaseClient.rpc('obtener_o_crear_plan_contingencia', { p_ambito: 'comuna', p_comuna_id: slug, p_area: null, p_escenario: esc });
  const p = Array.isArray(data) ? data[0] : data;
  if (error || !p || !p.id) return { error: (error && error.message) || 'no se pudo crear el plan' };
  const plan = { id: p.id, escenario: esc };
  planes.push(plan);
  return { plan };
}

/** Misma lógica que confirmarTraspasoRuta_ (js/19), con la comuna elegida aquí: una entidad por escenario, sin duplicar (SQL 80) y enlazadas (SQL 68). */
async function aaConfirmarSumar_() {
  const A = state.aa, x = A.rutaIdx[A.sumando]; if (!x) return;
  const err = document.getElementById('aa-sum-err'), btn = document.getElementById('aa-sum-ok');
  const falla = t => { err.textContent = t; err.classList.add('show'); };
  err.classList.remove('show');
  const r = x.s.r, slug = document.getElementById('aa-sum-comuna').value;
  const escenarios = [...document.querySelectorAll('[data-aa-sum-esc]')].filter(c => c.checked && !c.disabled).map(c => c.dataset.aaSumEsc);
  if (!escenarios.length) { falla('Marca al menos un escenario.'); return; }
  const tramos = aaPartes_(x.s.g).filter(t => t && t.length > 1);
  if (!tramos.length) { falla('La ruta no tiene una geometría de línea válida.'); return; }
  const instId = document.getElementById('aa-sum-inst').value, tipo = document.getElementById('aa-sum-tipo').value;
  if (!instId) { falla('Elige la institución.'); return; }
  const desc = 'Ruta de patrullaje: ' + (r.nombre_ruta || r.id) + (r.sector ? ' · ' + r.sector : '');   // = js/19: aaNombreDesc_ la reconoce
  const geo = tramos.length > 1 ? { type: 'MultiLineString', coordinates: tramos } : { type: 'LineString', coordinates: tramos[0] };
  btn.disabled = true;
  try {
    const { data: planes, error: ep } = await supabaseClient.from('planes_contingencia').select('id, escenario').eq('ambito', 'comuna').eq('comuna_id', slug);
    if (ep) { falla('No se pudieron leer los planes: ' + ep.message); return; }
    const lista = planes || [], creados = [], ya = [], fallos = [];
    for (const esc of escenarios) {
      const pe = await aaPlanEscenario_(lista, slug, esc);
      if (pe.error) { fallos.push(nombreEscenario_(esc) + ': ' + pe.error); continue; }
      btn.textContent = 'Revisando ' + nombreEscenario_(esc) + '…';
      const sup = await supabaseClient.rpc('ruta_superpuesta_en_plan', { p_plan_id: pe.plan.id, p_geojson: geo, p_pct: 90 });
      if (!sup.error && sup.data && sup.data.length) { ya.push(esc); continue; }
      btn.textContent = 'Sumando en ' + nombreEscenario_(esc) + '…';
      const { data, error } = await supabaseClient.rpc('crear_linea_planificacion_catalogo', {
        p_plan_id: pe.plan.id, p_institucion_id: instId, p_tipo_recurso: tipo, p_puntos: tramos[0], p_descripcion: desc });
      const fila = data && data[0];
      if (error) { fallos.push(nombreEscenario_(esc) + ': ' + error.message); continue; }
      if (fila && fila.ok === false) { fallos.push(nombreEscenario_(esc) + ': ' + fila.mensaje); continue; }
      if (!fila || !fila.id) { fallos.push(nombreEscenario_(esc) + ': respuesta sin identificador.'); continue; }
      if (tramos.length > 1) {
        const g2 = await supabaseClient.rpc('actualizar_geometria_multilinea_planificacion', { p_id: fila.id, p_partes: tramos });
        if (g2.error) fallos.push(nombreEscenario_(esc) + ' (tramos): ' + g2.error.message);
      }
      creados.push({ id: fila.id, esc });
    }
    if (creados.length > 1) {
      const vin = await supabaseClient.rpc('vincular_ruta_escenarios', { p_ids: creados.map(c => c.id) });
      if (vin.error) console.error('vincular_ruta_escenarios:', vin.error);
    }
    if (fallos.length && !creados.length) { console.error('Sumar al copamiento:', fallos); falla('No se pudo sumar la ruta: ' + fallos[0]); return; }
    // Al día sin volver a leer el área: la línea nueva activa la ruta en esos escenarios
    const inst = (state.instituciones || []).find(i => String(i.id) === String(instId)) || {};
    const com = ((state.comunas || []).find(c => c.id === slug) || {}).comuna || slug;
    creados.concat(ya.map(esc => ({ id: 'ya-' + esc, esc }))).forEach(c => x.D.items.push({ id: c.id, esc: c.esc, comunaId: slug, comuna: com, g: geo, fig: 'ruta',
      km: x.s.km, inst: inst.nombre || 'Institución', color: inst.color_hex || '#16A34A', cmpc: esInstitucionCmpc_({ nombre: inst.nombre }), tipo, desc }));
    x.D.sigAct = null;
    document.getElementById('aa-sum-modal').classList.remove('show');
    aaPintarMapa_(); aaPintarLado_();
    const txt = escs => escs.map(e => nombreEscenario_(e)).join(', ');
    mostrarToast_((fallos.length ? '⚠️ ' : '⏫ ') + '«' + (r.nombre_ruta || r.id) + '» sumada al copamiento de ' + com +
      (creados.length ? ' en ' + txt(creados.map(c => c.esc)) : '') + (ya.length ? ' · ya estaba en ' + txt(ya) : '') + (fallos.length ? ' · falló: ' + fallos[0] : '') + '.');
  } catch (e) {
    falla('No se pudo sumar la ruta: ' + (e.message || e));
  } finally {
    btn.disabled = false; btn.textContent = '⏫ Sumar al copamiento';
  }
}

/* ---------- 📊 Resumen de TODAS las áreas (modal) ---------- */
function aaAbrirResumenSigei_() {
  const A = state.aa;
  let m = document.getElementById('aa-sig-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'aa-sig-modal'; m.className = 'aa-modal';
    m.innerHTML = '<div class="aa-modal-caja"><div class="aa-modal-h"><b>📊 Rutas SIGEI activadas por escenario · todas las áreas</b><div class="aa-acciones" id="aa-sig-acc"></div>' +
      '<button type="button" class="aa-btn aa-modal-x" data-aa-sig="cerrar" title="Cerrar (Esc)">✕</button></div><div class="aa-modal-cuerpo" id="aa-sig-cuerpo"></div></div>';
    document.getElementById('alertasarea-panel').appendChild(m);
    m.addEventListener('click', e => {
      if (e.target === m) { m.classList.remove('show'); return; }
      const b = e.target.closest('[data-aa-sig]'); if (!b) return;
      const acc = b.dataset.aaSig;
      if (acc === 'cerrar') m.classList.remove('show');
      else if (acc === 'excel') aaExcelSigei_(A.base.V.lista, 'Todas las áreas');
      else if (acc === 'abrir') { A.sigAbiertas[b.dataset.v] = !A.sigAbiertas[b.dataset.v]; aaPintarSigeiTodas_(); }
      else if (acc === 'ver') { m.classList.remove('show'); aaCambiarAlcance_(b.dataset.v); }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('show')) m.classList.remove('show'); });
  }
  m.classList.add('show');
  aaResumenSigeiTodas_();
}
async function aaResumenSigeiTodas_() {
  const A = state.aa, cuerpo = document.getElementById('aa-sig-cuerpo');
  try { await aaCargarBase_(); } catch (e) { cuerpo.innerHTML = '<div class="tb-vacio">⚠️ ' + escapeHtml_(e.message || String(e)) + '</div>'; return; }   // xss-ok: el texto va con escapeHtml_
  A.sigErrores = A.sigErrores || {};
  const lista = A.base.V.lista;
  if (lista.some(h => !A.datos[String(h.id_area)])) {
    document.getElementById('aa-sig-acc').innerHTML = '';
    cuerpo.innerHTML = '<div class="aa-sig-cargando"><span class="cc-spin"></span><b id="aa-sig-prog">Leyendo las áreas…</b>' +
      '<div class="aa-prog-barra"><em id="aa-sig-prog-b"></em></div><div class="aa-nota">Se lee una vez cada área; luego queda en memoria 5 minutos.</div></div>';
    await aaAsegurarAreas_(lista, (p, t) => {
      const el = document.getElementById('aa-sig-prog'), b = document.getElementById('aa-sig-prog-b');
      if (el) el.textContent = 'Leyendo ' + t; if (b) b.style.width = Math.round(p) + '%';
    }, (i, n, h, err) => { if (err) A.sigErrores[String(h.id_area)] = err; });
  }
  aaPintarSigeiTodas_();
  if (A.alc && !aaEsArea_(A.alc)) aaPintar_(false);   // el mapa también tiene ahora todas las áreas leídas
}
const AA_SIG_THEAD = '<thead><tr><th>Área de relacionamiento</th><th class="num">Rutas disponibles</th><th class="num">km</th>' +
  '<th class="num">🟢 Normal</th><th class="num">🟡 Alerta Amarilla</th><th class="num">🔴 Alerta Roja</th><th class="num" title="No están en el plan de ningún escenario">⚪ Sin activar</th></tr></thead>';
function aaSigFila_(f, etiqueta, clase, extra) {
  return '<tr class="' + escapeHtml_(clase || '') + '"><td>' + etiqueta + (extra || '') + '</td>' +   // xss-ok: etiqueta y extra se arman con escapeHtml_ en quien llama
    '<td class="num"><b>' + escapeHtml_(aaNum_(f.total)) + '</b></td><td class="num">' + escapeHtml_(aaNum_(f.km, 1)) + '</td>' +
    AA_ESC.map(([e]) => '<td class="num aa-sig-' + escapeHtml_(e) + '"><b>' + escapeHtml_(aaNum_(f.act[e])) + '</b></td>').join('') +   // xss-ok: cada valor va con escapeHtml_
    '<td class="num">' + escapeHtml_(aaNum_(f.sin)) + '</td></tr>';
}
/** «Los Ángeles tiene 10 rutas SIGEI. Se activan 2 en Normal, 5 en Alerta Amarilla y 8 en Alerta Roja.» */
function aaSigFrase_(nombre, t) {
  if (!t.total) return '<b>' + escapeHtml_(nombre) + '</b> no tiene rutas SIGEI en el catastro.';
  return '<b>' + escapeHtml_(nombre) + '</b> tiene <b>' + escapeHtml_(aaNum_(t.total)) + '</b> rutas SIGEI disponibles. Se activan <b>' + escapeHtml_(aaNum_(t.act.Verde)) +
    '</b> en Normal, <b>' + escapeHtml_(aaNum_(t.act.Amarilla)) + '</b> en Alerta Amarilla y <b>' + escapeHtml_(aaNum_(t.act.Roja)) + '</b> en Alerta Roja.' +
    (t.sin ? ' <b>' + escapeHtml_(aaNum_(t.sin)) + '</b> no se activan en ningún escenario.' : '');
}
function aaSigKpis_(t) {
  const k = (cls, num, tit, sub) => '<div class="aa-sig-kpi ' + escapeHtml_(cls) + '"><b>' + escapeHtml_(num) + '</b><span>' + escapeHtml_(tit) + '</span>' +
    (sub ? '<small>' + escapeHtml_(sub) + '</small>' : '') + '</div>';
  return '<div class="aa-sig-kpis">' + k('d', aaNum_(t.total), 'Rutas disponibles', aaNum_(t.km, 1) + ' km') +   // xss-ok: k() escapa cada valor
    k('v', aaNum_(t.act.Verde), '🟢 Normal', 'se activan') + k('a', aaNum_(t.act.Amarilla), '🟡 Alerta Amarilla', 'se activan') +   // xss-ok: k() escapa cada valor
    k('r', aaNum_(t.act.Roja), '🔴 Alerta Roja', 'se activan') + k('s', aaNum_(t.sin), '⚪ Sin activar', 'en ningún escenario') + '</div>';   // xss-ok: k() escapa cada valor
}
function aaPintarSigeiTodas_() {
  const A = state.aa, cuerpo = document.getElementById('aa-sig-cuerpo'); if (!cuerpo) return;
  document.getElementById('aa-sig-acc').innerHTML = '<button type="button" class="aa-btn" data-aa-sig="excel">⬇️ Excel</button>';
  const abiertas = A.sigAbiertas, errores = A.sigErrores || {}, grupos = aaGrupos_(), tot = aaSigVacio_('TOT', 'Total');
  let filas = '';
  Object.keys(grupos).sort().forEach(sg => {
    const subTot = aaSigVacio_('SG', sg);
    let filasSg = '';
    grupos[sg].forEach(h => {
      const id = String(h.id_area), D = A.datos[id];
      if (!D) { filasSg += '<tr><td>🧭 ' + escapeHtml_(aTitulo_(h.area)) + '</td><td colspan="6" class="aa-nota">⚠️ ' + escapeHtml_(errores[id] || 'Sin datos') + '</td></tr>'; return; }   // xss-ok: cada valor va con escapeHtml_
      const R = aaSigeiResumen_(D), abierta = !!abiertas['a:' + id];
      aaSigSumar_(subTot, R.tot);
      const extra = ' <button type="button" class="aa-btn aa-sig-ver" data-aa-sig="abrir" data-v="' + escapeHtml_('a:' + id) + '">' + (abierta ? '▾ sectores' : '▸ sectores') + '</button>' +
        '<button type="button" class="aa-btn aa-sig-ver" data-aa-sig="ver" data-v="' + escapeHtml_('a:' + id) + '" title="Ver esta área en el mapa">🗺️</button>';
      filasSg += aaSigFila_(R.tot, '🧭 <b>' + escapeHtml_(aTitulo_(h.area)) + '</b>', '', extra);   // xss-ok: aaSigFila_ escapa; nombre con escapeHtml_
      if (abierta) filasSg += R.filas.map(f => aaSigFila_(f, '<span class="aa-sig-ind">🧩 ' + escapeHtml_(aTitulo_(f.nombre)) + '</span>', 'aa-sig-ruta')).join('');   // xss-ok: aaSigFila_ escapa; nombre con escapeHtml_
    });
    aaSigSumar_(tot, subTot);
    filas += aaSigFila_(subTot, '🏢 Subgerencia ' + escapeHtml_(aTitulo_(sg)), 'aa-sig-sg',   // xss-ok: aaSigFila_ escapa; nombre con escapeHtml_
      ' <button type="button" class="aa-btn aa-sig-ver" data-aa-sig="ver" data-v="' + escapeHtml_('sg:' + sg) + '" title="Ver la subgerencia en el mapa">🗺️</button>') + filasSg;   // xss-ok: filasSg armado con escapeHtml_
  });
  cuerpo.innerHTML = '<div class="aa-sig-frase">' + aaSigFrase_('El sistema', tot) + '</div>' + aaSigKpis_(tot) +   // xss-ok: aaSigFrase_ / aaSigKpis_ escapan por dentro
    '<div class="aa-sig-scroll"><table class="aa-tabla aa-sig-tabla">' + AA_SIG_THEAD + '<tbody>' + filas +   // xss-ok: filas armadas con escapeHtml_
    aaSigFila_(tot, '<b>Total de las áreas vigentes</b>', 'aa-sig-tot') + '</tbody></table></div>' +   // xss-ok: aaSigFila_ escapa; etiqueta constante
    '<div class="aa-nota">Activada = la ruta está en el plan de ese escenario.</div>';
}

/** Excel de las rutas SIGEI de las áreas indicadas (las que ya están leídas): por área, por sector y por ruta. */
async function aaExcelSigei_(lista, nombre) {
  const A = state.aa;
  // SheetJS se carga bajo demanda (js/06), no está en la página desde el inicio
  let XLSX;
  try { XLSX = await tbCargarSheetJs_(); }
  catch (e) { mostrarToast_('No se pudo cargar la librería de Excel: ' + (e.message || e)); return; }
  const areas = (lista || []).filter(h => A.datos[String(h.id_area)]);
  if (!areas.length) { mostrarToast_('Todavía no hay datos para descargar.'); return; }
  const r1 = n => Math.round((Number(n) || 0) * 10) / 10;
  const fila = (f, base) => Object.assign({}, base, { 'Rutas disponibles': f.total, 'km': r1(f.km),
    'Activadas Normal': f.act.Verde, 'Activadas Alerta Amarilla': f.act.Amarilla, 'Activadas Alerta Roja': f.act.Roja, 'Sin activar (ningún escenario)': f.sin });
  const si = v => v ? 'Sí' : 'No';
  const porArea = [], porSector = [], rutas = [];
  areas.forEach(h => {
    const D = A.datos[String(h.id_area)], R = aaSigeiResumen_(D), base = { 'Subgerencia': aTitulo_(h.subgerencia || ''), 'Área': aTitulo_(h.area) };
    porArea.push(fila(R.tot, base));
    R.filas.forEach(f => {
      porSector.push(fila(f, Object.assign({}, base, { 'Sector': f.nombre })));
      f.rutas.forEach(({ s, a }) => rutas.push(Object.assign({}, base, { 'Sector': f.nombre, 'Ruta': s.r.nombre_ruta || null, 'Alias': s.r.alias || null,
        'Comuna': (aaComunasDeRuta_(D, s)[0] || {}).comuna || s.r.comuna || null, 'Tipo de recurso': s.r.tipo_recurso || null, 'km': r1(s.km),
        'Normal': si(a.act.Verde), 'Alerta Amarilla': si(a.act.Amarilla), 'Alerta Roja': si(a.act.Roja) })));
    });
  });
  const wb = XLSX.utils.book_new();
  const hoja = (filas, n) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.length ? filas : [{ Sin: 'datos' }]), n);
  hoja(porArea, 'Por área');
  hoja(porSector, 'Por sector');
  hoja(rutas, 'Rutas SIGEI');
  XLSX.writeFile(wb, 'rutas_sigei_' + areaClave_(nombre || 'areas').toLowerCase() + '_' + fechaISO_(new Date()) + '.xlsx');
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
  const A = state.aa, h = aaEsArea_(A.alc) ? aaAreasAlcance_(A.alc)[0] : null, D = h && A.datos[String(h.id_area)];
  if (!D) { mostrarToast_('Elige primero un área.'); return; }
  if (hayModoTrabajoActivo_()) { mostrarToast_('🔒 Termina o cancela ' + nombreModoTrabajo_() + ' en el Planificador antes de cambiar de área.'); return; }
  if (!D.comunas.length) { mostrarToast_('Esta área no tiene comunas asignadas (Administración › Comunas por área).'); return; }
  const texto = areasDisponibles_().find(a => areaClave_(a) === areaClave_(D.h.area)) || D.h.area;
  mostrarVista_('mapa', 'planificador');
  try { await activarModoArea_(texto); }
  catch (e) { mostrarToast_('No se pudo abrir el modo Área: ' + (e.message || e)); }
}
