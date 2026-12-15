/* ==================== 🗺️ DESCARGAS GEOGRÁFICAS (Planificador CMPC ▾, 02-11-2026) ====================
 * Solo Administrador. Como el Planificador gráfico (filtros + mapa), pero su función es DESCARGAR la información geográfica del
 * sistema en GeoJSON y KML (Google Earth): recursos (puntos), sus rutas asociadas (escenario Normal), rutas SIGEI, las demás
 * entidades planificadas (por escenario e institución) y los límites de comunas, todo con los filtros de subgerencia, área,
 * sector, comuna, tipo, escenario e institución. Cada capa se descarga sola o todas juntas (KML con una carpeta por capa).
 * El KML se arma con dgKml_: XML escapado, sin caracteres inválidos, estilos por color y ExtendedData con los atributos. */
state.dg = { base: null, res: null, mapa: null, capasMapa: null, listeners: false, cargando: false, sigei: null };
// 08-12-2026: TODO el módulo trabaja solo con las ÁREAS VIGENTES de area_homologacion (recursos, rutas y áreas); 'areas' (polígonos de los
// sectores de cada área, RPC sectores_areas_geojson) va primero para que se dibuje debajo de las rutas.
const DG_CAPAS = [
  { k: 'areas', nom: '🗺️ Áreas de relacionamiento (sectores)', color: '#0284C7' },
  { k: 'recursos', nom: '📍 Recursos (puntos)', color: '#2563EB' },
  { k: 'rutasRec', nom: '🔗 Rutas asociadas a los recursos (Normal)', color: '#16A34A' },
  { k: 'bmp', nom: '🚒 Rutas de Brigadas Multipropósito (BMP)', color: '#EA580C' },
  { k: 'sigei', nom: '🚓 Rutas de Patrullaje SIGEI', color: '#DC2626' },
  // 15-12-2026: solo LÍNEAS del plan de copamiento, cada ruta UNA vez con sus escenarios (dgRutasInstitucion_); arch = nombre en el archivo
  { k: 'rutasMun', nom: '🏛️ Rutas de Municipalidades', color: '#0D9488', arch: 'rutas_municipalidades' },
  { k: 'rutasInst', nom: '🤝 Rutas de otras instituciones (sin CMPC)', color: '#9333EA', arch: 'rutas_otras_instituciones' },
  { k: 'entidades', nom: '🧭 Entidades planificadas (escenarios)', color: '#7C3AED' },
  { k: 'comunas', nom: '🏘️ Límites de comunas', color: '#475569' },
  { k: 'predios', nom: '🌾 Predios de agricultores', color: '#65A30D' },   // SQL 150 (agr_predios)
];
function puedeDescargasGeo_() { return !!(state.perfil && state.perfil.perfil === 'Administrador'); }
function dgEsBmp_(tipo) { return areaClave_(tipo).includes('MULTIPROPOSITO'); }

/** Municipalidad = institución cuyo nombre contiene «MUNICIPAL» (misma regla que la base, SQL 231). */
function dgEsMunicipal_(nombre) { return areaClave_(nombre).includes('MUNICIPAL'); }

/** Rutas (líneas) planificadas de las municipalidades (`mun`) y de las demás instituciones salvo CMPC (`otras`). La misma ruta copiada en
 *  varias alertas o comunas (misma institución y mismo trazado a 6 decimales) sale UNA vez con la lista de escenarios y comunas. Solo comunas
 *  de un área vigente; las demás se cuentan en `fuera`. filas = planificacion_recursos_geojson; ctx = { escPlan, comunaPlan, comunaDe(slug),
 *  areasDe(id_comuna) → nombres de las áreas vigentes }. */
function dgRutasInstitucion_(filas, ctx) {
  const grupos = new Map(), fuera = { mun: new Set(), otras: new Set() };
  filas.forEach(f => {
    const g = dgGeom_(f.geom_geojson);
    if (!g || (g.type !== 'LineString' && g.type !== 'MultiLineString')) return;
    const inst = f.instituciones || {};
    if (esInstitucionCmpc_(inst)) return;
    const k = dgEsMunicipal_(inst.nombre) ? 'mun' : 'otras', geom = dgGeom6_(g), clave = String(f.institucion_id) + '|' + JSON.stringify(geom.coordinates);
    const com = ctx.comunaDe(ctx.comunaPlan[f.plan_id]), areas = com ? ctx.areasDe(Number(com.id_comuna)) : [];
    if (!areas.length) { fuera[k].add(clave); return; }
    let x = grupos.get(clave);
    if (!x) { x = { k, geom, inst, idInst: String(f.institucion_id), escs: new Set(), comunas: new Set(), areas: new Set(), tipos: new Set(), descs: new Set(), recs: new Set() }; grupos.set(clave, x); }
    x.escs.add(ctx.escPlan[f.plan_id]); x.comunas.add(com.comuna); areas.forEach(a => x.areas.add(a));
    if (f.tipo_recurso) x.tipos.add(f.tipo_recurso);
    if (f.descripcion && String(f.descripcion).trim()) x.descs.add(String(f.descripcion).trim());
    if (f.recurso_ref_clave) x.recs.add(f.recurso_ref_clave);
  });
  const junto = s => [...s].join(' / ') || null, sal = { mun: [], otras: [] };
  grupos.forEach((x, clave) => {
    const institucion = x.inst.nombre || 'Sin institución', comuna = junto(x.comunas);
    fuera[x.k].delete(clave);                                   // la misma ruta también está en una comuna de área vigente
    sal[x.k].push({ geometry: x.geom, _nombre: institucion + ' · ' + (junto(x.descs) || junto(x.tipos) || 'Ruta') + ' · ' + comuna,
      _color: x.inst.color_hex || (x.k === 'mun' ? '#0D9488' : '#9333EA'), _carpeta: x.k === 'mun' ? comuna : institucion, _idInst: x.idInst, _inst: institucion,
      properties: { institucion, comuna, area_relacionamiento: junto(x.areas), escenarios: ['Verde', 'Amarilla', 'Roja'].filter(e => x.escs.has(e)).map(nombreEscenario_).join(', '),
        tipo_recurso: junto(x.tipos), descripcion: junto(x.descs), recurso_asociado: junto(x.recs), km_calculado: Math.round(dgKmGeom_(x.geom) * 100) / 100 } });
  });
  const orden = (a, b) => a._inst.localeCompare(b._inst, 'es') || a.properties.comuna.localeCompare(b.properties.comuna, 'es') || a._nombre.localeCompare(b._nombre, 'es');
  sal.mun.sort(orden); sal.otras.sort(orden);
  return { mun: sal.mun, otras: sal.otras, fuera: { mun: fuera.mun.size, otras: fuera.otras.size } };
}

/** Áreas vigentes de area_homologacion y cómo ubicar el área de una ruta / recurso (mismas reglas que conteo_rutas_por_area.sql:
 *  id_area si es vigente; si no, por nombre con areaClave_ = clave_area_red_vial_). */
function dgAreasVigentes_(areasH) {
  const lista = (areasH || []).filter(h => !(h.vigente === false || String(h.vigente).toLowerCase() === 'false'));
  const porId = {}, porClave = {};
  lista.forEach(a => { porId[Number(a.id_area)] = a; const k = areaClave_(a.area); if (k && !porClave[k]) porClave[k] = a; });
  return { lista, porId, porClave,
    deNombre: n => porClave[areaClave_(n)] || null,
    deRuta: r => (r.id_area != null && r.id_area !== '' && porId[Number(r.id_area)]) || porClave[areaClave_(r.area_nombre)] || null };
}

/** Lee todas las filas de una consulta (PostgREST entrega como máximo 1.000 por llamada). */
async function dgLeerTodo_(crear) {
  const out = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await crear().range(d, d + 999);
    if (error) throw error;
    out.push(...(data || [])); if (!data || data.length < 1000) break;
  }
  return out;
}
function dgGeom_(g) { if (!g) return null; if (typeof g === 'string') { try { g = JSON.parse(g); } catch (e) { return null; } } return g.type === 'Feature' ? g.geometry : g; }

async function abrirDescargasGeo_() {
  const cuerpo = document.getElementById('dg-cuerpo');
  if (!state.dg.base) {
    cuerpo.innerHTML = '<div class="tb-vacio">Leyendo recursos, rutas SIGEI y comunas…</div>';
    try {
      const [recursos, sigei, ac, planes, areasH, rutasCat] = await Promise.all([
        dgLeerTodo_(() => supabaseClient.from('recursos_disponibles_area_geojson')
          .select('id, codigo_ref, clave_radial, nombre_recurso, tipo_recurso, tipo_movil, empresa, zona_alerta, subgerencia, area, sector, id_comuna, comuna, lat, lng, fecha_inicio_operacion, actividad, institucion_id')),
        dgLeerTodo_(() => supabaseClient.from('v_rutas_patrullaje')
          .select('id, nombre_ruta, alias, temporada, tipo_recurso, actividad, tipo_movil, km, empresa, zona_alerta, sector, subgerencia, area, id_comuna, comuna, geometry')),
        dgLeerTodo_(() => supabaseClient.from('v_area_comunas_admin').select('area, id_comuna')),
        dgLeerTodo_(() => supabaseClient.from('planes_contingencia').select('id, escenario, comuna_id').eq('ambito', 'comuna')),
        dgLeerTodo_(() => supabaseClient.from('area_homologacion').select('*').order('id_area')),
        dgLeerTodo_(() => supabaseClient.from('rutas_patrullaje').select('id, id_area, area_nombre, id_comuna, km').order('id')),
      ]);
      // Solo áreas vigentes: la ruta SIGEI toma el área homologada (id_area / area_nombre del catastro) y sin área vigente queda fuera
      const V = dgAreasVigentes_(areasH);
      const catPorId = {}; rutasCat.forEach(r => { catPorId[String(r.id)] = r; });
      const sigeiVig = [];
      sigei.forEach(v => { const c = catPorId[String(v.id)], a = c ? V.deRuta(c) : null;
        if (a) sigeiVig.push(Object.assign({}, v, { area: a.area, id_area: Number(a.id_area) })); });
      // Recursos: solo los de un área vigente, con el nombre del área tal como está en area_homologacion (así calzan filtros y carpetas)
      const recVig = recursos.filter(r => V.deNombre(r.area)).map(r => Object.assign({}, r, { area: V.deNombre(r.area).area }));
      const nombreArea = {}; V.lista.forEach(a => { nombreArea[SG_KEY(a.area)] = a.area; });
      const subgDeArea = {}; recVig.forEach(r => { const k = SG_KEY(r.area); if (r.subgerencia && !subgDeArea[k]) subgDeArea[k] = String(r.subgerencia).toUpperCase(); });
      state.dg.base = { recursos: recVig, sigei: sigeiVig, ac, planes, nombreArea, subgDeArea, V,
        fuera: { recursos: recursos.length - recVig.length, sigei: sigei.length - sigeiVig.length } };
    } catch (e) {
      cuerpo.innerHTML = '<div class="tb-vacio">No se pudieron leer los datos: ' + escapeHtml_(e.message || String(e)) + '</div>';
      return;
    }
  }
  if (!document.getElementById('dg-mapa')) dgArmarPantalla_();
  dgRefrescarOpciones_();
  setTimeout(() => { if (state.dg.mapa) state.dg.mapa.invalidateSize(); }, 80);
}

function dgArmarPantalla_() {
  const cuerpo = document.getElementById('dg-cuerpo');
  // 02-11-2026 v2: filtro SIMPLE (Área —agrupada por subgerencia—, Comuna y Tipo); lo demás en «➕ Más filtros»
  cuerpo.innerHTML =
    '<div class="dg-lado">' +
      '<div class="dg-bloque"><b>1 · Filtros</b>' +
        '<label>Área de relacionamiento<select id="dg-area" class="admin-search"></select></label>' +
        '<label>Comuna<select id="dg-comuna" class="admin-search"></select></label>' +
        '<label>Tipo de recurso<select id="dg-tipo" class="admin-search" multiple></select></label>' +
        '<details class="dg-mas"><summary>➕ Más filtros</summary>' +
          '<label>Sector<select id="dg-sector" class="admin-search" multiple></select></label>' +
          '<label>Institución (entidades)<select id="dg-inst" class="admin-search" multiple>' +
            (state.instituciones || []).slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es')).map(i => '<option value="' + escapeHtml_(i.id) + '">' + escapeHtml_(i.nombre) + '</option>').join('') + '</select></label>' +
          '<div class="dg-escs"><span>Escenarios (entidades)</span>' + [['Verde', '🟢'], ['Amarilla', '🟡'], ['Roja', '🔴']].map(([e, i]) =>
            '<label><input type="checkbox" class="dg-esc" value="' + e + '" checked> ' + i + ' ' + escapeHtml_(nombreEscenario_(e)) + '</label>').join('') + '</div>' +
        '</details>' +
      '</div>' +
      '<div class="dg-bloque"><b>2 · Capas</b>' +
        '<span class="dg-nota">Solo áreas de relacionamiento vigentes' + (() => { const f = state.dg.base.fuera || {}, p = [];
          if (f.sigei) p.push(f.sigei + ' ruta(s) SIGEI'); if (f.recursos) p.push(f.recursos + ' recurso(s)');
          return p.length ? ': quedan fuera ' + p.join(' y ') + ' sin área vigente.' : '.'; })() + '</span>' +
        DG_CAPAS.map(c => '<label class="dg-capa"><input type="checkbox" class="dg-capa-chk" value="' + c.k + '"' + (c.k === 'comunas' ? '' : ' checked') + '>' +
          '<i style="background:' + c.color + '"></i><span>' + c.nom + '</span><em id="dg-n-' + c.k + '">—</em></label>').join('') +
        '<button class="turnos-btn dg-aplicar" id="dg-aplicar">🔍 Aplicar filtros y ver en el mapa</button>' +
      '</div>' +
      '<div class="dg-bloque"><b>3 · Descargar</b><div id="dg-descargas" class="dg-descargas"><span class="dg-nota">Aplica los filtros para preparar la descarga.</span></div></div>' +
      '<div class="dg-bloque"><b>4 · 🚓 Rutas SIGEI por área de relacionamiento</b>' +
        '<span class="dg-nota">Directo de la base de datos: solo áreas vigentes, mismo criterio que el conteo oficial (sin filtros de arriba).</span>' +
        '<button class="turnos-btn dg-aplicar" id="dg-sigei-ver">📊 Ver gráfico y guardar rutas</button></div>' +
    '</div>' +
    '<div class="dg-mapa-caja"><div id="dg-mapa"></div><div class="dg-estado" id="dg-estado"></div><div class="dg-sigei" id="dg-sigei"></div>' +
      '<div class="dg-prog" id="dg-prog"><div class="dg-prog-fila"><span class="cc-spin"></span><b id="dg-prog-txt">Preparando…</b><span id="dg-prog-pct">0%</span></div>' +
      '<div class="dg-prog-barra"><em id="dg-prog-barra"></em></div></div></div>';
  ['dg-sector', 'dg-tipo', 'dg-inst'].forEach(id => selMultiple_(id, id === 'dg-inst' ? 'instituciones' : id === 'dg-tipo' ? 'tipos' : 'sectores'));
  // Mapa sobrio (Esri)
  state.dg.mapa = L.map('dg-mapa', { zoomControl: true, attributionControl: false }).setView([-37.8, -72.6], 7);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(state.dg.mapa);
  state.dg.capasMapa = L.layerGroup().addTo(state.dg.mapa);
  document.getElementById('dg-area').addEventListener('change', () => { document.getElementById('dg-comuna').value = ''; dgRefrescarOpciones_(); });
  document.getElementById('dg-aplicar').addEventListener('click', dgAplicar_);
  document.getElementById('dg-sigei-ver').addEventListener('click', dgSigeiAbrir_);
  document.getElementById('dg-descargas').addEventListener('click', e => {
    const b = e.target.closest('[data-dg-bajar]'); if (!b) return;
    const [capa, formato, idInst] = b.dataset.dgBajar.split('|');
    dgDescargar_(capa, formato, idInst);
  });
}

/** Opciones de Área, Comuna, Sector y Tipo según la subgerencia / área elegidas. */
function dgRefrescarOpciones_() {
  const B = state.dg.base, selA = document.getElementById('dg-area'), selC = document.getElementById('dg-comuna');
  const areaAct = selA.value, comAct = selC.value;
  // Área agrupada por subgerencia: «Toda la subgerencia X» (valor S:X) + sus áreas; las áreas sin subgerencia al final
  const subgs = [...new Set(Object.values(B.subgDeArea))].sort();
  const ordenA = (a, b) => B.nombreArea[a].localeCompare(B.nombreArea[b], 'es');
  const opA = k => '<option value="' + k + '">' + escapeHtml_(aTitulo_(B.nombreArea[k])) + '</option>';
  const sinSubg = Object.keys(B.nombreArea).filter(k => !B.subgDeArea[k]).sort(ordenA);
  selA.innerHTML = '<option value="">Todas las áreas</option>' +
    subgs.map(s => '<optgroup label="Subgerencia ' + escapeHtml_(aTitulo_(s)) + '"><option value="S:' + escapeHtml_(s) + '">Toda la subgerencia ' + escapeHtml_(aTitulo_(s)) + '</option>' +
      Object.keys(B.nombreArea).filter(k => B.subgDeArea[k] === s).sort(ordenA).map(opA).join('') + '</optgroup>').join('') +
    (sinSubg.length ? '<optgroup label="Sin subgerencia">' + sinSubg.map(opA).join('') + '</optgroup>' : '');
  selA.value = [...selA.options].some(o => o.value === areaAct) ? areaAct : '';
  const subg = selA.value.startsWith('S:') ? selA.value.slice(2) : '', areaSel = selA.value.startsWith('S:') ? '' : selA.value;
  const idsCom = dgIdsComunaFiltro_(subg, areaSel);
  const comunas = (state.comunas || []).filter(c => !idsCom || idsCom.has(Number(c.id_comuna))).sort((a, b) => a.comuna.localeCompare(b.comuna, 'es'));
  selC.innerHTML = '<option value="">Todas</option>' + comunas.map(c => '<option value="' + escapeHtml_(c.id) + '">' + escapeHtml_(c.comuna) + '</option>').join('');
  selC.value = comunas.some(c => c.id === comAct) ? comAct : '';
  const recs = B.recursos.filter(r => (!subg || String(r.subgerencia || '').toUpperCase() === subg) && (!areaSel || SG_KEY(r.area || '') === areaSel));
  const llenar = (id, vals) => { const s = document.getElementById(id); const prev = valoresSel_(id);
    s.innerHTML = vals.map(v => '<option value="' + escapeHtml_(v) + '"' + (prev.includes(v) ? ' selected' : '') + '>' + escapeHtml_(aTitulo_(v)) + '</option>').join(''); actualizarSel_(id); };
  llenar('dg-sector', [...new Set(recs.map(r => r.sector).concat(B.sigei.filter(r => !areaSel || SG_KEY(r.area || '') === areaSel).map(r => r.sector)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')));
  llenar('dg-tipo', [...new Set(recs.map(r => r.tipo_recurso).filter(Boolean))].sort(compararTipoRecurso_));
}
/** id_comuna (números) del filtro de subgerencia / área (null = todas). */
function dgIdsComunaFiltro_(subg, area) {
  const B = state.dg.base;
  if (!subg && !area) return null;
  const areas = area ? [area] : Object.keys(B.subgDeArea).filter(k => B.subgDeArea[k] === subg);
  return new Set(B.ac.filter(x => areas.includes(SG_KEY(x.area || ''))).map(x => Number(x.id_comuna)));
}
function dgFiltros_() {
  const vA = document.getElementById('dg-area').value, comuna = document.getElementById('dg-comuna').value;
  const subg = vA.startsWith('S:') ? vA.slice(2) : '', area = vA.startsWith('S:') ? '' : vA;
  const c = comuna ? (state.comunas || []).find(x => x.id === comuna) : null;
  return {
    subg, area, comuna, idComuna: c ? Number(c.id_comuna) : null, idsComuna: c ? new Set([Number(c.id_comuna)]) : dgIdsComunaFiltro_(subg, area),
    sectores: valoresSel_('dg-sector'), tipos: valoresSel_('dg-tipo'), insts: valoresSel_('dg-inst'),
    escs: [...document.querySelectorAll('.dg-esc:checked')].map(i => i.value),
    capas: [...document.querySelectorAll('.dg-capa-chk:checked')].map(i => i.value),
  };
}
function dgPasaRecurso_(r, F) {
  return (!F.subg || String(r.subgerencia || '').toUpperCase() === F.subg) && (!F.area || SG_KEY(r.area || '') === F.area) &&
    (!F.idComuna || Number(r.id_comuna) === F.idComuna) && (!F.sectores.length || F.sectores.includes(r.sector)) && (!F.tipos.length || F.tipos.includes(r.tipo_recurso));
}

/** Barra de carga con % sobre el mapa (null = ocultar). */
function dgProg_(pct, txt) {
  const el = document.getElementById('dg-prog'); if (!el) return;
  if (pct == null) { el.classList.remove('activo'); return; }
  el.classList.add('activo');
  const p = Math.max(1, Math.min(100, Math.round(pct)));
  document.getElementById('dg-prog-pct').textContent = p + '%';
  document.getElementById('dg-prog-barra').style.width = p + '%';
  if (txt) document.getElementById('dg-prog-txt').textContent = txt;
}
/** Lee por lotes chicos (la vista con geometría es pesada). Si un lote se corta por tiempo («statement timeout»), se parte en dos
 *  y se reintenta, hasta lotes de 1. avance(fracción 0..1) informa el progreso. */
async function dgLotes_(ids, tam, consulta, avance) {
  const out = [];
  const leer = async lote => {
    try { out.push(...await dgLeerTodo_(() => consulta(lote))); }
    catch (e) {
      if (lote.length > 1 && /timeout|57014|canceling/i.test((e && (e.message || e.code)) || '')) {
        const m = Math.ceil(lote.length / 2); await leer(lote.slice(0, m)); await leer(lote.slice(m)); return;
      }
      throw e;
    }
  };
  for (let i = 0; i < ids.length; i += tam) { await leer(ids.slice(i, i + tam)); if (avance) avance(Math.min(1, (i + tam) / ids.length)); }
  return out;
}

async function dgAplicar_() {
  if (state.dg.cargando) return;
  const B = state.dg.base, F = dgFiltros_(), est = document.getElementById('dg-estado'), btn = document.getElementById('dg-aplicar');
  state.dg.cargando = true; btn.disabled = true; btn.textContent = '⏳ Preparando…';
  est.textContent = '';
  // % por capa: cada capa elegida es un tramo igual de la barra
  const tramos = F.capas.length || 1;
  const prog = (iCapa, frac, txt) => dgProg_((iCapa + frac) * 100 / tramos, txt);
  const iDe = k => Math.max(0, F.capas.indexOf(k));
  prog(0, 0.02, 'Filtrando recursos…');
  const res = {};
  const nomComuna = id => { const c = (state.comunas || []).find(x => Number(x.id_comuna) === Number(id) || x.id === id); return c ? c.comuna : (id || ''); };
  try {
    // 📍 Recursos (puntos)
    const recs = B.recursos.filter(r => dgPasaRecurso_(r, F));
    if (F.capas.includes('recursos')) res.recursos = recs.filter(r => r.lat != null && r.lng != null).map(r => ({
      geometry: { type: 'Point', coordinates: [Number(r.lng), Number(r.lat)] }, _nombre: r.clave_radial || r.codigo_ref || 'Recurso', _color: plColorTipo_(r.tipo_recurso || ''),
      _carpeta: aTitulo_(r.area || 'Sin área'),
      properties: { clave_radial: r.clave_radial || null, id: r.codigo_ref || null, tipo_recurso: r.tipo_recurso || null, subgerencia: r.subgerencia || null,
        area: r.area || null, sector: r.sector || null, comuna: r.comuna || null, empresa: r.empresa || null, tipo_movil: r.tipo_movil || null,
        actividad: r.actividad || null, zona_alerta: r.zona_alerta || null, inicio_operacion: r.fecha_inicio_operacion ? String(r.fecha_inicio_operacion).slice(0, 10) : null } }));
    const escPlan = {}, comunaPlan = {}; B.planes.forEach(p => { escPlan[p.id] = p.escenario; comunaPlan[p.id] = p.comuna_id; });
    const selCols = 'id, plan_id, tipo_geometria, tipo_recurso, descripcion, geom_geojson, institucion_id, recurso_ref_id, recurso_ref_clave, recurso_ref_codigo, instituciones(nombre, color_hex)';
    /** Línea del escenario Normal asociada a cada recurso de la lista (planificacion_recursos.recurso_ref_id). */
    const leerRutasRecursos = async (lista, k, etiqueta, colorDef) => {
      const ic = iDe(k);
      prog(ic, 0, 'Leyendo ' + etiqueta + '…');
      const filas = await dgLotes_(lista.map(r => r.id), 25,
        lote => supabaseClient.from('planificacion_recursos_geojson').select(selCols).in('recurso_ref_id', lote),
        f => prog(ic, f, 'Leyendo ' + etiqueta + '… ' + Math.round(f * 100) + '%'));
      const porId = {}; lista.forEach(r => { porId[r.id] = r; });
      return filas.filter(f => escPlan[f.plan_id] === 'Verde').map(f => {
        const r = porId[f.recurso_ref_id] || {}, inst = f.instituciones || {};
        return { geometry: dgGeom_(f.geom_geojson), _nombre: (r.clave_radial || f.recurso_ref_clave || 'Ruta') + ' · ' + (f.tipo_recurso || ''), _color: inst.color_hex || colorDef,
          _carpeta: aTitulo_(r.area || 'Sin área'),
          properties: { clave_radial: r.clave_radial || f.recurso_ref_clave || null, id_recurso: r.codigo_ref || f.recurso_ref_codigo || null, tipo_recurso: f.tipo_recurso || r.tipo_recurso || null,
            area: r.area || null, comuna_plan: nomComuna(comunaPlan[f.plan_id]), institucion: inst.nombre || null, descripcion: f.descripcion || null, escenario: nombreEscenario_('Verde') } };
      }).filter(x => x.geometry);
    };
    // 🔗 Rutas asociadas a los recursos filtrados (su línea del escenario Normal)
    if (F.capas.includes('rutasRec')) res.rutasRec = await leerRutasRecursos(recs, 'rutasRec', 'rutas asociadas', '#16A34A');
    // 🚒 Rutas BMP: las de las Brigadas Multipropósito de las áreas vigentes (respeta área / comuna / sector, no el filtro «Tipo»)
    if (F.capas.includes('bmp')) {
      const recsBmp = B.recursos.filter(r => dgEsBmp_(r.tipo_recurso) && dgPasaRecurso_(r, Object.assign({}, F, { tipos: [] })));
      res.bmp = (await leerRutasRecursos(recsBmp, 'bmp', 'rutas BMP', '#EA580C')).map(x => Object.assign(x, { _color: '#EA580C' }));
    }
    // 🗺️ Áreas de relacionamiento (polígonos de sus sectores; solo vigentes; filtro por subgerencia / área / comuna)
    if (F.capas.includes('areas')) {
      const ic = iDe('areas');
      prog(ic, 0, 'Leyendo áreas de relacionamiento…');
      const { data, error } = await supabaseClient.rpc('sectores_areas_geojson');
      if (error) throw error;
      const areasComuna = F.idComuna ? new Set(B.ac.filter(x => Number(x.id_comuna) === F.idComuna).map(x => SG_KEY(x.area || ''))) : null;
      res.areas = ((data && data.features) || []).map(f => {
        const p = f.properties || {}, a = B.V.porId[Number(p.ID_AREA)] || B.V.deNombre(p.AREA);
        if (!a) return null;
        const k = SG_KEY(a.area);
        if ((F.area && k !== F.area) || (F.subg && B.subgDeArea[k] !== F.subg) || (areasComuna && !areasComuna.has(k))) return null;
        return { geometry: dgGeom_(f.geometry), _nombre: aTitulo_(a.area) + (p.SECTOR ? ' · ' + aTitulo_(p.SECTOR) : ''), _color: '#0284C7', _carpeta: aTitulo_(a.area),
          properties: { area_relacionamiento: a.area, id_area: Number(a.id_area), sector: p.SECTOR || null, id_sector: p.ID_SECTOR != null ? p.ID_SECTOR : null } };
      }).filter(x => x && x.geometry);
      prog(ic, 1, 'Áreas listas');
    }
    // 🚓 Rutas SIGEI
    if (F.capas.includes('sigei')) res.sigei = B.sigei.filter(r => dgPasaRecurso_(r, F)).map(r => ({
      geometry: dgGeom_(r.geometry), _nombre: r.nombre_ruta || r.alias || 'Ruta SIGEI', _color: '#DC2626', _carpeta: aTitulo_(r.area || 'Sin área'),
      properties: { nombre_ruta: r.nombre_ruta || null, alias: r.alias || null, temporada: r.temporada || null, tipo_recurso: r.tipo_recurso || null, actividad: r.actividad || null,
        tipo_movil: r.tipo_movil || null, km: r.km != null ? Number(r.km) : null, empresa: r.empresa || null, subgerencia: r.subgerencia || null, area: r.area || null,
        sector: r.sector || null, comuna: r.comuna || null, zona_alerta: r.zona_alerta || null } })).filter(x => x.geometry);
    /** Entidades del plan según los filtros (escenario, comuna, institución, tipo). Se leen UNA vez aunque las usen varias capas. */
    let planificadas = null;
    const leerPlanificadas = async k => {
      if (planificadas) return planificadas;
      const ic = iDe(k);
      prog(ic, 0, 'Leyendo entidades planificadas…');
      const slugs = F.idsComuna ? new Set((state.comunas || []).filter(c => F.idsComuna.has(Number(c.id_comuna))).map(c => c.id)) : null;
      const planIds = B.planes.filter(p => F.escs.includes(p.escenario) && (!slugs || slugs.has(p.comuna_id))).map(p => p.id);
      const filas = await dgLotes_(planIds, 8,
        lote => supabaseClient.from('planificacion_recursos_geojson').select(selCols).in('plan_id', lote),
        f => prog(ic, f, 'Leyendo entidades planificadas… ' + Math.round(f * 100) + '%'));
      planificadas = filas.filter(f => (!F.insts.length || F.insts.includes(String(f.institucion_id))) && (!F.tipos.length || F.tipos.includes(f.tipo_recurso)));
      return planificadas;
    };
    // 🏛️ Rutas de Municipalidades y 🤝 de otras instituciones (solo líneas, cada ruta una vez)
    const kInst = ['rutasMun', 'rutasInst'].filter(k => F.capas.includes(k));
    state.dg.fueraInst = null;
    if (kInst.length && F.escs.length) {
      const areasCom = {};
      B.ac.forEach(x => { const a = B.V.deNombre(x.area), id = Number(x.id_comuna); if (a) (areasCom[id] = areasCom[id] || new Set()).add(a.area); });
      const R = dgRutasInstitucion_(await leerPlanificadas(kInst[0]), { escPlan, comunaPlan,
        comunaDe: slug => (state.comunas || []).find(c => c.id === slug) || null, areasDe: id => [...(areasCom[id] || [])] });
      if (kInst.includes('rutasMun')) res.rutasMun = R.mun;
      if (kInst.includes('rutasInst')) res.rutasInst = R.otras;
      state.dg.fueraInst = { rutasMun: R.fuera.mun, rutasInst: R.fuera.otras };
    }
    // 🧭 Entidades planificadas (por escenario, comuna e institución)
    if (F.capas.includes('entidades') && F.escs.length) {
      res.entidades = (await leerPlanificadas('entidades')).map(f => {
        const inst = f.instituciones || {}, esc = escPlan[f.plan_id];
        return { geometry: dgGeom_(f.geom_geojson), _nombre: (inst.nombre || 'Institución') + ' · ' + (f.tipo_recurso || ''), _color: inst.color_hex || '#7C3AED',
          _carpeta: nombreEscenario_(esc) + ' · ' + nomComuna(comunaPlan[f.plan_id]),
          properties: { escenario: nombreEscenario_(esc), comuna: nomComuna(comunaPlan[f.plan_id]), institucion: inst.nombre || null, tipo_recurso: f.tipo_recurso || null,
            geometria: f.tipo_geometria || null, descripcion: f.descripcion || null, recurso_asociado: f.recurso_ref_clave || null } };
      }).filter(x => x.geometry);
    }
    // 🏘️ Límites de comunas
    if (F.capas.includes('comunas')) {
      const ic = iDe('comunas');
      prog(ic, 0, 'Leyendo límites de comunas…');
      const slugs = F.idsComuna ? (state.comunas || []).filter(c => F.idsComuna.has(Number(c.id_comuna))).map(c => c.id)
                                : (state.comunas || []).map(c => c.id);
      const filas = await dgLotes_(slugs, 15, lote => supabaseClient.from('v_comunas_limite').select('id, comuna, geometry').in('id', lote),
        f => prog(ic, f, 'Leyendo límites de comunas… ' + Math.round(f * 100) + '%'));
      res.comunas = filas.map(c => ({ geometry: dgGeom_(c.geometry), _nombre: c.comuna, _color: '#475569', _carpeta: 'Comunas', properties: { comuna: c.comuna, id: c.id } })).filter(x => x.geometry);
    }
    // 🌾 Predios de agricultores (SQL 150): filtro por subgerencia, área y comuna
    if (F.capas.includes('predios')) {
      const ic = iDe('predios');
      prog(ic, 0, 'Leyendo predios de agricultores…');
      let filas = [];
      try { filas = await dgLeerTodo_(() => supabaseClient.from('v_agr_predios').select('*').order('capa')); }
      catch (e) { console.warn('Descargas: predios no disponibles (¿falta el SQL 150?):', e.message || e); }
      res.predios = filas.filter(p => (!F.subg || String(p.subgerencia || '').toUpperCase() === F.subg) && (!F.area || SG_KEY(p.area || '') === F.area) &&
          (!F.idsComuna || F.idsComuna.has(Number(p.id_comuna))))
        .map(p => ({ geometry: dgGeom_(p.geojson), _nombre: p.nombre_predio || p.nombre || p.id_bg || 'Predio', _color: agpColorRiesgo_(p.riesgo),
          _carpeta: 'Capa ' + p.capa, properties: agpPropiedades_(p) })).filter(x => x.geometry);
      prog(ic, 1, 'Predios listos');
    }
    dgProg_(99, 'Dibujando en el mapa…');
    state.dg.res = res;
    dgPintar_();
    dgProg_(100, '✅ Listo para descargar');
    setTimeout(() => dgProg_(null), 1500);
  } catch (e) {
    dgProg_(null);
    est.textContent = '⚠️ ' + (e.message || e);
    mostrarToast_('No se pudo preparar la descarga: ' + (e.message || e));
  } finally {
    state.dg.cargando = false; btn.disabled = false; btn.textContent = '🔍 Aplicar filtros y ver en el mapa';
  }
}

/** Dibuja las capas preparadas, pone los conteos y los botones de descarga. */
function dgPintar_() {
  const res = state.dg.res || {}, grupo = state.dg.capasMapa;
  grupo.clearLayers();
  const total = [];
  DG_CAPAS.forEach(c => {
    const el = document.getElementById('dg-n-' + c.k), lista = res[c.k];
    if (el) el.textContent = lista ? lista.length.toLocaleString('es-CL') : '—';
    if (!lista || !lista.length) return;
    total.push(c);
    const capa = L.geoJSON({ type: 'FeatureCollection', features: lista.map(f => ({ type: 'Feature', geometry: f.geometry, properties: Object.assign({ _nombre: f._nombre, _color: f._color }, f.properties) })) }, {
      style: ft => ({ color: ft.properties._color || c.color, weight: c.k === 'comunas' || c.k === 'areas' ? 1.5 : 3, opacity: 0.9,
        fillOpacity: c.k === 'comunas' ? 0.03 : c.k === 'areas' ? 0.07 : 0.18, dashArray: c.k === 'comunas' ? '5,5' : null }),
      pointToLayer: (ft, ll) => L.circleMarker(ll, { radius: 5, color: '#fff', weight: 1.5, fillColor: ft.properties._color || c.color, fillOpacity: 1 }),
      onEachFeature: (ft, ly) => ly.bindTooltip(escapeHtml_(ft.properties._nombre || ''), { sticky: true }),
    });
    grupo.addLayer(capa);
  });
  try { const b = L.featureGroup(grupo.getLayers()).getBounds(); if (b.isValid()) state.dg.mapa.fitBounds(b, { padding: [20, 20] }); } catch (e) {}
  const caja = document.getElementById('dg-descargas');
  caja.innerHTML = total.length
    // Nombre de la capa en su propia línea (completo) y, debajo, los botones
    ? '<div class="dg-bajar dg-bajar-todo"><div class="dg-bajar-nom">📦 Todas las capas</div>' +
        '<div class="dg-bajar-btns"><button class="turnos-btn" data-dg-bajar="__todas__|kml">🌍 KML</button><button class="turnos-btn" data-dg-bajar="__todas__|geojson">🧩 GeoJSON</button></div></div>' +
      total.map(c => '<div class="dg-bajar"><div class="dg-bajar-nom"><i style="background:' + c.color + '"></i>' + c.nom + ' <small>(' + res[c.k].length.toLocaleString('es-CL') + ')</small></div>' +
        '<div class="dg-bajar-btns"><button class="popup-btn" data-dg-bajar="' + c.k + '|kml">🌍 KML</button><button class="popup-btn" data-dg-bajar="' + c.k + '|geojson">🧩 GeoJSON</button></div>' + dgHtmlPorInstitucion_(c.k) + '</div>').join('')
    : '<span class="dg-nota">No hay elementos con estos filtros.</span>';
}

/** Bajo las capas de rutas por institución: total de km, rutas fuera de áreas vigentes y, si hay más de una institución, un archivo por cada una. */
function dgHtmlPorInstitucion_(k) {
  if (k !== 'rutasMun' && k !== 'rutasInst') return '';
  const lista = state.dg.res[k] || [], fuera = (state.dg.fueraInst || {})[k] || 0, porInst = new Map();
  const n = (v, d) => Number(v).toLocaleString('es-CL', { maximumFractionDigits: d || 0 });
  let km = 0;
  lista.forEach(f => { const x = porInst.get(f._idInst) || { id: f._idInst, nom: f._inst, n: 0, km: 0 }; x.n++; x.km += f.properties.km_calculado; km += f.properties.km_calculado; porInst.set(f._idInst, x); });
  const filas = [...porInst.values()].sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'es'));
  const txtFuera = fuera ? ' · ' + n(fuera) + ' ruta(s) fuera por estar en comunas sin área vigente' : '';
  return '<div class="dg-nota">' + escapeHtml_(n(km, 1)) + ' km · cada ruta una sola vez, con sus escenarios' + escapeHtml_(txtFuera) + '</div>' +
    (filas.length > 1 ? '<details class="dg-mas dg-por-inst"><summary>📂 Un archivo por institución (' + escapeHtml_(n(filas.length)) + ')</summary>' +
      filas.map(x => '<div class="dg-inst-fila"><span>' + escapeHtml_(x.nom) + ' <small>(' + escapeHtml_(n(x.n) + ' · ' + n(x.km, 1)) + ' km)</small></span>' +
        '<button class="popup-btn" data-dg-bajar="' + escapeHtml_(k + '|geojson|' + x.id) + '">🧩 GeoJSON</button></div>').join('') + '</details>' : '');
}

/** Nombre de archivo según los filtros: sig_<capa>_<área o comuna>_<fecha>. */
function dgNombreArchivo_(capa) {
  const F = dgFiltros_(), B = state.dg.base;
  const lugar = F.comuna ? F.comuna : F.area ? (B.nombreArea[F.area] || F.area) : F.subg ? 'subg_' + F.subg : 'todo';
  return ('sig_' + capa + '_' + plNorm_(String(lugar)).replace(/[^A-Z0-9]+/g, '_') + '_' + fechaISO_(new Date())).toLowerCase();
}
/** idInst (opcional): solo las rutas de esa institución (capas rutasMun / rutasInst). */
function dgDescargar_(capa, formato, idInst) {
  let res = state.dg.res || {};
  if (idInst) res = { [capa]: (res[capa] || []).filter(f => f._idInst === idInst) };
  const capas = capa === '__todas__' ? DG_CAPAS.filter(c => res[c.k] && res[c.k].length) : DG_CAPAS.filter(c => c.k === capa);
  if (!capas.length || !capas.some(c => (res[c.k] || []).length)) { mostrarToast_('No hay elementos para descargar.'); return; }
  const nombre = dgNombreArchivo_(capa === '__todas__' ? 'capas'
    : idInst ? 'rutas_' + plNorm_(res[capa][0]._inst).replace(/[^A-Z0-9]+/g, '_') : (capas[0].arch || capa));
  if (formato === 'geojson') {
    const fc = { type: 'FeatureCollection', name: nombre, features: [] };
    capas.forEach(c => res[c.k].forEach(f => fc.features.push({ type: 'Feature', geometry: f.geometry, properties: Object.assign({ capa: c.arch || c.k, nombre: f._nombre }, f.properties) })));
    descargarArchivo_(JSON.stringify(fc), nombre + '.geojson', 'application/geo+json;charset=utf-8');
  } else {
    descargarArchivo_(dgKml_(nombre, capas.map(c => ({ nombre: c.nom.replace(/^\S+\s/, ''), features: res[c.k] }))), nombre + '.kml', 'application/vnd.google-earth.kml+xml;charset=utf-8');
  }
  mostrarToast_('⬇️ ' + capas.reduce((s, c) => s + res[c.k].length, 0).toLocaleString('es-CL') + ' elemento(s) descargados en ' + (formato === 'kml' ? 'KML' : 'GeoJSON') + '.');
}

/** KML válido (Google Earth / QGIS): XML escapado, sin caracteres de control, un estilo por color, carpeta por capa y
 *  subcarpeta por _carpeta (área, escenario · comuna…), ExtendedData con todos los atributos. */
function dgKml_(nombreDoc, grupos) {
  const x = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); return m ? m[1] : '64748B'; };
  const kmlColor = (c, a) => { const h = hex(c); return (a || 'ff') + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2); };
  const colores = new Set(); grupos.forEach(g => g.features.forEach(f => colores.add(hex(f._color))));
  const estilos = [...colores].map(h => '<Style id="c' + h + '"><LineStyle><color>' + kmlColor(h) + '</color><width>3</width></LineStyle>' +
    '<PolyStyle><color>' + kmlColor(h, '55') + '</color></PolyStyle><IconStyle><color>' + kmlColor(h) + '</color><scale>1</scale>' +
    '<Icon><href>http://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>').join('\n');
  const placemark = f => {
    const geo = geometriaKml_(f.geometry); if (!geo) return '';
    const props = Object.entries(f.properties || {}).filter(([, v]) => v != null && v !== '');
    return '<Placemark><name>' + x(f._nombre || '') + '</name><styleUrl>#c' + hex(f._color) + '</styleUrl>' +
      '<description>' + x(props.map(([k, v]) => k.replace(/_/g, ' ') + ': ' + v).join('\n')) + '</description>' +
      '<ExtendedData>' + props.map(([k, v]) => '<Data name="' + x(k) + '"><value>' + x(v) + '</value></Data>').join('') + '</ExtendedData>' + geo + '</Placemark>';
  };
  const carpetas = g => {
    const sub = {}; g.features.forEach(f => { (sub[f._carpeta || 'Elementos'] = sub[f._carpeta || 'Elementos'] || []).push(f); });
    const claves = Object.keys(sub).sort((a, b) => a.localeCompare(b, 'es'));
    return claves.length === 1 ? sub[claves[0]].map(placemark).join('\n')
      : claves.map(k => '<Folder><name>' + x(k) + '</name>\n' + sub[k].map(placemark).join('\n') + '\n</Folder>').join('\n');
  };
  return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n<name>' + x(nombreDoc) + '</name>\n' +
    '<description>' + x('Copamiento Territorial · ' + new Date().toLocaleString('es-CL')) + '</description>\n' + estilos + '\n' +
    grupos.map(g => '<Folder><name>' + x(g.nombre) + '</name>\n' + carpetas(g) + '\n</Folder>').join('\n') + '\n</Document>\n</kml>\n';
}

/* ==================== 🚓 RUTAS SIGEI POR ÁREA DE RELACIONAMIENTO (08-12-2026) ====================
 * Bloque «4 · Rutas SIGEI por área»: gráfico + tabla + «💾 Guardar rutas» (GeoJSON / KML) leídos DIRECTO de la base, con las MISMAS
 * reglas que sql/diagnosticos/conteo_rutas_por_area.sql y exportar_geojson_rutas_sigei_areas_vigentes.sql (ya no hace falta correr el
 * SQL ni csv_a_geojson.ps1): áreas = vigentes de area_homologacion; área de cada ruta = rutas_patrullaje.id_area si es vigente, si no
 * por area_nombre (areaClave_ = clave_area_red_vial_); las rutas sin área vigente quedan fuera. km / comunas = columnas de
 * rutas_patrullaje (como el conteo); la geometría sale de v_rutas_patrullaje (ya leída en state.dg.base.sigei) + km_calculado. */
const DG_SIGEI_COLOR = '#DC2626';

/** Largo geodésico (km) de una línea / multilínea en WGS84 (haversine). */
function dgKmGeom_(g) {
  if (!g) return 0;
  const R = 6371.0088, rad = Math.PI / 180;
  const linea = c => {
    let s = 0;
    for (let i = 1; i < (c || []).length; i++) {
      const la1 = c[i - 1][1] * rad, la2 = c[i][1] * rad, dla = la2 - la1, dlo = (c[i][0] - c[i - 1][0]) * rad;
      const a = Math.sin(dla / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) ** 2;
      s += 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    }
    return s;
  };
  if (g.type === 'LineString') return linea(g.coordinates);
  if (g.type === 'MultiLineString') return (g.coordinates || []).reduce((s, c) => s + linea(c), 0);
  if (g.type === 'GeometryCollection') return (g.geometries || []).reduce((s, x) => s + dgKmGeom_(x), 0);
  return 0;
}
/** Copia de la geometría con 6 decimales (≈ 10 cm), para que el archivo no pese de más. */
function dgGeom6_(g) {
  if (!g) return null;
  const red = c => Array.isArray(c[0]) ? c.map(red) : c.map(v => Math.round(Number(v) * 1e6) / 1e6);
  if (g.type === 'GeometryCollection') return { type: g.type, geometries: (g.geometries || []).map(dgGeom6_).filter(Boolean) };
  return g.coordinates ? { type: g.type, coordinates: red(g.coordinates) } : null;
}

/** Lee la base y arma state.dg.sigei = { filas (por área), total, features, sinGeom }. */
async function dgSigeiCargar_() {
  const [areasH, rutas] = await Promise.all([
    dgLeerTodo_(() => supabaseClient.from('area_homologacion').select('*').order('id_area')),
    dgLeerTodo_(() => supabaseClient.from('rutas_patrullaje').select('id, id_area, area_nombre, id_comuna, km').order('id')),
  ]);
  const V = dgAreasVigentes_(areasH);
  const vista = {}; ((state.dg.base && state.dg.base.sigei) || []).forEach(v => { vista[String(v.id)] = v; });
  const kmNum = v => /^-?\d+(\.\d+)?$/.test(String(v == null ? '' : v).trim()) ? Number(v) : null;
  const grupos = {}, features = [];
  let sinGeom = 0;
  rutas.forEach(r => {
    const a = V.deRuta(r);
    if (!a) return;                                            // sin área vigente → fuera (igual que el SQL)
    const idA = Number(a.id_area);
    const gr = grupos[idA] = grupos[idA] || { id_area: idA, area: a.area, rutas: 0, km: 0, comunas: new Set() };
    gr.rutas++; gr.km += kmNum(r.km) || 0; if (r.id_comuna != null && r.id_comuna !== '') gr.comunas.add(String(r.id_comuna));
    const v = vista[String(r.id)], geom = v ? dgGeom_(v.geometry) : null;
    if (!geom) { sinGeom++; return; }
    const props = { id_area: idA, area_relacionamiento: a.area };
    Object.entries(v).forEach(([k, val]) => { if (!['geometry', 'geom', 'area'].includes(k) && val != null && val !== '') props[k] = val; });
    props.km_calculado = Math.round(dgKmGeom_(geom) * 100) / 100;
    features.push({ type: 'Feature', properties: props, geometry: dgGeom6_(geom) });
  });
  features.sort((x, y) => x.properties.id_area - y.properties.id_area ||
    String(x.properties.nombre_ruta || '').localeCompare(String(y.properties.nombre_ruta || ''), 'es'));
  const filas = Object.values(grupos).sort((x, y) => x.id_area - y.id_area);
  const totRutas = filas.reduce((s, f) => s + f.rutas, 0), totKm = filas.reduce((s, f) => s + f.km, 0), comunasTot = new Set();
  filas.forEach(f => { f.comunas.forEach(c => comunasTot.add(c)); f.nComunas = f.comunas.size; f.km = Math.round(f.km * 10) / 10;
    f.pct = totRutas ? Math.round(1000 * f.rutas / totRutas) / 10 : 0; });
  const total = { rutas: totRutas, km: Math.round(totKm * 10) / 10, nComunas: comunasTot.size, areas: filas.length };
  state.dg.sigei = { filas, total, features, sinGeom, chart: null, capa: null, areaSel: null };
}

async function dgSigeiAbrir_() {
  const caja = document.getElementById('dg-sigei'), btn = document.getElementById('dg-sigei-ver');
  btn.disabled = true; btn.textContent = '⏳ Leyendo la base…';
  caja.classList.add('activo');
  caja.innerHTML = '<div class="tb-vacio">Leyendo rutas SIGEI y áreas vigentes…</div>';
  try {
    await dgSigeiCargar_();
    dgSigeiPintar_();
  } catch (e) {
    caja.innerHTML = '<div class="dg-sigei-cab"><b>🚓 Rutas SIGEI</b><button class="popup-btn" data-sg-cerrar>✕</button></div>' +
      '<div class="tb-vacio">No se pudieron leer las rutas: ' + escapeHtml_(e.message || String(e)) + '</div>';
    caja.querySelector('[data-sg-cerrar]').addEventListener('click', dgSigeiCerrar_);
  } finally {
    btn.disabled = false; btn.textContent = '📊 Ver gráfico y guardar rutas';
  }
}

function dgSigeiCerrar_() {
  const S = state.dg.sigei, caja = document.getElementById('dg-sigei');
  if (S && S.chart) { S.chart.destroy(); S.chart = null; }
  if (S && S.capa) { state.dg.mapa.removeLayer(S.capa); S.capa = null; }
  caja.classList.remove('activo'); caja.innerHTML = '';
}

function dgSigeiPintar_() {
  const S = state.dg.sigei, caja = document.getElementById('dg-sigei'), T = S.total;
  const n = (v, d) => Number(v).toLocaleString('es-CL', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  caja.innerHTML =
    '<div class="dg-sigei-cab"><b>🚓 Rutas SIGEI por área de relacionamiento</b><button class="popup-btn" data-sg-cerrar title="Cerrar">✕</button></div>' +
    '<div class="dg-sigei-kpis"><span><b>' + n(T.rutas) + '</b> rutas</span><span><b>' + n(T.km, 1) + '</b> km</span>' +
      '<span><b>' + n(T.nComunas) + '</b> comunas</span><span><b>' + n(T.areas) + '</b> áreas</span></div>' +
    '<div class="dg-sigei-btns"><button class="turnos-btn" data-sg-bajar="geojson">💾 Guardar rutas (GeoJSON)</button>' +
      '<button class="popup-btn" data-sg-bajar="kml">🌍 KML</button></div>' +
    (S.sinGeom ? '<div class="dg-nota">⚠️ ' + n(S.sinGeom) + ' ruta(s) cuentan en la tabla pero no tienen geometría: no van en el archivo (' + n(S.features.length) + ' rutas con línea).</div>' : '') +
    '<div class="dg-sigei-graf" style="height:' + (S.filas.length * 26 + 30) + 'px"><canvas id="dg-sigei-chart" aria-label="Rutas SIGEI por área de relacionamiento"></canvas></div>' +
    '<table class="dg-sigei-tabla"><thead><tr><th>Área de relacionamiento</th><th>Rutas</th><th>km</th><th>Comunas</th><th>%</th></tr></thead><tbody>' +
      S.filas.map(f => '<tr data-sg-area="' + f.id_area + '"><td>' + escapeHtml_(f.area) + '</td><td>' + n(f.rutas) + '</td><td>' + n(f.km, 1) + '</td><td>' + n(f.nComunas) + '</td><td>' + n(f.pct, 1) + '</td></tr>').join('') +
      '<tr class="dg-sigei-total"><td>TOTAL</td><td>' + n(T.rutas) + '</td><td>' + n(T.km, 1) + '</td><td>' + n(T.nComunas) + '</td><td>100,0</td></tr>' +
    '</tbody></table>' +
    '<div class="dg-nota">Pasa el mouse por una barra o fila para resaltar sus rutas en el mapa; tócala para acercarte.</div>';
  caja.querySelector('[data-sg-cerrar]').addEventListener('click', dgSigeiCerrar_);
  caja.querySelectorAll('[data-sg-bajar]').forEach(b => b.addEventListener('click', () => dgSigeiDescargar_(b.dataset.sgBajar)));
  const tbody = caja.querySelector('tbody');
  tbody.addEventListener('mouseover', e => { const tr = e.target.closest('[data-sg-area]'); dgSigeiResaltar_(tr ? Number(tr.dataset.sgArea) : null); });
  tbody.addEventListener('mouseleave', () => dgSigeiResaltar_(null));
  tbody.addEventListener('click', e => { const tr = e.target.closest('[data-sg-area]'); if (tr) dgSigeiEncuadrar_(Number(tr.dataset.sgArea)); });
  dgSigeiMapa_();
  dgSigeiGrafico_();
}

/** Barras horizontales (una serie: rutas por área, de mayor a menor) con el valor al final de cada barra y tooltip con km, comunas y %. */
function dgSigeiGrafico_() {
  const S = state.dg.sigei, cv = document.getElementById('dg-sigei-chart');
  if (!cv || typeof Chart === 'undefined') return;
  const orden = S.filas.slice().sort((a, b) => b.rutas - a.rutas || a.id_area - b.id_area);
  const css = getComputedStyle(document.documentElement);
  const tinta = (css.getPropertyValue('--text-secondary') || '').trim() || '#475569';
  const tintaFuerte = (css.getPropertyValue('--text-primary') || '').trim() || '#0F172A';
  const valores = {
    id: 'dgSigeiValores',
    afterDatasetsDraw(ch) {
      const ctx = ch.ctx, meta = ch.getDatasetMeta(0);
      ctx.save(); ctx.font = '600 11px system-ui, sans-serif'; ctx.fillStyle = tintaFuerte; ctx.textBaseline = 'middle';
      meta.data.forEach((bar, i) => ctx.fillText(String(orden[i].rutas), bar.x + 5, bar.y));
      ctx.restore();
    },
  };
  if (S.chart) S.chart.destroy();
  S.chart = new Chart(cv, {
    type: 'bar',
    data: { labels: orden.map(f => aTitulo_(f.area)), datasets: [{ data: orden.map(f => f.rutas), backgroundColor: DG_SIGEI_COLOR,
      hoverBackgroundColor: '#991B1B', borderRadius: 4, borderSkipped: 'start', barPercentage: 0.72, categoryPercentage: 0.9 }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false, layout: { padding: { right: 26 } },
      plugins: { legend: { display: false },
        tooltip: { callbacks: { title: it => orden[it[0].dataIndex].area, label: it => { const f = orden[it.dataIndex];
          return [f.rutas + ' rutas SIGEI (' + f.pct.toLocaleString('es-CL') + '%)', f.km.toLocaleString('es-CL') + ' km', f.nComunas + ' comuna(s)']; } } } },
      scales: {
        x: { beginAtZero: true, grid: { color: 'rgba(148,163,184,.18)' }, border: { display: false }, ticks: { color: tinta, precision: 0, font: { size: 10 } } },
        y: { grid: { display: false }, border: { display: false }, ticks: { color: tinta, font: { size: 11 } } },
      },
      onHover: (e, els) => { dgSigeiResaltar_(els.length ? orden[els[0].index].id_area : null); e.native.target.style.cursor = els.length ? 'pointer' : ''; },
      onClick: (e, els) => { if (els.length) dgSigeiEncuadrar_(orden[els[0].index].id_area); },
    },
    plugins: [valores],
  });
  cv.addEventListener('mouseleave', () => dgSigeiResaltar_(null));
}

/** Dibuja las rutas en el mapa de Descargas (capa propia, encima de las filtradas). */
function dgSigeiMapa_() {
  const S = state.dg.sigei, mapa = state.dg.mapa;
  if (S.capa) mapa.removeLayer(S.capa);
  S.capa = L.geoJSON({ type: 'FeatureCollection', features: S.features }, {
    style: () => ({ color: DG_SIGEI_COLOR, weight: 2.5, opacity: 0.9 }),
    onEachFeature: (ft, ly) => { const p = ft.properties;
      ly.bindTooltip(escapeHtml_((p.nombre_ruta || p.alias || 'Ruta SIGEI') + ' · ' + aTitulo_(p.area_relacionamiento) +
        (p.km_calculado != null ? ' · ' + p.km_calculado.toLocaleString('es-CL') + ' km' : '')), { sticky: true }); },
  }).addTo(mapa);
  try { const b = S.capa.getBounds(); if (b.isValid()) mapa.fitBounds(b, { padding: [20, 20] }); } catch (e) {}
}
function dgSigeiResaltar_(idArea) {
  const S = state.dg.sigei; if (!S || !S.capa || S.areaSel === idArea) return;
  S.areaSel = idArea;
  S.capa.eachLayer(ly => {
    const es = idArea == null || ly.feature.properties.id_area === idArea;
    ly.setStyle({ color: es ? DG_SIGEI_COLOR : '#94A3B8', weight: idArea != null && es ? 4 : 2.5, opacity: es ? 0.95 : 0.3 });
    if (idArea != null && es) ly.bringToFront();
  });
  document.querySelectorAll('#dg-sigei [data-sg-area]').forEach(tr => tr.classList.toggle('activo', Number(tr.dataset.sgArea) === idArea));
}
function dgSigeiEncuadrar_(idArea) {
  const S = state.dg.sigei; if (!S || !S.capa) return;
  const capas = S.capa.getLayers().filter(ly => ly.feature.properties.id_area === idArea);
  if (!capas.length) { mostrarToast_('Esta área no tiene rutas con geometría.'); return; }
  const b = L.featureGroup(capas).getBounds(); if (b.isValid()) state.dg.mapa.fitBounds(b, { padding: [30, 30] });
  dgSigeiResaltar_(idArea);
}

/** 💾 Guardar rutas: GeoJSON (FeatureCollection, una Feature por ruta) o KML con una carpeta por área. */
function dgSigeiDescargar_(formato) {
  const S = state.dg.sigei;
  if (!S || !S.features.length) { mostrarToast_('No hay rutas con geometría para guardar.'); return; }
  const nombre = 'rutas_sigei_areas_vigentes_' + fechaISO_(new Date());
  if (formato === 'kml') {
    const feats = S.features.map(f => ({ geometry: f.geometry, _nombre: f.properties.nombre_ruta || f.properties.alias || 'Ruta SIGEI', _color: DG_SIGEI_COLOR,
      _carpeta: aTitulo_(f.properties.area_relacionamiento), properties: f.properties }));
    descargarArchivo_(dgKml_(nombre, [{ nombre: 'Rutas de Patrullaje SIGEI', features: feats }]), nombre + '.kml', 'application/vnd.google-earth.kml+xml;charset=utf-8');
  } else {
    descargarArchivo_(JSON.stringify({ type: 'FeatureCollection', name: nombre, features: S.features }), nombre + '.geojson', 'application/geo+json;charset=utf-8');
  }
  mostrarToast_('💾 ' + S.features.length.toLocaleString('es-CL') + ' rutas SIGEI guardadas en ' + (formato === 'kml' ? 'KML' : 'GeoJSON') + '.');
}
