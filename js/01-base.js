
// (diagnóstico removido)
/* ============================================================
 * SIG COPAMIENTO TERRITORIAL — CLIENTE (Supabase)
 * PASO 2: login (paso 1) + mapa real, capas geográficas y visualización
 * de recursos. Crear/editar recursos, admin de usuarios, meteorología y
 * Windy quedan para los siguientes pasos.
 * ============================================================ */

// Flag de depuración: OFF en producción. Actívalo temporalmente desde la
// consola del navegador con: window.__DEBUG__ = true
window.__DEBUG__ = false;

// BUILD: etiquetas-v3-20260915
  const SUPABASE_URL = 'https://api.copamientoterritorial.cl';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRnY25zaGRtbW5qdnVjZGt6cHFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY3MTE2MjMsImV4cCI6MjEwMjI4NzYyM30.NmleQocIOF6XLsBySnh8sMEKpFhx5MSHZJNDacLZvkY';

// Adaptador de almacenamiento: respeta el checkbox "Recordar sesión".
// Marcado -> localStorage (persiste aunque cierres el navegador).
// Desmarcado -> sessionStorage (se borra al cerrar la pestaña/navegador).
const storageAdapter = {
  getItem: (key) => localStorage.getItem(key) || sessionStorage.getItem(key),
  setItem: (key, value) => {
    const chk = document.getElementById('login-remember');
    const recordar = chk ? chk.checked : true;
    if (recordar) {
      localStorage.setItem(key, value);
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, value);
      localStorage.removeItem(key);
    }
  },
  removeItem: (key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  },
};

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storage: storageAdapter, persistSession: true, autoRefreshToken: true },
});

const VISTA_INICIAL_CHILE = { lat: -38.0, lng: -72.5, zoom: 6 };
const TEMPORADA_PALETTE = ['#EF4444','#F59E0B','#94A3B8','#3B82F6','#7C3AED','#059669'];

let state = {
  user: null,
  perfil: null,
  instituciones: [],
  comunas: [],
  misComunaIds: [],
  activeComunaId: null,
  recursos: [],
  periodos: [],
  periodoLayersOn: {},
  layersOn: { __areasPobladas: false },
  editorMode: false,
  modoPlanificacion: null,
  modoRecursosArea: null,
  dibujoModo: 'punto',
  pendingLatLng: null,
  pendingLineaPuntos: null,
  pendingAreaPuntos: null,
  editingIdPlan: null,
  activeBasemapId: 'sobrio',
  activeTab: 'capas',
  areasPobladasInfo: { ok: false, matched: false, count: 0 },
  areasLayersOn: { fundosCmpc: false, areaRelacionamiento: false, recursosDisponibles: false },
  patrullajeLayerOn: false,
  limiteComunalOn: true,
  patrullajeInfo: { ok: false, count: 0, cargado: false },
  patrullajeRutas: [],
  alertaLayersOn: { verde: false, amarilla: false, roja: false },
  mostrarEtiquetasFundos: false,
  mostrarEtiquetasRecursosArea: false,
  fundosCmpcInfo: { ok: false, count: 0 },
  areaRelacionamientoInfo: { ok: false, count: 0 },
  temporadasDetectadas: [],
  focosPorTemporada: {},      // { '2025-2026': [[lng,lat], ...] }
  incendiosMatched: true,
};

/* Mapas base (21-10-2026): solo los 2 sobrios del visor de Agricultores, más livianos y sin tanto detalle. Se alternan con el
 * círculo de abajo a la izquierda (crearCirculoMapaBase_). Los usa también el Planificador gráfico (PL_BASES_SOBRIAS, js/04). */
const BASEMAPS = [
  { id:'sobrio', corto:'Mapa', nombre:'Mapa sobrio (gris claro)', color:'#E5E7EB',
    url:'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    options:{ attribution:'Tiles &copy; Esri', maxZoom:19, maxNativeZoom:16 },
    overlayUrl:'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    overlayOptions:{ maxZoom:19, maxNativeZoom:16, opacity:1 } },
  { id:'sat_sobrio', corto:'Satélite', nombre:'Satélite con nombres', color:'#3A4A2E',
    url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    options:{ attribution:'Imágenes &copy; Esri', maxZoom:19, maxNativeZoom:18 },
    overlayUrl:'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    overlayOptions:{ maxZoom:19, maxNativeZoom:18, opacity:1 } },
  // 09-12-2026: topográfico claro (como mapcarta.com) + nombres de localidades y comunidades de OpenStreetMap (capaLocalidades_)
  { id:'localidades', corto:'Localidades', nombre:'Localidades y comunidades', color:'#DCE8D2',
    url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    options:{ attribution:'Tiles &copy; Esri', maxZoom:19, maxNativeZoom:17 },
    localidades:true, locOmitir:'ct' },   // ciudades y pueblos ya vienen escritos en el mapa topográfico
];

/* ============ 🏘️ LOCALIDADES Y COMUNIDADES (OpenStreetMap, 09-12-2026) ============
 * Nombres de ~16.000 localidades, caseríos y comunidades (los mismos de mapcarta.com) desde `datos/localidades_osm.js`
 * (generado por _material_apoyo/localidades_osm/generar_localidades.ps1; formato [lon, lat, nombre, tipo]). Se cargan una vez,
 * solo al elegir el mapa base «Localidades». Se dibujan solo las de la vista, según el zoom (LOC_ZMIN), por prioridad del tipo
 * (LOC_ORDEN) y sin que se tapen entre sí (máx. LOC_MAX). Sirve para cualquier mapa Leaflet: `new CapaLocalidades_()`. */
// Zoom desde el que se ve cada tipo (09-12-2026: bajado para que se vean ya con la comuna completa en pantalla, zoom 9–10)
const LOC_ZMIN = { c: 6, t: 7, v: 8, m: 9, h: 9, l: 9.5, s: 11, f: 11.5, i: 12.5, n: 13 };
const LOC_ORDEN = 'ctvmhlsfin';
const LOC_FS = { c: 14, t: 13, v: 12, s: 11, m: 11, h: 11, l: 11, f: 10, n: 10, i: 10 };
const LOC_MAX = 450;
const LOC_ATRIB = 'Localidades &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
let locDatos_ = null, locPromesa_ = null;
function localidadesCargar_() {
  if (locDatos_) return Promise.resolve(locDatos_);
  if (!locPromesa_) {
    // Se carga como <script> (define window.LOCALIDADES_OSM) y no con fetch: así funciona también abriendo index.html como archivo
    // (file://), donde el navegador bloquea fetch de archivos locales (09-12-2026).
    locPromesa_ = new Promise((ok, mal) => {
      if (window.LOCALIDADES_OSM) return ok(window.LOCALIDADES_OSM);
      const s = document.createElement('script');
      s.src = 'datos/localidades_osm.js'; s.async = true;
      s.onload = () => window.LOCALIDADES_OSM ? ok(window.LOCALIDADES_OSM) : mal(new Error('archivo sin datos'));
      s.onerror = () => { s.remove(); mal(new Error('no se encontró datos/localidades_osm.js')); };
      document.head.appendChild(s);
    })
      .then(j => (locDatos_ = Array.isArray(j && j.l) ? j.l : []))
      .catch(e => {
        console.warn('[localidades] no se pudieron cargar:', e); locPromesa_ = null;
        if (typeof mostrarToast_ === 'function') mostrarToast_('No se pudieron cargar los nombres de localidades (falta datos/localidades_osm.js).', 'error');
        return [];
      });
  }
  return locPromesa_;
}
const CapaLocalidades_ = L.Layer.extend({
  initialize(omitir) { this._omitir = omitir || ''; },   // tipos que NO se dibujan (p. ej. 'ct' si el mapa base ya los nombra)
  onAdd(m) {
    this._m = m;
    if (!m.getPane('localidadesPane')) {
      const p = m.createPane('localidadesPane');
      p.style.zIndex = 450; p.style.pointerEvents = 'none';   // sobre polígonos y rutas (400), bajo los íconos (600)
    }
    this._g = L.layerGroup().addTo(m);
    m.on('moveend', this._pintar, this);
    if (m.attributionControl) m.attributionControl.addAttribution(LOC_ATRIB);
    localidadesCargar_().then(() => { if (this._m) this._pintar(); });
  },
  onRemove(m) {
    m.off('moveend', this._pintar, this);
    if (this._g) m.removeLayer(this._g);
    if (m.attributionControl) m.attributionControl.removeAttribution(LOC_ATRIB);
    this._m = null; this._g = null;
  },
  _pintar() {
    const m = this._m; if (!m || !this._g || !locDatos_) return;
    const z = m.getZoom(), b = m.getBounds().pad(0.05);
    const s = b.getSouth(), n = b.getNorth(), w = b.getWest(), e = b.getEast();
    const cand = [];
    for (const r of locDatos_) {
      if (z < (LOC_ZMIN[r[3]] || 99) || this._omitir.includes(r[3]) || r[1] < s || r[1] > n || r[0] < w || r[0] > e) continue;
      cand.push(r);
    }
    cand.sort((a, c) => LOC_ORDEN.indexOf(a[3]) - LOC_ORDEN.indexOf(c[3]));
    // Sin traslapes: cada etiqueta ocupa una caja; se revisan solo las cajas de las celdas vecinas.
    const CELDA = 64, grid = new Map(), elegidas = [];
    for (const r of cand) {
      if (elegidas.length >= LOC_MAX) break;
      const p = m.latLngToContainerPoint([r[1], r[0]]), fs = LOC_FS[r[3]] || 11;
      const lin = localidadLineas_(r[2]);
      const an = Math.max(...lin.map(x => x.length)) * fs * 0.56 + 8, al = lin.length * (fs + 2) + 4;
      const caja = [p.x - an / 2, p.y - al / 2, p.x + an / 2, p.y + al / 2];
      const x0 = Math.floor(caja[0] / CELDA), x1 = Math.floor(caja[2] / CELDA), y0 = Math.floor(caja[1] / CELDA), y1 = Math.floor(caja[3] / CELDA);
      let choca = false;
      for (let gx = x0; gx <= x1 && !choca; gx++) for (let gy = y0; gy <= y1 && !choca; gy++) {
        const l = grid.get(gx + ',' + gy);
        if (l) choca = l.some(o => !(caja[2] < o[0] || caja[0] > o[2] || caja[3] < o[1] || caja[1] > o[3]));
      }
      if (choca) continue;
      for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
        const k = gx + ',' + gy; (grid.get(k) || grid.set(k, []).get(k)).push(caja);
      }
      elegidas.push([r, lin]);
    }
    this._g.clearLayers();
    elegidas.forEach(([r, lin]) => L.marker([r[1], r[0]], { pane: 'localidadesPane', interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'loc-etq loc-' + r[3], iconSize: [0, 0], html: '<span>' + lin.map(escapeHtml_).join('<br>') + '</span>' }) }).addTo(this._g)); // xss-ok: r[3] es un tipo de LOC_ZMIN (los otros no pasan el filtro); lin escapado
  },
});
/** Nombre largo en 2 líneas, como mapcarta: «Comunidad Juan Colipí» → «Comunidad» / «Juan Colipí»; otros > 16 letras, partidos al medio. */
function localidadLineas_(nombre) {
  const t = String(nombre || '');
  if (t.length <= 16 || t.indexOf(' ') < 0) return [t];
  const pre = t.match(/^(Comunidad|Reducción|Reduccion|Lof|Cacique)\s+(.+)$/i);
  if (pre) return [pre[1], pre[2]];
  const medio = t.length / 2; let corte = -1;
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (corte < 0 || Math.abs(i - medio) < Math.abs(corte - medio))) corte = i;
  return [t.slice(0, corte), t.slice(corte + 1)];
}
/** Enciende / apaga las etiquetas de localidades en un mapa (una capa por mapa, guardada en m._locCapa) y, con ellas,
 *  los caminos con nombre (m._camCapa). */
function localidadesEnMapa_(m, on, omitir) {
  if (!m) return;
  if (on && m._locCapa && m._locCapa._omitir !== (omitir || '')) { if (m.hasLayer(m._locCapa)) m.removeLayer(m._locCapa); m._locCapa = null; }
  if (on) { if (!m._locCapa) m._locCapa = new CapaLocalidades_(omitir); if (!m.hasLayer(m._locCapa)) m._locCapa.addTo(m); }
  else if (m._locCapa && m.hasLayer(m._locCapa)) m.removeLayer(m._locCapa);
  if (on) { if (!m._camCapa) m._camCapa = new CapaCaminos_(); if (!m.hasLayer(m._camCapa)) m._camCapa.addTo(m); }
  else if (m._camCapa && m.hasLayer(m._camCapa)) m.removeLayer(m._camCapa);
}

/* ============ 🛣️ NOMBRES DE CAMINOS (OpenStreetMap, 12-12-2026) ============
 * Como mapcarta.com: «Camino Chol Chol - Quelche», «Camino Los Boldos - Boldoche»… escritos a lo largo del camino. Datos en
 * `datos/caminos/` (generados por _material_apoyo/caminos_osm/generar_caminos.js): indice.js + un archivo por celda de 1° (c_LON_LAT.js,
 * formato { n:[nombres], w:[[id, iNombre, clase, coords]] }, coords en 1e-5° con diferencias). Solo se bajan las celdas de la vista y
 * solo desde CAM_ZMIN. Las líneas se dibujan solo para los caminos menores (el topográfico ya trae carreteras y rutas). */
// Zoom desde el que se escribe el nombre de cada clase: a autopista/troncal, p primaria, s secundaria, t terciaria, u sin clasificar, k huella.
// Sin calles urbanas: el topográfico ya las escribe (se tapaban).
const CAM_ZMIN = { a: 12, p: 12, s: 12, t: 13, u: 13, k: 14 };
const CAM_ZLINEA = { u: 13, k: 13 };      // clases cuya línea se dibuja (y desde qué zoom)
const CAM_ORDEN = 'apstuk';
// Nombres de calles de ciudad: el topográfico ya los escribe (se duplicaban «Avenida Alemania»…); se omiten
const CAM_URBANO = /^(avenida|av\.|calle|pasaje|psje\.?|diagonal|costanera|boulevard|bulevar|alameda)\s/i;
// Cerca de ciudades (3 km) y pueblos (1,5 km) de datos/localidades_osm.js solo se escriben rutas y caminos («Valdivia», «Freire» son calles)
const CAM_RURAL = /^(ruta|camino|carretera|autopista|acceso|by ?pass)\b/i;
const CAM_RADIO_URBANO = { c: 3000, t: 1500 };
const CAM_FS = 11, CAM_MAX = 260, CAM_PASO = 380;   // tamaño de letra, máx. de nombres en pantalla, px entre repeticiones
const CAM_ATRIB = 'Caminos &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const camCeldas_ = new Map();   // celda -> promesa de [{ id, nombre, clase, ll:[[lat,lng]…], b:[s,w,n,e] }]
let camIndice_ = null;
/** Carga un archivo de datos como <script> (funciona también con file://, donde fetch de archivos locales está bloqueado). */
function cargarScriptDatos_(src) {
  return new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => ok();
    s.onerror = () => { s.remove(); mal(new Error('no se encontró ' + src)); };
    document.head.appendChild(s);
  });
}
function caminosIndice_() {
  if (!camIndice_) {
    camIndice_ = (window.CAMINOS_OSM_INDICE ? Promise.resolve() : cargarScriptDatos_('datos/caminos/indice.js'))
      .then(() => new Set((window.CAMINOS_OSM_INDICE && window.CAMINOS_OSM_INDICE.celdas) || []))
      .catch(e => {
        console.warn('[caminos] sin índice:', e); camIndice_ = null;
        if (typeof mostrarToast_ === 'function') mostrarToast_('No se pudieron cargar los nombres de caminos (falta datos/caminos/).', 'error');
        return new Set();
      });
  }
  return camIndice_;
}
function caminosCelda_(k) {
  if (!camCeldas_.has(k)) {
    camCeldas_.set(k, cargarScriptDatos_('datos/caminos/c_' + k + '.js').then(() => {
      const d = (window.CAMINOS_OSM || {})[k];
      if (!d) return [];
      const out = d.w.map(w => {
        const c = w[3], ll = [];
        let x = c[0], y = c[1], s = 90, n = -90, o = 180, e = -180;
        for (let i = 0; i < c.length; i += 2) {
          if (i) { x += c[i]; y += c[i + 1]; }
          const lat = y / 1e5, lng = x / 1e5;
          ll.push([lat, lng]);
          if (lat < s) s = lat; if (lat > n) n = lat; if (lng < o) o = lng; if (lng > e) e = lng;
        }
        return { id: w[0], nombre: d.n[w[1]], clase: w[2], ll, b: [s, o, n, e] };
      });
      delete window.CAMINOS_OSM[k];   // ya decodificado: no guardar dos copias
      return camUnirTramos_(out);
    }).catch(e => { console.warn('[caminos] celda ' + k + ':', e); camCeldas_.delete(k); return []; }));
  }
  return camCeldas_.get(k);
}
const CapaCaminos_ = L.Layer.extend({
  onAdd(m) {
    this._m = m;
    if (!m.getPane('caminosPane')) {
      const p = m.createPane('caminosPane'); p.style.zIndex = 250; p.style.pointerEvents = 'none';   // sobre el mapa base (200), bajo todo lo demás
      const q = m.createPane('caminosEtqPane'); q.style.zIndex = 445; q.style.pointerEvents = 'none'; // bajo los nombres de localidades (450)
    }
    this._rend = L.canvas({ pane: 'caminosPane', padding: 0.3 });
    this._g = L.layerGroup().addTo(m);
    // Nombres = texto SVG que sigue la curva del camino (textPath), en un <svg> del tamaño de la vista
    this._svg = document.createElementNS(SVG_NS_, 'svg');
    this._svg.setAttribute('class', 'cam-svg');
    m.getPane('caminosEtqPane').appendChild(this._svg);
    m.on('moveend', this._pintar, this);
    m.on('zoomstart', this._ocultar, this);
    if (m.attributionControl) m.attributionControl.addAttribution(CAM_ATRIB);
    this._pintar();
  },
  onRemove(m) {
    m.off('moveend', this._pintar, this);
    m.off('zoomstart', this._ocultar, this);
    if (this._g) m.removeLayer(this._g);
    if (this._svg) this._svg.remove();
    if (m.attributionControl) m.attributionControl.removeAttribution(CAM_ATRIB);
    this._m = this._g = this._svg = null;
  },
  _ocultar() { if (this._svg) this._svg.style.display = 'none'; },   // durante la animación del zoom (se redibuja al terminar)
  _pintar() {
    const m = this._m; if (!m) return;
    const z = m.getZoom(), turno = (this._turno = (this._turno || 0) + 1);
    if (z < Math.min(...Object.values(CAM_ZMIN))) { this._g.clearLayers(); this._svg.replaceChildren(); return; }
    const b = m.getBounds().pad(0.1);
    caminosIndice_().then(ind => {
      const celdas = [];
      for (let x = Math.floor(b.getWest()); x <= Math.floor(b.getEast()); x++)
        for (let y = Math.floor(b.getSouth()); y <= Math.floor(b.getNorth()); y++) if (ind.has(x + '_' + y)) celdas.push(x + '_' + y);
      return Promise.all(celdas.map(caminosCelda_));
    }).then(listas => {
      if (!this._m || turno !== this._turno) return;   // el mapa se movió mientras cargaba: manda el último
      this._dibujar(listas, z, b);
    });
  },
  _dibujar(listas, z, b) {
    const m = this._m, s = b.getSouth(), n = b.getNorth(), w = b.getWest(), e = b.getEast();
    const vistos = new Set(), cand = [], lineas = {};
    for (const lista of listas) for (const c of lista) {
      if (vistos.has(c.id) || c.b[2] < s || c.b[0] > n || c.b[3] < w || c.b[1] > e) continue;
      vistos.add(c.id);
      if (z >= (CAM_ZLINEA[c.clase] || 99)) (lineas[c.clase] = lineas[c.clase] || []).push(c.ll);
      if (z >= (CAM_ZMIN[c.clase] || 99) && !CAM_URBANO.test(c.nombre)) cand.push(c);
    }
    // Líneas: una multilínea por clase, con borde gris y relleno blanco (como mapcarta)
    this._g.clearLayers();
    const anchoK = z >= 15 ? 3 : 2, ancho = z >= 15 ? 5 : 3.5;
    Object.keys(lineas).forEach(cl => {
      const an = cl === 'k' ? anchoK : ancho;
      L.polyline(lineas[cl], { renderer: this._rend, color: '#A1A1AA', weight: an + 1.6, opacity: 0.8, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(this._g);
      L.polyline(lineas[cl], { renderer: this._rend, color: '#FFFFFF', weight: an, opacity: 1, interactive: false, lineCap: 'round', lineJoin: 'round',
        dashArray: cl === 'k' ? '6 4' : null }).addTo(this._g);
    });
    // Nombres siguiendo la curva del camino (como mapcarta), sin traslapes y sin repetir el mismo nombre cerca.
    // Cada nombre ocupa una «cinta» de cajitas a lo largo de su tramo: así dos nombres en curvas vecinas no se pisan.
    cand.sort((a, c) => CAM_ORDEN.indexOf(a.clase) - CAM_ORDEN.indexOf(c.clase));
    const CELDA = 48, grid = new Map(), porNombre = new Map(), elegidas = [];
    const tam = m.getSize(), DESPLAZ = [0, 45, -45, 90, -90, 140, -140, 200, -200];
    const urbes = (locDatos_ || []).filter(r => CAM_RADIO_URBANO[r[3]] && r[1] > s - 0.05 && r[1] < n + 0.05 && r[0] > w - 0.05 && r[0] < e + 0.05)
      .map(r => [L.latLng(r[1], r[0]), CAM_RADIO_URBANO[r[3]]]);
    const enUrbe = (pc) => { if (!urbes.length) return false; const ll = m.containerPointToLatLng(pc); return urbes.some(u => ll.distanceTo(u[0]) < u[1]); };
    const choca = (cajas) => cajas.some(cj => {
      const gx = Math.floor(cj[0] / CELDA), gy = Math.floor(cj[1] / CELDA);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const l = grid.get((gx + dx) + ',' + (gy + dy));
        if (l && l.some(o => !(cj[2] < o[0] || cj[0] > o[2] || cj[3] < o[1] || cj[1] > o[3]))) return true;
      }
      return false;
    });
    for (const c of cand) {
      if (elegidas.length >= CAM_MAX) break;
      const pts = c.ll.map(p => m.latLngToContainerPoint(p));
      const acum = [0];
      for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      const largo = acum[acum.length - 1], ancho = camAnchoTexto_(c.nombre) + 8;
      if (largo < ancho + 6) continue;
      const nRep = Math.max(1, Math.floor(largo / CAM_PASO));
      for (let r = 0; r < nRep && elegidas.length < CAM_MAX; r++) {
        const base = largo * (r + 0.5) / nRep;
        for (const off of DESPLAZ) {   // si el centro del tramo no sirve (muy curvo o tapado), se prueba un poco antes / después
          const d = base + off, d0 = d - ancho / 2, d1 = d + ancho / 2;
          if (d0 < 0 || d1 > largo) continue;
          const pc = camPuntoEn_(pts, acum, d);
          if (!pc || pc.x < 0 || pc.y < 0 || pc.x > tam.x || pc.y > tam.y) continue;
          const mismos = porNombre.get(c.nombre) || [];
          if (mismos.some(q => q.distanceTo(pc) < CAM_PASO * 0.7)) break;
          if (!CAM_RURAL.test(c.nombre) && enUrbe(pc)) continue;   // calle de ciudad: ya viene escrita en el mapa
          let sub = camSubruta_(pts, acum, d0, d1);
          if (!camCurvaLegible_(sub, ancho)) continue;
          if (sub[sub.length - 1].x < sub[0].x) sub.reverse();   // que se lea de izquierda a derecha (nunca de cabeza)
          const cajas = [];
          const sa = [0]; for (let i = 1; i < sub.length; i++) sa.push(sa[i - 1] + sub[i].distanceTo(sub[i - 1]));
          for (let t = 0; t <= sa[sa.length - 1]; t += 8) { const p = camPuntoEn_(sub, sa, t); cajas.push([p.x - 7, p.y - 7, p.x + 7, p.y + 7]); }
          if (choca(cajas)) continue;
          cajas.forEach(cj => { const k = Math.floor(cj[0] / CELDA) + ',' + Math.floor(cj[1] / CELDA); (grid.get(k) || grid.set(k, []).get(k)).push(cj); });
          mismos.push(pc); porNombre.set(c.nombre, mismos);
          elegidas.push([camSuavizar_(sub), c.nombre]);
          break;
        }
      }
    }
    // Dibujo: <svg> del tamaño de la vista, ubicado en coordenadas de capa (se mueve solo al arrastrar el mapa)
    const svg = this._svg, uid = L.stamp(this), o = m.containerPointToLayerPoint([0, 0]);
    svg.replaceChildren();
    L.DomUtil.setPosition(svg, o);
    svg.setAttribute('width', tam.x); svg.setAttribute('height', tam.y);
    svg.setAttribute('viewBox', '0 0 ' + tam.x + ' ' + tam.y);
    const defs = document.createElementNS(SVG_NS_, 'defs');
    svg.appendChild(defs);
    elegidas.forEach(([sub, nombre], i) => {
      const id = 'camp-' + uid + '-' + i;
      const path = document.createElementNS(SVG_NS_, 'path');
      path.setAttribute('id', id);
      path.setAttribute('d', 'M' + sub.map(p => p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' L'));
      defs.appendChild(path);
      const txt = document.createElementNS(SVG_NS_, 'text');
      txt.setAttribute('class', 'cam-txt');
      txt.setAttribute('dy', '0.35em');
      const tp = document.createElementNS(SVG_NS_, 'textPath');
      tp.setAttribute('href', '#' + id);
      tp.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#' + id);
      tp.setAttribute('startOffset', '50%');
      tp.setAttribute('text-anchor', 'middle');
      tp.textContent = nombre;   // texto plano (sin HTML)
      txt.appendChild(tp);
      svg.appendChild(txt);
    });
    svg.style.display = '';
  },
});
const SVG_NS_ = 'http://www.w3.org/2000/svg';
/** OpenStreetMap corta un mismo camino en muchos tramos (puentes, cambios de carpeta…): se unen los que siguen con el mismo nombre
 *  y clase (el fin de uno = el inicio de otro, en cualquier sentido) para que el nombre tenga espacio también en las curvas. */
function camUnirTramos_(lista) {
  const clave = (p) => p[0].toFixed(5) + ',' + p[1].toFixed(5);
  const porNombre = new Map();
  lista.forEach(c => { const g = c.nombre + '|' + c.clase; (porNombre.get(g) || porNombre.set(g, []).get(g)).push(c); });
  const out = [];
  porNombre.forEach(grupo => {
    if (grupo.length === 1) { out.push(grupo[0]); return; }
    const extremos = new Map();   // punto -> tramos que empiezan o terminan ahí
    grupo.forEach(c => [clave(c.ll[0]), clave(c.ll[c.ll.length - 1])].forEach(k => (extremos.get(k) || extremos.set(k, []).get(k)).push(c)));
    const usado = new Set();
    const siguiente = (k) => { const l = extremos.get(k); return l && l.length === 2 ? l.find(x => !usado.has(x)) : null; };   // solo uniones simples (sin cruces)
    grupo.forEach(c => {
      if (usado.has(c)) return;
      usado.add(c);
      let ll = c.ll.slice(), ids = [c.id];
      for (let lado = 0; lado < 2; lado++) {   // alargar por el final y después por el inicio
        let n;
        while ((n = siguiente(clave(ll[ll.length - 1])))) {
          usado.add(n); ids.push(n.id);
          const seg = clave(n.ll[0]) === clave(ll[ll.length - 1]) ? n.ll : n.ll.slice().reverse();
          ll = ll.concat(seg.slice(1));
        }
        ll.reverse();
      }
      let s = 90, nn = -90, o = 180, e = -180;
      ll.forEach(p => { if (p[0] < s) s = p[0]; if (p[0] > nn) nn = p[0]; if (p[1] < o) o = p[1]; if (p[1] > e) e = p[1]; });
      out.push({ id: Math.min(...ids), nombre: c.nombre, clase: c.clase, ll, b: [s, o, nn, e] });
    });
  });
  return out;
}
const camAnchos_ = new Map();
/** Ancho en px del nombre con la letra de las etiquetas (medido una vez con un canvas). */
function camAnchoTexto_(t) {
  if (!camAnchos_.has(t)) {
    const cx = camAnchoTexto_._cx || (camAnchoTexto_._cx = document.createElement('canvas').getContext('2d'));
    cx.font = '500 ' + CAM_FS + 'px Inter, system-ui, sans-serif';
    camAnchos_.set(t, cx.measureText(t).width + t.length * 0.2);
  }
  return camAnchos_.get(t);
}
/** Trozo de la polilínea entre las distancias d0 y d1 (px), con los extremos interpolados. */
function camSubruta_(pts, acum, d0, d1) {
  const out = [camPuntoEn_(pts, acum, d0)];
  for (let i = 1; i < pts.length - 1; i++) if (acum[i] > d0 && acum[i] < d1) out.push(pts[i]);
  out.push(camPuntoEn_(pts, acum, d1));
  return out;
}
/** ¿Se puede escribir sobre este trozo? Curvas suaves sí; codos cerrados o zigzag no (las letras se montarían). */
function camCurvaLegible_(sub, ancho) {
  if (sub[0].distanceTo(sub[sub.length - 1]) < ancho * 0.6) return false;
  let total = 0, prev = null;
  for (let i = 1; i < sub.length; i++) {
    if (sub[i].distanceTo(sub[i - 1]) < 1.5) continue;
    const a = Math.atan2(sub[i].y - sub[i - 1].y, sub[i].x - sub[i - 1].x);
    if (prev !== null) {
      let g = Math.abs(a - prev); if (g > Math.PI) g = 2 * Math.PI - g;
      if (g > Math.PI / 4) return false;   // codo de más de 45°
      total += g;
    }
    prev = a;
  }
  return total < Math.PI * 0.6;   // giro total menor a ~108°
}
/** Suaviza las esquinas (Chaikin, 2 pasadas) para que el texto doble parejo. */
function camSuavizar_(sub) {
  let p = sub;
  for (let k = 0; k < 2 && p.length > 2; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (i > 0) q.push(L.point(a.x * 0.75 + b.x * 0.25, a.y * 0.75 + b.y * 0.25));
      if (i < p.length - 2) q.push(L.point(a.x * 0.25 + b.x * 0.75, a.y * 0.25 + b.y * 0.75));
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}
/** Punto a la distancia `d` (px) a lo largo de la polilínea `pts` (acum = distancias acumuladas); null si cae fuera. */
function camPuntoEn_(pts, acum, d) {
  if (d < 0 || d > acum[acum.length - 1]) return null;
  let i = 1;
  while (i < acum.length - 1 && acum[i] < d) i++;
  const t = (d - acum[i - 1]) / ((acum[i] - acum[i - 1]) || 1);
  return L.point(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t);
}
/** Mapa base que sigue a `actual` en el círculo de cambio de mapa (Mapa → Satélite → Localidades → Mapa). */
function siguienteBase_(actual) {
  const i = BASEMAPS.findIndex(x => x.id === actual);
  return BASEMAPS[(i + 1) % BASEMAPS.length] || BASEMAPS[0];
}
/** Vista previa (mosaico de La Araucanía) de un mapa base, para los círculos de cambio de mapa. */
function fondoVistaPreviaBase_(b) {
  const tile = u => u.replace('{z}/{y}/{x}', '10/629/305');
  return (b.overlayUrl ? 'url("' + tile(b.overlayUrl) + '"), ' : '') + 'url("' + tile(b.url) + '")';
}
/** Círculo del mapa principal: muestra el OTRO mapa base y cambia con un clic. Desde 21-10-2026 va arriba a la derecha, en la
 *  columna de controles bajo el zoom (antes abajo a la izquierda, junto al panel lateral y la barra de dibujo). */
function crearCirculoMapaBase_() {
  const Ctrl = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const b = L.DomUtil.create('button', 'pl-base-circ base-circ-principal');
      b.id = 'base-circ'; b.type = 'button';
      L.DomEvent.disableClickPropagation(b);
      b.addEventListener('click', () => setBasemap(siguienteBase_(state.activeBasemapId).id));
      return b;
    },
  });
  new Ctrl().addTo(map);
}
function renderCirculoMapaBase_() {
  const c = document.getElementById('base-circ'); if (!c) return;
  const otro = siguienteBase_(state.activeBasemapId);
  c.style.backgroundImage = fondoVistaPreviaBase_(otro);
  c.title = 'Cambiar a ' + otro.nombre.toLowerCase();
  c.innerHTML = '<span>' + escapeHtml_(otro.corto) + '</span>';
}

/* ============ MAPA ============ */
/* Zoom fino.
 *   zoomSnap 0.25  -> el mapa puede quedar en niveles intermedios (12.25, 12.5)
 *                     en vez de saltar de entero en entero.
 *   zoomDelta 0.25 -> cada clic en + o − avanza un cuarto de nivel.
 *   wheelPxPerZoomLevel 200 -> hay que girar bastante más la rueda para
 *                     completar un nivel, así el acercamiento es gradual.
 * Con esto el salto visual al acercar o alejar deja de ser brusco, que es
 * lo que descolocaba en las reuniones al pasar de la comuna al detalle.
 */
const map = L.map('map', {
  zoomControl: false,
  attributionControl: true,
  zoomSnap: 0.25,
  zoomDelta: 0.25,
  wheelPxPerZoomLevel: 200,
  wheelDebounceTime: 45,
}).setView([VISTA_INICIAL_CHILE.lat, VISTA_INICIAL_CHILE.lng], VISTA_INICIAL_CHILE.zoom);
const controlZoomMapa = L.control.zoom({ position:'topright' }).addTo(map);   // zona A3, sobre la regla
// Botón ⌂ en la misma barra del + / −: restablece el encuadre de la comuna o área activa (11-10-2026)
(function agregarBotonRestablecerZoom_() {
  const barra = controlZoomMapa.getContainer();
  const btn = L.DomUtil.create('a', 'leaflet-control-zoom-reset', barra);
  btn.href = '#'; btn.title = 'Restablecer zoom (ver la comuna / área completa)';
  btn.setAttribute('role', 'button'); btn.setAttribute('aria-label', 'Restablecer zoom');
  btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;"><path d="M3 9.5 12 3l9 6.5"/><path d="M5 10v10h14V10"/></svg>';
  L.DomEvent.disableClickPropagation(btn);
  L.DomEvent.on(btn, 'click', (ev) => { L.DomEvent.preventDefault(ev); restablecerZoomMapa_(); });
})();
/* 🔍 Lupas y vista anterior (21-10-2026), en la barra + / − de un mapa:
 *   · Lupa + : clic = acercar en ese punto; arrastrar = acercar al rectángulo dibujado.
 *   · Lupa − : clic = alejar en ese punto; arrastrar = la vista actual cabe dentro del rectángulo (cuanto más chico, más se aleja).
 *   · ↶ Vista anterior: vuelve a los encuadres previos (hasta 30).
 * La lupa queda activa hasta otro clic en ella o Esc; mientras está activa, el mapa no se arrastra y los clics no llegan a las
 * herramientas del mapa (dibujo, fichas). */
function agregarLupasZoom_(m, barra) {
  const L_ = { modo: null, hist: [], navegando: false, ini: null, caja: null };
  m._lupas = L_;
  const svgLupa = signo => '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" style="vertical-align:middle;">' +
    '<circle cx="10.5" cy="10.5" r="6.5"/><line x1="15.5" y1="15.5" x2="21" y2="21"/><line x1="7.5" y1="10.5" x2="13.5" y2="10.5"/>' +
    (signo === '+' ? '<line x1="10.5" y1="7.5" x2="10.5" y2="13.5"/>' : '') + '</svg>';
  const boton = (clase, titulo, html, fn) => {
    const b = L.DomUtil.create('a', 'leaflet-control-zoom-lupa ' + clase, barra);
    b.href = '#'; b.title = titulo; b.setAttribute('role', 'button'); b.setAttribute('aria-label', titulo); b.innerHTML = html;
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, 'click', ev => { L.DomEvent.preventDefault(ev); fn(); });
    return b;
  };
  const bIn = boton('lupa-mas', 'Lupa para acercar: clic en un punto o arrastra un rectángulo (Esc para salir)', svgLupa('+'), () => activar('in'));
  const bOut = boton('lupa-menos', 'Lupa para alejar: clic en un punto o arrastra un rectángulo (Esc para salir)', svgLupa('-'), () => activar('out'));
  const bAtras = boton('lupa-atras', 'Vista anterior', '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>', vistaAnterior);
  const cont = m.getContainer();
  function activar(modo) {
    const antes = L_.modo;
    L_.modo = L_.modo === modo ? null : modo;
    if (!antes && L_.modo) L_.arrastreAntes = m.dragging.enabled();   // se devuelve tal cual al salir de la lupa
    cont.classList.toggle('modo-lupa-in', L_.modo === 'in');
    cont.classList.toggle('modo-lupa-out', L_.modo === 'out');
    bIn.classList.toggle('activa', L_.modo === 'in'); bOut.classList.toggle('activa', L_.modo === 'out');
    if (L_.modo) m.dragging.disable(); else if (L_.arrastreAntes !== false) m.dragging.enable();
  }
  function actualizarAtras() { bAtras.classList.toggle('deshab', L_.hist.length < 2); }
  function vistaAnterior() {
    if (L_.hist.length < 2) return;
    L_.hist.pop();
    const v = L_.hist[L_.hist.length - 1];
    L_.navegando = true;
    m.flyTo(v.c, v.z, { duration: 0.45 });
    actualizarAtras();
  }
  m.on('moveend', () => {
    if (L_.navegando) { L_.navegando = false; return; }
    const v = { c: m.getCenter(), z: m.getZoom() }, u = L_.hist[L_.hist.length - 1];
    if (u && u.z === v.z && u.c.distanceTo(v.c) < 1) return;
    L_.hist.push(v); if (L_.hist.length > 30) L_.hist.shift();
    actualizarAtras();
  });
  actualizarAtras();
  const enControl = e => !!(e.target.closest && e.target.closest('.leaflet-control, .leaflet-popup'));
  // Fase de captura: la lupa toma el clic antes que Leaflet y las herramientas del mapa
  cont.addEventListener('mousedown', e => {
    if (!L_.modo || e.button !== 0 || enControl(e)) return;
    e.stopPropagation(); e.preventDefault();
    L_.ini = m.mouseEventToContainerPoint(e);
    L_.caja = L.DomUtil.create('div', 'lupa-caja ' + (L_.modo === 'out' ? 'alejar' : ''), cont);
    Object.assign(L_.caja.style, { left: L_.ini.x + 'px', top: L_.ini.y + 'px', width: '0px', height: '0px' });
  }, true);
  cont.addEventListener('mousemove', e => {
    if (!L_.ini) return;
    e.stopPropagation();
    const p = m.mouseEventToContainerPoint(e);
    Object.assign(L_.caja.style, { left: Math.min(p.x, L_.ini.x) + 'px', top: Math.min(p.y, L_.ini.y) + 'px',
      width: Math.abs(p.x - L_.ini.x) + 'px', height: Math.abs(p.y - L_.ini.y) + 'px' });
  }, true);
  const terminar = e => {
    if (!L_.ini) return;
    e.stopPropagation();
    const p = m.mouseEventToContainerPoint(e), a = L_.ini;
    L_.ini = null; if (L_.caja) { L_.caja.remove(); L_.caja = null; }
    const w = Math.abs(p.x - a.x), h = Math.abs(p.y - a.y);
    if (w < 8 && h < 8) {   // clic: un nivel en ese punto
      m.setZoomAround(m.containerPointToLatLng(p), m.getZoom() + (L_.modo === 'out' ? -1 : 1));
      return;
    }
    const caja = L.latLngBounds(m.containerPointToLatLng(L.point(Math.min(a.x, p.x), Math.max(a.y, p.y))),
                                m.containerPointToLatLng(L.point(Math.max(a.x, p.x), Math.min(a.y, p.y))));
    if (L_.modo === 'in') { m.fitBounds(caja); return; }
    const t = m.getSize(), escala = Math.min(t.x / w, t.y / h);
    m.setView(caja.getCenter(), Math.max(m.getMinZoom(), m.getZoom() - Math.log2(escala)));
  };
  cont.addEventListener('mouseup', terminar, true);
  cont.addEventListener('mouseleave', e => { if (L_.ini) terminar(e); });
  // El clic que sigue al mouseup no debe llegar a las herramientas del mapa
  cont.addEventListener('click', e => { if (L_.modo && !enControl(e)) { e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && L_.modo) activar(L_.modo); });
}
agregarLupasZoom_(map, controlZoomMapa.getContainer());

function restablecerZoomMapa_() {
  let b = null;
  const sumar = (capa) => {
    try { const bb = capa.getBounds(); if (bb && bb.isValid()) b = b ? b.extend(bb) : L.latLngBounds(bb.getSouthWest(), bb.getNorthEast()); } catch (e) {}
  };
  if (state.areaActiva && window.limitesPorComuna && Object.keys(window.limitesPorComuna).length) {
    Object.values(window.limitesPorComuna).forEach(sumar);          // modo área: todas sus comunas
  }
  if (!b && limiteLayer && limiteLayer.getLayers().length) sumar(limiteLayer);   // comuna activa
  if (!b && window.limitesPorComuna && state.activeComunaId && window.limitesPorComuna[state.activeComunaId]) sumar(window.limitesPorComuna[state.activeComunaId]);
  map.closePopup();
  if (b) map.flyToBounds(b, { padding: [40, 40], duration: 0.6 });
  else map.flyTo([VISTA_INICIAL_CHILE.lat, VISTA_INICIAL_CHILE.lng], VISTA_INICIAL_CHILE.zoom, { duration: 0.6 });
}

let currentBaseLayer = null;
function setBasemap(basemapId) {
  const cfg = BASEMAPS.find(b => b.id === basemapId) || BASEMAPS[0];
  if (currentBaseLayer) map.removeLayer(currentBaseLayer);
  if (window.currentBaseOverlay) { map.removeLayer(window.currentBaseOverlay); window.currentBaseOverlay = null; }
  currentBaseLayer = L.tileLayer(cfg.url, cfg.options).addTo(map);
  // Overlay opcional (ej. capa de rutas/transporte encima del fondo)
  if (cfg.overlayUrl) {
    window.currentBaseOverlay = L.tileLayer(cfg.overlayUrl, cfg.overlayOptions || cfg.options).addTo(map);
    window.currentBaseOverlay.bringToFront();
  }
  localidadesEnMapa_(map, !!cfg.localidades, cfg.locOmitir);
  state.activeBasemapId = cfg.id;
  try { localStorage.setItem('mapa_base', cfg.id); } catch (e) {}
  renderBasemapPanel();
  renderCirculoMapaBase_();
}

// Pane propio para los límites comunales: SIEMPRE al fondo de todas las capas
// del sistema (overlayPane = 400, Red Vial = 380/381) y sobre el mapa base (200).
map.createPane('limitesPane').style.zIndex = 350;
// En 🧭 modo área no se resalta la comuna activa (manda el contorno del área, js/15)
const limiteLayer = L.geoJSON(null, { pane: 'limitesPane', style: () => document.body.classList.contains('modo-area-trabajo')
  ? { opacity: 0, fillOpacity: 0 } : { color:'#0F172A', weight:2, opacity: 1, fillOpacity:0.02 } }).addTo(map);
// Límites de TODAS las comunas del usuario (cuando tiene varias). El activo va resaltado.
const limitesMultiLayer = L.layerGroup();
window.limitesPorComuna = {}; // comuna_id -> capa
const areasPobladasLayer = L.layerGroup();
const fundosCmpcLayer = L.layerGroup();
const fundosAraucoLayer = L.layerGroup();
const comitePuntosLayer = L.layerGroup();
const comiteAreasLayer = L.layerGroup();
// Ícono manito (Red de Prevención Comunitaria)
const iconoManito = L.icon({ iconUrl: 'iconos/manito_red_prevencion.png', iconSize: [20, 20], iconAnchor: [10, 10], popupAnchor: [0, -10] });
const areaRelacionamientoLayer = L.layerGroup();
const recursosDisponiblesAreaLayer = L.layerGroup();
const patrullajeLayer = L.layerGroup();
// Capas SOLO para Administrador: recursos y rutas filtrados por comuna activa
const recursosComunaAdminLayer = L.layerGroup();
const rutasComunaAdminLayer = L.layerGroup();
let recursosComunaAdminFeatureLayers = [];
const rutasEnAlertaLayer = L.layerGroup().addTo(map);
const asignacionLayer = L.layerGroup();
const fireHeatLayers = {};
const incendiosContainerLayer = L.layerGroup().addTo(map);
const recursosMarkersById = {};
const planificacionRecursosVerdeLayer    = L.layerGroup();
const planificacionRecursosAmarillaLayer = L.layerGroup();
const planificacionRecursosRojaLayer     = L.layerGroup();
/* Áreas de influencia: una capa por escenario. Se dibujan por debajo de
   las figuras para que no tapen los recursos ni sus etiquetas. */
const influenciaVerdeLayer    = L.layerGroup();
const influenciaAmarillaLayer = L.layerGroup();
const influenciaRojaLayer     = L.layerGroup();
const periodoLayers = {}; // { [periodoId|'sin_periodo']: L.layerGroup }
const periodoFeatureLayers = {}; // { [periodoId]: [{layer, nombre}] } — para toggle etiquetas

/* ============ ARRANQUE ============ */
window.addEventListener('load', async () => {
  crearCirculoMapaBase_();
  let baseGuardada = 'sobrio';
  try { baseGuardada = localStorage.getItem('mapa_base') || 'sobrio'; } catch (e) {}
  setBasemap(baseGuardada);
  bindEvents();

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session) {
    await bootstrap(session.user);
  } else {
    showLogin();
  }
});

function showLogin() {
  document.getElementById('loading-overlay').style.display = 'none';
  document.getElementById('login-overlay').style.display = 'flex';
  avisoCierreInactividad_();   // ⏳ si la sesión anterior se cerró por inactividad
}

function showLoading(texto) {
  document.getElementById('loading-overlay-text').textContent = texto || 'Cargando…';
  document.getElementById('loading-overlay').style.display = 'flex';
}

/* ============ LOGIN ============ */
async function doLogin() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.classList.remove('show');

  if (!email || !password) {
    errEl.textContent = 'Ingresa tu correo y contraseña.';
    errEl.classList.add('show');
    return;
  }

  const btn = document.getElementById('btn-login');
  btn.textContent = 'Ingresando…';
  btn.disabled = true;

  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

  btn.textContent = 'Ingresar';
  btn.disabled = false;

  if (error) {
    errEl.textContent = error.message === 'Invalid login credentials'
      ? 'Correo o contraseña incorrectos.'
      : error.message;
    errEl.classList.add('show');
    return;
  }

  await bootstrap(data.user);
}

/* ============ BOOTSTRAP ============ */
async function bootstrap(authUser) {
  showLoading('Cargando tu perfil…');
  document.getElementById('login-overlay').style.display = 'none';

  const { data: perfil, error: perfilErr } = await supabaseClient
    .from('perfiles')
    .select('*')
    .eq('id', authUser.id)
    .single();

  if (perfilErr || !perfil) {
    // Cuentas de recurso de la App Bitácora (SQL 186): no tienen perfil en el copamiento
    const sistema = authUser && authUser.app_metadata && authUser.app_metadata.sistema;
    const esCuentaRecurso = sistema === 'bitacora', esMonitorBosque = sistema === 'bosques';   // SQL 236
    await supabaseClient.auth.signOut();
    showLogin();
    mostrarErrorLogin_(esCuentaRecurso ? 'Esta es una cuenta de recurso: úsala en la App Bitácora (copamientoterritorial.cl/app-bitacora/app.html).'
      : esMonitorBosque ? 'Esta es una cuenta de monitor de bosque: úsala en su app (copamientoterritorial.cl/app-bosques/app.html).'
      : 'No se encontró tu perfil en el sistema. Contacta a un Administrador.');
    return;
  }
  if (perfil.estado === 'inactivo') {
    await supabaseClient.auth.signOut();
    showLogin();
    mostrarErrorLogin_('Tu cuenta está inactiva. Contacta a un Administrador.');
    return;
  }

  state.user = authUser;
  state.perfil = perfil;
  // "Ver como…" (solo Administrador): reemplaza el perfil por el simulado antes de armar la interfaz.
  aplicarSimulacionPerfil_(perfil);

  if (perfil.debe_cambiar_clave) {
    document.getElementById('loading-overlay').style.display = 'none';
    document.getElementById('force-password-overlay').style.display = 'flex';
    return;
  }

  await cargarCatalogosYEntrar();
}

function mostrarErrorLogin_(msg) {
  const errEl = document.getElementById('login-error');
  errEl.textContent = msg;
  errEl.classList.add('show');
}

/* ============ CAMBIO DE CONTRASEÑA OBLIGATORIO ============ */
async function doForcePasswordChange() {
  const nueva = document.getElementById('fp-nueva').value;
  const confirmar = document.getElementById('fp-confirmar').value;
  const errEl = document.getElementById('fp-error');
  errEl.classList.remove('show');

  if (nueva.length < 8) { errEl.textContent = 'La nueva contraseña debe tener al menos 8 caracteres.'; errEl.classList.add('show'); return; }
  if (nueva !== confirmar) { errEl.textContent = 'Las contraseñas no coinciden.'; errEl.classList.add('show'); return; }

  const btn = document.getElementById('btn-force-password');
  btn.textContent = 'Guardando…'; btn.disabled = true;

  const { error: updateErr } = await supabaseClient.auth.updateUser({ password: nueva });
  if (updateErr) {
    btn.textContent = 'Guardar y continuar'; btn.disabled = false;
    errEl.textContent = updateErr.message; errEl.classList.add('show');
    return;
  }
  await supabaseClient.rpc('marcar_clave_cambiada');
  state.perfil.debe_cambiar_clave = false;
  btn.textContent = 'Guardar y continuar'; btn.disabled = false;
  await cargarCatalogosYEntrar();
}

/* ============ CAMBIO DE CONTRASEÑA (self-service) ============ */
async function doChangePasswordSelfService() {
  const nueva = document.getElementById('cp-nueva').value;
  const confirmar = document.getElementById('cp-confirmar').value;
  const errEl = document.getElementById('cp-error');
  errEl.classList.remove('show');

  if (nueva.length < 8) { errEl.textContent = 'La nueva contraseña debe tener al menos 8 caracteres.'; errEl.classList.add('show'); return; }
  if (nueva !== confirmar) { errEl.textContent = 'Las contraseñas no coinciden.'; errEl.classList.add('show'); return; }

  const btn = document.getElementById('btn-save-cp');
  btn.textContent = 'Guardando…'; btn.disabled = true;

  const { error } = await supabaseClient.auth.updateUser({ password: nueva });

  btn.textContent = 'Guardar'; btn.disabled = false;
  if (error) { errEl.textContent = error.message; errEl.classList.add('show'); return; }

  document.getElementById('change-password-overlay').classList.remove('show');
  document.getElementById('cp-nueva').value = '';
  document.getElementById('cp-confirmar').value = '';
  mostrarToast_('Contraseña actualizada correctamente.');
}

/* ============ CATÁLOGOS + ENTRADA AL SISTEMA ============ */
async function cargarCatalogosYEntrar() {
  showLoading('Cargando catálogos…');

  const [{ data: comunas }, { data: instituciones }, { data: areasCatalogo }, { data: favoritos }] = await Promise.all([
    supabaseClient.from('comunas').select('id, id_comuna, region, provincia, comuna').order('comuna'),
    supabaseClient.from('instituciones').select('id, nombre, color_hex, icono_key, logo_url').eq('estado', 'activo').order('nombre'),
    supabaseClient.from('areas_relacionamiento_catalogo').select('area').order('area'),
    supabaseClient.from('perfil_favoritos').select('comuna_id').eq('perfil_id', state.user.id),
  ]);

  state.comunas = comunas || [];
  state.instituciones = instituciones || [];
  state.areasCatalogo = (areasCatalogo || []).map(a => a.area);
  state.comunasFavoritas = new Set((favoritos || []).map(f => f.comuna_id));

  // Cargar íconos personalizados en segundo plano (NO bloquea el arranque)
  // Al terminar (íconos ya recortados), se redibuja Recursos disponibles si alcanzó a pintarse con los originales.
  cargarIconosRecursos_().then(() => {
    if (typeof recursosDisponiblesAreaLayer !== 'undefined' && recursosDisponiblesAreaLayer.getLayers().length) loadRecursosDisponiblesAreaLayer_().catch(() => {});
  }).catch(() => {});

  // Cargar el catálogo de tipos de recurso (tabla tipos_recurso) en segundo plano.
  // Se hace aquí y no en onAuthStateChange: hacer llamadas a Supabase dentro de
  // ese callback bloquea el candado de autenticación y desconecta al usuario.
  cargarTiposRecurso_().catch(() => {});

  // Mapa tipo_recurso -> pertenencia (Protección / Relacionamiento), usado por
  // el nivel intermedio del árbol de filtros de recursos.
  cargarPertenenciaRecursos_().catch(() => {});

  await entrarAlSistema();
}

/** Subgerente de Relacionamiento: usuario Jefe de Área con subgerencia asignada (SQL 107). */
function esSubgerente_() { return !!state.subgerencia; }   // también en «Ver como… › Modo Subgerente»
function nombrePerfilVisible_(perfil, subgerencia) {
  if (subgerencia) return 'Subgerente de Relacionamiento · ' + aTitulo_(subgerencia);
  if (state.esGRT) return PERFIL_GRT;
  if (state.asociacion) return PERFIL_ASOC + ' (' + aTitulo_(state.asociacion) + ')';
  if (state.sso) return PERFIL_SSO;
  if (state.supervisor) return PERFIL_SUP + ' · ' + state.supervisor.empresa;
  return perfil === 'Jefe de Área Relacionamiento' ? 'Jefe de Área Relacionamiento' : perfil;
}
/* 17-10-2026 (SQL 119): Gestor de Relacionamiento Territorial (GRT). En la BD es un Jefe de Área + fila en
 * perfil_gestor_territorial (mismo patrón que el Subgerente): hereda sus permisos; lo distinto se ajusta en
 * Administración › 🛡️ Permisos por perfil. */
const PERFIL_GRT = 'Gestor de Relacionamiento Territorial';
/* 20-10-2026 (SQL 129): «Asociación de Agricultores». En la BD es un Visor + fila en perfil_asociacion: solo ve el menú
 * 🌾 Agricultores (registra actividades, planificación y la meta de escuelas). No es configurable en Permisos por perfil. */
const PERFIL_ASOC = 'Asociación de Agricultores';
/* 21-11-2026 (SQL 184): «Perfil SSO» = Gestión en Prevención en Seguridad. En la BD es un Visor + fila en perfil_sso: SOLO CONSULTA de
 * 🧭 Planificador gráfico, 📊 Tablero y 🗂️ Gestión de Recursos (con las personas de cada recurso), de TODAS las áreas. Menús: SSO_MENUS. */
const PERFIL_SSO = 'Perfil SSO (Gestión en Prevención en Seguridad)';
const SSO_MENUS = ['tab-planificador', 'tab-tablero', 'tab-gestion'];
function esSSO_() { return !!state.sso; }
/* 22-11-2026 (SQL 195): «Supervisor de empresa (EESS)». En la BD es un Visor + fila en perfil_supervisor (empresa) + perfil_areas (sus áreas).
 * Solo los recursos de SU empresa en SUS áreas (state.supIds, del RPC bit_recursos_supervisados; la Bitácora la filtra además el RLS).
 * 27-11-2026 (SQL 201): EDITA el 📅 Calendario de Turnos, el 🧭 Mapa de recursos (Planificador gráfico: ubicar / mover; 📊 Tablero) y la
 * 🗂️ Gestión de Recursos (datos, contacto, 👥 personas con tallas, carga de personas) de esos recursos, como el Jefe de Área; no cambia la
 * empresa ni crea / elimina recursos. 📋 Bitácora sigue en consulta. También entra a la App Bitácora (rol 'supervisor'). Menús: SUP_MENUS. */
const PERFIL_SUP = 'Supervisor de empresa (EESS)';
const SUP_MENUS = ['tab-turnos', 'tab-planificador', 'tab-tablero', 'tab-gestion', 'tab-bitacora', 'tab-bitacoraact', 'tab-bitacoramapa', 'tab-bitacoraind', 'tab-gpsalertas'];   // + 🚨 Alertas GPS de su empresa (SQL 246)
function esSupervisor_() { return !!state.supervisor; }
/** ¿El recurso (id) es de los del Supervisor? Para el resto de los perfiles, siempre true. */
function esRecursoSupervisado_(id) { return !state.supervisor || !state.supIds || state.supIds.has(String(id)); }
/** Clave de un área para COMPARAR (= clave_area_red_vial_ del SQL 71): sin tildes, mayúsculas y sin espacios ni guiones.
 *  'Los Ríos - Los Lagos' y 'LOS RÍOS-LOS LAGOS' → 'LOSRIOSLOSLAGOS'; 'Cañete' → 'CANETE'. Usarla SIEMPRE al comparar áreas. */
function areaClave_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
/** ¿El área (nombre o id) es una de las del usuario? El Administrador las ve todas. */
function esMiArea_(nombre, idArea) {
  if (state.perfil && state.perfil.perfil === 'Administrador') return true;
  if (state.sso) return true;   // Perfil SSO: consulta de todas las áreas (sin editar)
  if (idArea != null && (state.misAreaNums || []).includes(Number(idArea))) return true;
  const k = areaClave_(nombre);
  return !!k && (state.misAreasIds || []).some(a => areaClave_(a) === k);
}
const AGR_AREA_VISIBLE = 'VICTORIA';   // = agr_asociaciones.area_visible: Jefes, Subgerente y GRT de esta área ven el tablero
const AGR_AREAS_EXTRA = ['COLLIPULLI', 'LUMACO'];   // = agr_asociaciones.areas_gestores (SQL 233): sus Jefes y GRT también lo ven (consulta)
const PERFILES_CONFIGURABLES = ['Administrador', 'Subgerente de Relacionamiento', 'Jefe de Área Relacionamiento', PERFIL_GRT, 'GRD', 'Visor'];
/** Perfil que se muestra y que usan los permisos por perfil. */
function perfilEfectivo_() {
  const p = state.perfil && state.perfil.perfil;
  if (state.subgerencia) return 'Subgerente de Relacionamiento';
  if (state.esGRT) return PERFIL_GRT;
  if (state.sso) return PERFIL_SSO;   // sus permisos no los recorta la fila «Visor» de Permisos por perfil
  if (state.supervisor) return PERFIL_SUP;
  return p;
}
/** Perfil técnico (el guardado en perfiles.perfil) de un perfil visible: Subgerente y GRT son Jefe de Área; la Asociación es Visor. */
function perfilBase_(p) { return (p === 'Subgerente de Relacionamiento' || p === PERFIL_GRT) ? 'Jefe de Área Relacionamiento' : (p === PERFIL_ASOC || p === PERFIL_SSO || p === PERFIL_SUP) ? 'Visor' : p; }
// Perfiles que arrancan con capas mínimas (solo Límite Comunal): GRD y Jefe de Área.
function perfilArranqueMinimo_() {
  return state.perfil && (state.perfil.perfil === 'GRD' || state.perfil.perfil === 'Jefe de Área Relacionamiento');
}

/* Arranque sin parpadeo (21-10-2026): el aviso «Cargando…» queda puesto hasta que la vista inicial (Dashboard, Seguimiento o
 * Agricultores) ya está armada. Antes se quitaba al principio y, mientras se leían perfil, permisos y comunas, se veía el mapa. */
async function entrarAlSistema() {
  showLoading('Preparando tu tablero…');
  try {
    await entrarAlSistemaInterno_();
  } finally {
    document.getElementById('loading-overlay').style.display = 'none';
    document.getElementById('force-password-overlay').style.display = 'none';
    document.getElementById('login-overlay').style.display = 'none';
  }
}
async function entrarAlSistemaInterno_() {
  // Registro de actividad: marcar el acceso (login) y arrancar el heartbeat.
  try { supabaseClient.rpc('registrar_acceso', { p_tipo: 'login' }); } catch (e) {}
  iniciarCierreInactividad_();   // ⏳ 30 min sin actividad → cierre de sesión
  // Sesiones de uso (SQL 116): inicio, latido cada 2 min (renueva la sesión tras una suspensión) y cierre
  if (!state.sesionUsoId) {
    supabaseClient.rpc('iniciar_sesion_uso', { p_agente: navigator.userAgent, p_pantalla: screen.width + '×' + screen.height })
      .then(({ data }) => { if (data) state.sesionUsoId = data; }, () => {});
  }
  if (!window.__heartbeat__) {
    // 02-11-2026 (SQL 146): el latido se manda SOLO si hubo interacción real (clic, tecla, toque, rueda) desde el anterior,
    // con cuántas hubo. Una pestaña abierta sin uso no alarga la sesión ni suma tiempo conectado.
    window.__interacciones__ = 0;
    ['mousedown', 'keydown', 'touchstart', 'wheel'].forEach(ev =>
      window.addEventListener(ev, () => { window.__interacciones__++; }, { passive: true, capture: true }));
    const latido = () => {
      const n = window.__interacciones__; if (!n || !state.sesionUsoId) return;
      window.__interacciones__ = 0;
      try { supabaseClient.rpc('marcar_actividad', { p_vista: state.vistaActual || null }); } catch (e) {}
      supabaseClient.rpc('latido_sesion_uso', { p_id: state.sesionUsoId, p_vista: state.vistaActual || null, p_interacciones: n })
        .then(({ data, error }) => {
          if (data) state.sesionUsoId = data;
          // Sin el SQL 146 (latido de 3 parámetros): latido anterior
          else if (error && /latido_sesion_uso|PGRST202|function/i.test(error.message || '')) {
            supabaseClient.rpc('latido_sesion_uso', { p_id: state.sesionUsoId, p_vista: state.vistaActual || null })
              .then(r => { if (r.data) state.sesionUsoId = r.data; }, () => {});
          }
        }, () => {});
    };
    window.__heartbeat__ = setInterval(latido, 120000); // cada 2 minutos (solo si hubo actividad)
    // Al cerrar la pestaña: último latido si hubo actividad (la sesión termina ahí aunque no se pulse «Salir»)
    window.addEventListener('pagehide', () => { try { latido(); } catch (e) {} });
  }
  document.getElementById('force-password-overlay').style.display = 'none';
  document.getElementById('login-overlay').style.display = 'none';

  document.getElementById('user-avatar').textContent = initials(state.perfil.nombre_completo);
  document.getElementById('up-nombre').textContent = state.perfil.nombre_completo;
  document.getElementById('up-correo').textContent = (state.user && state.user.email) || '';
  // Subgerente de Relacionamiento (SQL 107): en la BD es Jefe de Área + su subgerencia (perfil_subgerencias)
  state.subgerencia = null;
  try {
    const { data: sg } = await supabaseClient.from('perfil_subgerencias').select('subgerencia').eq('perfil_id', state.user.id).maybeSingle();
    if (sg && sg.subgerencia && esJefeAreaPerfil_(state.perfil.perfil)) state.subgerencia = sg.subgerencia;
  } catch (e) { /* sin el SQL 107: perfiles de siempre */ }
  // «Ver como… › Modo Subgerente» (Administrador)
  if (state.simulacion && state.simulacion.subgerencia) state.subgerencia = state.simulacion.subgerencia;
  // Gestor de Relacionamiento Territorial (SQL 119): Jefe de Área + perfil_gestor_territorial
  state.esGRT = false;
  if (!state.subgerencia && esJefeAreaPerfil_(state.perfil.perfil)) {
    try {
      const { data: g } = await supabaseClient.from('perfil_gestor_territorial').select('perfil_id').eq('perfil_id', state.user.id).maybeSingle();
      state.esGRT = !!g && !state.simulacion;
    } catch (e) { /* sin el SQL 119 */ }
  }
  if (state.simulacion && state.simulacion.grt) state.esGRT = true;
  // Asociación de Agricultores (SQL 129): Visor + perfil_asociacion → solo el menú 🌾 Agricultores
  state.asociacion = null;
  if (state.perfil.perfil === 'Visor' && !state.simulacion) {
    try {
      const { data: a } = await supabaseClient.from('perfil_asociacion').select('asociacion').eq('perfil_id', state.user.id).maybeSingle();
      if (a && a.asociacion) state.asociacion = a.asociacion;
    } catch (e) { /* sin el SQL 129 */ }
  }
  if (state.simulacion && state.simulacion.asociacion) state.asociacion = state.simulacion.asociacion;
  // Perfil SSO (SQL 184): Visor + perfil_sso → solo Planificador gráfico, Tablero y Gestión de Recursos (consulta)
  state.sso = false;
  if (state.perfil.perfil === 'Visor' && !state.asociacion && !state.simulacion) {
    try {
      const { data: s } = await supabaseClient.from('perfil_sso').select('perfil_id').eq('perfil_id', state.user.id).maybeSingle();
      state.sso = !!s;
    } catch (e) { /* sin el SQL 184 */ }
  }
  if (state.simulacion && state.simulacion.sso) state.sso = true;   // «Ver como… › Modo SSO» (Administrador)
  // Supervisor de empresa (SQL 195): Visor + perfil_supervisor → solo Turnos y Bitácora de SU empresa en SUS áreas (consulta)
  state.supervisor = null; state.supIds = null;
  if (state.perfil.perfil === 'Visor' && !state.asociacion && !state.sso && !state.simulacion) {
    try {
      const { data: su } = await supabaseClient.from('perfil_supervisor').select('empresa_id, empresas(nombre)').eq('perfil_id', state.user.id).maybeSingle();
      if (su) {
        state.supervisor = { empresa_id: su.empresa_id, empresa: (su.empresas && su.empresas.nombre) || 'Empresa' };
        const { data: ids } = await supabaseClient.rpc('bit_recursos_supervisados');
        state.supIds = new Set((ids || []).map(x => String(typeof x === 'object' && x ? Object.values(x)[0] : x)));
      }
    } catch (e) { /* sin el SQL 195 */ }
  }
  // «Ver como… › 👷 Modo Supervisor» (Administrador): la empresa elegida; sus recursos (state.supIds) los calcula cargarAsignacionSimulada_ (js/02)
  if (state.simulacion && state.simulacion.supervisor) state.supervisor = Object.assign({}, state.simulacion.supervisor);
  document.body.classList.toggle('es-supervisor', !!state.supervisor);
  document.body.classList.toggle('es-sso', !!state.sso);
  document.body.classList.toggle('es-asociacion', !!state.asociacion);
  document.body.classList.toggle('es-subgerente', !!state.subgerencia);
  document.getElementById('up-rol').textContent = nombrePerfilVisible_(state.perfil.perfil, state.subgerencia);


  // Capas iniciales por perfil. GRD: SOLO Límite Comunal activo; todo lo demás apagado.
  // Otros perfiles: Áreas Pobladas encendida como referencia (comportamiento previo).
  if (perfilArranqueMinimo_()) {
    state.limiteComunalOn = true;
    state.layersOn.__areasPobladas = false;
    state.areasLayersOn = { fundosCmpc: false, areaRelacionamiento: false, recursosDisponibles: false };
    state.alertaLayersOn = { verde: false, amarilla: false, roja: false };
    state.patrullajeLayerOn = false;
  } else {
    state.layersOn.__areasPobladas = false;
  }

  const puedeEditar = ['GRD','Administrador','Jefe de Área Relacionamiento'].includes(state.perfil.perfil);
  // btn-editor-toggle eliminado del DOM — función asumida por btn-planificar
  // btn-alerta-rapida eliminado del DOM
  // El botón Planificar lo controla actualizarBotonPlanificar_() (solo en Modo Planificación).
  // Modo edición gráfica de recursos del área: EXCLUSIVO del perfil Administrador.
  // "Recursos del Área" se quitó del menú Planificar (06-10-2026): crear, editar,
  // mover y eliminar recursos se hace ahora en la pestaña 🧭 Planificador.
  const itemRecArea = document.getElementById('plan-recursos-area');
  if (itemRecArea) itemRecArea.style.display = 'none';
  // Propagación escalonada del copamiento: Administrador, Jefe de Área y GRD.
  const itemProp = document.getElementById('plan-propagar-copamiento');
  if (itemProp) itemProp.style.display = puedePropagar_() ? 'flex' : 'none';
  // btn-recursos-area-rapido eliminado del DOM
  document.getElementById('tab-admin').style.display = state.perfil.perfil === 'Administrador' ? '' : 'none';
  document.getElementById('tab-patrullajes').style.display = state.perfil.perfil === 'Administrador' ? '' : 'none';   // 13-12-2026: el Jefe de Área ya no la ve (MENUS_SIN_JEFE, js/15)
  { const tt = document.getElementById('tab-turnos'); if (tt) tt.style.display = puedeGestionarTurnos_() || esSupervisor_() ? '' : 'none'; }
  // Permisos por usuario (SQL 83): restringen menús, opciones y capas.
  await cargarMisPermisos_();
  // Delegados de prevención por área (SQL 185): el delegado programa 👥 Turnos de Gestores de su área aunque no sea Jefe
  state.esDelegadoPrev = false;
  try {
    const { data: dp, error: eDp } = await supabaseClient.rpc('delegados_prevencion');
    if (!eDp) { state.tgDelegados = dp || []; state.esDelegadoPrev = !state.simulacion && (dp || []).some(d => d.perfil_id === state.user.id); }
  } catch (e) { /* sin el SQL 185 */ }
  aplicarPermisosMenu_();
  // 🆕 Novedades del sistema (js/40): una vez por usuario, lo nuevo para su perfil
  setTimeout(() => { if (typeof mostrarNovedadesAlIngresar_ === 'function') mostrarNovedadesAlIngresar_(); }, 2500);
  // Los botones de Usuarios, Instituciones, Resumen General, Planificación
  // Previa, Recursos del Área y Catálogo salieron de la barra lateral: se
  // administran desde el panel de Administración.

  const fInst = document.getElementById('f-institucion');
  fInst.innerHTML = '';
  state.instituciones.forEach(i => {
    const opt = document.createElement('option');
    opt.value = i.id; opt.textContent = i.nombre;
    fInst.appendChild(opt);
  });
  // Punto de Control solo se habilita para instituciones de control (coincidencia flexible)
  fInst.addEventListener('change', actualizarTipoRecursoPorInstitucion_);
  actualizarTipoRecursoPorInstitucion_();

  const comunaSelect = document.getElementById('comuna-select');
  const comunaBadge = document.getElementById('comuna-badge');
  comunaSelect.innerHTML = '';

  function poblarSelectPorComunas(listaComunas) {
    // Grupo de FAVORITAS al inicio (si el usuario tiene alguna dentro de su lista)
    const favSet = state.comunasFavoritas || new Set();
    const favoritas = listaComunas.filter(c => favSet.has(c.id));
    if (favoritas.length > 0) {
      const grupoFav = document.createElement('optgroup');
      grupoFav.label = '⭐ Favoritas';
      favoritas.sort((a, b) => a.comuna.localeCompare(b.comuna)).forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id; opt.textContent = '⭐ ' + c.comuna + ' (' + c.provincia + ')';
        grupoFav.appendChild(opt);
      });
      comunaSelect.appendChild(grupoFav);
    }
    const porRegion = {};
    listaComunas.forEach(c => { (porRegion[c.region] = porRegion[c.region] || []).push(c); });
    Object.keys(porRegion).sort().forEach(region => {
      const grupo = document.createElement('optgroup');
      grupo.label = region;
      porRegion[region].sort((a, b) => a.comuna.localeCompare(b.comuna)).forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id; opt.textContent = c.comuna + ' (' + c.provincia + ')';
        grupo.appendChild(opt);
      });
      comunaSelect.appendChild(grupo);
    });
  }

  if (state.perfil.perfil === 'Administrador') {
    comunaSelect.style.display = 'block';
    comunaBadge.style.display = 'none';
    const optVacia = document.createElement('option');
    optVacia.value = ''; optVacia.textContent = '— Selecciona una comuna —';
    comunaSelect.appendChild(optVacia);
    poblarSelectPorComunas(state.comunas);
    comunaSelect.value = '';
    comunaSelect.onchange = () => {
      if (!comunaSelect.value) return;
      if (hayModoTrabajoActivo_()) { comunaSelect.value = state.activeComunaId || ''; mostrarToast_('🔒 Termina o cancela ' + nombreModoTrabajo_() + ' antes de cambiar de comuna.'); return; }
      ocultarEstadoSinComuna_();
      setActiveComuna(comunaSelect.value, true);
    };
    mostrarEstadoSinComuna_();
  } else {
    if (state.simulacion) {
      // Modo "Ver como…": comunas/áreas elegidas por el Administrador en vez de perfil_comunas/perfil_areas
      await cargarAsignacionSimulada_();
    } else {
      const { data: misComunas } = await supabaseClient.from('perfil_comunas').select('comuna_id').eq('perfil_id', state.user.id);
      state.misComunaIds = (misComunas || []).map(r => r.comuna_id);
      const { data: misAreas } = await supabaseClient.from('perfil_areas').select('area, id_area').eq('perfil_id', state.user.id);
      state.misAreasIds = (misAreas || []).map(r => r.area);
      // ID homologado de cada área del usuario (SQL 156: 1..16, el mismo de recursos, rutas y catálogo)
      state.misAreaNums = (misAreas || []).map(r => Number(r.id_area)).filter(n => n > 0);
      // Subgerente: sus comunas = las de todas las áreas de su subgerencia (Comunas por área, SQL 94)
      if (state.subgerencia && state.misAreasIds.length) {
        try {
          const claves = new Set(state.misAreasIds.map(a => plNorm_(a).replace(/[^A-Z0-9]/g, '')));
          const { data: ac } = await supabaseClient.from('v_area_comunas_admin').select('area_norm, id_comuna');
          const idsCom = new Set((ac || []).filter(x => claves.has(String(x.area_norm || '').toUpperCase())).map(x => Number(x.id_comuna)));
          const slugs = state.comunas.filter(c => idsCom.has(Number(c.id_comuna))).map(c => c.id);
          state.misComunaIds = [...new Set(state.misComunaIds.concat(slugs))];
        } catch (e) { /* solo sus comunas asignadas */ }
      }
    }
    // Los menús que dependen de las ÁREAS del usuario (🌾 Agricultores: Victoria, Collipulli y Lumaco) se recalculan
    // ahora que perfil_areas ya está cargado: la primera pasada de aplicarPermisosMenu_ corre antes y los dejaba ocultos.
    aplicarPermisosMenu_();
    poblarSelectorArea_();
    const listaComunas = state.comunas.filter(c => state.misComunaIds.includes(c.id));
    const perfil = state.perfil.perfil;
    const puedeElegirComuna = (perfil === 'Jefe de Área Relacionamiento') && listaComunas.length > 1;

    if (puedeElegirComuna) {
      comunaSelect.style.display = 'block';
      comunaBadge.style.display = 'none';
      poblarSelectPorComunas(listaComunas);
      comunaSelect.value = listaComunas[0].id;
      comunaSelect.onchange = () => {
        if (hayModoTrabajoActivo_()) { comunaSelect.value = state.activeComunaId; mostrarToast_('🔒 Termina o cancela ' + nombreModoTrabajo_() + ' antes de cambiar de comuna.'); return; }
        setActiveComuna(comunaSelect.value);
      };
      setActiveComuna(listaComunas[0].id, true);
    } else {
      // GRD, Visor y cualquier otro: solo badge, nunca selector
      comunaSelect.style.display = 'none';
      comunaBadge.style.display = 'flex';
      setActiveComuna(listaComunas[0] ? listaComunas[0].id : state.perfil.comuna_id, true);
    }
  }

  renderBasemapPanel();
  renderTab(state.activeTab);
  loadAreaLayers_();
  loadPatrullajeLayer_();
  cargarCapasAlertaGlobales_();
  cargarLimitesMultiComuna_(); // varias comunas: límites de todas, activa resaltada
  // Vista inicial: Dashboard (el mapa queda listo pero oculto hasta ir a su pestaña).
  // El Subgerente de Relacionamiento entra directo a su tablero de 📈 Seguimiento.
  // El Perfil SSO entra directo al Planificador gráfico de Recursos (sus únicos menús: Planificador, Tablero y Gestión).
  // El Supervisor de empresa (SQL 195) entra a 📋 Bitácora › Aperturas (sus menús: Turnos y Bitácora).
  mostrarVista_(esAsociacion_() ? 'agricultores' : esSSO_() ? 'planificador' : esSupervisor_() ? 'bitacora' : esSubgerente_() ? 'seguimiento' : 'dashboard');
  iniciarSincronizacionDiaria_();
  renderSimulacionPerfil_();
}


/* ☑️ SELECTOR MÚLTIPLE (22-10-2026) ──────────────────────────────────────────────────────────────────────────────────────
 * Convierte un <select> de filtro en un desplegable con casillas para elegir VARIOS valores (p. ej. dos tipos de recurso).
 * El <select> original queda oculto y sigue siendo la fuente de las opciones (los módulos lo repueblan como siempre):
 *   · valoresSel_(id)  → arreglo con lo elegido ([] = todos);   · pasaSel_(id, v) → true si v pasa el filtro;
 *   · actualizarSel_(id) → rehace la lista tras cambiar las opciones (también lo hace solo, con un MutationObserver).
 * Compatibilidad: sel.value devuelve el PRIMER valor elegido; asignar '' limpia la selección; asignar un valor que no está
 * elegido deja solo ese (p. ej. clic en la tarjeta de un tipo). Al cambiar, se dispara 'change' en el <select>. */
const SEL_VALUE_ = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
function selMultiple_(id, nombrePlural) {
  const sel = typeof id === 'string' ? document.getElementById(id) : id;
  if (!sel || sel._msel) return sel;
  const w = document.createElement('div'); w.className = 'msel';
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = (sel.className || '') + ' msel-btn'; btn.title = sel.title || '';
  btn.style.cssText = sel.style.cssText;
  const pop = document.createElement('div'); pop.className = 'msel-pop'; pop.hidden = true;
  w.appendChild(btn); w.appendChild(pop);
  sel.parentNode.insertBefore(w, sel); w.appendChild(sel); sel.style.display = 'none';
  const m = sel._msel = { valores: [], btn, pop, nombre: nombrePlural || 'elegidos', q: '' };
  Object.defineProperty(sel, 'value', {
    configurable: true,
    get() { return SEL_VALUE_.get.call(this); },
    set(v) {
      v = v == null ? '' : String(v);
      if (!v) m.valores = []; else if (!m.valores.includes(v)) m.valores = [v];
      SEL_VALUE_.set.call(this, m.valores[0] || '');
      pintarSel_(sel);
    },
  });
  btn.addEventListener('click', e => {
    e.stopPropagation();
    const abrir = pop.hidden;
    document.querySelectorAll('.msel-pop').forEach(p => { p.hidden = true; });
    pop.hidden = !abrir;
    if (abrir) { const q = pop.querySelector('.msel-q'); if (q) q.focus(); }
  });
  pop.addEventListener('click', e => e.stopPropagation());
  pop.addEventListener('input', e => {
    if (!e.target.classList.contains('msel-q')) return;
    m.q = normalizarBusqueda_(e.target.value || '');
    pop.querySelectorAll('.msel-lista label').forEach(l => { l.style.display = !m.q || normalizarBusqueda_(l.textContent).includes(m.q) ? '' : 'none'; });
  });
  pop.addEventListener('change', e => {
    const c = e.target; if (c.type !== 'checkbox') return;
    if (c.hasAttribute('data-msel-todos')) m.valores = [];
    else m.valores = [...pop.querySelectorAll('.msel-lista input:checked')].map(x => x.value);
    SEL_VALUE_.set.call(sel, m.valores[0] || '');
    pintarSel_(sel, true);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  if (window.MutationObserver) new MutationObserver(() => pintarSel_(sel)).observe(sel, { childList: true });
  if (!window.__mselCierre__) {
    window.__mselCierre__ = true;
    document.addEventListener('click', () => document.querySelectorAll('.msel-pop').forEach(p => { p.hidden = true; }));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.msel-pop').forEach(p => { p.hidden = true; }); });
  }
  pintarSel_(sel);
  return sel;
}
/** Dibuja el botón y la lista de casillas (descarta lo elegido que ya no existe entre las opciones). */
function pintarSel_(sel, conservarPop) {
  const m = sel && sel._msel; if (!m) return;
  const ops = [...sel.options].filter(o => o.value !== '');
  m.valores = m.valores.filter(v => ops.some(o => o.value === v));
  if (SEL_VALUE_.get.call(sel) !== (m.valores[0] || '')) SEL_VALUE_.set.call(sel, m.valores[0] || '');
  const todos = ([...sel.options].find(o => o.value === '') || {}).text || 'Todos';
  const txt = !m.valores.length ? todos : m.valores.length === 1 ? (ops.find(o => o.value === m.valores[0]) || {}).text : m.valores.length + ' ' + m.nombre;
  m.btn.innerHTML = '<span>' + escapeHtml_(txt || todos) + '</span><i>▾</i>';
  m.btn.classList.toggle('activo', !!m.valores.length);
  sel.classList.toggle('activo', !!m.valores.length);
  if (conservarPop) {   // tras un clic: solo se actualiza la casilla «Todos»
    const t = m.pop.querySelector('[data-msel-todos]'); if (t) t.checked = !m.valores.length;
    return;
  }
  m.pop.innerHTML = (ops.length > 8 ? '<input class="msel-q" placeholder="Buscar…" value="">' : '') +
    '<label class="msel-todos"><input type="checkbox" data-msel-todos' + (m.valores.length ? '' : ' checked') + '> ' + escapeHtml_(todos) + '</label>' +
    '<div class="msel-lista">' + ops.map(o => '<label><input type="checkbox" value="' + escapeHtml_(o.value) + '"' + (m.valores.includes(o.value) ? ' checked' : '') + '> ' + escapeHtml_(o.text) + '</label>').join('') + '</div>';
  m.q = '';
}
function actualizarSel_(id) { pintarSel_(typeof id === 'string' ? document.getElementById(id) : id); }
function valoresSel_(id) {
  const sel = typeof id === 'string' ? document.getElementById(id) : id;
  if (!sel) return [];
  if (sel._msel) return sel._msel.valores.slice();
  return sel.value ? [sel.value] : [];
}
function pasaSel_(id, v) { const vs = valoresSel_(id); return !vs.length || vs.includes(v); }
/** Fija lo elegido desde el código (p. ej. clic en una tarjeta) y avisa con 'change'. */
function fijarValoresSel_(id, valores) {
  const sel = typeof id === 'string' ? document.getElementById(id) : id; if (!sel) return;
  if (!sel._msel) { sel.value = (valores && valores[0]) || ''; sel.dispatchEvent(new Event('change', { bubbles: true })); return; }
  sel._msel.valores = (valores || []).map(String);
  SEL_VALUE_.set.call(sel, sel._msel.valores[0] || '');
  pintarSel_(sel);
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

/* ── Seguridad del navegador (auditoría 03 · X1, 08-12-2026) ─────────────────────────────────────────────────────────────
 * Reglas: todo valor que no sea una constante del código va con escapeHtml_ (js/29) al armar HTML; los colores dentro de
 * style="…" van con colorSeguro_; nada de onclick= / onerror= en línea (addEventListener + data-*).
 * colorSeguro_: un color dentro de style="…" NO se escapa: se VALIDA. escapeHtml_ evita salir del atributo, pero no evita
 * «red;background-image:url(…)». Acepta #RGB y #RRGGBB; cualquier otra cosa → el respaldo. */
function colorSeguro_(c, respaldo) {
  const s = String(c == null ? '' : c).trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : (respaldo || '#64748B');
}

/* firmaArchivo_: el tipo REAL de un archivo por sus primeros bytes (el nombre, la extensión y file.type los decide quien sube).
 * Devuelve { mime, ext } o null si no es un tipo conocido. */
async function firmaArchivo_(archivo) {
  const b = new Uint8Array(await archivo.slice(0, 16).arrayBuffer());
  const hay = (pos, bytes) => bytes.every((x, i) => b[pos + i] === x);
  const txt = (pos, s) => hay(pos, Array.from(s, ch => ch.charCodeAt(0)));
  if (hay(0, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return { mime: 'image/png', ext: 'png' };
  if (hay(0, [0xFF, 0xD8, 0xFF])) return { mime: 'image/jpeg', ext: 'jpg' };
  if (txt(0, 'RIFF') && txt(8, 'WEBP')) return { mime: 'image/webp', ext: 'webp' };
  if (txt(0, '%PDF-')) return { mime: 'application/pdf', ext: 'pdf' };
  if (txt(4, 'ftyp') && ['heic', 'heix', 'mif1', 'heif'].some(m => txt(8, m))) return { mime: 'image/heic', ext: 'heic' };
  if (hay(0, [0x50, 0x4B, 0x03, 0x04])) return { mime: 'application/zip', ext: 'zip' };   // xlsx, kmz
  return null;
}

/* Respaldo de imágenes que no cargan, SIN onerror en línea (la CSP lo bloquea y un dato concatenado ahí se ejecuta):
 *   <img … data-al-fallar="ocultar">                     → se oculta
 *   <img … data-al-fallar="quitar">                      → se elimina
 *   <img … data-al-fallar="punto" data-color="#RRGGBB">  → el contenedor queda con un punto de ese color
 *   <img … data-al-fallar="sfdot" data-color="#RRGGBB">  → la imagen se reemplaza por <span class="sf-dot">
 * «error» no burbujea: se escucha en fase de captura. */
document.addEventListener('error', ev => {
  const im = ev.target;
  if (!(im instanceof HTMLImageElement) || !im.dataset.alFallar) return;
  const color = colorSeguro_(im.dataset.color);
  const modo = im.dataset.alFallar;
  if (modo === 'ocultar') im.style.display = 'none';
  else if (modo === 'quitar') im.remove();
  else if (modo === 'punto' && im.parentElement) {
    const d = document.createElement('div');
    d.style.cssText = 'width:10px;height:10px;border-radius:50%;background:' + color;
    im.parentElement.replaceChildren(d);
  } else if (modo === 'sfdot') {
    const s = document.createElement('span'); s.className = 'sf-dot'; s.style.background = color;
    im.replaceWith(s);
  }
}, true);
