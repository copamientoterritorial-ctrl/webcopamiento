/* ============ 🛰️ MONITOR DE PATRULLAJE (03-12-2026, SQL 210 / 212) ============
 * Menú propio «🛰️ Monitor de Patrullaje ▾». Lo ven el GRD (sus comunas) y el Administrador (todas). Tres vistas en un panel:
 *   📡 Monitor en vivo   (vista monitorvivo) — patrulleros de la App de Patrullaje en terreno (posición, patrullaje en curso, recorrido)
 *                        y los reportes que van enviando, de una comuna o de TODAS las del usuario; se actualiza cada 20 s sin mover
 *                        el mapa (RPC monitor_en_vivo, SQL 212).
 *   🗺️ Asignación de rutas (vista monitorapp) — desde el 04-12-2026 (SQL 213): rutas (líneas) del PERIODO CRÍTICO activo de la comuna,
 *                        numeradas R1, R2… (mismo orden que Modo Emergencia). Pasar el mouse sobre una ruta abre la asignación
 *                        (patrulleros de LA MISMA institución); también se puede arrastrar un patrullero de la lista y soltarlo sobre
 *                        la ruta. UNA ruta por patrullero (asignar otra reemplaza la anterior). SQL 231 (14-12-2026): el GRD asigna a
 *                        patrulleros de CUALQUIER institución salvo CMPC (solo el Administrador); las instituciones eligen su ruta en
 *                        la app (✋ `elegidos`), la Municipalidad no (se la asigna el GRD). Cada patrullero tiene un color: su ruta y
 *                        su 🚓 laten juntos con ese color + seguimiento en línea.
 *   📱 Patrulleros       (vista monitorpat) — solicitudes de acceso (el GRD llama y aprueba) y cuentas (suspender / reactivar).
 * RPC: monitor_en_vivo, monitor_rutas_municipio, monitor_asignar_ruta, monitor_vivo_comuna, app_gestion_patrulleros,
 *      app_resolver_solicitud, app_usuario_activar (todas revisan app_gestiona_comuna_ en la base). Panel #monitorapp-panel. */
state.mon = state.mon || { tab: 'vivo', comuna: '', comunaVivo: '', horas: 12, datos: null, vivo: [], gestion: null,
  envivo: null, mapa: null, capaRutas: null, capaVivo: null, timer: null, cargando: false, ajustado: '', ajustadoVivo: null };
/** Colores de los patrulleros (su ruta asignada y su 🚓 laten con el mismo color). */
const MON_COLORES = ['#E11D48', '#2563EB', '#16A34A', '#9333EA', '#EA580C', '#0891B2', '#CA8A04', '#DB2777', '#4F46E5', '#059669', '#B91C1C', '#7C3AED'];
state.mon.alertasOn = (() => { try { return localStorage.getItem('mon_alertas') !== '0'; } catch (e) { return true; } })();   // 🔔 por defecto encendidas
state.mon.globosOn = (() => { try { return localStorage.getItem('mon_globos') !== '0'; } catch (e) { return true; } })();     // 💬 globo nombre + institución
state.mon.rutasOcultas = (() => { try { return new Set(JSON.parse(localStorage.getItem('mon_rutas_ocultas') || '[]').map(String)); } catch (e) { return new Set(); } })();
state.mon.fotos = state.mon.fotos || {};   // id del reporte → { url, t } (URL firmada del bucket privado app-fotos, 1 h)
const MON_LATIDO_MS = 1600; // = duración de la animación .mon-latido (css/04)
const MON_HOVER_MS = 350;   // pausa antes de abrir la asignación al pasar el mouse
const MON_VIVO_MS = 20000;
const MON_TABS = { monitorvivo: 'vivo', monitorapp: 'monitor', monitorpat: 'patrulleros' };
const MON_VISTA_DE = { vivo: 'monitorvivo', monitor: 'monitorapp', patrulleros: 'monitorpat' };

function puedeMonitorApp_() {
  const p = state.perfil && state.perfil.perfil;
  return p === 'Administrador' || p === 'GRD';
}
/** Administrador de verdad y sin «Ver como…» activo: solo él ve todas las comunas. */
function monEsAdminReal_() {
  return !!(state.perfil && state.perfil.perfil === 'Administrador' && !state.simulacion);
}
function monComunas_() {
  const todas = (state.comunas || []).slice().sort((a, b) => String(a.comuna).localeCompare(String(b.comuna), 'es'));
  if (state.perfil && state.perfil.perfil === 'Administrador') return todas;
  const mias = new Set((state.misComunaIds || []).map(String));
  return todas.filter(c => mias.has(String(c.id)));
}
function monHace_(ts) {
  if (!ts) return 'sin señal';
  const m = Math.round((Date.now() - new Date(ts).getTime()) / 60000);
  return m < 1 ? 'ahora' : m < 60 ? 'hace ' + m + ' min' : m < 1440 ? 'hace ' + Math.floor(m / 60) + ' h' : 'hace ' + Math.floor(m / 1440) + ' d';
}
function monFecha_(iso) { if (!iso) return ''; const p = String(iso).slice(0, 10).split('-'); return p[2] + '-' + p[1] + '-' + p[0]; }

// ── Panel ───────────────────────────────────────────────────────────────────────────────────────────────
async function abrirMonitorApp_(vista) {
  const S = state.mon, p = document.getElementById('monitorapp-panel'); if (!p) return;
  if (vista && MON_TABS[vista]) S.tab = MON_TABS[vista];
  const comunas = monComunas_();
  if (!S.comuna || !comunas.some(c => String(c.id) === String(S.comuna))) S.comuna = state.activeComunaId && comunas.some(c => c.id === state.activeComunaId) ? state.activeComunaId : (comunas[0] && comunas[0].id) || '';
  if (S.comunaVivo && !comunas.some(c => String(c.id) === String(S.comunaVivo))) S.comunaVivo = '';
  if (!p.dataset.montado) {
    p.dataset.montado = '1';
    p.innerHTML = '<div class="pat-toolbar"><div class="pat-toolbar-left"><strong>🛰️ Monitor de Patrullaje</strong>' +
        '<div class="sg-vistas" id="mon-tabs"><button data-mon-tab="vivo">📡 En vivo</button><button data-mon-tab="monitor">🗺️ Asignación de rutas</button>' +
        '<button data-mon-tab="patrulleros">📱 Patrulleros <span id="mon-pend" class="mon-pend" hidden></span></button></div>' +
        '<select id="mon-comuna" class="admin-search" title="Comuna"></select>' +
        '<select id="mon-horas" class="admin-search" title="Período que se muestra"><option value="3">Últimas 3 h</option><option value="12">Últimas 12 h</option><option value="24">Últimas 24 h</option></select>' +
        '<span id="mon-per-chip" class="mon-per-chip" hidden></span></div>' +
      '<div class="pat-toolbar-right" style="display:flex;gap:8px;align-items:center;"><span class="turnos-estado" id="mon-estado">—</span>' +
        '<button class="turnos-btn" id="mon-recargar" title="Volver a leer">🔄 Actualizar</button></div></div>' +
      '<div id="mon-cuerpo" class="mon-cuerpo"></div>';
    document.getElementById('mon-tabs').onclick = e => { const b = e.target.closest('[data-mon-tab]'); if (b) mostrarVista_(MON_VISTA_DE[b.dataset.monTab]); };
    document.getElementById('mon-comuna').onchange = e => {
      if (S.tab === 'vivo') { S.comunaVivo = e.target.value; S.ajustadoVivo = null; S.huellas = {}; S.filtroPat = null; S.ignorados = new Set(); S.repConocidos = null; }
      else { S.comuna = e.target.value; S.ajustado = ''; }
      monCargar_();
    };
    document.getElementById('mon-horas').onchange = e => { S.horas = Number(e.target.value) || 12; monCargar_(); };
    document.getElementById('mon-recargar').onclick = () => monCargar_();
  }
  monPintarFiltros_();
  await monCargar_();
  monSuscribirRealtime_();
  if (!S.timer) S.timer = setInterval(() => {
    if (!/^monitor/.test(state.vistaActual || '') && S.full) { monSalirFull_(); S.full = null; }   // se salió del monitor estando ampliado
    if (document.hidden || !/^monitor/.test(state.vistaActual || '')) return;
    if (S.tab === 'vivo') { monCargarEnVivo_(true); monMeteoCargar_(); }   // la meteorología solo se vuelve a pedir cada 30 min
    else if (S.tab === 'monitor') monCargarVivo_();
  }, MON_VIVO_MS);
}
function monPintarFiltros_() {
  const S = state.mon, comunas = monComunas_(), sel = document.getElementById('mon-comuna'); if (!sel) return;
  const opc = c => '<option value="' + escapeHtml_(c.id) + '">' + escapeHtml_(c.comuna) + '</option>';
  if (!comunas.length) sel.innerHTML = '<option value="">Sin comunas asignadas</option>';
  else if (S.tab === 'vivo') { sel.innerHTML = '<option value="">' + (comunas.length > 1 ? 'Todas mis comunas (' + comunas.length + ')' : 'Mi comuna') + '</option>' + comunas.map(opc).join(''); sel.value = S.comunaVivo || ''; }
  else { sel.innerHTML = comunas.map(opc).join(''); sel.value = S.comuna; }
  document.getElementById('mon-horas').value = String(S.horas);
  document.getElementById('mon-horas').style.display = S.tab === 'vivo' ? '' : 'none';
  const chip = document.getElementById('mon-per-chip'), per = S.datos && S.datos.periodo;
  if (chip) {
    chip.hidden = S.tab !== 'monitor' || !S.datos;
    chip.className = 'mon-per-chip ' + (per ? 'ok' : 'no');
    chip.textContent = per ? '🔥 ' + (per.nombre || 'Periodo crítico') + ' · ' + monFecha_(per.inicio) + (per.fin ? ' → ' + monFecha_(per.fin) : '') : '⚠️ Sin periodo crítico activo';
  }
  document.querySelectorAll('#mon-tabs [data-mon-tab]').forEach(b => b.classList.toggle('on', b.dataset.monTab === S.tab));
}

async function monCargar_() {
  const S = state.mon, est = document.getElementById('mon-estado');
  monPintarFiltros_();
  if (S.tab === 'vivo') return monCargarEnVivo_(false);
  if (!S.comuna) { S.datos = null; S.gestion = null; monRender_(); return; }
  S.cargando = true; if (est) est.textContent = 'Cargando…';
  try {
    const [m, g, v] = await Promise.all([
      supabaseClient.rpc('monitor_rutas_municipio', { p_comuna: S.comuna, p_escenario: null }),
      supabaseClient.rpc('app_gestion_patrulleros', { p_comuna: S.comuna }),
      supabaseClient.rpc('monitor_vivo_comuna', { p_comuna: S.comuna })]);
    const err = m.error || g.error || v.error;
    if (err) throw err;
    S.datos = m.data || {}; S.gestion = g.data || {}; S.vivo = v.data || [];
    if (est) est.textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    const msg = (e && e.message) || String(e);
    S.datos = null;
    if (est) est.textContent = '⚠️ Error';
    document.getElementById('mon-cuerpo').innerHTML = '<div class="tb-vacio">' + escapeHtml_(/monitor_rutas_municipio|app_gestion|schema cache|does not exist/i.test(msg)
      ? 'Falta ejecutar el SQL 210 en la base de datos.' : 'No se pudieron leer los datos: ' + msg) + '</div>';
    S.cargando = false; return;
  } finally { S.cargando = false; }
  monRender_();
}
async function monCargarVivo_() {
  const S = state.mon; if (!S.comuna || S.cargando) return;
  const { data, error } = await supabaseClient.rpc('monitor_vivo_comuna', { p_comuna: S.comuna });
  if (error) return;
  S.vivo = data || [];
  monDibujarVivo_(); monRenderLista_();
  const est = document.getElementById('mon-estado'); if (est) est.textContent = '📡 En vivo · ' + new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function monRender_() {
  const S = state.mon, reFull = S.full && S.full.vista;
  monSalirFull_(); S.full = null;
  monRenderCuerpo_();
  // Estaba en pantalla completa: el panel nuevo vuelve a quedar ampliado (asignar una ruta, cambiar de comuna… no la cierran)
  if (reFull && S.mapa && S.mapa._monVista === reFull && document.body.contains(S.mapa.getContainer())) monPantallaCompleta_(S.mapa, true);
}
function monRenderCuerpo_() {
  const S = state.mon, cu = document.getElementById('mon-cuerpo'); if (!cu) return;
  monPintarFiltros_();
  const nPend = ((S.gestion && S.gestion.solicitudes) || []).length, pill = document.getElementById('mon-pend');
  if (pill) { pill.hidden = !nPend; pill.textContent = nPend; }
  if (S.tab === 'vivo') return monRenderEnVivo_(cu);
  if (!S.comuna) { cu.innerHTML = '<div class="tb-vacio">No tienes comunas asignadas. El Administrador las asigna en 👥 Usuarios.</div>'; return; }
  if (!S.datos) return;
  if (S.tab === 'patrulleros') return monRenderPatrulleros_(cu);
  monRenderMonitor_(cu);
}

// ── Mapas del monitor: 🛰️ Imagen / 🗺️ Calles / ⬜ Blanco, todos con referencias (calles, rutas y localidades, como Google) y el límite
//    de la comuna con lo de afuera opaco (04-12-2026; sin la capa de sectores, a pedido del usuario) ───────────────────────────────────
const MON_ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const MON_BASES = [['imagen', '🛰️ Imagen'], ['calles', '🗺️ Calles'], ['blanco', '⬜ Blanco']];
function monBase_(tipo) {
  const capa = (s, o) => L.tileLayer(MON_ESRI + s + '/MapServer/tile/{z}/{y}/{x}', Object.assign({ maxZoom: 19 }, o));
  if (tipo === 'calles') return capa('World_Street_Map', { maxNativeZoom: 18 });
  if (tipo === 'blanco') return L.layerGroup([
    capa('Canvas/World_Light_Gray_Base', { maxNativeZoom: 16 }),
    capa('Reference/World_Transportation', { maxNativeZoom: 18, opacity: .7 }),     // calles y rutas
    capa('Canvas/World_Light_Gray_Reference', { maxNativeZoom: 16 })]);              // nombres de localidades
  return L.layerGroup([
    capa('World_Imagery', { maxNativeZoom: 18 }),
    capa('Reference/World_Transportation', { maxNativeZoom: 18, opacity: .85 }),
    capa('Reference/World_Boundaries_and_Places', { maxNativeZoom: 18, opacity: .9 })]);
}
/** Crea el mapa con selector de mapa base (se recuerda por vista en state.mon.bases) y capas opcionales. */
function monCrearMapa_(idDiv, vista, porDefecto, overlays) {
  const S = state.mon; S.bases = S.bases || {};
  const elegido = S.bases[vista] || porDefecto;
  // Sin vista inicial: el primer encuadre lo fija quien dibuja (monFijarVista_). Partir en un zoom y saltar a otro al crear el mapa
  // dejaba pegado el nivel de mosaicos inicial (etiquetas gigantes de «Mulchén» sobre el mapa blanco).
  const map = L.map(idDiv, { attributionControl: false, zoomControl: false });   // + / − van en los controles propios (monControles_)
  const bases = {}; MON_BASES.forEach(([k, n]) => { bases[n] = monBase_(k); });
  bases[(MON_BASES.find(x => x[0] === elegido) || MON_BASES[0])[1]].addTo(map);
  map.createPane('monMascara'); map.getPane('monMascara').style.zIndex = 350; map.getPane('monMascara').style.pointerEvents = 'none';
  L.control.layers(bases, overlays || {}, { position: 'topright', collapsed: true }).addTo(map);
  map.on('baselayerchange', e => { S.bases[vista] = (MON_BASES.find(x => x[1] === e.name) || MON_BASES[0])[0]; monAjustarMascara_(map); });
  map._monVista = vista;
  monControles_(map);
  map.on('moveend', () => {
    S.vistas = S.vistas || {};
    S.vistas[vista + '|' + ((vista === 'vivo' ? S.comunaVivo : S.comuna) || '*')] = { c: map.getCenter(), z: map.getZoom() };
  });
  return map;
}
/** Primer encuadre de un mapa recién creado: límites si los hay; si no, el centro de la comuna o la región. */
function monFijarVista_(map, bounds, comunaId) {
  if (bounds && bounds.isValid && bounds.isValid()) { map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14, animate: false }); return; }
  if (map._loaded) return;
  const g = (state.mon.vistas || {})[map._monVista + '|' + (comunaId || '*')];   // volver a la pestaña = misma vista que se dejó
  if (g) { map.setView(g.c, g.z, { animate: false }); return; }
  const c = (state.comunas || []).find(x => String(x.id) === String(comunaId));
  if (c && c.lat && c.lng) map.setView([c.lat, c.lng], 11, { animate: false }); else map.setView([-37.8, -72.7], 9, { animate: false });
}
async function monLimiteComuna_(id) {
  const S = state.mon; S.limites = S.limites || {};
  if (id in S.limites) return S.limites[id];
  try {
    const { data } = await supabaseClient.from('v_comunas_limite').select('id, comuna, geometry').eq('id', id).maybeSingle();
    let g = data && data.geometry; if (typeof g === 'string') g = JSON.parse(g);
    S.limites[id] = g || null;
  } catch (e) { S.limites[id] = null; }
  return S.limites[id];
}
/** Límite de las comunas y todo lo de AFUERA opaco (polígono del mundo con un hueco por comuna). Devuelve los límites o null. */
async function monDibujarComunas_(map, ids, grupo) {
  ids = [...new Set((ids || []).filter(Boolean).map(String))].slice(0, 40);
  const geoms = await Promise.all(ids.map(monLimiteComuna_));
  if (state.mon.mapa !== map) return null;
  grupo.clearLayers();
  const huecos = [], aLL = a => a.map(p => [p[1], p[0]]);
  geoms.forEach(g => poligonosDeGeometria_(g).forEach(p => { if (p && p[0]) huecos.push(aLL(p[0])); }));
  if (!huecos.length) return null;
  const mundo = [[-89.9, -179.9], [-89.9, 179.9], [89.9, 179.9], [89.9, -179.9]];
  map._monMascara = L.polygon([mundo, ...huecos], { pane: 'monMascara', stroke: false, fillOpacity: .5, interactive: false }).addTo(grupo);
  monAjustarMascara_(map);
  const contorno = L.featureGroup();
  geoms.forEach(g => { if (g) {
    L.geoJSON(g, { pane: 'monMascara', style: { color: '#FFFFFF', weight: 6, opacity: .9, fill: false }, interactive: false }).addTo(contorno);
    L.geoJSON(g, { pane: 'monMascara', style: { color: '#EA580C', weight: 3, opacity: 1, fill: false }, interactive: false }).addTo(contorno);
  } });
  contorno.addTo(grupo);
  map._monHomeBounds = contorno.getBounds();   // 🏠 vuelve aquí
  return map._monHomeBounds;
}
/** Opacidad de lo de afuera según el mapa base (más oscuro sobre la imagen, gris sobre Calles / Blanco). */
function monAjustarMascara_(map) {
  const m = map && map._monMascara; if (!m) return;
  const base = (state.mon.bases || {})[map._monVista] || (map._monVista === 'vivo' ? 'blanco' : 'imagen'), blanco = base !== 'imagen';
  m.setStyle({ fillColor: blanco ? '#64748B' : '#0F172A', fillOpacity: blanco ? .45 : .6 });
}
// ── ⚡ Tiempo real (SQL 214): posiciones GPS y reportes de la App de Patrullaje ───────────────────────────
function monSuscribirRealtime_() {
  const S = state.mon; if (S.canal || !supabaseClient.channel) return;
  try {
    S.canal = supabaseClient.channel('monitor-patrullaje')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'app_sesiones_gps' }, ev => monRtGps_(ev.new || {}))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_reportes' }, () => monRtRefrescar_(700))
      .subscribe(estado => { S.enVivoRt = estado === 'SUBSCRIBED'; monPintarEstadoRt_(); });
  } catch (e) { S.canal = null; /* sin tiempo real: queda la consulta cada 20 s */ }
}
function monPintarEstadoRt_() {
  const est = document.getElementById('mon-estado'); if (!est) return;
  const h = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  est.textContent = (state.mon.enVivoRt ? '⚡ Tiempo real · ' : '📡 Cada 20 s · ') + h;
}
function monRtRefrescar_(ms) {
  const S = state.mon; clearTimeout(S.rtT);
  S.rtT = setTimeout(() => {
    if (document.hidden || !/^monitor/.test(state.vistaActual || '')) return;
    if (S.tab === 'vivo') monCargarEnVivo_(true); else if (S.tab === 'monitor') monCargarVivo_();
  }, ms);
}
/** Llega un punto GPS: se mueve el 🚓 y se alarga su huella al instante, sin volver a consultar. */
function monRtGps_(g) {
  const S = state.mon; if (!g.usuario_id || g.lat == null || !/^monitor/.test(state.vistaActual || '')) return;
  if (S.tab === 'monitor') { if ((S.vivo || []).some(v => v.id === g.usuario_id)) monRtRefrescar_(1500); return; }
  if (S.tab !== 'vivo' || !S.envivo) return;
  const p = (S.envivo.patrulleros || []).find(x => x.id === g.usuario_id);
  if (!p) {   // patrullero que aún no está en el mapa: una consulta (si no es de mis comunas, se ignora en adelante)
    S.ignorados = S.ignorados || new Set();
    if (!S.ignorados.has(g.usuario_id)) { S.pendienteRt = g.usuario_id; monRtRefrescar_(800); }
    return;
  }
  const ll = [Number(g.lat), Number(g.lng)];
  p.lat = ll[0]; p.lng = ll[1]; p.visto = g.registrado_en || new Date().toISOString();
  S.huellas = S.huellas || {};
  const h = S.huellas[p.id] = S.huellas[p.id] || [];
  const ult = h[h.length - 1];
  if (!ult || ult[0] !== ll[0] || ult[1] !== ll[1]) { h.push(ll); const lin = (S.lineasHuella || {})[p.id]; if (lin) lin.forEach(l => l.addLatLng(ll)); }
  const m = (S.marcasVivo || {})['p:' + p.id];
  if (m) m.setLatLng(ll); else monDibujarEnVivo_();
  clearTimeout(S.rtLado); S.rtLado = setTimeout(monRenderLadoVivo_, 1500);
  monPintarEstadoRt_();
}

// ── Controles del mapa (04-12-2026): 🏠 inicio, + / −, 🔎 coordenada en grados-minutos-segundos (6 casillas), ⛶ pantalla completa
//    y, en el mapa en vivo, 🔔 encender / apagar las alertas (reportes) que levantan los patrulleros ─────────────────────────────
function monControles_(map) {
  const S = state.mon, vivo = map._monVista === 'vivo';
  const Nav = L.Control.extend({ options: { position: 'topleft' }, onAdd() {
    const d = L.DomUtil.create('div', 'leaflet-bar mon-nav');
    d.innerHTML = '<a href="#" role="button" data-n="home" title="Volver a la comuna">🏠</a>' +
      '<a href="#" role="button" data-n="mas" title="Acercar">+</a><a href="#" role="button" data-n="menos" title="Alejar">−</a>' +
      '<a href="#" role="button" data-n="coord" title="Ir a una coordenada (grados, minutos, segundos)">🔎</a>' +
      '<a href="#" role="button" data-n="full" class="mon-nav-full" title="Pantalla completa (Esc para salir)">⛶</a>' +
      (vivo ? '<a href="#" role="button" data-n="alertas" class="mon-nav-al" title="Encender / apagar las alertas de los patrulleros"></a>' +
        '<a href="#" role="button" data-n="rutas" class="mon-nav-rutas" title="Mostrar / ocultar las rutas del periodo crítico">🛣️</a>' +
        '<a href="#" role="button" data-n="globos" class="mon-nav-globos" title="Mostrar / ocultar el globo con el nombre e institución de cada patrullero">💬</a>' : '');
    L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
    d.addEventListener('click', ev => {
      const a = ev.target.closest('[data-n]'); if (!a) return; ev.preventDefault();
      const n = a.dataset.n;
      if (n === 'home') monIrInicio_(map);
      else if (n === 'mas') map.zoomIn();
      else if (n === 'menos') map.zoomOut();
      else if (n === 'coord') monToggleCoord_(map);
      else if (n === 'full') monPantallaCompleta_(map);
      else if (n === 'alertas') monAlertas_(!S.alertasOn);
      else if (n === 'rutas') monRutasVivoOn_(!map.hasLayer(S.capaRutasVivo));
      else if (n === 'globos') monGlobos_(!S.globosOn);
    });
    return d;
  } });
  new Nav().addTo(map);
  if (vivo) { monAlertas_(S.alertasOn, true); monGlobos_(S.globosOn, true); }
}
/** 💬 Globo sobre cada 🚓 con su nombre e institución: encendido = siempre visible; apagado = solo al pasar el mouse. Se recuerda. */
function monGlobos_(on, soloPintar) {
  const S = state.mon; S.globosOn = !!on;
  try { localStorage.setItem('mon_globos', S.globosOn ? '1' : '0'); } catch (e) {}
  document.querySelectorAll('.mon-nav-globos').forEach(a => {
    a.classList.toggle('off', !S.globosOn);
    a.title = S.globosOn ? 'Globos visibles: toca para ocultar el nombre e institución de los patrulleros' : 'Globos ocultos (se ven al pasar el mouse): toca para mostrarlos';
  });
  if (soloPintar) return;
  monDibujarEnVivo_();
  mostrarToast_(S.globosOn ? '💬 Globos visibles: nombre e institución sobre cada patrullero' : '💬 Globos ocultos: pasa el mouse sobre un patrullero para verlo');
}
/** 🏠 Vuelve al límite de la comuna (o, si no hay, a lo que se ve en el mapa). */
function monIrInicio_(map) {
  const S = state.mon; let b = map._monHomeBounds;
  if (!b || !b.isValid()) {
    b = L.latLngBounds([]);
    [S.capaRutas, S.capaVivo, S.capaRep].forEach(c => { if (c && map.hasLayer(c)) { const x = c.getBounds(); if (x.isValid()) b.extend(x); } });
  }
  if (b.isValid()) map.fitBounds(b, { padding: [20, 20], maxZoom: 14 });
}
/** Grados decimales → { g, m, s } (s con 1 decimal, sin «60»). */
function monAGms_(v) {
  let a = Math.abs(Number(v)), g = Math.floor(a), mf = (a - g) * 60, m = Math.floor(mf), s = Math.round((mf - m) * 600) / 10;
  if (s >= 60) { s = 0; m++; } if (m >= 60) { m = 0; g++; }
  return { g, m, s };
}
function monGmsTxt_(lat, lng) {
  const f = (v, h) => { const x = monAGms_(v); return x.g + '° ' + String(x.m).padStart(2, '0') + "' " + x.s.toFixed(1).padStart(4, '0') + '" ' + h; };
  return f(lat, lat < 0 ? 'S' : 'N') + ' · ' + f(lng, lng < 0 ? 'O' : 'E');
}
function monToggleCoord_(map) {
  const S = state.mon, wrap = map.getContainer().parentElement;
  let p = wrap.querySelector('.mon-coord');
  if (p) { p.remove(); return; }
  p = document.createElement('div'); p.className = 'mon-coord';
  const fila = (k, nom, ej, h) => '<div class="mon-coord-f"><span>' + nom + '</span>' +
    '<input data-c="' + k + 'g" inputmode="numeric" maxlength="2" placeholder="' + ej + '" aria-label="' + nom + ' grados">°' +
    '<input data-c="' + k + 'm" inputmode="numeric" maxlength="2" placeholder="00" aria-label="' + nom + ' minutos">\'' +
    '<input data-c="' + k + 's" inputmode="decimal" maxlength="4" placeholder="00" aria-label="' + nom + ' segundos">"' +
    '<b>' + h + '</b></div>';
  p.innerHTML = '<div class="mon-coord-t">📍 Ir a una coordenada <button type="button" data-c="x" title="Cerrar">✕</button></div>' +
    fila('la', 'Latitud', '37', 'S') + fila('lo', 'Longitud', '72', 'O') +
    '<div class="mon-coord-a"><button type="button" class="turnos-btn" data-c="ir">📍 Ir</button>' +
    '<button type="button" class="turnos-btn" data-c="centro" title="Llenar con el centro del mapa">⌖ Centro del mapa</button>' +
    '<button type="button" class="turnos-btn" data-c="quitar" title="Quitar el marcador">🧹</button></div><div class="mon-coord-msg"></div>';
  wrap.appendChild(p);
  L.DomEvent.disableClickPropagation(p); L.DomEvent.disableScrollPropagation(p);
  const ins = [...p.querySelectorAll('input')], msg = p.querySelector('.mon-coord-msg');
  ins.forEach((inp, i) => {
    inp.addEventListener('input', () => {
      inp.value = inp.value.replace(',', '.').replace(/[^0-9.]/g, '');
      if (!/s$/.test(inp.dataset.c) && inp.value.length >= 2 && ins[i + 1]) ins[i + 1].focus();
    });
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') ir(); if (ev.key === 'Backspace' && !inp.value && ins[i - 1]) ins[i - 1].focus(); });
  });
  const val = k => Number((p.querySelector('[data-c="' + k + '"]').value || '0').replace(',', '.'));
  const ir = () => {
    const vals = ['lag', 'lam', 'las', 'log', 'lom', 'los'].map(val);
    if (vals.some(v => !isFinite(v)) || vals[1] >= 60 || vals[2] >= 60 || vals[4] >= 60 || vals[5] >= 60 || !vals[0] || !vals[3] || vals[0] > 90 || vals[3] > 180) {
      msg.textContent = 'Revisa los valores: minutos y segundos van de 0 a 59.'; return;
    }
    const lat = -(vals[0] + vals[1] / 60 + vals[2] / 3600), lng = -(vals[3] + vals[4] / 60 + vals[5] / 3600);
    msg.textContent = lat.toFixed(6) + ', ' + lng.toFixed(6);
    if (S.marcaCoord) { try { S.marcaCoord.remove(); } catch (e) {} }
    S.marcaCoord = L.marker([lat, lng], { zIndexOffset: 3000, icon: L.divIcon({ className: 'mon-coord-pin', iconSize: [30, 36], iconAnchor: [15, 34], html: '📍' }) })
      .bindPopup('<b>📍 Coordenada</b><br>' + escapeHtml_(monGmsTxt_(lat, lng)) + '<br><small>' + lat.toFixed(6) + ', ' + lng.toFixed(6) + '</small>').addTo(map);
    map.setView([lat, lng], Math.max(map.getZoom(), 15));
    setTimeout(() => S.marcaCoord && S.marcaCoord.openPopup(), 350);
  };
  p.addEventListener('click', ev => {
    const b = ev.target.closest('button[data-c]'); if (!b) return;
    if (b.dataset.c === 'x') p.remove();
    else if (b.dataset.c === 'ir') ir();
    else if (b.dataset.c === 'quitar') { if (S.marcaCoord) { try { S.marcaCoord.remove(); } catch (e) {} S.marcaCoord = null; } msg.textContent = ''; }
    else if (b.dataset.c === 'centro') {
      const c = map.getCenter(), a = monAGms_(c.lat), o = monAGms_(c.lng);
      [['lag', a.g], ['lam', a.m], ['las', a.s], ['log', o.g], ['lom', o.m], ['los', o.s]].forEach(([k, v]) => { p.querySelector('[data-c="' + k + '"]').value = v; });
      msg.textContent = monGmsTxt_(c.lat, c.lng);
    }
  });
  ins[0].focus();
}
/** ⛶ Pantalla completa del mapa (con el banner de meteorología y su gráfico por hora en el mapa en vivo). Esc para salir. */
//    Lleva el mapa JUNTO con su panel lateral (patrulleros, reportes, rutas) al <body>: dentro de la página quedaba bajo el encabezado del
//    sitio (contexto de apilamiento de los contenedores) y se perdían los controles de arriba, las capas y la lista. Un comentario marca
//    dónde devolverlo. Si el panel se vuelve a dibujar estando ampliado, monRender_ sale y vuelve a entrar (S.full).
function monPantallaCompleta_(map, forzar) {
  const S = state.mon, wrap = map.getContainer().parentElement, grid = wrap.closest('.mon-grid');
  const on = forzar != null ? forzar : !wrap.classList.contains('mon-full');
  monSalirFull_();
  S.full = null;
  if (on && grid) {
    const marca = document.createComment('mon-full');
    grid.parentNode.insertBefore(marca, grid);
    document.body.appendChild(grid);
    grid.classList.add('mon-full-grid'); wrap.classList.add('mon-full');
    S.full = { vista: map._monVista, grid, marca };
    S._escFull = ev => { if (ev.key === 'Escape' && !(ev.target.closest && ev.target.closest('.mon-coord'))) monPantallaCompleta_(map, false); };
    document.addEventListener('keydown', S._escFull);
  }
  document.querySelectorAll('.mon-nav-full').forEach(b => { b.title = on ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa'; });
  setTimeout(() => { map.invalidateSize(); if (map._monVista === 'vivo') monMeteoRender_(); }, 80);
}
/** Devuelve el panel ampliado a su lugar en la página (o lo descarta si la página ya se volvió a dibujar). */
function monSalirFull_() {
  const S = state.mon, F = S.full;
  if (S._escFull) { document.removeEventListener('keydown', S._escFull); S._escFull = null; }
  if (!F) return;
  F.grid.classList.remove('mon-full-grid');
  const w = F.grid.querySelector('.mon-mapa-wrap'); if (w) w.classList.remove('mon-full');
  if (F.marca.parentNode) { F.marca.parentNode.insertBefore(F.grid, F.marca); F.marca.remove(); } else F.grid.remove();
}
/** 🔔 Alertas de los patrulleros: encendidas = reportes en el mapa + aviso (y sonido) cuando llega uno nuevo; apagadas = nada. */
function monAlertas_(on, soloPintar) {
  const S = state.mon; S.alertasOn = !!on;
  try { localStorage.setItem('mon_alertas', S.alertasOn ? '1' : '0'); } catch (e) {}
  document.querySelectorAll('.mon-nav-al').forEach(a => {
    a.textContent = S.alertasOn ? '🔔' : '🔕'; a.classList.toggle('off', !S.alertasOn);
    a.title = S.alertasOn ? 'Alertas encendidas: toca para apagarlas' : 'Alertas apagadas: toca para encenderlas';
  });
  if (S.mapa && S.capaRep && S.mapa._monVista === 'vivo') { if (S.alertasOn) S.capaRep.addTo(S.mapa); else S.mapa.removeLayer(S.capaRep); }
  if (!S.alertasOn) document.querySelectorAll('.mon-aviso').forEach(x => x.remove());
  if (!soloPintar) mostrarToast_(S.alertasOn ? '🔔 Alertas encendidas: verás los reportes y un aviso cuando llegue uno nuevo.' : '🔕 Alertas apagadas: no se muestran los reportes ni se avisa de los nuevos.');
}
/** Aviso en el mapa (y un sonido corto) por reportes nuevos que llegan mientras se mira el monitor. */
function monAvisarReportes_(nuevos) {
  const S = state.mon, wrap = S.mapa && S.mapa.getContainer().parentElement; if (!wrap || !nuevos.length) return;
  const r = nuevos[0], urg = nuevos.some(x => x.urgencia === 'urgente');
  wrap.querySelectorAll('.mon-aviso').forEach(x => x.remove());
  const a = document.createElement('div'); a.className = 'mon-aviso' + (urg ? ' urg' : '');
  a.innerHTML = '<span class="mon-aviso-i">' + escapeHtml_(r.icono || '🚨') + '</span><span><b>' + (nuevos.length > 1 ? nuevos.length + ' reportes nuevos' : 'Nuevo reporte') + (urg ? ' · URGENTE' : '') + '</b>' +
    '<small>' + escapeHtml_((r.tipo || 'Reporte') + ' · ' + (r.nombre || '') + (r.institucion ? ' · ' + r.institucion : '')) + '</small></span>' +
    '<button type="button" class="turnos-btn" data-a="ver">Ver</button><button type="button" data-a="x" title="Cerrar">✕</button>';
  wrap.appendChild(a); L.DomEvent.disableClickPropagation(a);
  a.addEventListener('click', ev => {
    const b = ev.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'ver') { const m = (S.marcasVivo || {})['r:' + r.id]; if (m && S.mapa) { S.mapa.setView(m.getLatLng(), Math.max(S.mapa.getZoom(), 15)); m.openPopup(); } }
    a.remove();
  });
  setTimeout(() => a.remove(), urg ? 30000 : 12000);
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    [0, .22].concat(urg ? [.44] : []).forEach(t => {
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = urg ? 990 : 760; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(.0001, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(.25, ac.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + t + .18);
      o.start(ac.currentTime + t); o.stop(ac.currentTime + t + .2);
    });
    setTimeout(() => ac.close(), 1200);
  } catch (e) { /* sin sonido */ }
}

// ── 🌤️ Banner de meteorología del mapa en vivo (Open-Meteo vía fetchMeteo_ de js/03; se renueva cada 30 min) ────────────────
const MON_METEO_MS = 30 * 60000;
async function monMeteoCargar_(forzar) {
  const S = state.mon, cs = monComunas_(), id = S.comunaVivo || (cs[0] && cs[0].id); if (!id) return;
  const com = (state.comunas || []).find(x => String(x.id) === String(id)) || {};
  if (!forzar && S.meteo && S.meteo.id === id && Date.now() - S.meteo.t < MON_METEO_MS) { monMeteoRender_(); return; }
  if (S.meteoCargando === id) return;
  S.meteoCargando = id;
  try {
    let c = null; const g = (S.limites || {})[id];
    if (g) { const b = L.geoJSON(g).getBounds(); if (b.isValid()) { const x = b.getCenter(); c = { lat: x.lat, lng: x.lng }; } }
    if (!c) c = await coordsComuna_(id);
    const d = await fetchMeteo_(Number(c.lat.toFixed(3)), Number(c.lng.toFixed(3)));
    S.meteo = { id, t: Date.now(), d, comuna: com.comuna || '' };
  } catch (e) { S.meteo = { id, t: Date.now(), error: (e && e.message) || String(e), comuna: com.comuna || '' }; }
  S.meteoCargando = null;
  monMeteoRender_();
}
/** Índices de las horas de HOY en el pronóstico horario y el índice de la hora actual. */
function monMeteoHoy_(d) {
  const h = (d && d.hourly) || {}, hoy = String((d.current && d.current.time) || h.time && h.time[0] || '').slice(0, 10);
  const idx = []; (h.time || []).forEach((t, i) => { if (String(t).slice(0, 10) === hoy) idx.push(i); });
  const horaAct = Number(String((d.current && d.current.time) || '').slice(11, 13));
  return { idx, ahora: idx.findIndex(i => Number(String(h.time[i]).slice(11, 13)) === horaAct) };
}
/** ¿Gráfico por hora abierto en pantalla completa? Por defecto sí; se recuerda si el usuario lo minimiza. */
function monMetGrafFull_() {
  const S = state.mon;
  if (S.metGrafFull == null) { try { S.metGrafFull = localStorage.getItem('mon_met_graf_full') !== '0'; } catch (e) { S.metGrafFull = true; } }
  return S.metGrafFull;
}
function monMeteoRender_() {
  const S = state.mon, wrap = S.mapa && S.mapa._monVista === 'vivo' && S.mapa.getContainer().parentElement; if (!wrap) return;
  let el = wrap.querySelector('.mon-met');
  if (!el) {
    el = document.createElement('div'); el.className = 'mon-met'; wrap.appendChild(el);
    L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el);
    el.addEventListener('click', ev => {
      const b = ev.target.closest('[data-met]'); if (!b) return;
      if (b.dataset.met === 'graf') {   // en pantalla completa el gráfico parte abierto; en ambos se puede minimizar (se recuerda)
        const fullAhora = wrap.classList.contains('mon-full');
        if (fullAhora) S.metGrafFull = !monMetGrafFull_(); else S.metAbierto = !S.metAbierto;
        try { if (fullAhora) localStorage.setItem('mon_met_graf_full', S.metGrafFull ? '1' : '0'); } catch (e) {}
        monMeteoRender_();
      }
      else if (b.dataset.met === 'recargar') monMeteoCargar_(true);
    });
  }
  const M = S.meteo, full = wrap.classList.contains('mon-full'), verGraf = full ? monMetGrafFull_() : !!S.metAbierto;
  if (!M) { el.innerHTML = '<div class="mon-met-r"><span>🌤️ Cargando meteorología…</span></div>'; return; }
  if (M.error || !M.d || !M.d.current) {
    el.innerHTML = '<div class="mon-met-r"><span>🌤️ Meteorología no disponible' + (M.comuna ? ' · ' + escapeHtml_(M.comuna) : '') + '</span>' +
      '<button type="button" data-met="recargar" title="Reintentar">🔄</button></div>'; return;
  }
  const c = M.d.current, t = c.temperature_2m, hr = c.relative_humidity_2m, v = c.wind_speed_10m, raf = c.wind_gusts_10m;
  const r = riesgoIncendio_(t, hr, v), n30 = [t > 30, hr < 30, v > 30].filter(Boolean).length;
  const flecha = c.wind_direction_10m != null ? '<span class="mon-met-dir" style="transform:rotate(' + (Number(c.wind_direction_10m) + 180) + 'deg)" title="Viento desde el ' + dirCardinal_(c.wind_direction_10m) + '">↑</span>' : '';
  const hora = String(c.time || '').slice(11, 16);
  el.innerHTML = '<div class="mon-met-r">' +
    '<span class="mon-met-c"><b>🌤️ ' + escapeHtml_(M.comuna || 'Meteorología') + '</b><small>' + (hora ? 'Ahora ' + hora : '') + (M.d._respaldo ? ' · respaldo' : '') + '</small></span>' +
    '<span class="mon-met-v"><b>' + (t != null ? Math.round(t) + '°' : '—') + '</b><small>Temp.</small></span>' +
    '<span class="mon-met-v"><b>' + (hr != null ? Math.round(hr) + '%' : '—') + '</b><small>Humedad</small></span>' +
    '<span class="mon-met-v"><b>' + flecha + ' ' + (v != null ? Math.round(v) : '—') + '</b><small>km/h ' + dirCardinal_(c.wind_direction_10m) + (raf != null ? ' · ráf. ' + Math.round(raf) : '') + '</small></span>' +
    '<span class="mon-met-ries" style="--c:' + r.color + '" title="' + escapeHtml_(r.analisis) + '"><b>🔥 ' + r.etiqueta + '</b><small>30-30-30: ' + n30 + '/3</small></span>' +
    '<button type="button" data-met="graf" class="mon-met-tg" title="' + (verGraf ? 'Minimizar el gráfico' : 'Gráfico por hora de hoy') + '">' +
      (verGraf ? '▾ Minimizar' : '📈 Gráfico') + '</button>' +
    '</div>' + (verGraf ? '<div class="mon-met-g"><canvas id="mon-met-ch"></canvas></div>' : '');
  if (verGraf) monMeteoGrafico_(el.querySelector('#mon-met-ch'), M.d);
}
/** Gráfico por hora de la jornada (temperatura, humedad, viento) con una flecha en la hora actual. */
function monMeteoGrafico_(cv, d) {
  if (!cv || typeof Chart === 'undefined') return;
  const S = state.mon, h = d.hourly || {}, { idx, ahora } = monMeteoHoy_(d); if (!idx.length) return;
  if (S.metChart) { try { S.metChart.destroy(); } catch (e) {} S.metChart = null; }
  const col = k => idx.map(i => h[k] ? h[k][i] : null);
  const flechaAhora = { id: 'monAhora', afterDatasetsDraw(ch) {
    if (ahora < 0) return;
    const x = ch.scales.x.getPixelForValue(ahora), { top, bottom } = ch.chartArea, ctx = ch.ctx;
    ctx.save();
    ctx.strokeStyle = '#DC2626'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(x, top + 14); ctx.lineTo(x, bottom); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#DC2626'; ctx.beginPath(); ctx.moveTo(x - 8, top); ctx.lineTo(x + 8, top); ctx.lineTo(x, top + 13); ctx.closePath(); ctx.fill();
    ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = x > ch.chartArea.right - 50 ? 'right' : 'left';
    ctx.fillText('Ahora', x + (ctx.textAlign === 'left' ? 10 : -10), top + 10);
    ctx.restore();
  } };
  S.metChart = new Chart(cv.getContext('2d'), {
    data: { labels: idx.map(i => String(h.time[i]).slice(11, 13) + 'h'), datasets: [
      { type: 'bar', label: 'Viento (km/h)', data: col('wind_speed_10m'), backgroundColor: 'rgba(100,116,139,.35)', yAxisID: 'y', order: 3 },
      { type: 'line', label: 'Ráfagas (km/h)', data: col('wind_gusts_10m'), borderColor: '#64748B', borderDash: [4, 3], pointRadius: 0, borderWidth: 1.5, yAxisID: 'y', order: 2 },
      { type: 'line', label: 'Temperatura (°C)', data: col('temperature_2m'), borderColor: '#DC2626', backgroundColor: '#DC2626', pointRadius: 2, borderWidth: 2.5, tension: .3, yAxisID: 'y', order: 1 },
      { type: 'line', label: 'Humedad (%)', data: col('relative_humidity_2m'), borderColor: '#2563EB', backgroundColor: '#2563EB', pointRadius: 2, borderWidth: 2, tension: .3, yAxisID: 'y1', order: 1 }] },
    plugins: [flechaAhora],
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 6 } },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
      scales: { x: { ticks: { font: { size: 10 }, maxRotation: 0, autoSkip: true } },
        y: { position: 'left', title: { display: true, text: '°C · km/h', font: { size: 10 } }, ticks: { font: { size: 10 } } },
        y1: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, title: { display: true, text: 'Humedad %', font: { size: 10 } }, ticks: { font: { size: 10 } } } } }
  });
}


// ── 📡 Monitor en vivo ──────────────────────────────────────────────────────────────────────────────────
async function monCargarEnVivo_(refresco) {
  const S = state.mon, est = document.getElementById('mon-estado');
  if (!monComunas_().length) { S.envivo = null; monRender_(); return; }
  if (!refresco) { S.ignorados = new Set(); if (est) est.textContent = 'Cargando…'; }
  const [v, g] = await Promise.all([
    supabaseClient.rpc('monitor_en_vivo', { p_comuna: S.comunaVivo || null, p_horas: S.horas }),
    refresco ? Promise.resolve({ data: S.gestion }) : supabaseClient.rpc('app_gestion_patrulleros', { p_comuna: S.comunaVivo || null })]);
  if (v.error) {
    if (refresco) return;
    const msg = v.error.message || '';
    if (est) est.textContent = '⚠️ Error';
    document.getElementById('mon-cuerpo').innerHTML = '<div class="tb-vacio">' + escapeHtml_(/monitor_en_vivo|schema cache|does not exist/i.test(msg)
      ? 'Falta ejecutar el SQL 212 en la base de datos.' : 'No se pudieron leer los datos: ' + msg) + '</div>';
    return;
  }
  S.envivo = v.data || { patrulleros: [], reportes: [] };
  if (!g.error) S.gestion = g.data || S.gestion;
  // 03-12-2026 (regla del usuario): el GRD ve SOLO los patrulleros de su(s) comuna(s). La base ya lo limita para un GRD real; esto
  // cubre también «Ver como… › GRD» (la sesión sigue siendo la del Administrador y la base le devolvería todas las comunas).
  if (!monEsAdminReal_()) {
    const ids = new Set(monComunas_().map(c => String(c.id))), nombres = new Set(monComunas_().map(c => String(c.comuna)));
    S.envivo.patrulleros = (S.envivo.patrulleros || []).filter(p => ids.has(String(p.comuna_id)));
    S.envivo.reportes = (S.envivo.reportes || []).filter(r => nombres.has(String(r.comuna)));
    if (S.gestion) {
      S.gestion.solicitudes = (S.gestion.solicitudes || []).filter(s => ids.has(String(s.comuna_id)));
      S.gestion.usuarios = (S.gestion.usuarios || []).filter(u => ids.has(String(u.comuna_id)));
    }
  }
  // Huella: se conserva lo recorrido aunque el servidor entregue menos (sin patrullaje en curso) y se suma lo que llega en tiempo real
  S.huellas = S.huellas || {};
  (S.envivo.patrulleros || []).forEach(p => {
    const prev = S.huellas[p.id] || [], srv = (p.rastro || []).map(c => [Number(c[0]), Number(c[1])]);
    let h = srv.length >= prev.length ? srv : prev;
    if (p.lat != null) { const u = h[h.length - 1]; if (!u || u[0] !== Number(p.lat) || u[1] !== Number(p.lng)) h = h.concat([[Number(p.lat), Number(p.lng)]]); }
    S.huellas[p.id] = h;
  });
  if (S.pendienteRt && !(S.envivo.patrulleros || []).some(p => p.id === S.pendienteRt)) { (S.ignorados = S.ignorados || new Set()).add(S.pendienteRt); }
  S.pendienteRt = null;
  if (S.filtroPat && !(S.envivo.patrulleros || []).some(p => p.id === S.filtroPat)) S.filtroPat = null;
  // 🔔 Reportes que no estaban en la lectura anterior = alertas nuevas (solo con las alertas encendidas)
  const idsRep = (S.envivo.reportes || []).map(r => r.id);
  if (S.repConocidos && S.alertasOn) {
    const nuevos = (S.envivo.reportes || []).filter(r => !S.repConocidos.has(r.id));
    if (nuevos.length) setTimeout(() => monAvisarReportes_(nuevos), 50);
  }
  S.repConocidos = new Set(idsRep);
  monPintarEstadoRt_();
  if (!refresco) S.rutasVivoT = 0;   // lectura completa = rutas y asignaciones al día
  if (refresco && S.mapa && document.getElementById('mon-mapa-vivo')) { monDibujarEnVivo_(); monRenderLadoVivo_(); monCargarRutasVivo_(); }
  else monRender_();
}
function monEstadoPat_(p) {
  const min = p.visto ? (Date.now() - new Date(p.visto).getTime()) / 60000 : Infinity;
  if (p.turno && min <= 5) return { t: 'Patrullando ahora', c: '#16A34A', k: 'ok' };
  if (p.turno) return { t: 'Patrullando · sin señal ' + monHace_(p.visto), c: '#D97706', k: 'demora' };
  if (p.lat != null) return { t: 'Sin patrullaje en curso', c: '#64748B', k: 'off' };
  return { t: 'Solo reportes', c: '#94A3B8', k: 'rep' };
}
/** Color fijo de cada patrullero en el monitor en vivo (según su id): su 🚓, su onda y su huella. */
function monColorId_(id) {
  let h = 0; String(id || '').split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; });
  return MON_COLORES[h % MON_COLORES.length];
}
function monRenderEnVivo_(cu) {
  const S = state.mon;
  if (!monComunas_().length) { cu.innerHTML = '<div class="tb-vacio">No tienes comunas asignadas. El Administrador las asigna en 👥 Usuarios.</div>'; return; }
  if (!S.envivo) { cu.innerHTML = '<div class="tb-vacio">Cargando…</div>'; return; }
  if (S.mapa) { try { S.mapa.remove(); } catch (e) {} S.mapa = null; }
  cu.innerHTML = '<div id="mon-kpis" class="mon-kpis"></div><div class="mon-grid"><div class="mon-mapa-wrap"><div id="mon-mapa-vivo" class="mon-mapa-abs"></div></div>' +
    '<aside class="mon-lado" id="mon-lado-vivo"></aside></div>';
  S.capaComunaVivo = L.layerGroup(); S.capaHuella = L.featureGroup(); S.capaRep = L.featureGroup(); S.capaRutasVivo = L.featureGroup();
  const map = S.mapa = monCrearMapa_('mon-mapa-vivo', 'vivo', 'blanco',
    { '🏘️ Límite de la comuna': S.capaComunaVivo, '🛣️ Rutas del periodo': S.capaRutasVivo, '👣 Huella del recorrido': S.capaHuella, '📝 Reportes': S.capaRep });
  map.createPane('monRutas'); map.getPane('monRutas').style.zIndex = 390;   // bajo la huella, los 🚓 y los reportes
  map.createPane('monReportes'); map.getPane('monReportes').style.zIndex = 660;   // 📍 reportes sobre los 🚓 y sus globos (tooltips 650), bajo las ventanas (700)
  S.capaComunaVivo.addTo(map); S.capaHuella.addTo(map); if (S.alertasOn) S.capaRep.addTo(map);   // 🔕 alertas apagadas = sin reportes
  monRutasVivoOn_(monRutasVivoGuardado_(), true);
  map.on('overlayadd overlayremove', ev => { if (ev.layer === S.capaRutasVivo) monRutasVivoOn_(ev.type === 'overlayadd', true, true); });
  S.capaVivo = L.featureGroup().addTo(map);
  S.marcasVivo = {};
  map.on('popupopen', ev => {
    const el = ev.popup.getElement && ev.popup.getElement(); if (!el) return;
    el.querySelectorAll('[data-mon-filtro]').forEach(b => b.onclick = () => { monFiltrarPat_(b.dataset.monFiltro); map.closePopup(); });
    monEnlazarFotos_(el, ev.popup);
  });
  setTimeout(() => map.invalidateSize(), 60);
  monDibujarRutasVivo_();   // las ya leídas; monCargarRutasVivo_ las renueva
  monDibujarEnVivo_();
  monRenderLadoVivo_();
  monMeteoRender_(); monMeteoCargar_();
  monCargarRutasVivo_();
  const ids = S.comunaVivo ? [S.comunaVivo]
    : monEsAdminReal_() ? (S.envivo.patrulleros || []).map(p => p.comuna_id) : monComunas_().map(c => c.id);
  monDibujarComunas_(map, ids, S.capaComunaVivo).then(b => {
    const clave = S.comunaVivo || '*';
    if (!b || !b.isValid() || S.ajustadoLimVivo === clave || state.mon.mapa !== map) return;
    S.ajustadoLimVivo = clave;
    if (S.comunaVivo || !S.ajustadoConPuntos) map.fitBounds(b, { padding: [20, 20] });
  });
}
/** Ver solo los reportes (y resaltar la huella) de un patrullero; null = todos. */
function monFiltrarPat_(id) {
  const S = state.mon;
  S.filtroPat = id && S.filtroPat !== id ? id : null;
  monDibujarRutasVivo_(); monDibujarEnVivo_(); monRenderLadoVivo_();
  const m = S.filtroPat && (S.marcasVivo || {})['p:' + S.filtroPat];
  if (m && S.mapa) S.mapa.panTo(m.getLatLng());
}
function monDibujarEnVivo_() {
  const S = state.mon, map = S.mapa, E = S.envivo || {}; if (!map || !S.capaVivo) return;
  const pop = map._popup, popAbierto = pop && pop.isOpen && pop.isOpen();
  S.capaVivo.clearLayers(); S.capaHuella.clearLayers(); if (!popAbierto) S.capaRep.clearLayers();
  Object.keys(S.marcasVivo || {}).forEach(k => { if (k[0] === 'p' || !popAbierto) delete S.marcasVivo[k]; });
  S.marcasVivo = S.marcasVivo || {}; S.lineasHuella = {};
  const reps = E.reportes || [], filtro = S.filtroPat;
  (E.patrulleros || []).forEach(p => {
    const col = monColorId_(p.id), sel = filtro === p.id, tenue = filtro && !sel;
    const h = (S.huellas || {})[p.id] || [];
    if (h.length > 1) {
      S.lineasHuella[p.id] = [
        L.polyline(h, { color: '#FFFFFF', weight: sel ? 10 : 7, opacity: tenue ? .2 : .9, interactive: false }).addTo(S.capaHuella),
        L.polyline(h, { color: col, weight: sel ? 6 : 4, opacity: tenue ? .25 : 1, interactive: false }).addTo(S.capaHuella)];
      L.circleMarker(h[0], { radius: 4, color: col, weight: 2, fillColor: '#FFFFFF', fillOpacity: 1, opacity: tenue ? .3 : 1, interactive: false })
        .bindTooltip('Inicio de la huella').addTo(S.capaHuella);
    }
    if (p.lat == null) return;
    const e = monEstadoPat_(p), propios = reps.filter(r => r.usuario_id === p.id);
    const m = L.marker([p.lat, p.lng], { zIndexOffset: sel ? 2000 : 1000, opacity: tenue ? .45 : 1,
        icon: L.divIcon({ className: 'mon-vivo-ico mon-sonar-ico', iconSize: [34, 34], iconAnchor: [17, 17],
          html: '<i class="mon-sonar' + (e.k === 'ok' ? '' : ' lento') + '" style="--c:' + col + '"></i><i class="mon-sonar b' + (e.k === 'ok' ? '' : ' lento') + '" style="--c:' + col + '"></i>' +
            '<span style="--c:' + col + '">🚓</span>' }) })
      .bindTooltip('<span class="mon-globo-b" style="--c:' + col + '"><b>' + escapeHtml_(p.nombre || p.telefono || 'Patrullero') + '</b>' +
          (p.institucion ? '<small>' + escapeHtml_(p.institucion) + '</small>' : '') + '</span>',
        { permanent: !!S.globosOn, direction: 'top', offset: [0, -18], className: 'mon-globo', opacity: tenue ? .55 : 1 })
      .bindPopup('<b>🚓 ' + escapeHtml_(p.nombre || 'Patrullero') + '</b><br><small>' + escapeHtml_([p.institucion, p.comuna].filter(Boolean).join(' · ')) + '</small><br>' +
        '<span style="color:' + e.c + ';font-weight:700;">' + e.t + '</span><br><small>Última señal ' + monHace_(p.visto) +
        (p.turno ? ' · ' + escapeHtml_(p.turno.ruta_nombre || 'patrullaje libre') + (p.turno.km ? ' · ' + Number(p.turno.km).toFixed(1) + ' km' : '') : '') + '</small>' +
        (monRutaVivoDe_(p.id) ? '<br><small style="color:' + col + ';font-weight:700;">🛣️ Ruta asignada: ' + monRutaVivoDe_(p.id).num + ' · ' + escapeHtml_(monRutaVivoDe_(p.id).nombre || '') + '</small>' : '') +
        '<br><small>📞 ' + escapeHtml_(p.telefono || '') + '</small>' +
        '<div class="mon-pop-reps"><b>📝 Sus reportes (' + propios.length + ')</b>' +
        (propios.length ? propios.slice(0, 5).map(r => '<div>' + escapeHtml_((r.icono || '⚠️') + ' ' + (r.tipo || 'Reporte')) + ' · <small>' + monHace_(r.creado_en) + '</small></div>').join('')
          : '<div><small>Sin reportes en las últimas ' + S.horas + ' h.</small></div>') + '</div>' +
        '<button class="turnos-btn" data-mon-filtro="' + escapeHtml_(p.id) + '">' + (sel ? '✕ Ver todos los reportes' : '🔎 Ver solo lo de ' + escapeHtml_((p.nombre || 'él').split(' ')[0])) + '</button>')
      .addTo(S.capaVivo);
    S.marcasVivo['p:' + p.id] = m;
  });
  if (!popAbierto) reps.forEach(r => {
    if (r.lat == null || r.lng == null || (filtro && r.usuario_id !== filtro)) return;
    const urg = r.urgencia === 'urgente', reciente = r.creado_en && (Date.now() - new Date(r.creado_en).getTime()) < 30 * 60000;
    // 📍 Pincho con globo (04-12-2026): el globo con el ícono del levantamiento va ALTO, sobre un tallo, y la punta marca el lugar exacto
    //    del reporte; así no tapa al 🚓 ni al recurso que está en el mismo punto. El tallo va inclinado hacia arriba a la derecha y los
    //    reportes van en su propio pane (sobre los 🚓 y sus globos de nombre).
    const cRep = escapeHtml_(r.color || '#DC2626');
    const m = L.marker([r.lat, r.lng], { pane: 'monReportes', zIndexOffset: urg ? 900 : 500,
        icon: L.divIcon({ className: 'mon-pin', iconSize: [100, 100], iconAnchor: [10, 96], popupAnchor: [63, -94],
        html: '<svg class="mon-pin-tallo" width="100" height="100" viewBox="0 0 100 100" aria-hidden="true">' +
            '<line x1="10" y1="96" x2="56" y2="42" stroke="#fff" stroke-width="6" stroke-linecap="round"/>' +
            '<line x1="10" y1="96" x2="56" y2="42" stroke="' + cRep + '" stroke-width="3" stroke-linecap="round"/>' +
            '<circle cx="10" cy="96" r="5" fill="' + cRep + '" stroke="#fff" stroke-width="2"/></svg>' +
          '<span class="mon-pin-g' + (urg ? ' urg' : '') + (reciente ? ' nuevo' : '') + '" style="--c:' + cRep + ';--p:' + monColorId_(r.usuario_id) + '">' +
          '<b>' + escapeHtml_(r.icono || '⚠️') + '</b>' + (urg ? '<i class="mon-pin-urg">!</i>' : '') + (r.foto ? '<i class="mon-pin-foto">📷</i>' : '') + '</span>' }) })
      .bindPopup(() => monPopupRep_(r), { maxWidth: 280, minWidth: r.foto ? 240 : 50 })
      .addTo(S.capaRep);
    S.marcasVivo['r:' + r.id] = m;
  });
  // Con «todas mis comunas»: encuadre en los patrulleros y reportes SOLO la primera vez; los refrescos no mueven el mapa
  const clave = S.comunaVivo || '*';
  if (S.ajustadoVivo !== clave) {
    S.ajustadoVivo = clave; S.ajustadoConPuntos = false;
    if (!S.comunaVivo) {
      const b = L.featureGroup([S.capaVivo, S.capaRep]).getBounds();
      if (b.isValid()) { monFijarVista_(map, b); S.ajustadoConPuntos = true; }
    }
  }
  if (!map._loaded) monFijarVista_(map, null, S.comunaVivo);
}
// ── 🛣️ Rutas del periodo crítico en el mapa en vivo (04-12-2026): las mismas del asignador (monitor_rutas_municipio, una lectura por
//    comuna, se renueva cada 2 min); la asignada a un patrullero va con SU color y late como su 🚓; tocar el patrullero la resalta. ─────
const MON_RUTAS_VIVO_MS = 120000;
function monRutasVivoGuardado_() { try { return localStorage.getItem('mon_rutas_vivo') !== '0'; } catch (e) { return true; } }
/** Muestra u oculta la capa de rutas (botón 🛣️ o el control de capas); se recuerda en el navegador. */
function monRutasVivoOn_(on, sinAviso, desdeControl) {
  const S = state.mon, map = S.mapa; if (!map || !S.capaRutasVivo) return;
  if (!desdeControl) { if (on) S.capaRutasVivo.addTo(map); else map.removeLayer(S.capaRutasVivo); }
  try { localStorage.setItem('mon_rutas_vivo', on ? '1' : '0'); } catch (e) {}
  document.querySelectorAll('.mon-nav-rutas').forEach(a => a.classList.toggle('off', !on));
  if (!sinAviso && typeof mostrarToast_ === 'function') mostrarToast_(on ? '🛣️ Rutas del periodo visibles' : '🛣️ Rutas ocultas');
}
async function monCargarRutasVivo_() {
  const S = state.mon; if (!S.mapa || S.mapa._monVista !== 'vivo') return;
  // Una comuna elegida, o «todas»: las comunas con patrulleros (Administrador) o las del usuario (máx. 10 lecturas)
  const base = S.comunaVivo ? [S.comunaVivo]
    : monEsAdminReal_() ? ((S.envivo && S.envivo.patrulleros) || []).map(p => p.comuna_id) : monComunas_().map(c => c.id);
  const ids = [...new Set(base.filter(Boolean).map(String))].slice(0, 10), clave = ids.join(',');
  if (S.rutasVivoClave === clave && Date.now() - (S.rutasVivoT || 0) < MON_RUTAS_VIVO_MS) return;
  S.rutasVivoClave = clave; S.rutasVivoT = Date.now();
  const res = await Promise.all(ids.map(id => supabaseClient.rpc('monitor_rutas_municipio', { p_comuna: id, p_escenario: null })
    .then(r => (r.error ? null : r.data), () => null)));
  if (S.rutasVivoClave !== clave) return;
  S.rutasVivo = res.filter(Boolean);
  monDibujarRutasVivo_(); monDibujarEnVivo_(); monRenderLadoVivo_();
}
/** Ruta asignada a un patrullero en el mapa en vivo (o null). */
function monRutaVivoDe_(idUsuario) { return ((state.mon.rutaDeUsuarioVivo || {})[idUsuario]) || null; }
function monDibujarRutasVivo_() {
  const S = state.mon, map = S.mapa; if (!map || !S.capaRutasVivo || map._monVista !== 'vivo') return;
  S.capaRutasVivo.clearLayers(); S.rutaDeUsuarioVivo = {};
  const delay = monLatidoDelay_(), filtro = S.filtroPat;
  (S.rutasVivo || []).forEach(datos => {
    const nombreDe = id => { const u = (datos.usuarios || []).find(x => x.id === id); return u ? (u.nombre || u.telefono || 'Patrullero') : 'Patrullero'; };
    monRutasDe_(datos).forEach(r => {
      if (!r.geometry) return;
      const asig = r.asignados || [];
      asig.forEach(id => { S.rutaDeUsuarioVivo[id] = r; });
      if (S.rutasOcultas.has(String(r.id))) return;   // apagada una por una en el panel (🛣️ Rutas del periodo)
      const mia = !!(filtro && asig.includes(filtro)), tenue = !!(filtro && !mia);
      const color = asig.length ? monColorId_(asig[0]) : (r.color || '#64748B');
      if (asig.length && !tenue) L.geoJSON(r.geometry, { pane: 'monRutas', interactive: false,
          style: { color: '#FFFFFF', weight: mia ? 16 : 12, opacity: .9, className: 'mon-latido-halo' } }).addTo(S.capaRutasVivo)
        .eachLayer(l => { if (l._path) l._path.style.animationDelay = delay; });
      const capa = L.geoJSON(r.geometry, { pane: 'monRutas', style: { color, weight: mia ? 9 : asig.length ? 6 : 4,
        opacity: tenue ? .22 : asig.length ? 1 : .6, dashArray: asig.length ? null : '6 6', className: asig.length && !tenue ? 'mon-latido' : '' } });
      capa.bindTooltip('<b>' + r.num + '</b> · ' + escapeHtml_(r.nombre || 'Ruta') + '<br><small>' + escapeHtml_(r.institucion || 'Sin institución') +
        (datos.periodo && datos.periodo.comuna ? ' · ' + escapeHtml_(datos.periodo.comuna) : '') + '</small>' +
        (asig.length ? '<br>🚓 ' + asig.map(nombreDe).map(escapeHtml_).join(', ') + '<br><small>Toca para ver solo su patrullero</small>' : '<br><small>Sin patrullero asignado</small>'),
        { sticky: true, className: 'mon-tt' });
      if (asig.length) capa.on('click', () => monFiltrarPat_(asig[0]));
      capa.addTo(S.capaRutasVivo);
      capa.eachLayer(l => { if (l._path && asig.length && !tenue) l._path.style.animationDelay = delay; });
      if (!asig.length || tenue) return;
      // N° de la ruta (R#) con el color del patrullero, en el medio del tramo más largo
      const tramos = []; capa.eachLayer(l => { const ll = l.getLatLngs ? l.getLatLngs() : []; (Array.isArray(ll[0]) ? ll : [ll]).forEach(t => tramos.push(t)); });
      const largo = tramos.reduce((a, t) => (t.length > a.length ? t : a), []);
      if (largo.length) L.marker(largo[Math.floor(largo.length / 2)], { zIndexOffset: 400,
          icon: L.divIcon({ className: 'mon-num', iconSize: null, html: '<span style="--c:' + escapeHtml_(color) + '">' + r.num + '</span>' }) })
        .on('click', () => monFiltrarPat_(asig[0])).addTo(S.capaRutasVivo);
    });
  });
}
function monRenderLadoVivo_() {
  const S = state.mon, E = S.envivo || {}, el = document.getElementById('mon-lado-vivo'), k = document.getElementById('mon-kpis'); if (!el) return;
  const pats = E.patrulleros || [], todos = E.reportes || [], filtro = S.filtroPat, scrollAntes = el.scrollTop;
  const reps = filtro ? todos.filter(r => r.usuario_id === filtro) : todos;
  const ahora = pats.filter(p => monEstadoPat_(p).k === 'ok').length, enTurno = pats.filter(p => p.turno).length;
  const urg = todos.filter(r => r.urgencia === 'urgente').length;
  if (k) k.innerHTML = [['🚓', ahora, 'Patrullando ahora', '#16A34A'], ['🛣️', enTurno, 'Con patrullaje iniciado', '#2563EB'],
    ['📝', todos.length, 'Reportes (' + S.horas + ' h)', '#7C3AED'], ['🚨', urg, 'Urgentes', urg ? '#DC2626' : '#94A3B8']]
    .map(([i, n, t, c]) => '<div class="mon-kpi" style="--c:' + c + '"><b>' + i + ' ' + n + '</b><span>' + t + '</span></div>').join('');
  const nomFiltro = filtro ? ((pats.find(p => p.id === filtro) || {}).nombre || 'Patrullero') : '';
  el.innerHTML = '<div class="mon-lista-t">Patrulleros en terreno (' + pats.length + ') <small style="font-weight:400;">· toca uno para ver sus reportes</small></div>' +
    (pats.length ? pats.map(p => { const e = monEstadoPat_(p), n = todos.filter(r => r.usuario_id === p.id).length;
      return '<button class="mon-u' + (filtro === p.id ? ' sel' : '') + '" data-mon-pat="' + escapeHtml_(p.id) + '" style="--c:' + e.c + '">' +
        '<span class="mon-u-p mon-sonar-dot' + (e.k === 'ok' ? '' : ' lento') + '" style="background:' + monColorId_(p.id) + ';--c:' + monColorId_(p.id) + '"></span>' +
        '<span class="mon-u-t"><b>' + escapeHtml_(p.nombre || p.telefono || 'Patrullero') + '</b>' +
        '<small>' + escapeHtml_([p.institucion, S.comunaVivo ? '' : p.comuna].filter(Boolean).join(' · ')) + '</small><small>' + e.t + ' · ' + monHace_(p.visto) + '</small>' +
        (monRutaVivoDe_(p.id) ? '<small class="mon-u-ruta" style="--c:' + monColorId_(p.id) + '">📌 Asignada: <b>' + monRutaVivoDe_(p.id).num + '</b> · ' + escapeHtml_(monRutaVivoDe_(p.id).nombre || '') + '</small>' : '') +
        '<small>' + (p.turno ? '🛣️ ' + escapeHtml_(p.turno.ruta_nombre || 'Patrullaje libre') + ' · ' : '') + '📝 ' + n + ' reporte(s)</small></span></button>'; }).join('')
      : '<div class="mon-vacio">Ningún patrullero ha enviado señal o reportes en las últimas ' + S.horas + ' h.</div>') +
    monHtmlListaRutas_() +
    '<div class="mon-lista-t" style="margin-top:12px;">' + (filtro ? '📝 Reportes de ' + escapeHtml_(nomFiltro) + ' (' + reps.length + ') <button class="turnos-btn" id="mon-ver-todos">✕ Ver todos</button>' : 'Últimos reportes') +
      (reps.some(r => r.foto) ? ' <button class="turnos-btn mon-btn-fotos" id="mon-ver-fotos" title="Ver las fotos enviadas desde la App de Patrullaje">📷 Fotos (' + reps.filter(r => r.foto).length + ')</button>' : '') + '</div>' +
    (reps.length ? reps.slice(0, 60).map(r => { const fu = r.foto ? monFotoUrl_(r.id) : null;
      return '<button class="mon-rep' + (r.urgencia === 'urgente' ? ' urg' : '') + '" data-mon-ir="r:' + escapeHtml_(r.id) + '" style="--c:' + escapeHtml_(r.color || '#DC2626') + '">' +
        '<span class="mon-rep-i">' + escapeHtml_(r.icono || '⚠️') + '</span><span class="mon-u-t"><b>' + escapeHtml_(r.tipo || 'Reporte') + (r.urgencia === 'urgente' ? ' · 🚨' : '') + '</b>' +
        '<small>' + escapeHtml_(r.descripcion || '') + '</small><small>' + escapeHtml_(r.nombre || '') + ' · ' + monHace_(r.creado_en) + '</small></span>' +
        (r.foto ? (fu ? '<img class="mon-rep-foto" src="' + escapeHtml_(fu) + '" alt="Foto del reporte" loading="lazy" data-mon-foto="' + escapeHtml_(r.id) + '" title="Ver la foto">'
          : '<span class="mon-rep-foto sin" data-mon-foto="' + escapeHtml_(r.id) + '" title="Ver la foto">📷</span>') : '') + '</button>'; }).join('')
      : '<div class="mon-vacio">' + (filtro ? 'Este patrullero no tiene reportes' : 'Sin reportes') + ' en las últimas ' + S.horas + ' h.</div>');
  el.scrollTop = scrollAntes;
  const vt = document.getElementById('mon-ver-todos'); if (vt) vt.onclick = () => monFiltrarPat_(null);
  const vf = document.getElementById('mon-ver-fotos'); if (vf) vf.onclick = () => monVerFotos_(null);
  el.querySelectorAll('[data-mon-foto]').forEach(f => f.addEventListener('click', ev => { ev.stopPropagation(); monVerFotos_(f.dataset.monFoto); }));
  monEnlazarListaRutas_(el);
  monCargarFotos_(reps.slice(0, 60));
  el.querySelectorAll('[data-mon-pat]').forEach(b => b.onclick = () => {
    const id = b.dataset.monPat, m = (S.marcasVivo || {})['p:' + id];
    monFiltrarPat_(id);
    const ruta = S.filtroPat && monRutaVivoDe_(id);
    if (S.filtroPat && m && S.mapa) S.mapa.setView(m.getLatLng(), Math.max(S.mapa.getZoom(), 14));
    else if (ruta && ruta.geometry && S.mapa) { const b = L.geoJSON(ruta.geometry).getBounds(); if (b.isValid()) S.mapa.fitBounds(b, { padding: [40, 40], maxZoom: 15 }); mostrarToast_('Sin ubicación en el período: se muestra su ruta asignada y sus reportes.'); }
    else if (S.filtroPat && !m) mostrarToast_('Sin ubicación en el período: se muestran solo sus reportes.');
  });
  el.querySelectorAll('[data-mon-ir]').forEach(b => b.onclick = () => {
    const m = (S.marcasVivo || {})[b.dataset.monIr];
    if (m && S.mapa) { S.mapa.setView(m.getLatLng(), Math.max(S.mapa.getZoom(), 15)); m.openPopup(); }
    else mostrarToast_('Sin ubicación para mostrar en el mapa.');
  });
}
// ── 🛣️ Rutas del periodo una por una (04-12-2026): en el panel lateral cada ruta tiene su casilla (se recuerda en el navegador,
//    localStorage mon_rutas_ocultas = ids ocultos), 🔍 la encuadra y ◎ deja solo esa. El botón 🛣️ del mapa sigue apagando todas. ──────────
function monListaRutasVivo_() {
  const out = [];
  (state.mon.rutasVivo || []).forEach(datos => monRutasDe_(datos).forEach(r => { if (r.geometry) out.push({ r, datos }); }));
  return out;
}
function monGuardarRutasOcultas_() {
  try { localStorage.setItem('mon_rutas_ocultas', JSON.stringify([...state.mon.rutasOcultas])); } catch (e) {}
}
function monHtmlListaRutas_() {
  const S = state.mon, lista = monListaRutasVivo_(); if (!lista.length) return '';
  const vis = lista.filter(x => !S.rutasOcultas.has(String(x.r.id))).length, capaOn = !!(S.mapa && S.capaRutasVivo && S.mapa.hasLayer(S.capaRutasVivo));
  return '<details class="mon-rutas-l" id="mon-rutas-l"' + (S.rutasListaAbierta ? ' open' : '') + '><summary class="mon-lista-t">🛣️ Rutas del periodo · ' +
      vis + ' de ' + lista.length + ' visibles</summary>' +
    (capaOn ? '' : '<div class="mon-vacio">La capa 🛣️ está apagada: al marcar una ruta se vuelve a encender.</div>') +
    '<div class="mon-rutas-acc"><button type="button" class="turnos-btn" data-mon-rutas="todas">Mostrar todas</button>' +
      '<button type="button" class="turnos-btn" data-mon-rutas="asig">Solo asignadas</button><button type="button" class="turnos-btn" data-mon-rutas="ninguna">Ocultar todas</button></div>' +
    lista.map(({ r, datos }) => {
      const id = String(r.id), asig = r.asignados || [], oculta = S.rutasOcultas.has(id);
      const color = asig.length ? monColorId_(asig[0]) : (r.color || '#64748B');
      const pats = asig.map(u => { const x = (datos.usuarios || []).find(y => y.id === u); return x ? (x.nombre || x.telefono || 'Patrullero') : 'Patrullero'; });
      return '<label class="mon-ruta-f' + (oculta ? ' off' : '') + '" style="--c:' + escapeHtml_(color) + '">' +
        '<input type="checkbox" data-mon-ruta="' + escapeHtml_(id) + '"' + (oculta ? '' : ' checked') + '>' +
        '<span class="mon-ruta-n' + (asig.length ? '' : ' libre') + '">' + r.num + '</span>' +
        '<span class="mon-u-t"><b>' + escapeHtml_(r.nombre || r.descripcion || 'Ruta') + '</b><small>' + escapeHtml_([r.institucion,
          S.comunaVivo ? '' : datos.periodo && datos.periodo.comuna].filter(Boolean).join(' · ')) + '</small>' +
          '<small>' + (asig.length ? '🚓 ' + escapeHtml_(pats.join(', ')) : 'Sin patrullero asignado') + '</small></span>' +
        '<button type="button" data-mon-ruta-ver="' + escapeHtml_(id) + '" title="Ver esta ruta en el mapa">🔍</button>' +
        '<button type="button" data-mon-ruta-solo="' + escapeHtml_(id) + '" title="Mostrar solo esta ruta">◎</button></label>';
    }).join('') + '</details>';
}
function monEnlazarListaRutas_(el) {
  const S = state.mon, d = el.querySelector('#mon-rutas-l'); if (!d) return;
  const ids = monListaRutasVivo_().map(x => String(x.r.id));
  const aplicar = () => {
    monGuardarRutasOcultas_();
    if (S.mapa && S.capaRutasVivo && !S.mapa.hasLayer(S.capaRutasVivo) && ids.some(i => !S.rutasOcultas.has(i))) monRutasVivoOn_(true, true);
    monDibujarRutasVivo_(); monRenderLadoVivo_();
  };
  d.addEventListener('toggle', () => { S.rutasListaAbierta = d.open; });
  d.querySelectorAll('[data-mon-ruta]').forEach(c => c.onchange = () => {
    if (c.checked) S.rutasOcultas.delete(c.dataset.monRuta); else S.rutasOcultas.add(c.dataset.monRuta);
    aplicar();
  });
  d.querySelectorAll('[data-mon-rutas]').forEach(b => b.onclick = ev => {
    ev.preventDefault();
    const k = b.dataset.monRutas;
    ids.forEach(i => S.rutasOcultas.delete(i));
    if (k === 'ninguna') ids.forEach(i => S.rutasOcultas.add(i));
    else if (k === 'asig') monListaRutasVivo_().forEach(x => { if (!(x.r.asignados || []).length) S.rutasOcultas.add(String(x.r.id)); });
    aplicar();
  });
  d.querySelectorAll('[data-mon-ruta-solo]').forEach(b => b.onclick = ev => {
    ev.preventDefault();
    ids.forEach(i => S.rutasOcultas.add(i)); S.rutasOcultas.delete(b.dataset.monRutaSolo);
    aplicar(); monEncuadrarRutaVivo_(b.dataset.monRutaSolo);
  });
  d.querySelectorAll('[data-mon-ruta-ver]').forEach(b => b.onclick = ev => {
    ev.preventDefault();
    if (S.rutasOcultas.has(b.dataset.monRutaVer)) { S.rutasOcultas.delete(b.dataset.monRutaVer); aplicar(); }
    monEncuadrarRutaVivo_(b.dataset.monRutaVer);
  });
}
function monEncuadrarRutaVivo_(id) {
  const S = state.mon, x = monListaRutasVivo_().find(y => String(y.r.id) === String(id));
  if (!x || !S.mapa) return;
  const b = L.geoJSON(x.r.geometry).getBounds();
  if (b.isValid()) S.mapa.fitBounds(b, { padding: [40, 40], maxZoom: 15 });
}

// ── 📷 Fotos de los reportes de la App de Patrullaje (04-12-2026): monitor_en_vivo solo dice si el reporte trae foto; la ruta se lee de
//    app_reportes (lectura authenticated, SQL 122) y se firma en el bucket PRIVADO app-fotos (1 h; se renueva a los 50 min). En la lista
//    lateral (miniatura), en la ventana del reporte y en la galería (◀ ▶, Esc, ← →, «📍 Ver en el mapa»). ──────────────────────────────
const MON_FOTO_TTL = 50 * 60000;
function monFotoUrl_(id) {
  const f = state.mon.fotos[id];
  return f && f.url && Date.now() - f.t < MON_FOTO_TTL ? f.url : null;
}
/** Firma las fotos que faltan de esos reportes (máx. 100 por vez). Si llegó alguna, vuelve a dibujar la lista lateral. */
async function monCargarFotos_(reps) {
  const S = state.mon; S.fotosPidiendo = S.fotosPidiendo || new Set();
  const ids = (reps || []).filter(r => r && r.foto && !monFotoUrl_(r.id) && !S.fotosPidiendo.has(r.id) &&
      !(S.fotos[r.id] && S.fotos[r.id].error && Date.now() - S.fotos[r.id].t < MON_FOTO_TTL)).map(r => r.id).slice(0, 100);
  if (!ids.length) return false;
  ids.forEach(i => S.fotosPidiendo.add(i));
  let alguna = false;
  try {
    const { data, error } = await supabaseClient.from('app_reportes').select('id,foto_path,foto_url').in('id', ids);
    if (error) throw error;
    const paths = (data || []).filter(x => x.foto_path).map(x => x.foto_path), firm = {};
    if (paths.length) {
      const s = await supabaseClient.storage.from('app-fotos').createSignedUrls(paths, 3600);
      ((s && s.data) || []).forEach(x => { if (x.signedUrl) firm[x.path] = x.signedUrl; });
    }
    const t = Date.now();
    ids.forEach(id => {
      const x = (data || []).find(y => String(y.id) === String(id));
      const url = x ? ((x.foto_path && firm[x.foto_path]) || x.foto_url || null) : null;
      S.fotos[id] = url ? { url, t } : { error: true, t };
      if (url) alguna = true;
    });
  } catch (e) {
    const t = Date.now(); ids.forEach(id => { S.fotos[id] = { error: true, t }; });
  } finally { ids.forEach(i => S.fotosPidiendo.delete(i)); }
  if (alguna && document.getElementById('mon-lado-vivo')) monRenderLadoVivo_();
  return alguna;
}
function monPopupRep_(r) {
  const S = state.mon, urg = r.urgencia === 'urgente', fu = r.foto ? monFotoUrl_(r.id) : null;
  return '<div class="mon-pop-rep"><b>' + escapeHtml_((r.icono || '⚠️') + ' ' + (r.tipo || 'Reporte')) + '</b>' + (urg ? ' <span style="color:#DC2626;font-weight:800;">URGENTE</span>' : '') +
    (r.descripcion ? '<br>' + escapeHtml_(r.descripcion) : '') +
    (r.foto ? (fu ? '<img class="mon-pop-foto" src="' + escapeHtml_(fu) + '" alt="Foto del reporte" data-mon-foto="' + escapeHtml_(r.id) + '" title="Ampliar la foto">'
      : '<div class="mon-pop-foto carg" data-mon-foto-c="' + escapeHtml_(r.id) + '">' + (S.fotos[r.id] && S.fotos[r.id].error ? '📷 No se pudo cargar la foto' : '📷 Cargando foto…') + '</div>') : '') +
    '<small>👤 ' + escapeHtml_(r.nombre || '') + (r.institucion ? ' · ' + escapeHtml_(r.institucion) : '') + '</small>' +
    '<br><small>🕒 ' + new Date(r.creado_en).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) + ' (' + monHace_(r.creado_en) + ') · ' + escapeHtml_(r.estado || '') + '</small></div>';
}
/** Ventana de un reporte recién abierta: tocar la foto la amplía; si aún no está firmada, se pide y se pone en su lugar. */
function monEnlazarFotos_(el, popup) {
  const enlazar = () => el.querySelectorAll('img[data-mon-foto]').forEach(img => { img.onclick = () => monVerFotos_(img.dataset.monFoto); });
  enlazar();
  const c = el.querySelector('[data-mon-foto-c]'); if (!c) return;
  const id = c.dataset.monFotoC, r = ((state.mon.envivo && state.mon.envivo.reportes) || []).find(x => String(x.id) === id);
  if (!r) return;
  monCargarFotos_([r]).then(() => {
    if (!popup.isOpen() || !c.isConnected) return;
    const u = monFotoUrl_(id);
    if (!u) { c.textContent = '📷 No se pudo cargar la foto'; return; }
    const img = document.createElement('img');
    img.className = 'mon-pop-foto'; img.src = u; img.alt = 'Foto del reporte'; img.title = 'Ampliar la foto'; img.dataset.monFoto = id;
    c.replaceWith(img); enlazar();
  });
}
/** Galería de las fotos de los reportes (los del patrullero filtrado, o todos). id = la que se abre primero (null = la más reciente). */
async function monVerFotos_(id) {
  const S = state.mon, todos = ((S.envivo && S.envivo.reportes) || []).filter(r => r.foto);
  let lista = S.filtroPat ? todos.filter(r => r.usuario_id === S.filtroPat) : todos;
  if (id && !lista.some(r => String(r.id) === String(id))) lista = todos;
  if (!lista.length) { mostrarToast_('No hay reportes con foto en el período.'); return; }
  let i = id ? Math.max(0, lista.findIndex(r => String(r.id) === String(id))) : 0;
  document.querySelectorAll('.mon-fotos-modal').forEach(x => x.remove());
  const m = document.createElement('div'); m.className = 'mon-fotos-modal';
  m.innerHTML = '<div class="mon-fotos-caja" role="dialog" aria-label="Fotos de los reportes">' +
    '<div class="mon-fotos-top"><b>📷 Fotos de los reportes · <span data-f="n"></span></b><button type="button" data-f="x" title="Cerrar (Esc)">✕</button></div>' +
    '<div class="mon-fotos-main"><button type="button" class="mon-fotos-nav" data-f="prev" title="Anterior (←)">‹</button>' +
      '<div class="mon-fotos-img" data-f="img"></div><button type="button" class="mon-fotos-nav" data-f="next" title="Siguiente (→)">›</button></div>' +
    '<div class="mon-fotos-info" data-f="info"></div><div class="mon-fotos-tira" data-f="tira"></div></div>';
  document.body.appendChild(m);
  const q = k => m.querySelector('[data-f="' + k + '"]');
  const pintar = () => {
    const r = lista[i], u = monFotoUrl_(r.id), err = S.fotos[r.id] && S.fotos[r.id].error;
    q('n').textContent = (i + 1) + ' de ' + lista.length;
    q('img').innerHTML = u ? '<img src="' + escapeHtml_(u) + '" alt="Foto del reporte">' : '<span class="mon-fotos-msg">' + (err ? '📷 No se pudo cargar la foto' : '📷 Cargando…') + '</span>';
    q('info').innerHTML = '<div><b>' + escapeHtml_((r.icono || '⚠️') + ' ' + (r.tipo || 'Reporte')) + '</b>' + (r.urgencia === 'urgente' ? ' <span class="mon-fotos-urg">URGENTE</span>' : '') +
        (r.descripcion ? '<br>' + escapeHtml_(r.descripcion) : '') +
        '<br><small>👤 ' + escapeHtml_([r.nombre, r.institucion, r.comuna].filter(Boolean).join(' · ')) + ' · 🕒 ' +
        new Date(r.creado_en).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' (' + monHace_(r.creado_en) + ')</small></div>' +
      '<div class="mon-fotos-acc">' + (r.lat != null ? '<button type="button" class="turnos-btn" data-f="mapa">📍 Ver en el mapa</button>' : '') +
        (u ? '<button type="button" class="turnos-btn" data-f="abrir">↗ Abrir en otra pestaña</button>' : '') + '</div>';
    q('tira').innerHTML = lista.map((x, j) => { const tu = monFotoUrl_(x.id);
      return '<button type="button" data-f-i="' + j + '"' + (j === i ? ' class="sel"' : '') + ' title="' + escapeHtml_((x.tipo || 'Reporte') + ' · ' + (x.nombre || '')) + '">' +
        (tu ? '<img src="' + escapeHtml_(tu) + '" alt="" loading="lazy">' : '<span>📷</span>') + '</button>'; }).join('');
    const sel = q('tira').querySelector('.sel'); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
    q('prev').disabled = lista.length < 2; q('next').disabled = lista.length < 2;
  };
  const mover = d => { i = (i + d + lista.length) % lista.length; pintar(); };
  const teclas = ev => {
    if (!m.isConnected) { window.removeEventListener('keydown', teclas, true); return; }
    if (ev.key === 'Escape') { ev.stopImmediatePropagation(); ev.preventDefault(); cerrar(); }
    else if (ev.key === 'ArrowLeft') { ev.stopImmediatePropagation(); ev.preventDefault(); mover(-1); }
    else if (ev.key === 'ArrowRight') { ev.stopImmediatePropagation(); ev.preventDefault(); mover(1); }
  };
  const cerrar = () => { window.removeEventListener('keydown', teclas, true); m.remove(); };
  window.addEventListener('keydown', teclas, true);   // captura: Esc cierra la galería sin salir de la pantalla completa del mapa
  m.addEventListener('click', ev => {
    if (ev.target === m) { cerrar(); return; }
    const t = ev.target.closest('[data-f-i]'); if (t) { i = Number(t.dataset.fI); pintar(); return; }
    const b = ev.target.closest('[data-f]'); if (!b) return;
    const k = b.dataset.f, r = lista[i];
    if (k === 'x') cerrar();
    else if (k === 'prev') mover(-1);
    else if (k === 'next') mover(1);
    else if (k === 'abrir') { const u = monFotoUrl_(r.id); if (u) window.open(u, '_blank', 'noopener'); }
    else if (k === 'mapa') {
      cerrar();
      if (!S.alertasOn) monAlertas_(true);
      const mk = (S.marcasVivo || {})['r:' + r.id];
      if (mk && S.mapa) { S.mapa.setView(mk.getLatLng(), Math.max(S.mapa.getZoom(), 15)); mk.openPopup(); }
      else if (S.mapa) S.mapa.setView([r.lat, r.lng], Math.max(S.mapa.getZoom(), 15));
    }
  });
  pintar();
  await monCargarFotos_(lista.slice(0, 100));
  if (m.isConnected) pintar();   // también muestra «No se pudo cargar»
  if (lista.some(r => S.fotosPidiendo.has(r.id))) setTimeout(() => { if (m.isConnected) pintar(); }, 2500);   // las pedía otra lectura
}


// ── 🗺️ Asignación de rutas (periodo crítico, SQL 213) ──────────────────────────────────────────────────
/** Rutas del periodo numeradas R1, R2… con el mismo orden que Modo Emergencia (institución › descripción › id, js/21
 *  `numerosRutasEmergencia_`). Si el periodo tiene la selección guardada se muestran solo las que «Van» (y las ya asignadas). */
function monRutas_() { return monRutasDe_(state.mon.datos); }
/** Lo mismo para cualquier respuesta de monitor_rutas_municipio (la usa también el mapa en vivo, una por comuna). */
function monRutasDe_(datos) {
  const per = datos && datos.periodo;
  const todas = ((datos && datos.rutas) || []).slice().sort((a, b) =>
    String(a.institucion || '').localeCompare(String(b.institucion || ''), 'es') ||
    String(a.descripcion || '').localeCompare(String(b.descripcion || ''), 'es', { numeric: true }) || String(a.id).localeCompare(String(b.id)));
  todas.forEach((r, i) => { r.num = 'R' + (i + 1); });
  if (per && per.seleccion_guardada && todas.some(r => r.va)) return todas.filter(r => r.va || (r.asignados || []).length);
  return todas;
}
/** Color fijo de cada patrullero (orden de la lista de la comuna). */
function monColorUsuario_(id) {
  const us = (state.mon.datos && state.mon.datos.usuarios) || [], i = us.findIndex(u => u.id === id);
  return MON_COLORES[(i < 0 ? 0 : i) % MON_COLORES.length];
}
function monRutaDe_(idUsuario) { return monRutas_().find(r => (r.asignados || []).includes(idUsuario)) || null; }
/** Retraso negativo común, aplicado AL CREAR cada elemento: fase = Date.now() mod MON_LATIDO_MS → rutas y 🚓 laten al mismo compás
 *  aunque se dibujen en momentos distintos (los 🚓 se redibujan cada 20 s; las rutas solo al asignar). */
function monLatidoDelay_() { return '-' + (Date.now() % MON_LATIDO_MS) + 'ms'; }
function monMismaInst_(u, r) { return (u.institucion_id && u.institucion_id === r.institucion_id) || monInstIgual_(u.institucion, r.institucion); }
/** SQL 231 (14-12-2026, decisión del usuario): el GRD asigna una ruta a un patrullero de CUALQUIER institución de la comuna, salvo CMPC
 *  (ni rutas ni patrulleros CMPC: eso solo el Administrador). Sin el 231 (la respuesta no trae es_admin) sigue la regla antigua: misma institución. */
function monV231_() { return !!(state.mon.datos && 'es_admin' in state.mon.datos); }
function monAsignables_(r) {
  const S = state.mon, us = (S.datos && S.datos.usuarios) || [];
  if (!monV231_()) return { lista: us.filter(u => monMismaInst_(u, r)), motivo: 'No hay patrulleros activos de ' + (r.institucion || 'esta institución') + ' en la comuna.' };
  if (!S.datos.es_admin && r.cmpc) return { lista: [], motivo: 'Las rutas de CMPC las asigna solo el Administrador.' };
  const lista = us.filter(u => S.datos.es_admin || !u.cmpc).slice().sort((a, b) => (monMismaInst_(b, r) ? 1 : 0) - (monMismaInst_(a, r) ? 1 : 0));
  return { lista, motivo: 'No hay patrulleros que puedas asignar en esta comuna' + (S.datos.es_admin ? '.' : ' (a los de CMPC les asigna el Administrador).') };
}
/** ¿El patrullero eligió él mismo esa ruta en la app? (SQL 231) */
function monElegida_(r, idUsuario) { return !!(r && (r.elegidos || []).includes(idUsuario)); }
/** El GRD no puede arrastrar ni asignar a un patrullero CMPC (SQL 231). */
function monPuedeAsignarUsuario_(u) { return !monV231_() || state.mon.datos.es_admin || !u.cmpc; }

function monRenderMonitor_(cu) {
  const S = state.mon, per = S.datos.periodo;
  const sin213 = (per && !('seleccion_guardada' in per)) || ((S.datos.rutas || [])[0] && !('va' in S.datos.rutas[0]));
  if (S.mapa) { try { S.mapa.remove(); } catch (e) {} S.mapa = null; }
  cu.innerHTML = '<div class="mon-grid"><div class="mon-mapa-wrap"><div id="mon-mapa"></div></div><aside class="mon-lado">' +
    (sin213 ? '<div class="mon-per no"><b>⚠️ Falta el SQL 213</b><span>Ejecuta sql/pendientes/213_asignador_rutas_periodo_critico.sql para asignar las rutas del periodo crítico.</span></div>' : '') +
    (per ? '<div class="mon-per ok"><b>🔥 Periodo crítico activo</b><span>' + escapeHtml_(per.nombre || '') + '</span><small>' + monFecha_(per.inicio) + (per.fin ? ' → ' + monFecha_(per.fin) : '') +
           ' · ' + monRutas_().length + ' ruta(s)' + (per.seleccion_guardada ? ' que van' : '') + '</small></div>'
         : '<div class="mon-per no"><b>⚠️ Sin periodo crítico activo</b><span>Las rutas que se asignan son las del periodo crítico: inícialo en Modo Emergencia.</span>' +
           '<button class="turnos-btn" id="mon-ir-emergencia">🔥 Ir a Modo Emergencia</button></div>') +
    '<div class="mon-ayuda">' + (per ? 'Pasa el mouse sobre una ruta para asignarla, o arrastra un patrullero de la lista y suéltalo sobre la ruta. ' +
      'Cada patrullero tiene <b>una</b> ruta: asignarle otra reemplaza la anterior.' +
      (monV231_() ? ' Puedes asignar a patrulleros de <b>cualquier institución</b>' + (S.datos.es_admin ? '' : ', salvo CMPC (lo hace el Administrador)') +
        '. Las instituciones eligen su ruta en la app (✋); a la <b>Municipalidad</b> le asignas tú sus rutas.' : '') : '') + '</div>' +
    '<div id="mon-lista"></div></aside></div>';
  const bE = document.getElementById('mon-ir-emergencia');
  if (bE) bE.onclick = () => { if (state.activeComunaId !== S.comuna && typeof seleccionarComuna_ === 'function') { try { seleccionarComuna_(S.comuna); } catch (e) {} } mostrarVista_('mapa', 'emergencia'); };
  S.capaComunaAsig = L.layerGroup();
  const map = S.mapa = monCrearMapa_('mon-mapa', 'asig', 'imagen', { '🏘️ Límite de la comuna': S.capaComunaAsig });
  S.capaComunaAsig.addTo(map);
  S.capaRutas = L.featureGroup().addTo(map);
  S.capaVivo = L.featureGroup().addTo(map);
  setTimeout(() => map.invalidateSize(), 60);
  monActivarSoltar_();
  monDibujarRutas_();
  monDibujarVivo_();
  monRenderLista_();
  // Límite de la comuna (afuera opaco); el primer encuadre de la comuna es a su límite
  monDibujarComunas_(map, [S.comuna], S.capaComunaAsig).then(b => {
    if (state.mon.mapa !== map) return;
    if (b && b.isValid() && S.ajustadoLim !== S.comuna) { S.ajustadoLim = S.comuna; map.fitBounds(b, { padding: [20, 20] }); }
  });
}
function monNombreUsuario_(id) { const u = ((state.mon.datos && state.mon.datos.usuarios) || []).find(x => x.id === id); return u ? u.nombre : 'Patrullero'; }
function monDibujarRutas_() {
  const S = state.mon, map = S.mapa; if (!map) return;
  S.capaRutas.clearLayers();
  S.rutaCapas = {}; S.pathRuta = new Map();
  const rutas = monRutas_(), delay = monLatidoDelay_();
  rutas.forEach(r => {
    if (!r.geometry) return;
    const asig = r.asignados || [], color = asig.length ? monColorUsuario_(asig[0]) : (r.color || '#2563EB');
    if (asig.length) L.geoJSON(r.geometry, { style: { color: '#FFFFFF', weight: 13, opacity: .9, className: 'mon-latido-halo' }, interactive: false }).addTo(S.capaRutas)
      .eachLayer(l => { if (l._path) l._path.style.animationDelay = delay; });
    const capa = L.geoJSON(r.geometry, { style: { color, weight: asig.length ? 7 : 5, opacity: asig.length ? 1 : .8, dashArray: asig.length ? null : '7 6',
      className: asig.length ? 'mon-latido' : 'mon-ruta-libre' } });
    capa.bindTooltip('<b>' + r.num + '</b> · ' + escapeHtml_(r.nombre) + '<br><small>' + escapeHtml_(r.institucion || 'Sin institución') + '</small>' +
      (asig.length ? '<br>🚓 ' + asig.map(id => escapeHtml_(monNombreUsuario_(id)) + (monElegida_(r, id) ? ' ✋' : '')).join(', ') : '<br><small>Sin patrullero</small>') +
      (r.cmpc && monV231_() && !S.datos.es_admin ? '<br><small>CMPC: la asigna el Administrador</small>' : ''), { sticky: true, className: 'mon-tt' });
    capa.on('mouseover', ev => monHoverRuta_(r, ev.latlng, true));
    capa.on('mouseout', () => monHoverRuta_(r, null, false));
    capa.on('click', ev => { clearTimeout(S.hoverT); monPopupRuta_(r, ev.latlng); });
    capa.addTo(S.capaRutas);
    S.rutaCapas[r.id] = capa;
    capa.eachLayer(l => { if (l._path) { S.pathRuta.set(l._path, r); if (asig.length) l._path.style.animationDelay = delay; } });
    // Número R# en el medio del tramo más largo
    let tramos = []; capa.eachLayer(l => { const ll = l.getLatLngs ? l.getLatLngs() : []; (Array.isArray(ll[0]) ? ll : [ll]).forEach(t => tramos.push(t)); });
    const largo = tramos.reduce((a, t) => t.length > a.length ? t : a, []);
    if (largo.length) L.marker(largo[Math.floor(largo.length / 2)], { interactive: true, zIndexOffset: 600,
        icon: L.divIcon({ className: 'mon-num', iconSize: null, html: '<span style="--c:' + escapeHtml_(color) + '">' + r.num + '</span>' }) })
      .on('mouseover', ev => monHoverRuta_(r, ev.latlng, true)).on('mouseout', () => monHoverRuta_(r, null, false))
      .on('click', ev => monPopupRuta_(r, ev.latlng)).addTo(S.capaRutas);
  });
  if (S.ajustado !== S.comuna) {
    S.ajustado = S.comuna;
    monFijarVista_(map, S.capaRutas.getBounds(), S.comuna);
  }
  if (!map._loaded) monFijarVista_(map, null, S.comuna);
  if (!rutas.length) L.popup({ closeButton: false }).setLatLng(map.getCenter())
    .setContent(S.datos.periodo ? 'El periodo crítico de esta comuna no tiene rutas (líneas). Agrégalas en Modo Emergencia.' : 'Sin periodo crítico activo: no hay rutas que asignar.').openOn(map);
}
/** Pasar el mouse: resalta la ruta y, tras una breve pausa, abre la asignación (no se reabre si ya está abierta la de esa ruta). */
function monHoverRuta_(r, latlng, entra) {
  const S = state.mon, capa = (S.rutaCapas || {})[r.id];
  if (capa) capa.setStyle({ weight: entra ? 10 : ((r.asignados || []).length ? 7 : 5) });
  clearTimeout(S.hoverT);
  if (!entra) return;
  S.hoverT = setTimeout(() => {
    const pop = S.mapa && S.mapa._popup;
    if (pop && pop.isOpen && pop.isOpen() && S.popRuta === r.id) return;
    monPopupRuta_(r, latlng);
  }, MON_HOVER_MS);
}
function monPopupRuta_(r, latlng) {
  const S = state.mon, per = S.datos.periodo;
  const { lista: mismos, motivo } = monAsignables_(r);
  const asig = new Set(r.asignados || []);
  const html = '<div class="mon-pop"><b><span class="mon-pop-num">' + r.num + '</span> ' + escapeHtml_(r.nombre) + '</b><small>' +
    escapeHtml_([r.institucion || 'Sin institución', r.tipo, r.km != null ? r.km + ' km' : ''].filter(Boolean).join(' · ')) + '</small>' +
    (!per ? '<div class="mon-pop-av">Sin periodo crítico activo: no se puede asignar.</div>'
      : !mismos.length ? '<div class="mon-pop-av">' + escapeHtml_(motivo) + '</div>'
      : '<div class="mon-pop-t">Asignar a:</div><div class="mon-pop-l">' + mismos.map(u => {
          const otra = !asig.has(u.id) && monRutaDe_(u.id);
          return '<button class="mon-pop-u' + (asig.has(u.id) ? ' on' : '') + '" data-mon-asig="' + escapeHtml_(u.id) + '" style="--c:' + monColorUsuario_(u.id) + '">' +
            '<span class="mon-u-p"></span><span>' + escapeHtml_(u.nombre || u.telefono) +
            (monMismaInst_(u, r) ? '' : ' <small>' + escapeHtml_(u.institucion || 'otra institución') + '</small>') +
            (asig.has(u.id) ? ' <small>' + (monElegida_(r, u.id) ? '✋ la eligió él · tocar para quitar' : '✅ asignada · tocar para quitar') + '</small>' : otra ? ' <small>tiene ' + otra.num + ': se reemplaza</small>' : '') + '</span></button>';
        }).join('') + '</div>') + '</div>';
  S.popRuta = r.id;
  const pop = L.popup({ maxWidth: 320, autoPan: true }).setLatLng(latlng).setContent(html).openOn(S.mapa);
  pop.on('remove', () => { if (S.popRuta === r.id) S.popRuta = null; });
  const el = pop.getElement && pop.getElement();
  if (!el) return;
  el.querySelectorAll('[data-mon-asig]').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true;
    const ok = await monAsignar_(r, b.dataset.monAsig, !asig.has(b.dataset.monAsig));
    if (ok) S.mapa.closePopup(); else b.disabled = false;
  }));
}
/** Asigna (reemplazando la ruta anterior del patrullero) o quita. Devuelve true si se guardó. */
async function monAsignar_(r, idUsuario, asignar) {
  const S = state.mon;
  if (!S.datos.periodo) { mostrarToast_('Sin periodo crítico activo: no se puede asignar.'); return false; }
  const u = (S.datos.usuarios || []).find(x => x.id === idUsuario);
  if (asignar && u && !monAsignables_(r).lista.some(x => x.id === idUsuario)) {
    mostrarToast_(monV231_() ? (r.cmpc || u.cmpc ? 'Las rutas y los patrulleros de CMPC los asigna solo el Administrador.' : 'No se puede asignar esa ruta a ' + (u.nombre || 'ese patrullero') + '.')
      : 'La ruta ' + r.num + ' es de ' + (r.institucion || 'otra institución') + ' y ' + (u.nombre || 'el patrullero') + ' de ' + (u.institucion || 'otra') + '.');
    return false;
  }
  const { data, error } = await supabaseClient.rpc('monitor_asignar_ruta', { p_ruta: r.id, p_usuario: idUsuario, p_asignar: asignar });
  if (error) { mostrarToast_('No se pudo: ' + error.message); return false; }
  (S.datos.rutas || []).forEach(x => { x.asignados = (x.asignados || []).filter(id => id !== idUsuario); x.elegidos = (x.elegidos || []).filter(id => id !== idUsuario); });
  if (asignar) r.asignados = (r.asignados || []).concat([idUsuario]);
  mostrarToast_(asignar ? '✅ ' + r.num + ' asignada a ' + monNombreUsuario_(idUsuario) + ((data && data.reemplazadas) ? ' (reemplaza su ruta anterior)' : '') + '. Aparece resaltada en su app.'
    : 'Ruta ' + r.num + ' quitada a ' + monNombreUsuario_(idUsuario) + '.');
  monDibujarRutas_(); monDibujarVivo_(); monRenderLista_();
  return true;
}
/** Arrastrar un patrullero de la lista y soltarlo sobre una ruta del mapa. */
function monActivarSoltar_() {
  const S = state.mon, cont = S.mapa && S.mapa.getContainer(); if (!cont) return;
  // Ruta bajo el puntero, aunque la tape un 🚓 o una etiqueta, con 8 px de tolerancia alrededor
  const rutaEn = ev => {
    if (!S.pathRuta) return null;
    for (const [dx, dy] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8], [6, 6], [-6, -6], [6, -6], [-6, 6]]) {
      const r = document.elementsFromPoint(ev.clientX + dx, ev.clientY + dy).map(el => S.pathRuta.get(el)).find(Boolean);
      if (r) return r;
    }
    return null;
  };
  let ultima = null;
  const marcar = r => {
    if (ultima && ultima !== r) monHoverRutaSolo_(ultima, false);
    if (r && r !== ultima) monHoverRutaSolo_(r, true);
    ultima = r;
  };
  cont.addEventListener('dragover', ev => { if (!S.arrastra) return; ev.preventDefault(); const r = rutaEn(ev); ev.dataTransfer.dropEffect = r ? 'link' : 'none'; marcar(r); });
  cont.addEventListener('dragleave', ev => { if (ev.target === cont) marcar(null); });
  cont.addEventListener('drop', ev => {
    if (!S.arrastra) return; ev.preventDefault();
    const r = rutaEn(ev), id = S.arrastra; marcar(null); S.arrastra = null;
    if (!r) { mostrarToast_('Suelta al patrullero justo sobre una ruta.'); return; }
    if ((r.asignados || []).includes(id)) { mostrarToast_(r.num + ' ya es de ' + monNombreUsuario_(id) + '.'); return; }
    monAsignar_(r, id, true);
  });
}
function monHoverRutaSolo_(r, on) { const capa = (state.mon.rutaCapas || {})[r.id]; if (capa) capa.setStyle({ weight: on ? 11 : ((r.asignados || []).length ? 7 : 5) }); }
function monInstIgual_(a, b) {
  const k = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const x = k(a), y = k(b);
  return !!x && !!y && (x === y || (y.length >= 3 && x.includes(y)) || (x.length >= 3 && y.includes(x)));
}
function monEstadoVivo_(v) {
  if (!v.lat) return { t: 'Sin señal hoy', c: '#94A3B8', k: 'sin' };
  if (!v.turno) return { t: 'Sin patrullaje en curso', c: '#64748B', k: 'off' };
  if (v.en_ruta === true) return { t: 'Sobre su ruta', c: '#16A34A', k: 'ok' };
  if (v.en_ruta === false && v.rutas_asignadas) return { t: 'Fuera de su ruta', c: '#D97706', k: 'fuera' };
  return { t: 'Patrullando', c: '#2563EB', k: 'pat' };
}
/** 🚓 con el color del patrullero; si tiene ruta asignada late al mismo compás que ella. */
function monDibujarVivo_() {
  const S = state.mon; if (!S.mapa || !S.capaVivo) return;
  S.capaVivo.clearLayers(); S.marcasAsig = {};
  const delay = monLatidoDelay_();
  (S.vivo || []).forEach(v => {
    const col = monColorUsuario_(v.id), ruta = monRutaDe_(v.id);
    if (v.rastro && v.rastro.length > 1) L.polyline(v.rastro, { color: col, weight: 3, opacity: .85, dashArray: '2 6', interactive: false }).addTo(S.capaVivo);
    if (v.lat == null) return;
    const e = monEstadoVivo_(v);
    const ico = L.divIcon({ className: 'mon-vivo-ico', iconSize: [30, 30], iconAnchor: [15, 15],
      html: '<span style="--c:' + col + ';animation-delay:' + delay + '" class="' + (ruta ? 'mon-latido-ico' : (v.turno ? 'pulso' : '')) + '">🚓</span>' +
        (ruta ? '<em class="mon-vivo-num" style="--c:' + col + '">' + ruta.num + '</em>' : '') });
    S.marcasAsig[v.id] = L.marker([v.lat, v.lng], { icon: ico, zIndexOffset: 1000 })
      .bindTooltip(escapeHtml_((v.nombre || 'Patrullero').split(' ')[0]), { permanent: true, direction: 'top', offset: [0, -14], className: 'mon-et' })
      .bindPopup('<b>' + escapeHtml_(v.nombre || 'Patrullero') + '</b><br><small>' + escapeHtml_(v.institucion || '') + '</small><br>' +
        '<span style="color:' + e.c + ';font-weight:700;">' + e.t + '</span><br><small>Visto ' + monHace_(v.visto) +
        (v.turno ? ' · ' + escapeHtml_(v.turno.ruta_nombre || 'patrullaje libre') + (v.turno.km ? ' · ' + Number(v.turno.km).toFixed(1) + ' km' : '') : '') + '</small><br>' +
        '<small>🛣️ ' + (ruta ? escapeHtml_(ruta.num + ' · ' + ruta.nombre) : 'Sin ruta asignada') + '</small><br><small>📞 ' + escapeHtml_(v.telefono || '') + '</small>')
      .addTo(S.capaVivo);
  });
}
function monRenderLista_() {
  const S = state.mon, el = document.getElementById('mon-lista'); if (!el || !S.datos) return;
  const vivo = new Map((S.vivo || []).map(v => [v.id, v]));
  const us = S.datos.usuarios || [], per = S.datos.periodo;
  if (!us.length) { el.innerHTML = '<div class="tb-vacio" style="padding:14px;">No hay patrulleros activos en esta comuna. Aprueba solicitudes en 📱 Patrulleros.</div>'; return; }
  el.innerHTML = '<div class="mon-lista-t">Patrulleros (' + us.length + ')' + (per ? ' · arrastra uno sobre una ruta' : '') + '</div>' + us.map(u => {
    const v = vivo.get(u.id) || {}, e = monEstadoVivo_(v), r = monRutaDe_(u.id), col = monColorUsuario_(u.id);
    const puede = monPuedeAsignarUsuario_(u);
    const modo = !monV231_() ? '' : u.cmpc ? (S.datos.es_admin ? '' : ' · asigna el Administrador') : u.municipal ? ' · el GRD le asigna' : ' · elige en la app';
    return '<button class="mon-u' + (r ? ' con-ruta' : '') + '" data-mon-u="' + escapeHtml_(u.id) + '"' + (per && puede ? ' draggable="true"' : '') + ' style="--c:' + col + '">' +
      '<span class="mon-u-p' + (r ? ' mon-latido-ico' : '') + '" style="animation-delay:' + monLatidoDelay_() + '"></span><span class="mon-u-t"><b>' + escapeHtml_(u.nombre || u.telefono) + '</b>' +
      '<small>' + escapeHtml_((u.institucion || '') + modo) + '</small><small><span style="color:' + e.c + ';font-weight:700;">●</span> ' + e.t + ' · ' + monHace_(v.visto) + '</small>' +
      '<small>' + (r ? '🛣️ <b>' + r.num + '</b> · ' + escapeHtml_(r.nombre) + (monElegida_(r, u.id) ? ' · ✋ la eligió él' : '') : 'Sin ruta asignada') + '</small></span>' +
      (r ? '<span class="mon-u-num">' + r.num + '</span>' : '') + '</button>';
  }).join('');
  el.querySelectorAll('[data-mon-u]').forEach(b => {
    const id = b.dataset.monU;
    b.onclick = () => {
      const v = vivo.get(id), r = monRutaDe_(id), capa = r && (S.rutaCapas || {})[r.id];
      if (v && v.lat != null && S.mapa) { S.mapa.setView([v.lat, v.lng], Math.max(S.mapa.getZoom(), 14)); const m = (S.marcasAsig || {})[id]; if (m) m.openPopup(); }
      else if (capa && S.mapa) { S.mapa.fitBounds(capa.getBounds(), { padding: [40, 40], maxZoom: 15 }); mostrarToast_('Sin ubicación en 12 h: se muestra su ruta ' + r.num + '.'); }
      else mostrarToast_('Ese patrullero no ha enviado ubicación en las últimas 12 horas.');
    };
    b.onmouseenter = () => { const r = monRutaDe_(id); if (r) monHoverRutaSolo_(r, true); };
    b.onmouseleave = () => { const r = monRutaDe_(id); if (r) monHoverRutaSolo_(r, false); };
    b.addEventListener('dragstart', ev => { S.arrastra = id; ev.dataTransfer.effectAllowed = 'link'; try { ev.dataTransfer.setData('text/plain', id); } catch (e) {} b.classList.add('arrastrando'); });
    b.addEventListener('dragend', () => { b.classList.remove('arrastrando'); setTimeout(() => { S.arrastra = null; }, 0); });
  });
}


// ── 📱 Patrulleros: solicitudes y cuentas ───────────────────────────────────────────────────────────────
function monRenderPatrulleros_(cu) {
  const S = state.mon, G = S.gestion || {}, sol = G.solicitudes || [], us = G.usuarios || [];
  if (S.mapa) { try { S.mapa.remove(); } catch (e) {} S.mapa = null; }
  const fh = ts => ts ? new Date(ts).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  cu.innerHTML = '<div class="mon-pat">' +
    '<section class="seg-card"><h3>⏳ Solicitudes de acceso (' + sol.length + ')</h3>' +
    '<p class="sem-nota">Llama al número para confirmar que es real y que la persona patrulla en la comuna; luego aprueba. Al aprobar, la app de ese teléfono entra sola (sin clave).</p>' +
    (sol.length ? '<div class="gr-tabla-wrap"><table class="gr-tabla"><thead><tr><th>Fecha</th><th>Nombre</th><th>Teléfono</th><th>Institución</th><th>Comuna</th><th></th></tr></thead><tbody>' +
      sol.map(s => '<tr><td>' + fh(s.creado_en) + '</td><td><b>' + escapeHtml_(s.nombre) + '</b>' + (s.rut ? '<br><small>' + escapeHtml_(s.rut) + '</small>' : '') +
        (s.existe ? '<br><small class="mon-tag">Ya tenía cuenta: se reemplaza su teléfono</small>' : '') + '</td>' +
        '<td><span class="mon-tel">' + escapeHtml_(s.telefono) + '</span> <button class="turnos-btn" data-mon-copiar="' + escapeHtml_(s.telefono) + '" title="Copiar el número">📋</button></td>' +
        '<td>' + escapeHtml_(s.institucion || '') + '</td><td>' + escapeHtml_(s.comuna || '') + '</td>' +
        '<td style="white-space:nowrap;"><button class="turnos-btn mon-ok" data-mon-aprobar="' + escapeHtml_(s.id) + '">✅ Aprobar</button> ' +
        '<button class="turnos-btn" data-mon-rechazar="' + escapeHtml_(s.id) + '">✕ Rechazar</button></td></tr>').join('') + '</tbody></table></div>'
      : '<div class="tb-vacio">No hay solicitudes pendientes.</div>') + '</section>' +
    '<section class="seg-card"><h3>📱 Cuentas de patrulleros (' + us.length + ')</h3>' +
    (us.length ? '<div class="gr-tabla-wrap"><table class="gr-tabla"><thead><tr><th>Nombre</th><th>Teléfono</th><th>Institución</th><th>Comuna</th><th>Estado</th><th>Último GPS</th><th>Rutas</th><th></th></tr></thead><tbody>' +
      us.map(u => '<tr><td><b>' + escapeHtml_(u.nombre || '—') + '</b></td><td>' + escapeHtml_(u.telefono || '') + '</td><td>' + escapeHtml_(u.institucion || '') + '</td>' +
        '<td>' + escapeHtml_(u.comuna || '') + '</td><td>' + (u.activo ? '<span class="bdg bdg-ok">Activa</span>' + (u.sesiones ? '' : ' <small>sin teléfono vinculado</small>') : '<span class="bdg bdg-off">Suspendida</span>') + '</td>' +
        '<td>' + monHace_(u.visto) + '</td><td style="text-align:center;">' + (u.rutas || 0) + '</td>' +
        '<td><button class="turnos-btn" data-mon-activar="' + escapeHtml_(u.id) + '" data-on="' + (u.activo ? '0' : '1') + '">' + (u.activo ? '⏸️ Suspender' : '▶️ Reactivar') + '</button></td></tr>').join('') + '</tbody></table></div>'
      : '<div class="tb-vacio">Aún no hay cuentas en esta comuna.</div>') + '</section></div>';
  cu.querySelectorAll('[data-mon-copiar]').forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.monCopiar); mostrarToast_('Número copiado.'); } catch (e) { mostrarToast_(b.dataset.monCopiar); }
  });
  cu.querySelectorAll('[data-mon-aprobar]').forEach(b => b.onclick = () => monResolver_(b.dataset.monAprobar, true));
  cu.querySelectorAll('[data-mon-rechazar]').forEach(b => b.onclick = () => {
    const motivo = prompt('Motivo del rechazo (lo verá el patrullero en la app):', 'No pudimos validar el número');
    if (motivo === null) return;
    monResolver_(b.dataset.monRechazar, false, motivo);
  });
  cu.querySelectorAll('[data-mon-activar]').forEach(b => b.onclick = async () => {
    if (await monActivarCuenta_(b.dataset.monActivar, b.dataset.on === '1')) monCargar_();
  });
}
async function monResolver_(id, aprobar, motivo) {
  if (await monResolverSolicitud_(id, aprobar, motivo)) monCargar_();
}
/** Aprobar / rechazar una solicitud de acceso de la App de Patrullaje. Compartida con Administración › 📱 Apps Patrullaje (js/49). */
async function monResolverSolicitud_(id, aprobar, motivo) {
  const { error } = await supabaseClient.rpc('app_resolver_solicitud', { p_id: id, p_aprobar: aprobar, p_motivo: motivo || null });
  if (error) { mostrarToast_('No se pudo: ' + error.message); return false; }
  mostrarToast_(aprobar ? '✅ Aprobada: la app del patrullero entra sola en unos segundos.' : 'Solicitud rechazada.');
  return true;
}
/** Suspender (pide confirmación) / reactivar una cuenta de la App de Patrullaje. Compartida con js/49. */
async function monActivarCuenta_(id, on) {
  if (!on && !confirm('¿Suspender esta cuenta? Su teléfono queda desconectado y se le quitan las rutas asignadas.')) return false;
  const { error } = await supabaseClient.rpc('app_usuario_activar', { p_id: id, p_activo: on });
  if (error) { mostrarToast_('No se pudo: ' + error.message); return false; }
  mostrarToast_(on ? 'Cuenta reactivada: su teléfono vuelve a entrar solo al abrir la app.' : 'Cuenta suspendida.');
  return true;
}
