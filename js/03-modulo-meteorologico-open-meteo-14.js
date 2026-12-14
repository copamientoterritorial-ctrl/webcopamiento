/* ==================== MÓDULO METEOROLÓGICO (Open-Meteo, 14 días, horario) ==================== */
state.meteoComparadas = [];   // [{id, comuna, lat, lng, color}]
const METEO_COLORES = ['#2563EB', '#DC2626', '#16A34A', '#7C3AED', '#EA580C'];
const meteoCharts = {};

function destruirChartMeteo_(k) { if (meteoCharts[k]) { meteoCharts[k].destroy(); delete meteoCharts[k]; } }

// Coordenadas de una comuna (centroide desde v_comunas_centro; fallback al límite dibujado)
async function coordsComuna_(comunaId) {
  try {
    if (comunaId === state.activeComunaId && limiteLayer.getBounds && limiteLayer.getBounds().isValid()) {
      const c = limiteLayer.getBounds().getCenter(); return { lat: c.lat, lng: c.lng };
    }
  } catch (e) {}
  const { data } = await supabaseClient.from('v_comunas_centro').select('lat, lng').eq('id', comunaId).maybeSingle();
  if (data && data.lat != null) return { lat: data.lat, lng: data.lng };
  return { lat: -38.0, lng: -72.5 };
}


// ═══════════════════════════════════════════════════════
// MODAL METEOROLOGÍA HORARIA — gráfico T°, HR, Viento
// ═══════════════════════════════════════════════════════
let meteoHorariaChart_ = null;
let meteo7DiasChart_   = null;
let meteoModalAmpliado_ = false;

async function abrirMeteoHoraria_() {
  const overlay = document.getElementById('meteo-horaria-overlay');
  if (!overlay) return;
  overlay.classList.add('show');

  const cfg = state.comunas.find(c => c.id === state.activeComunaId);
  const nombreComuna = cfg ? cfg.comuna : '—';
  document.getElementById('meteo-horaria-subtitulo').textContent = '— ' + nombreComuna;
  document.getElementById('meteo-horaria-cargando').style.display = 'block';
  document.getElementById('meteo-horaria-chart-wrap').style.display = 'none';
  document.getElementById('meteo-horaria-error').style.display = 'none';

  let coords;
  try {
    coords = await coordsComuna_(state.activeComunaId);
  } catch(e) {
    try { const c = map.getCenter(); coords = { lat: c.lat, lng: c.lng }; }
    catch(e2) { coords = { lat: -38.0, lng: -72.5 }; }
  }
  if (!coords || coords.lat == null) {
    document.getElementById('meteo-horaria-cargando').style.display = 'none';
    document.getElementById('meteo-horaria-error').style.display = 'block';
    return;
  }

  try {
    const data = await fetchMeteo_(coords.lat, coords.lng);
    if (data._respaldo && typeof mostrarToast_ === 'function') mostrarToast_('⚠️ ' + meteoTxtRespaldo_(data));
    const h = data.hourly; const d = data.daily;

    // ── Gráfico 1: Evolución HORARIA hoy ──────────────────────────────────
    // 04-12-2026: «hoy» en hora de Chile (antes toISOString = UTC: desde las 21:00 mostraba el día siguiente)
    const idx = meteoIdxHoy_(h);
    const labelsH  = idx.map(i => h.time[i].slice(11, 16));
    const temp     = idx.map(i => h.temperature_2m[i]);
    const hum      = idx.map(i => h.relative_humidity_2m[i]);
    const viento   = idx.map(i => h.wind_speed_10m[i]);
    const rafaga   = idx.map(i => h.wind_gusts_10m[i]);
    const UMBRAL   = 10;

    document.getElementById('meteo-horaria-cargando').style.display = 'none';
    document.getElementById('meteo-horaria-chart-wrap').style.display = 'block';
    if (meteoHorariaChart_) { meteoHorariaChart_.destroy(); meteoHorariaChart_ = null; }

    meteoHorariaChart_ = new Chart(
      document.getElementById('meteo-horaria-canvas').getContext('2d'), {
      data: { labels: labelsH, datasets: [
        { type:'line', label:'HR (%)', data:hum, borderColor:'#3B82F6', yAxisID:'yL',
          tension:.4, pointRadius:2, borderWidth:2, fill:false },
        { type:'line', label:'Ráfaga (km/h)', data:rafaga, borderColor:'#F97316', yAxisID:'yL',
          tension:.4, pointRadius:0, borderWidth:1.8, borderDash:[6,3], fill:false },
        { type:'line', label:'T° (°C)', data:temp, borderColor:'#EF4444', yAxisID:'yL',
          tension:.4, pointRadius:3, borderWidth:2, fill:false,
          pointBackgroundColor:'#EF4444' },
        { type:'line', label:'Viento (km/h)', data:viento, borderColor:'#22C55E', yAxisID:'yL',
          tension:.4, pointRadius:2, borderWidth:2, fill:false },
        { type:'line', label:'Umbral 10 km/h', data:labelsH.map(()=>UMBRAL),
          borderColor:'rgba(239,68,68,0.45)', borderDash:[5,4], borderWidth:1.5,
          pointRadius:0, yAxisID:'yL', fill:false },
        { type:'line', label:'_hr_r', data:hum, borderColor:'transparent',
          yAxisID:'yR', pointRadius:0, borderWidth:0, fill:false },
      ]},
      options: {
        responsive:true, maintainAspectRatio:false,
        interaction:{ mode:'index', intersect:false },
        plugins:{
          legend:{ position:'top', labels:{ usePointStyle:true, pointStyle:'circle',
            padding:12, font:{size:11}, filter: i => !['Umbral 10 km/h','_hr_r'].includes(i.text) }},
          tooltip:{ callbacks:{ label: c2 => {
            if (['_hr_r','Umbral 10 km/h'].includes(c2.dataset.label)) return null;
            return ' '+c2.dataset.label+': '+(c2.parsed.y!=null?c2.parsed.y.toFixed(1):'—');
          }}},
          meteoAhora: meteoIndiceAhora_(labelsH)
        },
        scales:{
          x:{ grid:{color:'rgba(0,0,0,0.05)'}, ticks:{font:{size:10}, maxRotation:0, maxTicksLimit:12} },
          yL:{ position:'left', grid:{color:'rgba(0,0,0,0.05)'}, ticks:{font:{size:10}}, suggestedMin:0 },
          yR:{ position:'right', grid:{drawOnChartArea:false},
            ticks:{font:{size:10}, callback:v=>v+'%'}, suggestedMin:0, suggestedMax:100 }
        }
      },
      plugins: [meteoPluginAhora_]
    });
    meteoTickAhora_();

    // ── Gráfico 2: Próximos 7 DÍAS ────────────────────────────────────────
    const dias7   = d.time.slice(0, 7);
    const labelsD = dias7.map(t => {
      const f = new Date(t+'T12:00'); const ds=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
      return ds[f.getDay()]+' '+String(f.getDate()).padStart(2,'0')+'/'+String(f.getMonth()+1).padStart(2,'0');
    });
    const tMax  = d.temperature_2m_max.slice(0,7);
    const tMin  = d.temperature_2m_min.slice(0,7);
    const vMax  = d.wind_speed_10m_max.slice(0,7);
    const rMax  = d.wind_gusts_10m_max.slice(0,7);
    const hMax  = d.relative_humidity_2m_max.slice(0,7);

    if (meteo7DiasChart_) { meteo7DiasChart_.destroy(); meteo7DiasChart_ = null; }
    meteo7DiasChart_ = new Chart(
      document.getElementById('meteo-7dias-canvas').getContext('2d'), {
      data: { labels: labelsD, datasets: [
        { type:'line', label:'T° Máx (°C)', data:tMax, borderColor:'#EF4444',
          backgroundColor:'rgba(239,68,68,0.08)', fill:true, tension:.4, pointRadius:4,
          borderWidth:2, pointBackgroundColor:'#EF4444', yAxisID:'yL' },
        { type:'line', label:'T° Mín (°C)', data:tMin, borderColor:'#3B82F6',
          backgroundColor:'rgba(59,130,246,0.08)', fill:true, tension:.4, pointRadius:4,
          borderWidth:2, borderDash:[4,3], pointBackgroundColor:'#3B82F6', yAxisID:'yL' },
        { type:'line', label:'Viento Máx (km/h)', data:vMax, borderColor:'#22C55E',
          backgroundColor:'rgba(34,197,94,0.08)', fill:true, tension:.4, pointRadius:4,
          borderWidth:2, pointBackgroundColor:'#22C55E', yAxisID:'yL' },
        { type:'line', label:'Ráfaga Máx (km/h)', data:rMax, borderColor:'#F97316',
          backgroundColor:'rgba(249,115,22,0.08)', fill:true, tension:.4, pointRadius:4,
          borderWidth:2, borderDash:[5,3], pointBackgroundColor:'#F97316', yAxisID:'yL' },
        { type:'line', label:'HR Máx (%)', data:hMax, borderColor:'#A855F7',
          borderDash:[5,3], tension:.4, pointRadius:3, borderWidth:1.8, yAxisID:'yR', fill:false },
      ]},
      options: {
        responsive:true, maintainAspectRatio:false,
        interaction:{ mode:'index', intersect:false },
        plugins:{
          legend:{ position:'top', labels:{ usePointStyle:true, pointStyle:'circle',
            padding:12, font:{size:11} }},
          tooltip:{ callbacks:{ label: c2 =>
            ' '+c2.dataset.label+': '+(c2.parsed.y!=null?c2.parsed.y.toFixed(1):'—')
          }}
        },
        scales:{
          x:{ grid:{color:'rgba(0,0,0,0.05)'}, ticks:{font:{size:11}} },
          yL:{ position:'left', grid:{color:'rgba(0,0,0,0.05)'}, ticks:{font:{size:10}}, suggestedMin:0 },
          yR:{ position:'right', grid:{drawOnChartArea:false},
            ticks:{font:{size:10}, callback:v=>v+'%'}, suggestedMin:0, suggestedMax:100 }
        }
      }
    });

  } catch (e) {
    document.getElementById('meteo-horaria-cargando').style.display = 'none';
    document.getElementById('meteo-horaria-error').style.display = 'block';
    console.error('meteo horaria:', e);
  }
}

function cerrarMeteoHoraria_() {
  document.getElementById('meteo-horaria-overlay').classList.remove('show');
  // restaurar tamaño si estaba ampliado
  if (meteoModalAmpliado_) toggleMeteoAmpliar_();
}
// Ventana «Fuente de datos» del tablero de meteorología (botón ℹ️ junto a «Fuente: Open-Meteo API»)
function abrirFuenteMeteo_() { document.getElementById('meteo-fuente-overlay').classList.add('show'); }
function cerrarFuenteMeteo_() { document.getElementById('meteo-fuente-overlay').classList.remove('show'); }

function toggleMeteoAmpliar_() {
  meteoModalAmpliado_ = !meteoModalAmpliado_;
  const card = document.getElementById('meteo-modal-inner');
  const btn  = document.getElementById('btn-meteo-ampliar');
  if (meteoModalAmpliado_) {
    card.style.maxWidth = '100vw'; card.style.width = '100vw';
    card.style.borderRadius = '0'; btn.textContent = '🗗';
    btn.title = 'Reducir';
  } else {
    card.style.maxWidth = '960px'; card.style.width = '96vw';
    card.style.borderRadius = ''; btn.textContent = '⛶';
    btn.title = 'Ampliar';
  }
  setTimeout(() => {
    if (meteoHorariaChart_) meteoHorariaChart_.resize();
    if (meteo7DiasChart_)   meteo7DiasChart_.resize();
  }, 150);
}
/* 01-12-2026 · RESPALDO DEL PRONÓSTICO (Open-Meteo respondió 503 «The service is overloaded»):
 *   1) hasta 3 intentos (esperas de 1,5 s y 4 s) si falla la red o responde 429 / 5xx;
 *   2) cada respuesta buena se guarda en localStorage (`meteo_respaldo_v1`, máx. METEO_RESPALDO_MAX puntos, los más recientes);
 *   3) si todos los intentos fallan, se usa la copia guardada del mismo punto (≤ METEO_RESPALDO_HORAS), recortada desde HOY
 *      (los días / horas ya pasados se quitan y «ahora» = la hora vigente del pronóstico guardado). La copia trae `_respaldo = { t, motivo }`
 *      para que la pantalla avise su antigüedad. Sin copia, el error sigue como antes. */
const METEO_RESPALDO_KEY = 'meteo_respaldo_v1', METEO_RESPALDO_MAX = 12, METEO_RESPALDO_HORAS = 96;
const meteoClavePunto_ = (lat, lng) => Number(lat).toFixed(2) + ',' + Number(lng).toFixed(2);
function meteoLeerRespaldos_() { try { return JSON.parse(localStorage.getItem(METEO_RESPALDO_KEY) || '{}') || {}; } catch (e) { return {}; } }
function meteoGuardarRespaldo_(lat, lng, d) {
  const todos = meteoLeerRespaldos_();
  todos[meteoClavePunto_(lat, lng)] = { t: Date.now(), d };
  let claves = Object.keys(todos).sort((a, b) => todos[b].t - todos[a].t);
  claves.slice(METEO_RESPALDO_MAX).forEach(k => delete todos[k]);
  claves = claves.slice(0, METEO_RESPALDO_MAX);
  // Si no cabe (cuota del navegador), se van quitando los más antiguos
  while (claves.length) {
    try { localStorage.setItem(METEO_RESPALDO_KEY, JSON.stringify(todos)); return; }
    catch (e) { delete todos[claves.pop()]; }
  }
}
/** Copia guardada recortada desde hoy (fecha de Chile). */
function meteoRecortarDesdeHoy_(d) {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
  const horaAct = hoy + 'T' + new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Santiago', hour: '2-digit' }).slice(0, 2) + ':00';
  const cortar = (blq, desde) => {
    if (!blq || !Array.isArray(blq.time)) return blq;
    const i = Math.max(0, blq.time.findIndex(t => t >= desde));
    const out = {}; Object.keys(blq).forEach(k => { out[k] = Array.isArray(blq[k]) ? blq[k].slice(i) : blq[k]; });
    return out;
  };
  const r = Object.assign({}, d, { daily: cortar(d.daily, hoy), hourly: cortar(d.hourly, hoy + 'T00:00') });
  const h = r.hourly || {}, j = (h.time || []).indexOf(horaAct);
  if (j >= 0) r.current = { time: horaAct, temperature_2m: h.temperature_2m[j], relative_humidity_2m: h.relative_humidity_2m[j], wind_speed_10m: h.wind_speed_10m[j],
    wind_gusts_10m: h.wind_gusts_10m[j], wind_direction_10m: h.wind_direction_10m[j], precipitation: h.precipitation ? h.precipitation[j] : null };
  return r;
}
/** Texto del aviso cuando el pronóstico viene del respaldo. */
function meteoTxtRespaldo_(d) {
  if (!d || !d._respaldo) return '';
  const min = Math.round((Date.now() - d._respaldo.t) / 60000);
  const hace = min < 90 ? min + ' min' : min < 48 * 60 ? Math.round(min / 60) + ' h' : Math.round(min / 1440) + ' días';
  return 'Open-Meteo no responde (' + d._respaldo.motivo + '): se muestra el último pronóstico guardado, de hace ' + hace +
    ' (' + new Date(d._respaldo.t).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '). Se actualizará solo al volver el servicio.';
}
async function fetchMeteo_(lat, lng) {
  const esperas = [1500, 4000];
  let motivo = '';
  for (let intento = 0; intento <= esperas.length; intento++) {
    try {
      const d = await fetchMeteoDirecto_(lat, lng);
      meteoGuardarRespaldo_(lat, lng, d);
      return d;
    } catch (e) {
      motivo = e.message || String(e);
      const reintentable = !e.status || e.status === 429 || e.status >= 500;
      if (!reintentable || intento === esperas.length) break;
      await new Promise(r => setTimeout(r, esperas[intento]));
    }
  }
  const g = meteoLeerRespaldos_()[meteoClavePunto_(lat, lng)];
  if (g && g.d && Date.now() - g.t <= METEO_RESPALDO_HORAS * 3600000) {
    console.warn('Open-Meteo sin respuesta (' + motivo + '); se usa el respaldo guardado.');
    return Object.assign(meteoRecortarDesdeHoy_(g.d), { _respaldo: { t: g.t, motivo } });
  }
  throw new Error(motivo + (/50[0-9]/.test(motivo) ? ' · el servicio Open-Meteo no está disponible; intenta en unos minutos' : ''));
}
async function fetchMeteoDirecto_(lat, lng) {
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lng +
    '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation' +
    // 21-10-2026: + weather_code, cape, lifted_index y precipitation_probability para la probabilidad de tormentas eléctricas
    '&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,cape,lifted_index,precipitation_probability,precipitation' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,relative_humidity_2m_max,relative_humidity_2m_min,wind_direction_10m_dominant,weather_code,precipitation_probability_max' +
    '&timezone=America%2FSantiago&forecast_days=14';
  const r = await fetch(url);
  if (!r.ok) {
    let razon = ''; try { razon = (await r.json()).reason || ''; } catch (e) {}
    const err = new Error('Open-Meteo HTTP ' + r.status + (razon ? ': ' + razon : '')); err.status = r.status; throw err;
  }
  return r.json();
}

function dirCardinal_(deg) {
  if (deg == null) return '—';
  const d = ['N','NE','E','SE','S','SO','O','NO']; return d[Math.round(deg / 45) % 8];
}
function etiquetaDia_(iso) {
  const f = new Date(iso + 'T12:00:00'); const dias = ['dom','lun','mar','mié','jue','vie','sáb'];
  return dias[f.getDay()] + ' ' + String(f.getDate()).padStart(2,'0') + '/' + String(f.getMonth()+1).padStart(2,'0');
}

// Poblar el selector "Comparar con otra comuna" (una sola vez)
function poblarSelectorComparar_() {
  const sel = document.getElementById('meteo-comparar-select');
  if (!sel || sel.options.length > 1) return;
  const porRegion = {};
  state.comunas.forEach(c => { (porRegion[c.region] = porRegion[c.region] || []).push(c); });
  Object.keys(porRegion).sort().forEach(region => {
    const g = document.createElement('optgroup'); g.label = region;
    porRegion[region].sort((a,b)=>a.comuna.localeCompare(b.comuna)).forEach(c => { const o=document.createElement('option'); o.value=c.id; o.textContent=c.comuna; g.appendChild(o); });
    sel.appendChild(g);
  });
  sel.onchange = async () => {
    const id = sel.value; sel.value = '';
    if (!id) return;
    if (state.meteoComparadas.length >= 4) { mostrarToast_('Máximo 4 comunas a comparar.'); return; }
    if (state.meteoComparadas.some(c => c.id === id)) return;
    const cfg = state.comunas.find(c => c.id === id); if (!cfg) return;
    const coords = await coordsComuna_(id);
    state.meteoComparadas.push({ id, comuna: cfg.comuna, lat: coords.lat, lng: coords.lng });
    cargarMeteoDashboard_(state.comunas.find(c => c.id === comunaDashboard_()) || null);
  };
}
function renderChipsComparadas_() {
  const cont = document.getElementById('meteo-comparadas'); if (!cont) return;
  cont.innerHTML = '';
  state.meteoComparadas.forEach((c, i) => {
    const chip = document.createElement('span'); chip.className = 'comp-chip';
    chip.innerHTML = '<span class="cc-dot" style="background:' + METEO_COLORES[i + 1] + '"></span>' + escapeHtml_(c.comuna) + ' <button title="Quitar">✕</button>';
    chip.querySelector('button').addEventListener('click', () => { state.meteoComparadas.splice(i, 1); cargarMeteoDashboard_(state.comunas.find(x => x.id === comunaDashboard_()) || null); });
    cont.appendChild(chip);
  });
}

/* 🌐 TRES VISIONES DEL TIEMPO (13-11-2026) ──────────────────────────────────────────────────────────────────────────────
 * Pestañas del tablero: 📡 API Meteorología (Open-Meteo, lo de siempre) · 🌬️ Windy (mapa incrustado, centrado en la comuna)
 * · 🇨🇱 DGAC (pronóstico regional oficial de Meteochile: archivos.meteochile.gob.cl/…/pronosticoRegion.php?reg=XX).
 * Windy y la DGAC se cargan solo al abrir su pestaña y se recargan al cambiar de comuna. La pestaña elegida se recuerda. */
state.meteoVision = state.meteoVision || (function () { try { return localStorage.getItem('meteo_vision') || 'api'; } catch (e) { return 'api'; } })();
state.meteoVisionCtx = state.meteoVisionCtx || { lat: -38.0, lng: -72.5, comuna: 'Región (centro)', region: '' };
const MV_DGAC_BASE = 'https://archivos.meteochile.gob.cl/portaldmc/pronosticos/pronosticoRegion.php?reg=';

/** Código de región de Meteochile según el texto de la región de la comuna (o la latitud si no hay texto). */
function mvRegionDgac_(regionTxt, lat) {
  const t = String(regionTxt || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  if (t.includes('HIGGINS')) return '06';
  if (t.includes('MAULE')) return '07';
  if (t.includes('NUBLE')) return '08a';
  if (t.includes('BIO')) return '08b';
  if (t.includes('ARAUCANIA')) return '09';
  if (t.includes('RIOS')) return '10a';
  if (t.includes('LAGOS')) return '10b';
  if (t.includes('AYSEN') || t.includes('AISEN')) return '11';
  const la = Number(lat);
  if (!isFinite(la)) return '09';
  return la > -34.8 ? '06' : la > -36.2 ? '07' : la > -36.9 ? '08a' : la > -37.8 ? '08b'
    : la > -39.5 ? '09' : la > -40.4 ? '10a' : la > -43.7 ? '10b' : '11';
}

function mvUrlWindy_() {
  const c = state.meteoVisionCtx;
  const capa = (document.getElementById('mv-windy-capa') || {}).value || 'wind';
  const modelo = (document.getElementById('mv-windy-modelo') || {}).value || 'ecmwf';
  const lat = Number(c.lat).toFixed(3), lng = Number(c.lng).toFixed(3);
  return 'https://embed.windy.com/embed2.html?lat=' + lat + '&lon=' + lng + '&detailLat=' + lat + '&detailLon=' + lng +
    '&zoom=9&level=surface&overlay=' + capa + '&product=' + modelo + '&menu=&message=true&marker=true&calendar=now&pressure=' +
    '&type=map&location=coordinates&detail=true&metricWind=km%2Fh&metricTemp=%C2%B0C&radarRange=-1';
}

/* 🪁 WINDFINDER (17-11-2026) ─────────────────────────────────────────────────────────────────────────────────────────────
 * El sitio de Windfinder no se deja incrustar (frame-ancestors 'none'), pero su WIDGET oficial de pronóstico sí
 * (www.windfinder.com/widget/forecast/<lugar>, el mismo que arma su generador de widgets). El código del lugar sale de la capa de
 * lugares de su mapa (tilesapicdn.windfinder.com/v3/maps/spots/tile, CORS abierto, sin clave): se piden las teselas alrededor de la
 * comuna y se ofrecen los lugares con pronóstico (etiqueta meteo.wind_fc_wf) ordenados por distancia; el más cercano por defecto.
 * Uso justo de Windfinder: ≤ 3 widgets por página y no en páginas que se recargan solas → aquí 1 widget, solo con la pestaña abierta. */
const MV_WF_TILES = 'https://tilesapicdn.windfinder.com/v3/maps/spots/tile/';
const MV_WF_CACHE = {};
let mvWfTurno = 0;

function mvWfTesela_(lat, lng, z) {
  const n = Math.pow(2, z), lr = lat * Math.PI / 180;
  return { x: Math.floor((lng + 180) / 360 * n), y: Math.floor((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n) };
}
function mvWfKm_(a, b, c, d) {
  const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
/** Lugares de Windfinder con pronóstico cerca de un punto (máx. 10, por distancia). Zoom 10 (±60 km); si no hay, zoom 9. */
async function mvWfLugares_(lat, lng) {
  const k = lat.toFixed(3) + ',' + lng.toFixed(3);
  if (MV_WF_CACHE[k]) return MV_WF_CACHE[k];
  for (const z of [10, 9]) {
    const t = mvWfTesela_(lat, lng, z), pedidos = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      pedidos.push(fetch(MV_WF_TILES + '?x=' + (t.x + dx) + '&y=' + (t.y + dy) + '&z=' + z + '&lang=es')
        .then(r => r.ok ? r.json() : { spots: [] }).catch(() => ({ spots: [] })));
    }
    const vistos = new Set(), lista = [];
    (await Promise.all(pedidos)).forEach(j => (j.spots || []).forEach(s => {
      if (!s.kw || vistos.has(s.kw) || !(s.tags || []).includes('meteo.wind_fc_wf')) return;
      vistos.add(s.kw);
      lista.push({ kw: s.kw, nombre: s.n, km: mvWfKm_(lat, lng, s.lat, s.lon) });
    }));
    if (lista.length) { MV_WF_CACHE[k] = lista.sort((a, b) => a.km - b.km).slice(0, 10); return MV_WF_CACHE[k]; }
  }
  MV_WF_CACHE[k] = [];
  return [];
}
function mvWfMostrar_(kw) {
  const f = document.getElementById('mv-wf-frame'), abrir = document.getElementById('mv-wf-abrir');
  if (!kw) { if (f && f.dataset.url) { f.dataset.url = ''; f.src = 'about:blank'; } return; }
  const dias = (document.getElementById('mv-wf-dias') || {}).value || '4';
  const url = 'https://www.windfinder.com/widget/forecast/' + encodeURIComponent(kw) +
    '?unit_wind=kmh&unit_temperature=c&unit_wave=m&unit_rain=mm&unit_pressure=hPa&days=' + dias + '&show_day=1&domain=' + encodeURIComponent(location.hostname || '');
  if (f && f.dataset.url !== url) { f.dataset.url = url; f.src = url; }
  if (abrir) abrir.href = 'https://www.windfinder.com/forecast/' + encodeURIComponent(kw);
}
/** Pestaña Windfinder: busca los lugares cercanos a la comuna (una vez por comuna) y muestra el elegido. */
async function mvCargarWindfinder_() {
  const c = state.meteoVisionCtx, sel = document.getElementById('mv-wf-lugar'), nota = document.getElementById('mv-wf-nota');
  if (!sel) return;
  const ctxKey = Number(c.lat).toFixed(3) + ',' + Number(c.lng).toFixed(3);
  if (sel.dataset.ctx === ctxKey) { mvWfMostrar_(sel.value); return; }
  const turno = ++mvWfTurno;
  sel.innerHTML = '<option value="">Buscando…</option>';
  if (nota) nota.textContent = '📍 ' + c.comuna;
  const lugares = await mvWfLugares_(Number(c.lat), Number(c.lng));
  if (turno !== mvWfTurno) return;   // cambió la comuna mientras buscaba
  sel.dataset.ctx = ctxKey;
  if (!lugares.length) {
    sel.innerHTML = '<option value="">Sin lugares cercanos</option>';
    if (nota) nota.textContent = '📍 ' + c.comuna + ' · Windfinder no tiene pronóstico a menos de ~120 km';
    const abrir = document.getElementById('mv-wf-abrir');
    if (abrir) abrir.href = 'https://www.windfinder.com/#10/' + Number(c.lat).toFixed(4) + '/' + Number(c.lng).toFixed(4);
    mvWfMostrar_('');
    return;
  }
  sel.innerHTML = lugares.map(l => '<option value="' + escapeHtml_(l.kw) + '">' + escapeHtml_(l.nombre) + ' · ' +
    (l.km < 1 ? '< 1' : Math.round(l.km)) + ' km</option>').join('');
  if (nota) nota.textContent = '📍 ' + c.comuna + ' · lugar de Windfinder más cercano';
  mvWfMostrar_(sel.value);
}

/** Carga (o recarga) el contenido de la pestaña activa si es Windy, DGAC o Windfinder. */
function mvCargarVision_() {
  const c = state.meteoVisionCtx;
  if (state.meteoVision === 'windfinder') { mvCargarWindfinder_().catch(e => console.error('Windfinder:', e)); return; }
  if (state.meteoVision === 'windy') {
    const f = document.getElementById('mv-windy-frame'), url = mvUrlWindy_();
    if (f && f.dataset.url !== url) { f.dataset.url = url; f.src = url; }
    const lugar = document.getElementById('mv-windy-lugar');
    if (lugar) lugar.textContent = '📍 ' + c.comuna;
    const abrir = document.getElementById('mv-windy-abrir');
    if (abrir) abrir.href = 'https://www.windy.com/' + Number(c.lat).toFixed(3) + '/' + Number(c.lng).toFixed(3) + '?' +
      ((document.getElementById('mv-windy-capa') || {}).value || 'wind') + ',' + Number(c.lat).toFixed(3) + ',' + Number(c.lng).toFixed(3) + ',9';
  } else if (state.meteoVision === 'dgac') {
    const sel = document.getElementById('mv-dgac-region');
    if (sel && !sel.dataset.manual) sel.value = c.region || mvRegionDgac_('', c.lat);
    const reg = sel ? sel.value : '09';
    const abrir = document.getElementById('mv-dgac-abrir');
    if (abrir) abrir.href = 'https://www.meteochile.gob.cl/PortalDMC-web/detalle_regiones.xhtml?reg=' + encodeURIComponent(reg);
    dmcCargar_(reg);   // 30-11-2026: datos oficiales (pronóstico por ciudad, estación, riesgo, WRF) o la página incrustada
  }
}

/* 🇨🇱 DGAC · DATOS OFICIALES DE LA DMC (30-11-2026) ─────────────────────────────────────────────────────────────────────
 * Edge Function «meteo-dmc» (supabase/functions/meteo-dmc): la DMC no deja leer sus datos desde el navegador y sus web-services
 * piden una cuenta (correo + token) que se guarda como secreto en Supabase, no en la página.
 *   📋 Pronóstico oficial  = pronóstico por ciudad de Meteochile (público, sin cuenta), ciudades de la región, la más cercana primero.
 *   📡 Estación más cercana = estación automática (EMA) de la DMC: observación actual y últimas 12 h (gráfico).            [cuenta]
 *   🔥 Riesgo incendio      = condiciones HOY / MAÑANA por estación (T máx., HR mín., viento máx.) con la regla 30-30-30.   [cuenta]
 *   🧮 Modelo WRF 5 días    = modelo regional WRF-DMC de la estación elegida, una curva por variable.                     [cuenta]
 *   🌐 Página DGAC          = el pronóstico regional incrustado (lo de antes).
 *   📝 Informe ejecutivo    = una página con lo anterior resumido (nivel de alerta, mensajes clave, qué hacer, próximos días,
 *                             estación, riesgo cercano y consenso GFS / ECMWF); se imprime o se copia como texto (WhatsApp). */
state.dmc = state.dmc || { sub: (function () { try { return localStorage.getItem('dmc_sub') || 'pron'; } catch (e) { return 'pron'; } })(),
  cache: {}, charts: [], est: '', cercanas: {} };
// Coordenadas aproximadas de las ciudades del pronóstico de Meteochile (O'Higgins → Aysén), para ordenar por cercanía a la comuna
const DMC_CIUDADES = {
  rancagua: [-34.17, -70.74], sanfernando: [-34.59, -70.99], pichilemu: [-34.39, -72.0], santacruz: [-34.64, -71.37],
  curico: [-34.98, -71.24], molina: [-35.11, -71.28], constitucion: [-35.33, -72.41], talca: [-35.43, -71.66], linares: [-35.85, -71.59],
  cauquenes: [-35.97, -72.32], parral: [-36.14, -71.82], cobquecura: [-36.13, -72.79], sancarlos: [-36.42, -71.96], chillan: [-36.61, -72.1],
  concepcion: [-36.83, -73.05], talcahuano: [-36.72, -73.12], lota: [-37.09, -73.16], lebu: [-37.61, -73.65], losangeles: [-37.47, -72.35],
  angol: [-37.8, -72.71], temuco: [-38.74, -72.6], puertosaavedra: [-38.78, -73.4], villarrica: [-39.28, -72.23], pucon: [-39.27, -71.98],
  villarricapucon: [-39.28, -72.1], panguipulli: [-39.64, -72.33], valdivia: [-39.81, -73.25], riobueno: [-40.33, -72.96], launion: [-40.29, -73.08],
  lagoranco: [-40.32, -72.5], osorno: [-40.57, -73.13], puertomontt: [-41.47, -72.94], cochamo: [-41.49, -72.3], ancud: [-41.87, -73.82],
  castro: [-42.48, -73.76], chaiten: [-42.92, -72.71], quellon: [-43.12, -73.62], futaleufu: [-43.19, -71.87], coyhaique: [-45.57, -72.07],
  puertoaysen: [-45.4, -72.7], chilechico: [-46.54, -71.72], cochrane: [-47.25, -72.57],
};
const dmcClave_ = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const dmcN_ = (v, d) => v == null || !isFinite(Number(v)) ? '—' : Number(v).toLocaleString('es-CL', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
/** Momento de la DMC (UTC, «AAAA-MM-DD hh:mm:ss») → Date. */
const dmcFecha_ = t => { const s = String(t || '').trim().replace(' ', 'T'); return new Date(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z'); };
const dmcHora_ = t => { const d = dmcFecha_(t); return isNaN(d) ? String(t || '') : d.toLocaleString('es-CL', { weekday: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const DMC_DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const dmcDir_ = g => g == null || !isFinite(Number(g)) ? '' : DMC_DIRS[Math.round(((Number(g) % 360) + 360) % 360 / 22.5) % 16];

async function dmcInvocar_(body, ttlMin) {
  const k = JSON.stringify(body), c = state.dmc.cache[k];
  if (c && Date.now() - c.t < (ttlMin || 5) * 60000) return c.d;
  const { data, error } = await supabaseClient.functions.invoke('meteo-dmc', { body });
  if (error) {
    const ctx = error.context, st = ctx && ctx.status;
    if (st === 404) throw new Error('Falta crear la Edge Function «meteo-dmc» en Supabase.');
    // La función responde 502 con { ok:false, error } cuando la DMC falla: se muestra ese mensaje
    if (ctx && typeof ctx.json === 'function') { try { const j = await ctx.json(); if (j && j.error) return j; } catch (e) {} }
    const m = String(error.message || error);
    throw new Error(/Failed to send|NetworkError|fetch/i.test(m) ? 'Falta crear la Edge Function «meteo-dmc» en Supabase (o no hay conexión).' : m);
  }
  if (data && data.ok) state.dmc.cache[k] = { t: Date.now(), d: data };
  return data || {};
}
function dmcLimpiarGraficos_() { (state.dmc.charts || []).forEach(ch => { try { ch.destroy(); } catch (e) {} }); state.dmc.charts = []; }
function dmcAvisoCuenta_() {
  const admin = state.perfil && state.perfil.perfil === 'Administrador';
  return '<div class="dmc-aviso">🔑 Esta vista usa los <b>servicios de datos de la Dirección Meteorológica de Chile</b>, que piden una cuenta (gratuita).' +
    (admin ? '<ol><li>Registrar una cuenta en <a href="https://climatologia.meteochile.gob.cl/application/usuario/registroUsuario" target="_blank" rel="noopener">climatologia.meteochile.gob.cl</a> y confirmarla (la DMC envía los datos de conexión).</li>' +
      '<li>En Supabase › Edge Functions › <b>Secrets</b>, guardar <code>DMC_USUARIO</code> (el correo de la cuenta) y <code>DMC_TOKEN</code> (el token).</li></ol>' +
      'El pronóstico oficial por ciudad (📋) funciona sin cuenta.'
      : ' El Administrador debe configurarla. Mientras tanto, usa 📋 Pronóstico oficial.') + '</div>';
}
function dmcError_(cuerpo, r) {
  if (r && r.sinCuenta) cuerpo.innerHTML = dmcAvisoCuenta_();
  else cuerpo.innerHTML = '<div class="dmc-aviso err">⚠️ ' + escapeHtml_((r && r.error) || 'No se pudo leer la DMC.') + '</div>';
}
const DMC_FUENTE = '<div class="dmc-fuente">Fuente: Dirección Meteorológica de Chile (DMC · DGAC).</div>';

function dmcCargar_(reg) {
  const sub = state.dmc.sub, cuerpo = document.getElementById('mv-dgac-cuerpo'), f = document.getElementById('mv-dgac-frame');
  document.querySelectorAll('#mv-dgac-subs [data-dmc]').forEach(b => b.classList.toggle('on', b.dataset.dmc === sub));
  if (!cuerpo) return;
  const web = sub === 'web';
  cuerpo.hidden = web; if (f) f.hidden = !web;
  if (web) {
    const url = MV_DGAC_BASE + encodeURIComponent(reg);
    if (f && f.dataset.url !== url) { f.dataset.url = url; f.src = url; }
    return;
  }
  dmcLimpiarGraficos_();
  const turno = state.dmc.turno = (state.dmc.turno || 0) + 1;
  const vigente = () => turno === state.dmc.turno && state.meteoVision === 'dgac';
  const fn = sub === 'inf' ? dmcInforme_ : sub === 'est' ? dmcEstacion_ : sub === 'riesgo' ? dmcRiesgo_ : sub === 'wrf' ? dmcWrf_ : dmcPronostico_;
  cuerpo.innerHTML = '<div class="layer-empty-msg">Consultando la Dirección Meteorológica de Chile…</div>';
  fn(cuerpo, reg, vigente).catch(e => { if (vigente()) dmcError_(cuerpo, { error: e.message || String(e) }); });
}

/** Ciudades del pronóstico de la región con su distancia a la comuna (la más cercana primero). */
function dmcCiudadesRegion_(r, reg) {
  const c = state.meteoVisionCtx;
  return ((r.regiones || {})[reg] || []).map(x => {
    const k = DMC_CIUDADES[dmcClave_(x.ciudad)] || DMC_CIUDADES[dmcClave_(x.indice)];
    return Object.assign({}, x, { km: k ? mvWfKm_(Number(c.lat), Number(c.lng), k[0], k[1]) : null });
  }).sort((a, b) => (a.km == null ? 1e9 : a.km) - (b.km == null ? 1e9 : b.km));
}

/** 📋 Pronóstico oficial por ciudad (región elegida; la ciudad más cercana a la comuna primero). */
async function dmcPronostico_(cuerpo, reg, vigente) {
  const r = await dmcInvocar_({ accion: 'pronostico' }, 30);
  if (!vigente()) return;
  if (!r.ok) return dmcError_(cuerpo, r);
  const c = state.meteoVisionCtx, base = r.iconos || '';
  const ciudades = dmcCiudadesRegion_(r, reg);
  if (!ciudades.length) { cuerpo.innerHTML = '<div class="dmc-aviso">La DMC no publica ciudades para esta región.</div>' + DMC_FUENTE; return; }
  const ico = f => f ? '<img src="' + escapeHtml_(base + f) + '" alt="" loading="lazy">' : '';
  const tarjeta = (x, i) => '<div class="dmc-ciudad' + (i === 0 ? ' cerca' : '') + '">' +
    '<div class="dmc-ciudad-cab"><b>' + escapeHtml_(x.ciudad) + '</b>' + (x.km != null ? '<span>' + (i === 0 ? '📍 más cercana · ' : '') + Math.round(x.km) + ' km</span>' : '') + '</div>' +
    (x.restoDia && x.restoDia.texto ? '<div class="dmc-resto">' + ico(x.restoDia.icono) + '<span><b>' + escapeHtml_(x.restoDia.fecha || 'Resto del día') + ':</b> ' + escapeHtml_(x.restoDia.texto) + '</span></div>' : '') +
    '<div class="dmc-dias">' + x.dias.map(d => '<div class="dmc-dia" title="' + escapeHtml_((d.textos || []).join(' · ')) + '">' +
      '<div class="dmc-dia-f">' + escapeHtml_(d.fecha) + '</div><div class="dmc-dia-i">' + (d.iconos || []).slice(0, 2).map(ico).join('') + '</div>' +
      '<div class="dmc-dia-t"><span class="mn">' + (d.min != null ? d.min + '°' : '—') + '</span> / <span class="mx">' + (d.max != null ? d.max + '°' : '—') + '</span></div>' +
      '<div class="dmc-dia-x">' + escapeHtml_((d.textos || [])[0] || '') + '</div></div>').join('') + '</div>' +
    '<div class="dmc-red">' + escapeHtml_(x.redaccion || '') + '</div></div>';
  cuerpo.innerHTML = '<div class="dmc-nota">Pronóstico oficial de la DMC para las ciudades de la región · 📍 ' + escapeHtml_(c.comuna) +
    (r.generado ? ' · publicado ' + escapeHtml_(r.generado) : '') + '</div><div class="dmc-ciudades">' + ciudades.map(tarjeta).join('') + '</div>' + DMC_FUENTE;
}

/** Estaciones automáticas más cercanas a la comuna (una vez por comuna). */
async function dmcCercanas_() {
  const c = state.meteoVisionCtx, k = Number(c.lat).toFixed(3) + ',' + Number(c.lng).toFixed(3);
  if (state.dmc.cercanas[k]) return state.dmc.cercanas[k];
  const r = await dmcInvocar_({ accion: 'cercanas', lat: Number(c.lat), lng: Number(c.lng), n: 8 }, 60);
  if (r.ok) { state.dmc.cercanas[k] = r; if (!state.dmc.est || !r.estaciones.some(e => e.codigo === state.dmc.est)) state.dmc.est = (r.estaciones[0] || {}).codigo || ''; }
  return r;
}
function dmcSelectorEstacion_(lista) {
  return '<label class="dmc-sel">Estación: <select id="dmc-est">' + lista.map(e => '<option value="' + escapeHtml_(e.codigo) + '"' + (e.codigo === state.dmc.est ? ' selected' : '') + '>' +
    escapeHtml_(aTitulo_(e.nombre)) + ' · ' + dmcN_(e.km, e.km < 10 ? 1 : 0) + ' km</option>').join('') + '</select></label>';
}
function dmcEnlazarEstacion_(cuerpo) {
  const s = cuerpo.querySelector('#dmc-est');
  if (s) s.addEventListener('change', () => { state.dmc.est = s.value; mvCargarVision_(); });
}
function dmcGrafico_(canvas, labels, series, ejes) {
  if (typeof Chart === 'undefined' || !canvas) return;
  const ch = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels, datasets: series.map(s => ({ label: s.label, data: s.data, borderColor: s.color, backgroundColor: s.color + '22', yAxisID: s.eje || 'y',
      borderWidth: 2, pointRadius: 0, tension: 0.3, spanGaps: true, borderDash: s.dash || [] })) },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
      scales: Object.assign({ x: { ticks: { maxTicksLimit: 10, font: { size: 10 } } } }, ejes || { y: { ticks: { font: { size: 10 } } } }) },
  });
  state.dmc.charts.push(ch);
}

/** 📡 Estación más cercana: observación actual + últimas 12 h. */
async function dmcEstacion_(cuerpo, reg, vigente) {
  const rc = await dmcCercanas_();
  if (!vigente()) return;
  if (!rc.ok) return dmcError_(cuerpo, rc);
  if (!(rc.estaciones || []).length) { cuerpo.innerHTML = '<div class="dmc-aviso">No hay estaciones de la DMC cerca de la comuna.</div>'; return; }
  const r = await dmcInvocar_({ accion: 'reciente', codigo: state.dmc.est }, 5);
  if (!vigente()) return;
  const sel = dmcSelectorEstacion_(rc.estaciones);
  if (!r.ok) { dmcError_(cuerpo, r); cuerpo.insertAdjacentHTML('afterbegin', sel); dmcEnlazarEstacion_(cuerpo); return; }
  const s = r.serie || [], u = s[s.length - 1] || {};
  const k = (ico, t, v, sub, color) => '<div class="dmc-kpi"><span>' + ico + ' ' + t + '</span><b' + (color ? ' style="color:' + color + '"' : '') + '>' + v + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
  const regla = [u.temp >= 30, u.hr != null && u.hr <= 30, u.viento >= 30].filter(Boolean).length;
  const atraso = u.t ? Math.round((Date.now() - dmcFecha_(u.t)) / 60000) : null;
  cuerpo.innerHTML = '<div class="dmc-fila">' + sel + '<span class="dmc-nota">' + (u.t ? 'Última medición ' + dmcHora_(u.t) + (atraso != null ? ' (hace ' + (atraso < 90 ? atraso + ' min' : Math.round(atraso / 60) + ' h') + ')' : '') : 'Sin mediciones recientes') + '</span></div>' +
    '<div class="dmc-kpis">' +
    k('🌡️', 'Temperatura', dmcN_(u.temp, 1) + ' °C', 'Rocío ' + dmcN_(u.rocio, 1) + ' °C', u.temp >= 30 ? '#DC2626' : '') +
    k('💧', 'Humedad', dmcN_(u.hr) + ' %', '', u.hr != null && u.hr <= 30 ? '#DC2626' : '') +
    k('🌬️', 'Viento', dmcN_(u.viento) + ' km/h', dmcDir_(u.dir) + (u.rafaga != null ? ' · ráfaga ' + dmcN_(u.rafaga) : ''), u.viento >= 30 ? '#DC2626' : '') +
    k('🌧️', 'Lluvia 24 h', dmcN_(u.lluvia24, 1) + ' mm') +
    k('🔥', 'Regla 30-30-30', regla + ' de 3', regla >= 3 ? 'Condición crítica' : regla === 2 ? 'Atención' : 'Fuera de umbral', regla >= 3 ? '#DC2626' : regla === 2 ? '#EA580C' : '#16A34A') +
    '</div><div class="dmc-graf"><canvas id="dmc-c-est"></canvas></div>' + DMC_FUENTE;
  dmcEnlazarEstacion_(cuerpo);
  const lab = s.map(x => { const d = dmcFecha_(x.t); return isNaN(d) ? x.t : d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }); });
  dmcGrafico_(document.getElementById('dmc-c-est'), lab, [
    { label: 'Temperatura (°C)', data: s.map(x => x.temp), color: '#EF4444' },
    { label: 'Humedad (%)', data: s.map(x => x.hr), color: '#3B82F6', eje: 'y2' },
    { label: 'Viento (km/h)', data: s.map(x => x.viento), color: '#10B981' },
    { label: 'Ráfaga (km/h)', data: s.map(x => x.rafaga), color: '#10B981', dash: [4, 3] },
  ], { y: { title: { display: true, text: '°C · km/h' }, ticks: { font: { size: 10 } } }, y2: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, title: { display: true, text: '%' } } });
}

/** 🔥 Riesgo de incendio HOY / MAÑANA en las estaciones cercanas (≤ 150 km de la comuna), con la regla 30-30-30. */
async function dmcRiesgo_(cuerpo, reg, vigente) {
  const r = await dmcInvocar_({ accion: 'riesgo' }, 15);
  if (!vigente()) return;
  if (!r.ok) return dmcError_(cuerpo, r);
  const c = state.meteoVisionCtx;
  const lista = (r.estaciones || []).map(e => Object.assign({}, e, { km: mvWfKm_(Number(c.lat), Number(c.lng), e.lat, e.lng) }))
    .filter(e => e.km <= 150).sort((a, b) => a.km - b.km);
  if (!lista.length) { cuerpo.innerHTML = '<div class="dmc-aviso">La DMC no informa estaciones de riesgo a menos de 150 km de la comuna.</div>' + DMC_FUENTE; return; }
  const badge = g => { const n = g ? g.cumple : 0; const col = ['#16A34A', '#CA8A04', '#EA580C', '#DC2626'][n];
    return '<span class="dmc-30" style="background:' + col + '">' + (n >= 3 ? '30-30-30' : n + '/3') + '</span>'; };
  const celda = (d, campo, u, malo) => '<td class="' + (malo ? 'malo' : '') + '">' + dmcN_(d[campo], campo === 'tmax' ? 1 : 0) + u + '</td>';
  const dia = d => celda(d, 'tmax', '°', d.regla.temp) + celda(d, 'hrmin', '%', d.regla.hum) + celda(d, 'vmax', '', d.regla.viento) + '<td>' + badge(d.regla) + '</td>';
  const peor = Math.max(...lista.map(e => Math.max(e.hoy.regla.cumple, e.manana.regla.cumple)));
  cuerpo.innerHTML = '<div class="dmc-nota">Condiciones de riesgo de incendio de la DMC en las estaciones a menos de 150 km de 📍 ' + escapeHtml_(c.comuna) +
    ' · regla 30-30-30 = T° ≥ 30 °C, humedad ≤ 30 % y viento ≥ 30 km/h' + (peor >= 3 ? ' · <b style="color:#DC2626">⚠️ hay estaciones con 30-30-30</b>' : '') + '</div>' +
    '<div class="dmc-tabla-wrap"><table class="dmc-tabla"><thead><tr><th rowspan="2">Estación</th><th rowspan="2">Dist.</th><th colspan="3">Ahora</th>' +
    '<th colspan="4">Hoy</th><th colspan="4">Mañana</th></tr><tr><th>T°</th><th>HR</th><th>Viento</th>' +
    '<th>T° máx</th><th>HR mín</th><th>Viento máx</th><th></th><th>T° máx</th><th>HR mín</th><th>Viento máx</th><th></th></tr></thead><tbody>' +
    lista.map(e => '<tr><td><b>' + escapeHtml_(aTitulo_(e.nombre)) + '</b><small>' + escapeHtml_(aTitulo_(e.comuna || '')) + '</small></td><td>' + Math.round(e.km) + ' km</td>' +
      '<td>' + dmcN_(e.ahora.temp, 1) + '°</td><td>' + dmcN_(e.ahora.hr) + '%</td><td>' + dmcN_(e.ahora.viento) + ' ' + dmcDir_(e.ahora.dir) + '</td>' +
      dia(e.hoy) + dia(e.manana) + '</tr>').join('') + '</tbody></table></div><div class="dmc-nota">Viento en km/h. En rojo, el valor que cumple su umbral.</div>' + DMC_FUENTE;
}

/** 🧮 Modelo WRF-DMC a 5 días de la estación elegida: un gráfico por variable. */
async function dmcWrf_(cuerpo, reg, vigente) {
  const rc = await dmcCercanas_();
  if (!vigente()) return;
  if (!rc.ok) return dmcError_(cuerpo, rc);
  const sel = dmcSelectorEstacion_(rc.estaciones || []);
  const r = await dmcInvocar_({ accion: 'modelo', codigo: state.dmc.est }, 60);
  if (!vigente()) return;
  if (!r.ok || !(r.variables || []).length) {
    if (r.sinCuenta) return dmcError_(cuerpo, r);
    cuerpo.innerHTML = '<div class="dmc-fila">' + sel + '</div><div class="dmc-aviso">' + escapeHtml_(r.error || 'La DMC no tiene modelo WRF para esta estación.') +
      ' Prueba con otra estación.</div>' + DMC_FUENTE;
    dmcEnlazarEstacion_(cuerpo); return;
  }
  const vars = r.variables.slice(0, 8);
  cuerpo.innerHTML = '<div class="dmc-fila">' + sel + '<span class="dmc-nota">Modelo regional WRF de la DMC · próximos 5 días · ' + vars.length + ' variable(s)</span></div>' +
    '<div class="dmc-wrf">' + vars.map((v, i) => '<div class="dmc-wrf-g"><h5>' + escapeHtml_(v.nombre || v.sigla) + (v.sigla && v.nombre !== v.sigla ? ' <small>(' + escapeHtml_(v.sigla) + ')</small>' : '') +
      '</h5><div class="dmc-graf chico"><canvas id="dmc-c-wrf-' + i + '"></canvas></div></div>').join('') + '</div>' + DMC_FUENTE;
  dmcEnlazarEstacion_(cuerpo);
  const COL = ['#2563EB', '#F59E0B', '#7C3AED', '#10B981'];
  vars.forEach((v, i) => {
    const tiempos = [...new Set(v.modelos.flatMap(m => m.serie.map(x => x.t)))].sort();
    const lab = tiempos.map(t => { const d = dmcFecha_(t); return isNaN(d) ? t : d.toLocaleString('es-CL', { weekday: 'short', hour: '2-digit' }); });
    dmcGrafico_(document.getElementById('dmc-c-wrf-' + i), lab, v.modelos.map((m, j) => {
      const mapa = {}; m.serie.forEach(x => { mapa[x.t] = x.v; });
      return { label: m.modelo, data: tiempos.map(t => mapa[t] ?? null), color: COL[j % COL.length] };
    }));
  });
}

/* 📝 INFORME EJECUTIVO DGAC (30-11-2026) ─────────────────────────────────────────────────────────────────────────────────
 * Junta en una página lo de las otras pestañas: nivel de alerta (regla 30-30-30: estaciones de riesgo más cercanas → si no,
 * la estación actual → si no, el pronóstico oficial), mensajes clave, qué hacer, pronóstico oficial de la ciudad más cercana,
 * resumen diario del WRF con GFS / ECMWF y si coinciden. Cada fuente es opcional (sin cuenta queda el pronóstico oficial). */
const DMC_NIVELES = [
  { n: 'Bajo', c: '#16A34A', t: 'Sin umbrales de la regla 30-30-30.' },
  { n: 'Moderado', c: '#CA8A04', t: 'Se cumple 1 de los 3 umbrales de la regla 30-30-30.' },
  { n: 'Alto', c: '#EA580C', t: 'Se cumplen 2 de los 3 umbrales de la regla 30-30-30.' },
  { n: 'Crítico', c: '#DC2626', t: 'Se cumple la regla 30-30-30 completa (T° ≥ 30 °C, humedad ≤ 30 %, viento ≥ 30 km/h).' },
];
/** Fecha de Chile (AAAA-MM-DD) de un momento UTC de la DMC. */
const dmcDiaLocal_ = t => { const d = dmcFecha_(t); return isNaN(d) ? '' : d.toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }); };
const dmcDiaTxt_ = k => new Date(k + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' });

/** WRF por día de Chile: T máx, HR mín y viento máx (km/h) de cada modelo. Las variables se reconocen por sigla / nombre. */
function dmcWrfDiario_(r) {
  const vars = (r && r.ok && r.variables) || [];
  const txt = v => v.sigla + ' ' + v.nombre;
  const busca = (si, no) => vars.find(v => si.test(txt(v)) && !(no && no.test(txt(v))));
  const vT = busca(/temp|^t2\b|^ts\b/i, /roc[ií]o|dew|m[ií]n/i), vH = busca(/hum|^hr\b|^rh/i), vV = busca(/vient|wind|^ff\b|^vv\b|^ws/i, /dir|r[aá]f|gust/i);
  const factor = v => /nudo|kt\b|knot/i.test(v.nombre) ? 1.852 : /m\/s|m s-1/i.test(v.nombre) ? 3.6 : 1;
  const hoy = dmcDiaLocal_(new Date().toISOString()), dias = {};
  const agrega = (v, campo, fn) => {
    if (!v) return;
    const f = campo === 'vmax' ? factor(v) : 1;
    v.modelos.forEach(m => m.serie.forEach(x => {
      const k = dmcDiaLocal_(x.t); if (!k || k < hoy) return;
      const mm = ((dias[k] = dias[k] || {})[m.modelo] = dias[k][m.modelo] || {});
      mm[campo] = mm[campo] == null ? x.v * f : fn(mm[campo], x.v * f);
    }));
  };
  agrega(vT, 'tmax', Math.max); agrega(vH, 'hrmin', Math.min); agrega(vV, 'vmax', Math.max);
  const modelos = [...new Set([vT, vH, vV].filter(Boolean).flatMap(v => v.modelos.map(m => m.modelo)))].sort();
  return { hay: !!(vT || vH || vV), modelos, dias: Object.keys(dias).sort().slice(0, 5).map(k => ({ k, m: dias[k] })) };
}

async function dmcInforme_(cuerpo, reg, vigente) {
  const c = state.meteoVisionCtx, err = e => ({ error: (e && e.message) || String(e) });
  const [rp, rr, rc] = await Promise.all([
    dmcInvocar_({ accion: 'pronostico' }, 30).catch(err),
    dmcInvocar_({ accion: 'riesgo' }, 15).catch(err),
    dmcCercanas_().catch(err),
  ]);
  if (!vigente()) return;
  let re = {}, rw = {};
  if (rc.ok && state.dmc.est) {
    [re, rw] = await Promise.all([
      dmcInvocar_({ accion: 'reciente', codigo: state.dmc.est }, 5).catch(err),
      dmcInvocar_({ accion: 'modelo', codigo: state.dmc.est }, 60).catch(err),
    ]);
    if (!vigente()) return;
  }
  const sinCuenta = !!(rr.sinCuenta || rc.sinCuenta);
  if (!rp.ok && !rr.ok && !rc.ok) return dmcError_(cuerpo, sinCuenta ? { sinCuenta: true } : rp);

  const r0 = v => v == null || !isFinite(v) ? '—' : Math.round(v);
  const msj = [], txt = [], hacer = [];
  // ── Pronóstico oficial: ciudad más cercana
  const ciudad = rp.ok ? dmcCiudadesRegion_(rp, reg)[0] : null;
  const dias = ciudad ? (ciudad.dias || []) : [];
  const hoyP = dias[0];
  // ── Riesgo: las 3 estaciones más cercanas (≤ 150 km)
  const cerca = rr.ok ? (rr.estaciones || []).map(e => Object.assign({}, e, { km: mvWfKm_(Number(c.lat), Number(c.lng), e.lat, e.lng) }))
    .filter(e => e.km <= 150).sort((a, b) => a.km - b.km).slice(0, 3) : [];
  const peorDe = campo => cerca.reduce((p, e) => !p || e[campo].regla.cumple > p[campo].regla.cumple ? e : p, null);
  const eHoy = peorDe('hoy'), eMan = peorDe('manana');
  // ── Estación actual
  const ser = (re.ok && re.serie) || [], u = ser[ser.length - 1] || null;
  const reglaU = u ? [u.temp >= 30, u.hr != null && u.hr <= 30, u.viento >= 30].filter(Boolean).length : null;
  // ── Nivel de hoy y de mañana
  let nHoy, nMan = null, fuente;
  if (eHoy) { nHoy = eHoy.hoy.regla.cumple; nMan = eMan.manana.regla.cumple; fuente = 'estaciones de riesgo de la DMC más cercanas'; }
  else if (u) { nHoy = reglaU; fuente = 'la estación ' + aTitulo_((re.estacion || {}).nombre || '') + ' (medición actual)'; }
  else if (hoyP) { nHoy = hoyP.max >= 30 ? 1 : 0; fuente = 'el pronóstico oficial (solo temperatura)'; }
  else { nHoy = 0; fuente = 'sin datos suficientes'; }
  const N = DMC_NIVELES[nHoy], NM = nMan != null ? DMC_NIVELES[nMan] : null;

  // Mensajes clave
  if (hoyP) {
    let t = String((hoyP.textos || [])[0] || (ciudad.restoDia && ciudad.restoDia.texto) || '').trim();
    if (t && !/[.!?]$/.test(t)) t += '.';
    msj.push('🏙️ <b>Hoy en ' + escapeHtml_(ciudad.ciudad) + '</b>' + (ciudad.km != null ? ' (' + Math.round(ciudad.km) + ' km)' : '') + ': ' + escapeHtml_(t) +
      ' Mínima <b>' + (hoyP.min ?? '—') + '°</b> y máxima <b>' + (hoyP.max ?? '—') + '°</b>.');
    txt.push('Hoy en ' + ciudad.ciudad + ': ' + t + ' Mín ' + (hoyP.min ?? '—') + '° / Máx ' + (hoyP.max ?? '—') + '°.');
  }
  if (u) {
    const atraso = Math.round((Date.now() - dmcFecha_(u.t)) / 60000);
    const est = aTitulo_((re.estacion || {}).nombre || 'estación');
    msj.push('📡 <b>Ahora en ' + escapeHtml_(est) + '</b> (hace ' + (atraso < 90 ? atraso + ' min' : Math.round(atraso / 60) + ' h') + '): ' + dmcN_(u.temp, 1) + ' °C, humedad ' +
      dmcN_(u.hr) + ' %, viento ' + dmcN_(u.viento) + ' km/h ' + dmcDir_(u.dir) + (u.rafaga != null ? ' (ráfaga ' + dmcN_(u.rafaga) + ')' : '') + '.');
    txt.push('Ahora en ' + est + ': ' + dmcN_(u.temp, 1) + ' °C, HR ' + dmcN_(u.hr) + ' %, viento ' + dmcN_(u.viento) + ' km/h ' + dmcDir_(u.dir) + '.');
  }
  if (eHoy) {
    const linea = (e, d) => 'T° máx ' + dmcN_(e[d].tmax, 1) + ' °C, HR mín ' + dmcN_(e[d].hrmin) + ' %, viento máx ' + dmcN_(e[d].vmax) + ' km/h en ' + aTitulo_(e.nombre) + ' (' + Math.round(e.km) + ' km)';
    msj.push('🔥 <b>Hoy</b>: ' + escapeHtml_(linea(eHoy, 'hoy')) + ' → <b style="color:' + N.c + '">' + N.n + '</b>.');
    msj.push('🔥 <b>Mañana</b>: ' + escapeHtml_(linea(eMan, 'manana')) + ' → <b style="color:' + NM.c + '">' + NM.n + '</b>.');
    txt.push('Riesgo hoy: ' + linea(eHoy, 'hoy') + ' → ' + N.n + '.', 'Riesgo mañana: ' + linea(eMan, 'manana') + ' → ' + NM.n + '.');
  }
  const calurosos = dias.filter(d => d.max >= 30).map(d => d.fecha);
  if (calurosos.length) { msj.push('🌡️ Días con <b>30 °C o más</b> en el pronóstico oficial: <b>' + escapeHtml_(calurosos.join(', ')) + '</b>.'); txt.push('Días con 30 °C o más: ' + calurosos.join(', ') + '.'); }
  const lluvia = dias.slice(0, 3).filter(d => /lluv|chubasc|precip|llovizna/i.test((d.textos || []).join(' '))).map(d => d.fecha);
  // WRF
  const W = dmcWrfDiario_(rw);
  let wrfHtml = '';
  if (W.hay && W.dias.length) {
    const val = (d, m, campo) => d.m[m] && d.m[m][campo] != null ? d.m[m][campo] : null;
    let maxT = null, maxV = null, discrepa = [];
    W.dias.forEach(d => {
      const ts = W.modelos.map(m => val(d, m, 'tmax')).filter(v => v != null), vs = W.modelos.map(m => val(d, m, 'vmax')).filter(v => v != null);
      if (ts.length && (!maxT || Math.max(...ts) > maxT.v)) maxT = { v: Math.max(...ts), k: d.k };
      if (vs.length && (!maxV || Math.max(...vs) > maxV.v)) maxV = { v: Math.max(...vs), k: d.k };
      if ((ts.length > 1 && Math.max(...ts) - Math.min(...ts) > 3) || (vs.length > 1 && Math.max(...vs) - Math.min(...vs) > 10)) discrepa.push(d.k);
    });
    const consenso = W.modelos.length < 2 ? '' : discrepa.length
      ? '⚠️ Los modelos <b>GFS y ECMWF no coinciden</b> el ' + discrepa.map(dmcDiaTxt_).join(', ') + ' (diferencia > 3 °C o > 10 km/h): pronóstico con incertidumbre.'
      : '✅ Los modelos <b>GFS y ECMWF coinciden</b> en los próximos días: pronóstico confiable.';
    if (maxT) { msj.push('🧮 Modelo WRF: máxima más alta <b>' + r0(maxT.v) + ' °C</b> el ' + dmcDiaTxt_(maxT.k) + (maxV ? '; viento más fuerte <b>' + r0(maxV.v) + ' km/h</b> el ' + dmcDiaTxt_(maxV.k) : '') + '.'); txt.push('WRF: máx ' + r0(maxT.v) + ' °C el ' + dmcDiaTxt_(maxT.k) + (maxV ? '; viento ' + r0(maxV.v) + ' km/h el ' + dmcDiaTxt_(maxV.k) : '') + '.'); }
    if (consenso) { msj.push(consenso); txt.push(consenso.replace(/<[^>]+>/g, '')); }
    const celda = (d, campo, u2, malo) => '<td>' + W.modelos.map(m => { const v = val(d, m, campo); return '<span class="' + (v != null && malo(v) ? 'malo' : '') + '">' + r0(v) + u2 + '</span>'; }).join(' / ') + '</td>';
    wrfHtml = '<div class="dmc-inf-bloque"><h5>🧮 Modelo WRF 5 días <small>(' + W.modelos.join(' / ') + ' · estación ' + escapeHtml_(aTitulo_((rw.estacion || {}).nombre || '')) + ')</small></h5>' +
      '<div class="dmc-tabla-wrap"><table class="dmc-tabla"><thead><tr><th>Día</th><th>T° máx</th><th>HR mín</th><th>Viento máx (km/h)</th></tr></thead><tbody>' +
      W.dias.map(d => '<tr><td><b>' + dmcDiaTxt_(d.k) + '</b></td>' + celda(d, 'tmax', '°', v => v >= 30) + celda(d, 'hrmin', '%', v => v <= 30) + celda(d, 'vmax', '', v => v >= 30) + '</tr>').join('') +
      '</tbody></table></div><div class="dmc-nota">Cada celda: ' + W.modelos.join(' / ') + '. Si los valores se parecen, el pronóstico es más confiable.</div></div>';
  }
  // Qué hacer
  const vientoHoy = Math.max(eHoy ? eHoy.hoy.vmax || 0 : 0, u ? u.viento || 0 : 0);
  if (nHoy >= 3) hacer.push('<b>Condición crítica:</b> reforzar patrullaje y vigilancia entre las <b>13:00 y 19:00</b>, brigadas en apresto y restringir faenas con chispa o quemas.');
  else if (nHoy === 2) hacer.push('Reforzar la vigilancia en la tarde (13:00–19:00) y confirmar la disponibilidad de brigadas, torres y vigías.');
  if (nMan != null && nMan >= 2 && nMan > nHoy) hacer.push('<b>Mañana sube el riesgo</b> (' + NM.n.toLowerCase() + '): dejar listos hoy los turnos y recursos para el período de la tarde.');
  if (vientoHoy >= 30) hacer.push('Viento fuerte: un foco puede crecer muy rápido; priorizar detección temprana y primer ataque.');
  if (W.hay && W.modelos.length > 1 && /no coinciden/.test(msj.join(' '))) hacer.push('Los modelos discrepan: revisar de nuevo el pronóstico en la mañana antes de definir el despliegue.');
  if (lluvia.length && nHoy < 2) hacer.push('Lluvia en el pronóstico (' + escapeHtml_(lluvia.join(', ')) + '): buena oportunidad para mantención de cortafuegos y capacitación.');
  if (!hacer.length) hacer.push('Condiciones favorables: mantener el plan normal de copamiento y vigilancia.');
  hacer.forEach(h => txt.push('• ' + h.replace(/<[^>]+>/g, '')));

  // Pronóstico oficial: próximos días
  const base = rp.iconos || '', ico = f => f ? '<img src="' + escapeHtml_(base + f) + '" alt="" loading="lazy">' : '';
  const pronHtml = dias.length ? '<div class="dmc-inf-bloque"><h5>📋 Pronóstico oficial · ' + escapeHtml_(ciudad.ciudad) + '</h5><div class="dmc-dias">' +
    dias.map(d => '<div class="dmc-dia"><div class="dmc-dia-f">' + escapeHtml_(d.fecha) + '</div><div class="dmc-dia-i">' + (d.iconos || []).slice(0, 2).map(ico).join('') + '</div>' +
      '<div class="dmc-dia-t"><span class="mn">' + (d.min != null ? d.min + '°' : '—') + '</span> / <span class="mx' + (d.max >= 30 ? ' malo' : '') + '">' + (d.max != null ? d.max + '°' : '—') + '</span></div>' +
      '<div class="dmc-dia-x">' + escapeHtml_((d.textos || [])[0] || '') + '</div></div>').join('') + '</div>' +
    (ciudad.redaccion ? '<div class="dmc-red">' + escapeHtml_(ciudad.redaccion) + '</div>' : '') + '</div>' : '';

  const ahora = new Date().toLocaleString('es-CL', { dateStyle: 'full', timeStyle: 'short' });
  const titulo = 'Informe meteorológico ejecutivo · ' + c.comuna;
  cuerpo.innerHTML = '<div class="dmc-inf" id="dmc-inf">' +
    '<div class="dmc-inf-cab"><div><h4>📝 ' + escapeHtml_(titulo) + '</h4><small>' + escapeHtml_(ahora) + ' · Dirección Meteorológica de Chile</small></div>' +
      '<div class="dmc-inf-acc"><button type="button" class="btn-sm" id="dmc-inf-copiar">📋 Copiar texto</button><button type="button" class="btn-sm" id="dmc-inf-imprimir">🖨️ Imprimir</button></div></div>' +
    '<div class="dmc-inf-nivel" style="--nc:' + N.c + '"><div class="dmc-inf-sem"><small>Riesgo meteorológico de incendio hoy</small><b>' + N.n + '</b>' +
      (NM ? '<em>Mañana: <b style="color:' + NM.c + '">' + NM.n + '</b></em>' : '') + '</div>' +
      '<div class="dmc-inf-sem-t">' + escapeHtml_(N.t) + '<br><small>Según ' + escapeHtml_(fuente) + '.</small></div></div>' +
    (sinCuenta ? '<div class="dmc-aviso">🔑 Sin la cuenta de la DMC, el informe usa solo el pronóstico oficial (falta medición actual, riesgo por estación y modelo WRF).</div>' : '') +
    '<div class="dmc-inf-cols"><div class="dmc-inf-bloque"><h5>📌 Mensajes clave</h5><ul>' + (msj.length ? msj.map(m => '<li>' + m + '</li>').join('') : '<li>Sin datos de la DMC.</li>') + '</ul></div>' +
      '<div class="dmc-inf-bloque dmc-inf-hacer"><h5>✅ Qué hacer</h5><ul>' + hacer.map(h => '<li>' + h + '</li>').join('') + '</ul></div></div>' +
    pronHtml + wrfHtml + DMC_FUENTE + '</div>';

  const plano = ['*' + titulo + '*', ahora, '', 'Riesgo meteorológico de incendio hoy: ' + N.n + (NM ? ' · mañana: ' + NM.n : '') + ' (según ' + fuente + ').', '']
    .concat(txt.filter(t => !t.startsWith('•')), ['', 'Qué hacer:'], txt.filter(t => t.startsWith('•')), ['', 'Fuente: Dirección Meteorológica de Chile (DMC · DGAC).']).join('\n');
  document.getElementById('dmc-inf-copiar').addEventListener('click', async e => {
    try { await navigator.clipboard.writeText(plano); e.target.textContent = '✅ Copiado'; }
    catch (er) { window.prompt('Copia el texto:', plano); }
    setTimeout(() => { e.target.textContent = '📋 Copiar texto'; }, 2500);
  });
  document.getElementById('dmc-inf-imprimir').addEventListener('click', () => dmcImprimirInforme_(titulo));
}

/** Abre el informe en una ventana aparte, con los estilos de la página, y la imprime (o guarda como PDF). */
function dmcImprimirInforme_(titulo) {
  const el = document.getElementById('dmc-inf'); if (!el) return;
  const w = window.open('', '_blank'); if (!w) return alert('El navegador bloqueó la ventana de impresión.');
  const estilos = [...document.querySelectorAll('link[rel="stylesheet"], style')].map(n => n.outerHTML).join('');
  w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>' + escapeHtml_(titulo) + '</title><base href="' + location.href + '">' + estilos +
    '<style>body{background:#fff;padding:18px;font-family:system-ui,sans-serif}.dmc-inf-acc{display:none!important}</style></head><body>' + el.outerHTML + '</body></html>');
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 700);
}

/** Cambia de visión (api | windy | dgac | windfinder). */
function mvVer_(vision) {
  if (!['api', 'windy', 'dgac', 'windfinder'].includes(vision)) vision = 'api';
  state.meteoVision = vision;
  try { localStorage.setItem('meteo_vision', vision); } catch (e) {}
  document.querySelectorAll('#meteo-visiones [data-mvision]').forEach(b => b.classList.toggle('on', b.dataset.mvision === vision));
  const api = vision === 'api';
  const dash = document.getElementById('dash-meteo'); if (dash) dash.hidden = !api;
  document.querySelectorAll('.meteo-solo-api').forEach(el => { el.style.visibility = api ? '' : 'hidden'; });
  const det = document.getElementById('meteo-detalle'); if (det) det.hidden = !api;
  const w = document.getElementById('meteo-vision-windy'); if (w) w.hidden = vision !== 'windy';
  const d = document.getElementById('meteo-vision-dgac'); if (d) d.hidden = vision !== 'dgac';
  const wf = document.getElementById('meteo-vision-windfinder'); if (wf) wf.hidden = vision !== 'windfinder';
  mvCargarVision_();
}

document.addEventListener('DOMContentLoaded', () => {
  const tabs = document.getElementById('meteo-visiones');
  if (!tabs) return;
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-mvision]'); if (b) mvVer_(b.dataset.mvision); });
  ['mv-windy-capa', 'mv-windy-modelo'].forEach(id => { const s = document.getElementById(id); if (s) s.addEventListener('change', mvCargarVision_); });
  const reg = document.getElementById('mv-dgac-region');
  if (reg) reg.addEventListener('change', () => { reg.dataset.manual = '1'; mvCargarVision_(); });
  const subs = document.getElementById('mv-dgac-subs');
  if (subs) subs.addEventListener('click', e => {
    const b = e.target.closest('[data-dmc]'); if (!b) return;
    state.dmc.sub = b.dataset.dmc;
    try { localStorage.setItem('dmc_sub', state.dmc.sub); } catch (er) {}
    mvCargarVision_();
  });
  ['mv-wf-lugar', 'mv-wf-dias'].forEach(id => {
    const s = document.getElementById(id);
    if (s) s.addEventListener('change', () => mvWfMostrar_((document.getElementById('mv-wf-lugar') || {}).value));
  });
  mvVer_(state.meteoVision);
});

async function cargarMeteoDashboard_(cfg) {
  const cont = document.getElementById('dash-meteo');
  // Contexto de las visiones Windy / DGAC (la comuna del tablero); al cambiar de comuna manda la región de la comuna.
  try {
    const cc = cfg ? await coordsComuna_(cfg.id) : { lat: -38.0, lng: -72.5 };
    state.meteoVisionCtx = { lat: cc.lat, lng: cc.lng, comuna: cfg ? cfg.comuna : 'Región (centro)', region: mvRegionDgac_(cfg && cfg.region, cc.lat) };
    const sel = document.getElementById('mv-dgac-region'); if (sel) delete sel.dataset.manual;
    mvCargarVision_();
  } catch (e) { console.error('visiones meteo:', e); }
  poblarSelectorComparar_();
  renderChipsComparadas_();
  cont.innerHTML = '<div class="layer-empty-msg">Consultando pronóstico…</div>';
  try {
    // Serie principal: comuna del dashboard (o punto central si es general)
    const principal = cfg ? { id: cfg.id, comuna: cfg.comuna } : { id: null, comuna: 'Región (centro)' };
    const coordsP = cfg ? await coordsComuna_(cfg.id) : { lat: -38.0, lng: -72.5 };
    const series = [{ ...principal, lat: coordsP.lat, lng: coordsP.lng }, ...state.meteoComparadas];
    const datos = await Promise.all(series.map(s => fetchMeteo_(s.lat, s.lng)));
    series.forEach((s, i) => { s.color = METEO_COLORES[i]; s.d = datos[i]; });
    const dP = datos[0]; const cur = dP.current || {};
    const resp = datos.find(x => x._respaldo);   // 01-12-2026: alguna serie viene del respaldo guardado
    document.getElementById('dash-meteo-actualizado').textContent = dP._respaldo
      ? 'respaldo de las ' + new Date(dP._respaldo.t).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) + ' (' + new Date(dP._respaldo.t).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' }) + ')'
      : new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

    // ---- Resumen para autoridades (22-10-2026): hoy, próximos días y qué hacer, en lenguaje simple ----
    state.meteoResumenComuna = principal.comuna;
    cont.innerHTML = meteoHtmlBarraCompartir_() + (resp ? '<div class="meteo-respaldo">⚠️ ' + escapeHtml_(meteoTxtRespaldo_(resp)) + '</div>' : '') + renderResumenMeteo_(dP, principal.comuna);
    meteoEnlazarCompartir_(cont);
    try { dibujarMeteoHoyHoras_(dP); } catch (e) { console.error('meteo hoy por hora:', e); }
    document.getElementById('meteo-puelche').innerHTML = renderPuelcheDetalle_(dP);
    prepararDetalleMeteo_();

    const labels = (dP.daily.time || []).map(etiquetaDia_);
    const opciones = (yTitle, extra) => Object.assign({ responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 }, usePointStyle: true } } },
      scales: { y: { title: { display: !!yTitle, text: yTitle } }, x: { ticks: { font: { size: 10 }, maxRotation: 0 } } } }, extra || {});

    // ---- 1) Térmica: máx (sólida) y mín (punteada) por comuna ----
    destruirChartMeteo_('temp');
    const dsTemp = [];
    series.forEach(s => {
      dsTemp.push({ label: s.comuna + ' Máx', data: s.d.daily.temperature_2m_max, borderColor: s.color, backgroundColor: s.color, tension: 0.4, pointRadius: 3 });
      dsTemp.push({ label: s.comuna + ' Mín', data: s.d.daily.temperature_2m_min, borderColor: s.color, backgroundColor: s.color, borderDash: [5, 4], tension: 0.4, pointRadius: 2, borderWidth: 1.5 });
    });
    meteoCharts.temp = new Chart(document.getElementById('ch-meteo-temp'), { type: 'line', data: { labels, datasets: dsTemp }, options: opciones('°C') });

    // ---- 2) Humedad: máx y mín ----
    destruirChartMeteo_('hum');
    const dsHum = [];
    series.forEach(s => {
      dsHum.push({ label: s.comuna + ' Máx', data: s.d.daily.relative_humidity_2m_max, borderColor: s.color, backgroundColor: s.color, tension: 0.4, pointRadius: 3 });
      dsHum.push({ label: s.comuna + ' Mín', data: s.d.daily.relative_humidity_2m_min, borderColor: s.color, backgroundColor: s.color, borderDash: [5, 4], tension: 0.4, pointRadius: 2, borderWidth: 1.5 });
    });
    meteoCharts.hum = new Chart(document.getElementById('ch-meteo-hum'), { type: 'line', data: { labels, datasets: dsHum }, options: opciones('%', { scales: { y: { min: 0, max: 100 } } }) });

    // ---- 3) Viento y ráfagas (principal: área de ráfagas + línea de viento; comparadas: líneas) ----
    destruirChartMeteo_('viento');
    const dsV = [
      { label: principal.comuna + ' Ráfagas', data: dP.daily.wind_gusts_10m_max, borderColor: '#EA580C', backgroundColor: 'rgba(234,88,12,0.18)', fill: true, tension: 0.4, pointRadius: 3 },
      { label: principal.comuna + ' Viento', data: dP.daily.wind_speed_10m_max, borderColor: '#2563EB', backgroundColor: '#2563EB', tension: 0.4, pointRadius: 3 },
    ];
    state.meteoComparadas.forEach((c, i) => { const s = series[i + 1]; dsV.push({ label: s.comuna + ' Viento', data: s.d.daily.wind_speed_10m_max, borderColor: s.color, backgroundColor: s.color, borderDash: [4, 3], tension: 0.4, pointRadius: 2 }); });
    meteoCharts.viento = new Chart(document.getElementById('ch-meteo-viento'), { type: 'line', data: { labels, datasets: dsV }, options: opciones('km/h', { scales: { y: { min: 0 } } }) });

    // ---- 4) Ventanas de peligro de viento (horario, principal) ----
    document.getElementById('meteo-ventanas-viento').innerHTML = renderVentanasViento_(dP.hourly);

    // ---- 4b) COMBINADO: Viento + Temperatura (doble eje) con días de riesgo combinado ----
    destruirChartMeteo_('combinado');
    const tMax = dP.daily.temperature_2m_max || [], vMax = dP.daily.wind_speed_10m_max || [], rMax = dP.daily.wind_gusts_10m_max || [];
    // Días críticos: T° máx ≥25 y viento ≥25 el mismo día -> barra de fondo roja
    const diasCriticos = labels.map((_, i) => (tMax[i] >= 25 && vMax[i] >= 25) ? 1 : 0);
    const topeCrit = Math.max(50, Math.ceil(Math.max(...rMax, ...vMax, 0) / 10) * 10 + 10);
    meteoCharts.combinado = new Chart(document.getElementById('ch-meteo-combinado'), {
      type: 'bar',
      data: { labels, datasets: [
        { type: 'bar', label: 'Día de riesgo combinado', data: diasCriticos.map(c => c ? topeCrit : null), backgroundColor: 'rgba(220,38,38,0.13)', borderWidth: 0, yAxisID: 'yV', barPercentage: 1, categoryPercentage: 1, order: 3 },
        { type: 'line', label: 'T° máxima (°C)', data: tMax, borderColor: '#DC2626', backgroundColor: '#DC2626', tension: 0.4, pointRadius: 3, borderWidth: 2.5, yAxisID: 'yT', order: 1 },
        { type: 'line', label: 'Ráfagas (km/h)', data: rMax, borderColor: '#EA580C', backgroundColor: 'rgba(234,88,12,0.15)', fill: true, tension: 0.4, pointRadius: 2, borderWidth: 1.5, borderDash: [4, 3], yAxisID: 'yV', order: 2 },
        { type: 'line', label: 'Viento (km/h)', data: vMax, borderColor: '#2563EB', backgroundColor: '#2563EB', tension: 0.4, pointRadius: 3, borderWidth: 2.5, yAxisID: 'yV', order: 1 },
      ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 }, usePointStyle: true, filter: (it) => it.text !== 'Día de riesgo combinado' } },
          tooltip: { filter: (it) => it.dataset.label !== 'Día de riesgo combinado' } },
        scales: {
          yT: { type: 'linear', position: 'left', title: { display: true, text: 'Temperatura (°C)', color: '#DC2626' }, ticks: { color: '#DC2626' }, grid: { drawOnChartArea: true } },
          yV: { type: 'linear', position: 'right', min: 0, max: topeCrit, title: { display: true, text: 'Viento (km/h)', color: '#2563EB' }, ticks: { color: '#2563EB' }, grid: { drawOnChartArea: false } },
          x: { ticks: { font: { size: 10 }, maxRotation: 0 } },
        } },
    });
    // Análisis del combinado
    const nCrit = diasCriticos.reduce((a, b) => a + b, 0);
    const idxCrit = diasCriticos.map((c, i) => c ? i : -1).filter(i => i >= 0);
    let txtC = '<b>Lectura combinada:</b> ';
    if (nCrit === 0) txtC += 'No se proyectan días con calor y viento fuerte simultáneos en los próximos 14 días. El riesgo de propagación rápida es acotado.';
    else {
      const peor = idxCrit.reduce((a, b) => (tMax[b] + vMax[b] > tMax[a] + vMax[a]) ? b : a, idxCrit[0]);
      txtC += 'Se proyectan <b>' + nCrit + ' día(s)</b> con calor y viento fuerte al mismo tiempo (zonas rojas): ' + idxCrit.map(i => labels[i]).join(', ') + '. ' +
        'El más crítico es <b>' + labels[peor] + '</b> (' + Math.round(tMax[peor]) + ' °C · viento ' + Math.round(vMax[peor]) + ' km/h · ráfagas ' + Math.round(rMax[peor] || 0) + '). ' +
        'Esta combinación acelera la propagación; conviene concentrar el copamiento y la vigilancia en esas jornadas.';
    }
    document.getElementById('meteo-combinado-analisis').innerHTML = txtC;

    // ---- 4c) ⚡ Tormentas eléctricas: probabilidad diaria (máximo horario) y tormentas secas ----
    renderTormentasMeteo_(dP, labels, principal.comuna);

    // ---- 5) Precipitación acumulada (barras; comparadas agrupadas) ----
    destruirChartMeteo_('precip');
    const dsP = series.map(s => ({ label: s.comuna, data: s.d.daily.precipitation_sum, backgroundColor: s.color }));
    meteoCharts.precip = new Chart(document.getElementById('ch-meteo-precip'), { type: 'bar', data: { labels, datasets: dsP },
      options: opciones('mm', { plugins: { legend: { display: series.length > 1, position: 'bottom' } }, scales: { y: { min: 0 } } }) });
    const totalP = (dP.daily.precipitation_sum || []).reduce((a, b) => a + (b || 0), 0);
    document.getElementById('meteo-precip-total').textContent = totalP.toFixed(1) + ' mm';

    // ---- 6) Heladas: mínimas en barras con color por umbral ----
    destruirChartMeteo_('heladas');
    const mins = dP.daily.temperature_2m_min || [];
    const coloresH = mins.map(v => v <= 0 ? '#7C3AED' : v <= 2 ? '#3B82F6' : v <= 5 ? '#94A3B8' : '#16A34A');
    meteoCharts.heladas = new Chart(document.getElementById('ch-meteo-heladas'), { type: 'bar',
      data: { labels, datasets: [{ label: 'T° mínima', data: mins, backgroundColor: coloresH }] },
      options: opciones('°C', { plugins: { legend: { display: false }, annotation: undefined }, scales: { y: { suggestedMin: -3 } } }) });

    // ---- 7) Ventanas de heladas (mínima ≤ 2 °C) ----
    document.getElementById('meteo-ventanas-heladas').innerHTML = renderVentanasHeladas_(dP.daily, dP.hourly);
  } catch (e) {
    cont.innerHTML = '<div class="layer-empty-msg">No se pudo obtener el pronóstico (' + escapeHtml_(e.message) + ').</div>';
  }
}

/* 🌤️ RESUMEN METEOROLÓGICO PARA AUTORIDADES (22-10-2026) ───────────────────────────────────────────────────────────────────
 * ⚠️ Esta lógica está COPIADA en la Edge Function «enviar-correos» (correo diario de Meteorología, SQL 194: resumenMeteo, analisisDia,
 *    riesgoIncendio, tormentasPorDia). Si cambia aquí, cambiarla también allá. */
/* (continuación) ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
 * Una lectura simple, sin tecnicismos: cómo será HOY (semáforo de riesgo de incendio, hora más crítica, viento, puelche,
 * lluvia y rayos), los PRÓXIMOS 5 DÍAS (una línea por día) y QUÉ HACER. El detalle técnico va en «📊 Análisis detallado».
 *   · Riesgo de incendio por hora: riesgoIncendio_ (T°, humedad, viento) — inspirado en la regla 30-30-30.
 *   · Puelche: viento desde la cordillera (dirección 45°–135°, NE-E-SE) ≥ 12 km/h con humedad ≤ 45 % (cálido y seco). */
const PUELCHE = { dirMin: 45, dirMax: 135, vMin: 12, humMax: 45 };
function esPuelcheHora_(h, j) {
  const d = h.wind_direction_10m[j], v = h.wind_speed_10m[j] || 0, hum = h.relative_humidity_2m[j];
  return d != null && d >= PUELCHE.dirMin && d <= PUELCHE.dirMax && v >= PUELCHE.vMin && hum != null && hum <= PUELCHE.humMax;
}
const NIVEL_ORDEN = { bajo: 0, moderado: 1, alto: 2, extremo: 3 };
function cieloDe_(wc) {
  if (wc == null) return ['🌤️', 'variable'];
  if (wc >= 95) return ['⛈️', 'con tormentas'];
  if (wc >= 85 || (wc >= 71 && wc <= 77)) return ['🌨️', 'con nieve'];
  if (wc >= 80) return ['🌦️', 'con chubascos'];
  if (wc >= 61) return ['🌧️', 'lluvioso'];
  if (wc >= 51) return ['🌦️', 'con llovizna'];
  if (wc >= 45) return ['🌫️', 'con niebla'];
  if (wc === 3) return ['🌥️', 'nublado'];
  if (wc >= 1) return ['🌤️', 'parcialmente nublado'];
  return ['☀️', 'despejado'];
}
/** Análisis de UN día a partir de las horas: riesgo por hora, hora y franja más crítica, viento, puelche. */
function analisisDiaMeteo_(d, i) {
  const h = d.hourly, dia = d.daily.time[i], horas = [];
  h.time.forEach((t, j) => { if (t.slice(0, 10) === dia) horas.push(j); });
  let peor = null, maxR = -1, franja = [], vMax = 0, hV = null, rMax = 0, pue = [];
  horas.forEach(j => {
    const r = riesgoIncendio_(h.temperature_2m[j], h.relative_humidity_2m[j], h.wind_speed_10m[j]);
    const k = NIVEL_ORDEN[r.nivel] * 100 + (h.temperature_2m[j] || 0) + (h.wind_speed_10m[j] || 0) - (h.relative_humidity_2m[j] || 0) / 2;
    if (k > maxR) { maxR = k; peor = { j, r }; }
    if (r.nivel === 'alto' || r.nivel === 'extremo') franja.push(j);
    if ((h.wind_speed_10m[j] || 0) > vMax) { vMax = h.wind_speed_10m[j] || 0; hV = j; }
    rMax = Math.max(rMax, h.wind_gusts_10m[j] || 0);
    if (esPuelcheHora_(h, j)) pue.push(j);
  });
  const hora = j => h.time[j].slice(11, 13) + ':00';
  const rango = js => js.length ? hora(js[0]) + ' a ' + String((parseInt(h.time[js[js.length - 1]].slice(11, 13), 10) + 1) % 24).padStart(2, '0') + ':00' : '';
  const puePico = pue.length ? pue.reduce((a, b) => ((h.wind_speed_10m[b] || 0) > (h.wind_speed_10m[a] || 0) ? b : a)) : null;
  const dd = d.daily;
  return {
    dia, riesgo: peor ? peor.r : riesgoIncendio_(dd.temperature_2m_max[i], dd.relative_humidity_2m_min[i], dd.wind_speed_10m_max[i]),
    horaCritica: peor ? hora(peor.j) : '', franjaCritica: rango(franja),
    tMax: dd.temperature_2m_max[i], tMin: dd.temperature_2m_min[i], humMin: dd.relative_humidity_2m_min[i],
    vMax: Math.max(vMax, dd.wind_speed_10m_max[i] || 0), horaViento: hV != null ? hora(hV) : '', rMax: Math.max(rMax, dd.wind_gusts_10m_max[i] || 0),
    dirViento: dirCardinal_(dd.wind_direction_10m_dominant[i]),
    lluvia: dd.precipitation_sum[i] || 0, probLluvia: dd.precipitation_probability_max ? dd.precipitation_probability_max[i] : null,
    cielo: cieloDe_(dd.weather_code ? dd.weather_code[i] : null),
    puelche: pue.length ? { horas: pue.length, franja: rango(pue), pico: hora(puePico), v: Math.round(h.wind_speed_10m[puePico] || 0), hum: Math.round(h.relative_humidity_2m[puePico] || 0) } : null,
  };
}
const mm1_ = v => Number(v || 0).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function renderResumenMeteo_(d, comuna) {
  if (!d || !d.daily || !d.hourly) return '<div class="layer-empty-msg">Sin datos del pronóstico.</div>';
  const T = tormentasPorDia_(d);
  const dias = d.daily.time.slice(0, 6).map((_, i) => Object.assign(analisisDiaMeteo_(d, i), { rayos: T[i] || { prob: 0 } }));
  const hoy = dias[0], r0 = Math.round;
  const colorR = { bajo: '#16A34A', moderado: '#F59E0B', alto: '#EA580C', extremo: '#DC2626' };
  // Frase principal de hoy, en lenguaje simple
  const calor = hoy.tMax >= 30 ? 'muy caluroso' : hoy.tMax >= 25 ? 'caluroso' : hoy.tMax >= 18 ? 'templado' : 'fresco';
  const seco = hoy.humMin <= 30 ? ' y muy seco' : hoy.humMin <= 40 ? ' y seco' : '';
  const viento = hoy.vMax >= 30 ? 'viento fuerte' : hoy.vMax >= 20 ? 'viento moderado' : 'viento suave';
  const frases = [
    'Hoy será un día <b>' + calor + seco + '</b> y ' + hoy.cielo[1] + '. Máxima de <b>' + r0(hoy.tMax) + ' °C</b> y mínima de ' + r0(hoy.tMin) + ' °C.',
    'Habrá <b>' + viento + '</b> (hasta ' + r0(hoy.vMax) + ' km/h' + (hoy.horaViento ? ', más intenso cerca de las <b>' + hoy.horaViento + '</b>' : '') + ') con ráfagas de ' + r0(hoy.rMax) + ' km/h.',
    hoy.puelche ? '🌬️ <b>Se espera puelche</b> (viento cálido y seco desde la cordillera) entre las <b>' + hoy.puelche.franja + '</b>, más fuerte cerca de las ' + hoy.puelche.pico + '.' : '',
    hoy.lluvia >= 1 ? '🌧️ Se esperan <b>' + mm1_(hoy.lluvia) + ' mm</b> de lluvia' + (hoy.probLluvia != null ? ' (probabilidad ' + hoy.probLluvia + ' %)' : '') + ', lo que ayuda a bajar el riesgo.' : '',
    hoy.rayos.prob >= 30 ? '⚡ Hay <b>' + hoy.rayos.prob + ' % de probabilidad de tormenta eléctrica</b>' + (hoy.rayos.seca ? ', <b style="color:#B91C1C;">con poca lluvia: los rayos podrían iniciar incendios</b>' : '') + '.' : '',
  ].filter(Boolean).join(' ');
  // Qué hacer (recomendaciones prácticas, máximo 4)
  const hacer = [];
  if (hoy.riesgo.nivel === 'extremo' || hoy.riesgo.nivel === 'alto') hacer.push('Reforzar el patrullaje y la vigilancia' + (hoy.franjaCritica ? ' entre las <b>' + hoy.franjaCritica + '</b>' : '') + ', que es la franja de mayor riesgo.');
  if (hoy.puelche) hacer.push('Atención al puelche entre las ' + hoy.puelche.franja + ': seca la vegetación y empuja el fuego hacia el poniente. Evitar quemas y faenas con chispa.');
  if (hoy.rayos.seca) hacer.push('Tormenta seca probable: mantener torres y vigías atentos a columnas de humo después de los rayos.');
  if (hoy.rayos.prob >= 50 && !hoy.rayos.seca) hacer.push('Tormenta eléctrica probable: resguardar al personal en terreno (cerros, torres y zonas abiertas) mientras dure.');
  if (hoy.vMax >= 30 || hoy.rMax >= 50) hacer.push('Viento fuerte: un foco puede crecer muy rápido; priorizar el primer ataque y la detección temprana.');
  if (!hacer.length) hacer.push(hoy.lluvia >= 1 ? 'Día con lluvia: buena oportunidad para mantención de cortafuegos y capacitación.' : 'Condiciones favorables: mantener el plan normal de copamiento y vigilancia.');
  const semana = dias.slice(1).filter(x => x.riesgo.nivel === 'alto' || x.riesgo.nivel === 'extremo');
  // Lo que viene: 5 días
  const tarjetas = dias.slice(1, 6).map(x => {
    const linea = [x.riesgo.nivel === 'extremo' || x.riesgo.nivel === 'alto' ? '🔥 riesgo ' + x.riesgo.etiqueta.toLowerCase() : '',
      x.puelche ? '🌬️ puelche ' + x.puelche.franja : '', x.vMax >= 25 ? '💨 viento ' + r0(x.vMax) + ' km/h' : '',
      x.lluvia >= 1 ? '🌧️ ' + mm1_(x.lluvia) + ' mm' : '', x.rayos.prob >= 30 ? '⚡ rayos ' + x.rayos.prob + ' %' : ''].filter(Boolean).slice(0, 3).join(' · ') || 'sin alertas';
    return '<div class="mr-dia"><div class="mr-dia-top"><b>' + etiquetaDia_(x.dia) + '</b><span style="font-size:22px;">' + x.cielo[0] + '</span></div>' +
      '<div class="mr-temp"><b>' + r0(x.tMax) + '°</b> / ' + r0(x.tMin) + '°</div>' +
      '<span class="mr-semaforo" style="background:' + colorR[x.riesgo.nivel] + ';">' + x.riesgo.etiqueta + '</span>' +
      '<div class="mr-linea">' + linea + '</div></div>';
  }).join('');
  const chip = (ico, tit, val, sub, color) => '<div class="mr-chip"><span class="mr-ico">' + ico + '</span><div><small>' + tit + '</small><b' + (color ? ' style="color:' + color + ';"' : '') + '>' + val + '</b>' + (sub ? '<em>' + sub + '</em>' : '') + '</div></div>';
  const nvR = nivelTormenta_(hoy.rayos.prob);
  return '<div class="mr-hoy" style="--rc:' + colorR[hoy.riesgo.nivel] + ';">' +
      '<div class="mr-semaforo-grande"><small>Riesgo de incendio hoy</small><b>' + hoy.riesgo.etiqueta + '</b>' +
        (hoy.horaCritica ? '<em>Hora más crítica: ' + hoy.horaCritica + '</em>' : '') + '</div>' +
      '<div class="mr-texto"><h4>' + hoy.cielo[0] + ' Hoy en ' + escapeHtml_(comuna) + '</h4><p>' + frases + '</p></div>' +
    '</div>' +
    '<div class="mr-chips">' +
      chip('🌡️', 'Temperatura', r0(hoy.tMax) + '° / ' + r0(hoy.tMin) + '°', 'máxima / mínima') +
      chip('💧', 'Humedad mínima', r0(hoy.humMin) + ' %', hoy.humMin <= 30 ? 'muy seco' : hoy.humMin <= 40 ? 'seco' : 'normal', hoy.humMin <= 30 ? '#DC2626' : null) +
      chip('💨', 'Viento máximo', r0(hoy.vMax) + ' km/h', 'ráfagas ' + r0(hoy.rMax) + (hoy.horaViento ? ' · ' + hoy.horaViento : ''), hoy.vMax >= 30 ? '#EA580C' : null) +
      chip('🌬️', 'Puelche', hoy.puelche ? 'Sí' : 'No', hoy.puelche ? hoy.puelche.franja : 'sin viento de la cordillera', hoy.puelche ? '#B45309' : null) +
      chip('🌧️', 'Lluvia', mm1_(hoy.lluvia) + ' mm', hoy.probLluvia != null ? 'probabilidad ' + hoy.probLluvia + ' %' : '') +
      chip('⚡', 'Rayos', hoy.rayos.prob + ' %', nvR[1].toLowerCase() + (hoy.rayos.seca ? ' · tormenta seca' : ''), hoy.rayos.prob >= 30 ? nvR[2] : null) +
    '</div>' +
    meteoHtmlHoyHoras_(d) +
    '<div class="mr-cols">' +
      '<div class="mr-bloque"><h5>📅 Lo que viene</h5><div class="mr-dias">' + tarjetas + '</div>' +
        '<p class="mr-nota">' + (semana.length ? '⚠️ Días de mayor riesgo de incendio: <b>' + semana.map(x => etiquetaDia_(x.dia)).join(', ') + '</b>.' : '✅ Los próximos días no muestran riesgo alto de incendio.') + '</p></div>' +
      '<div class="mr-bloque mr-hacer"><h5>✅ Qué hacer hoy</h5><ul>' + hacer.slice(0, 4).map(x => '<li>' + x + '</li>').join('') + '</ul>' +
        '<p class="mr-nota">El riesgo considera temperatura, humedad y viento (mientras más calor, menos humedad y más viento, mayor riesgo). Más detalle en <b>📊 Análisis meteorológico detallado</b>.</p></div>' +
    '</div>';
}
/** Pestaña «Viento y puelche»: las franjas de puelche de los próximos días. */
function renderPuelcheDetalle_(d) {
  const items = d.daily.time.slice(0, 7).map((_, i) => analisisDiaMeteo_(d, i)).filter(x => x.puelche);
  if (!items.length) return '<div class="layer-empty-msg">✅ No se espera puelche en los próximos 7 días.</div>';
  return items.map(x => '<div class="ventana-item"><div class="v-head"><span>' + etiquetaDia_(x.dia) + '</span><span class="v-tag">' + x.puelche.horas + ' h de puelche</span></div>' +
    '<div class="v-grid"><div class="v-cell"><div class="vl">Franja</div><div class="vv">' + x.puelche.franja + ' hrs</div></div>' +
    '<div class="v-cell"><div class="vl">Hora más fuerte</div><div class="vv warn">' + x.puelche.pico + ' · ' + x.puelche.v + ' km/h</div></div>' +
    '<div class="v-cell"><div class="vl">Humedad en esa hora</div><div class="vv">' + x.puelche.hum + ' %</div></div></div></div>').join('');
}
/* 🕒 HOY HORA A HORA + «AHORA» (04-12-2026) ───────────────────────────────────────────────────────────────────────────────
 * Gráfico por hora de HOY en el resumen del Dashboard (T°, humedad, viento y ráfagas) con una línea vertical «Ahora HH:MM»
 * (hora de Chile, America/Santiago = la zona del pronóstico) y las horas ya pasadas sombreadas; debajo, una franja con el
 * riesgo de incendio de cada hora (riesgoIncendio_) y la hora actual marcada. La línea avanza sola cada minuto
 * (meteoTickAhora_). El mismo marcador se usa en el gráfico horario del modal (abrirMeteoHoraria_). */
function meteoAhoraChile_() {
  const p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
  const hora = parseInt(p.hour, 10) % 24, min = parseInt(p.minute, 10);
  return { fecha: p.year + '-' + p.month + '-' + p.day, hora, min, txt: String(hora).padStart(2, '0') + ':' + p.minute };
}
/** Índices de las horas de HOY (Chile) en d.hourly.time. */
function meteoIdxHoy_(h) {
  const hoy = meteoAhoraChile_().fecha;
  return (h && h.time ? h.time : []).map((t, i) => t.slice(0, 10) === hoy ? i : -1).filter(i => i >= 0);
}
/** Posición de «ahora» en una lista de etiquetas «HH:MM» (fracción por los minutos); null si hoy no está en la lista. */
function meteoIndiceAhora_(etiquetas) {
  const a = meteoAhoraChile_();
  const i = etiquetas.findIndex(t => parseInt(String(t).slice(0, 2), 10) === a.hora);
  return i < 0 ? null : { indice: i + a.min / 60, texto: 'Ahora ' + a.txt };
}
function meteoXAhora_(chart, o) {
  if (!o || o.indice == null || !chart.scales.x) return null;
  const sx = chart.scales.x, n = chart.data.labels.length, i0 = Math.floor(o.indice);
  const x0 = sx.getPixelForValue(i0), x1 = i0 + 1 < n ? sx.getPixelForValue(i0 + 1) : x0 + (n > 1 ? sx.getPixelForValue(1) - sx.getPixelForValue(0) : 0);
  const x = x0 + (x1 - x0) * (o.indice - i0), a = chart.chartArea;
  return x < a.left - 1 || x > a.right + 1 ? null : Math.min(Math.max(x, a.left), a.right);
}
/** Plugin de Chart.js (en línea): sombrea lo ya pasado y dibuja la línea «Ahora». Opciones en options.plugins.meteoAhora. */
const meteoPluginAhora_ = {
  id: 'meteoAhora',
  beforeDatasetsDraw(chart, args, o) {
    const x = meteoXAhora_(chart, o); if (x == null) return;
    const { ctx, chartArea: a } = chart;
    ctx.save(); ctx.fillStyle = 'rgba(100,116,139,0.10)'; ctx.fillRect(a.left, a.top, x - a.left, a.bottom - a.top); ctx.restore();
  },
  afterDatasetsDraw(chart, args, o) {
    const x = meteoXAhora_(chart, o); if (x == null) return;
    const { ctx, chartArea: a } = chart;
    ctx.save();
    ctx.strokeStyle = '#DC2626'; ctx.lineWidth = 2; ctx.setLineDash([5, 3]);
    ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = '700 11px system-ui, sans-serif';
    const txt = o.texto || 'Ahora', w = ctx.measureText(txt).width + 12, hgt = 18;
    const bx = Math.min(Math.max(x - w / 2, a.left), a.right - w), by = a.top + 2;
    ctx.fillStyle = '#DC2626';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(bx, by, w, hgt, 9); ctx.fill(); } else ctx.fillRect(bx, by, w, hgt);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, bx + w / 2, by + hgt / 2 + 0.5);
    ctx.beginPath(); ctx.arc(x, a.bottom, 4, 0, Math.PI * 2); ctx.fillStyle = '#DC2626'; ctx.fill();
    ctx.restore();
  },
};
/** HTML del bloque (el gráfico se dibuja después con dibujarMeteoHoyHoras_). */
function meteoHtmlHoyHoras_(d) {
  const h = d.hourly, idx = meteoIdxHoy_(h);
  if (!idx.length) return '';
  const a = meteoAhoraChile_();
  const celdas = idx.map(j => {
    const r = riesgoIncendio_(h.temperature_2m[j], h.relative_humidity_2m[j], h.wind_speed_10m[j]);
    const hh = parseInt(h.time[j].slice(11, 13), 10);
    const cls = hh === a.hora ? ' ahora' : hh < a.hora ? ' pasada' : '';
    return '<div class="mr-rh' + cls + '" data-hora="' + hh + '" style="background:' + r.color + ';" title="' + h.time[j].slice(11, 16) + ' · riesgo ' + r.etiqueta.toLowerCase() +
      ' · ' + Math.round(h.temperature_2m[j] || 0) + ' °C · HR ' + Math.round(h.relative_humidity_2m[j] || 0) + ' % · viento ' + Math.round(h.wind_speed_10m[j] || 0) + ' km/h"><span>' +
      String(hh).padStart(2, '0') + '</span></div>';
  }).join('');
  return '<div class="mr-bloque mr-horas"><h5>🕒 Hoy hora a hora <small id="mr-horas-ahora">· ahora son las ' + a.txt + '</small></h5>' +
    '<div class="dash-chart" style="height:250px;"><canvas id="ch-meteo-hoy-horas"></canvas></div>' +
    '<div class="mr-rh-tit">🔥 Riesgo de incendio por hora</div><div class="mr-rh-fila" id="mr-rh-fila">' + celdas + '</div>' +
    '<div class="mr-rh-ley"><span style="background:#16A34A"></span>Bajo <span style="background:#F59E0B"></span>Moderado <span style="background:#EA580C"></span>Alto <span style="background:#DC2626"></span>Extremo' +
    ' · <b class="mr-rh-ley-ahora">▮</b> hora actual · lo sombreado ya pasó</div></div>';
}
function dibujarMeteoHoyHoras_(d) {
  destruirChartMeteo_('hoyHoras');
  const cv = document.getElementById('ch-meteo-hoy-horas');
  if (!cv || typeof Chart === 'undefined') return;
  const h = d.hourly, idx = meteoIdxHoy_(h);
  const labels = idx.map(j => h.time[j].slice(11, 16));
  const serie = k => idx.map(j => (h[k] ? h[k][j] : null));
  meteoCharts.hoyHoras = new Chart(cv, {
    data: { labels, datasets: [
      { type: 'line', label: 'T° (°C)', data: serie('temperature_2m'), borderColor: '#EF4444', backgroundColor: '#EF4444', yAxisID: 'y', tension: 0.4, pointRadius: 2, borderWidth: 2.2 },
      { type: 'line', label: 'Viento (km/h)', data: serie('wind_speed_10m'), borderColor: '#16A34A', backgroundColor: '#16A34A', yAxisID: 'y', tension: 0.4, pointRadius: 2, borderWidth: 2 },
      { type: 'line', label: 'Ráfagas (km/h)', data: serie('wind_gusts_10m'), borderColor: '#F97316', backgroundColor: '#F97316', yAxisID: 'y', tension: 0.4, pointRadius: 0, borderWidth: 1.6, borderDash: [6, 3] },
      { type: 'line', label: 'Humedad (%)', data: serie('relative_humidity_2m'), borderColor: '#3B82F6', backgroundColor: 'rgba(59,130,246,0.08)', yAxisID: 'yH', tension: 0.4, pointRadius: 0, borderWidth: 2, fill: true },
    ] },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 6 } },
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 }, usePointStyle: true } },
        tooltip: { callbacks: { label: c => ' ' + c.dataset.label + ': ' + (c.parsed.y != null ? Math.round(c.parsed.y * 10) / 10 : '—') } },
        meteoAhora: meteoIndiceAhora_(labels),
      },
      scales: {
        x: { ticks: { font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } },
        y: { position: 'left', suggestedMin: 0, title: { display: true, text: '°C · km/h' } },
        yH: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, ticks: { callback: v => v + '%' } },
      },
    },
    plugins: [meteoPluginAhora_],
  });
  meteoTickAhora_();
}
/** Cada minuto: mueve la línea «Ahora» de los gráficos horarios y la hora actual de la franja de riesgo. */
function meteoTickAhora_() {
  if (meteoTickAhora_._t) return;
  meteoTickAhora_._t = setInterval(() => {
    const a = meteoAhoraChile_();
    [meteoCharts.hoyHoras, meteoHorariaChart_].forEach(ch => {
      if (!ch || !ch.options || !ch.options.plugins) return;
      ch.options.plugins.meteoAhora = meteoIndiceAhora_(ch.data.labels);
      try { ch.update('none'); } catch (e) {}
    });
    const t = document.getElementById('mr-horas-ahora'); if (t) t.textContent = '· ahora son las ' + a.txt;
    document.querySelectorAll('#mr-rh-fila .mr-rh').forEach(c => {
      const hh = parseInt(c.dataset.hora, 10);
      c.classList.toggle('ahora', hh === a.hora); c.classList.toggle('pasada', hh < a.hora);
    });
  }, 60000);
}
/* 📤 COMPARTIR EL RESUMEN DEL TIEMPO (04-12-2026) ─────────────────────────────────────────────────────────────────────────
 * Barra sobre #dash-meteo: 📤 Compartir (Web Share con la imagen: en el celular abre WhatsApp y otras apps; si el navegador no
 * comparte archivos, copia la imagen), 📋 Copiar imagen (pegar con Ctrl+V en WhatsApp Web), 🖼️ Descargar imagen (PNG) y 📄 PDF.
 * La imagen = html2canvas de #dash-meteo con un encabezado (comuna, fecha y hora, fuente); la barra no sale (data-html2canvas-ignore). */
function meteoHtmlBarraCompartir_() {
  return '<div class="mr-compartir" data-html2canvas-ignore="true"><span>Compartir este resumen:</span>' +
    '<button type="button" data-mrc="compartir" title="Compartir la imagen (WhatsApp, correo…)">📤 Compartir</button>' +
    '<button type="button" data-mrc="copiar" title="Copiar la imagen para pegarla (Ctrl+V) en WhatsApp Web">📋 Copiar imagen</button>' +
    '<button type="button" data-mrc="imagen" title="Descargar como imagen PNG">🖼️ Imagen</button>' +
    '<button type="button" data-mrc="pdf" title="Descargar como PDF">📄 PDF</button></div>';
}
function meteoNombreArchivo_(ext) {
  const a = meteoAhoraChile_();
  const com = String(state.meteoResumenComuna || 'region').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_');
  return 'tiempo_' + com + '_' + a.fecha + '_' + a.txt.replace(':', 'h') + '.' + ext;
}
async function meteoCapturar_() {
  if (typeof html2canvas === 'undefined') throw new Error('No se cargó html2canvas');
  const el = document.getElementById('dash-meteo');
  const oscuro = document.body.classList.contains('tema-oscuro');
  const fondo = oscuro ? '#0B1220' : '#FFFFFF';
  const ahora = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'full', timeStyle: 'short' });
  return html2canvas(el, {
    scale: 2, backgroundColor: fondo, useCORS: true, logging: false,
    onclone: doc => {
      const c = doc.getElementById('dash-meteo'); if (!c) return;
      c.style.padding = '16px'; c.style.background = fondo;
      const cab = doc.createElement('div');
      cab.style.cssText = 'display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin:0 0 12px;padding:0 0 10px;border-bottom:2px solid #15803D;font-family:system-ui,sans-serif;';
      cab.innerHTML = '<div><div style="font-size:18px;font-weight:800;color:' + (oscuro ? '#F1F5F9' : '#0F172A') + ';">🌤️ El tiempo en ' + escapeHtml_(state.meteoResumenComuna || 'la región') + '</div>' +
        '<div style="font-size:12px;color:#64748B;">' + escapeHtml_(ahora) + ' (hora de Chile)</div></div>' +
        '<div style="font-size:11px;color:#64748B;text-align:right;">Copamiento Territorial<br>Fuente: Open-Meteo</div>';
      c.insertBefore(cab, c.firstChild);
    },
  });
}
const meteoBlob_ = canvas => new Promise((ok, mal) => canvas.toBlob(b => (b ? ok(b) : mal(new Error('No se pudo crear la imagen'))), 'image/png'));
function meteoDescargarBlob_(blob, nombre) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function meteoCopiarImagen_(promesaBlob) {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error('Este navegador no permite copiar imágenes');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': promesaBlob })]);   // promesa: así lo acepta también Safari
}
function meteoEnlazarCompartir_(cont) {
  if (cont._mrcListo) return;
  cont._mrcListo = true;
  cont.addEventListener('click', async e => {
    const b = e.target.closest('[data-mrc]'); if (!b || b.disabled) return;
    const accion = b.dataset.mrc, txtBtn = b.textContent;
    const toast = m => (typeof mostrarToast_ === 'function' ? mostrarToast_(m) : alert(m));
    b.disabled = true; b.textContent = '⏳ Preparando…';
    try {
      if (accion === 'copiar') {
        // La promesa se entrega de inmediato al portapapeles (el gesto del usuario sigue vigente mientras se arma la imagen)
        await meteoCopiarImagen_(meteoCapturar_().then(meteoBlob_));
        toast('📋 Imagen copiada: pégala con Ctrl+V en WhatsApp');
      } else {
        const canvas = await meteoCapturar_();
        if (accion === 'pdf') {
          const { jsPDF } = window.jspdf || {};
          if (!jsPDF) throw new Error('No se cargó jsPDF');
          const w = canvas.width / 2, h = canvas.height / 2;
          const pdf = new jsPDF({ orientation: w > h ? 'l' : 'p', unit: 'px', format: [w, h], hotfixes: ['px_scaling'] });
          pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
          pdf.save(meteoNombreArchivo_('pdf'));
          toast('📄 PDF descargado');
        } else {
          const blob = await meteoBlob_(canvas), nombre = meteoNombreArchivo_('png');
          if (accion === 'imagen') { meteoDescargarBlob_(blob, nombre); toast('🖼️ Imagen descargada'); }
          else {
            const archivo = new File([blob], nombre, { type: 'image/png' });
            if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
              try { await navigator.share({ files: [archivo], title: 'El tiempo en ' + (state.meteoResumenComuna || 'la región'), text: '🌤️ El tiempo en ' + (state.meteoResumenComuna || 'la región') + ' · Copamiento Territorial' }); }
              catch (err) { if (err && err.name !== 'AbortError') throw err; }
            } else {
              try { await meteoCopiarImagen_(blob); toast('📋 Este navegador no comparte directo: la imagen quedó copiada, pégala con Ctrl+V en WhatsApp'); }
              catch (err) { meteoDescargarBlob_(blob, nombre); toast('🖼️ Imagen descargada: adjúntala en WhatsApp'); }
            }
          }
        }
      }
    } catch (err) {
      console.error('compartir meteo:', err);
      toast('⚠️ No se pudo ' + (accion === 'pdf' ? 'crear el PDF' : accion === 'copiar' ? 'copiar la imagen' : 'preparar la imagen') + ': ' + (err.message || err));
    } finally { b.disabled = false; b.textContent = txtBtn; }
  });
}
/** Botón «Ver análisis detallado» y pestañas (se enlazan una vez). Los gráficos se reajustan al mostrarse. */
function prepararDetalleMeteo_() {
  const btn = document.getElementById('meteo-det-toggle'), cuerpo = document.getElementById('meteo-det-cuerpo');
  if (!btn || btn._listo) return;
  btn._listo = true;
  const reajustar = () => setTimeout(() => Object.values(meteoCharts).forEach(c => { try { c.resize(); } catch (e) {} }), 60);
  btn.addEventListener('click', () => {
    cuerpo.hidden = !cuerpo.hidden;
    btn.setAttribute('aria-expanded', String(!cuerpo.hidden));
    btn.textContent = cuerpo.hidden ? 'Ver análisis detallado ▾' : 'Ocultar análisis detallado ▴';
    reajustar();
  });
  document.getElementById('meteo-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-mtab]'); if (!b) return;
    document.querySelectorAll('#meteo-tabs [data-mtab]').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('#meteo-det-cuerpo .meteo-panel').forEach(p => p.classList.toggle('on', p.dataset.mpanel === b.dataset.mtab));
    reajustar();
  });
}

/* ⚡ TORMENTAS ELÉCTRICAS (21-10-2026) ────────────────────────────────────────────────────────────────────────────────────
 * Open-Meteo no entrega una «probabilidad de rayos» para Chile; se ESTIMA por hora con lo que sí entrega:
 *   · weather_code 95 / 96 / 99 = el modelo pronostica tormenta (con o sin granizo) → 70 % / 85 %;
 *   · si no, la energía para convección (CAPE, J/kg) ajustada por el índice de levantamiento (LI: más negativo = más inestable)
 *     y por la probabilidad de lluvia (sin humedad no hay disparo de la tormenta).
 * La probabilidad del día es la de su hora más alta. «Tormenta seca»: probabilidad ≥ 30 % con < 2 mm de lluvia en el día →
 * rayos que pueden iniciar incendios sin lluvia que los apague (lo más relevante para el copamiento). */
const TORMENTA_NIVELES = [[70, 'Muy alta', '#7C3AED'], [50, 'Alta', '#DC2626'], [30, 'Moderada', '#F59E0B'], [15, 'Baja', '#FACC15'], [0, 'Muy baja', '#CBD5E1']];
function nivelTormenta_(p) { return TORMENTA_NIVELES.find(([min]) => p >= min) || TORMENTA_NIVELES[TORMENTA_NIVELES.length - 1]; }
function probTormentaHora_(wc, cape, li, pp) {
  if (wc === 96 || wc === 99) return 85;
  if (wc === 95) return 70;
  cape = cape || 0;
  const fCape = cape >= 2000 ? 0.75 : cape >= 1000 ? 0.55 : cape >= 500 ? 0.35 : cape >= 250 ? 0.2 : cape >= 100 ? 0.1 : 0;
  if (!fCape) return 0;
  const fLi = li == null ? 0.8 : li <= -4 ? 1.2 : li <= -2 ? 1 : li <= 0 ? 0.7 : 0.35;
  const fLluvia = Math.max(pp == null ? 30 : pp, 20) / 100;
  return Math.min(65, Math.round(100 * fCape * fLi * (0.4 + 0.6 * fLluvia)));   // sin tormenta pronosticada, tope 65 %
}
/** Probabilidad diaria de tormenta eléctrica: [{ dia, prob, horas, desde, hasta, lluvia, seca, capeMax }]. */
function tormentasPorDia_(d) {
  const h = d.hourly || {}, dias = (d.daily && d.daily.time) || [];
  return dias.map((dia, i) => {
    let prob = 0, horas = 0, desde = null, hasta = null, capeMax = 0;
    (h.time || []).forEach((t, j) => {
      if (t.slice(0, 10) !== dia) return;
      const p = probTormentaHora_(h.weather_code && h.weather_code[j], h.cape && h.cape[j], h.lifted_index && h.lifted_index[j], h.precipitation_probability && h.precipitation_probability[j]);
      capeMax = Math.max(capeMax, (h.cape && h.cape[j]) || 0);
      if (p >= 30) { horas++; if (!desde) desde = t.slice(11, 16); hasta = t.slice(11, 16); }
      prob = Math.max(prob, p);
    });
    const dwc = d.daily.weather_code && d.daily.weather_code[i];
    if (dwc >= 95) prob = Math.max(prob, dwc === 95 ? 70 : 85);
    const lluvia = (d.daily.precipitation_sum && d.daily.precipitation_sum[i]) || 0;
    return { dia, prob, horas, desde, hasta, lluvia, capeMax, seca: prob >= 30 && lluvia < 2 };
  });
}
function renderTormentasMeteo_(dP, labels, comuna) {
  const T = tormentasPorDia_(dP);
  destruirChartMeteo_('tormentas');
  const cv = document.getElementById('ch-meteo-tormentas');
  if (cv) meteoCharts.tormentas = new Chart(cv, {
    type: 'bar',
    data: { labels, datasets: [{ label: 'Probabilidad de tormenta eléctrica (%)', data: T.map(t => t.prob),
      backgroundColor: T.map(t => nivelTormenta_(t.prob)[2]), borderColor: T.map(t => t.seca ? '#7F1D1D' : 'transparent'), borderWidth: T.map(t => t.seca ? 2 : 0), borderRadius: 4 }] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => { const t = T[c.dataIndex]; return ' ' + t.prob + '% · ' + nivelTormenta_(t.prob)[1] + (t.seca ? ' · ⚠️ tormenta seca' : '') + ' · lluvia ' + t.lluvia.toFixed(1) + ' mm'; } } } },
      scales: { y: { min: 0, max: 100, title: { display: true, text: '%' } }, x: { ticks: { font: { size: 10 }, maxRotation: 0 } } } },
  });
  const hoy = T[0] || { prob: 0 }, riesgosos = T.filter(t => t.prob >= 30), secas = T.filter(t => t.seca);
  const nv = nivelTormenta_(hoy.prob);
  document.getElementById('meteo-tormentas-analisis').innerHTML =
    '<b>⚡ ' + escapeHtml_(comuna) + ':</b> hoy la probabilidad de tormenta eléctrica es <b style="color:' + nv[2] + ';">' + hoy.prob + '% (' + nv[1].toLowerCase() + ')</b>. ' +
    (riesgosos.length
      ? 'En los próximos 14 días hay <b>' + riesgosos.length + ' día(s)</b> con probabilidad moderada o mayor: ' + riesgosos.map(t => etiquetaDia_(t.dia) + ' (' + t.prob + '%)').join(', ') + '. ' +
        (secas.length ? '<b style="color:#B91C1C;">' + secas.length + ' podrían ser tormentas secas</b> (rayos con menos de 2 mm de lluvia): riesgo de incendios por rayo; conviene reforzar la vigilancia y la detección temprana esos días.' : 'Vienen con lluvia, lo que reduce el riesgo de incendio por rayo.')
      : 'No se proyectan días con probabilidad moderada o mayor en los próximos 14 días.') +
    ' <span style="color:var(--text-tertiary);">Colores: ' + TORMENTA_NIVELES.slice().reverse().map(([m, n, c]) => '<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:' + c + ';"></span> ' + n).join(' · ') + ' · borde rojo = tormenta seca.</span>';
  document.getElementById('meteo-ventanas-tormentas').innerHTML = riesgosos.slice(0, 8).map(t => {
    const n = nivelTormenta_(t.prob);
    return '<div class="ventana-item' + (t.seca ? ' severa' : '') + '"><div class="v-head"><span>' + etiquetaDia_(t.dia) + '</span><span class="v-tag" style="background:' + n[2] + ';color:#fff;">⚡ ' + t.prob + '% · ' + n[1] + '</span></div>' +
      '<div class="v-grid"><div class="v-cell"><div class="vl">Ventana probable</div><div class="vv">' + (t.desde ? t.desde + ' a ' + String((parseInt(t.hasta.slice(0, 2), 10) + 1) % 24).padStart(2, '0') + ':00 hrs' : '—') + '</div></div>' +
      '<div class="v-cell"><div class="vl">Lluvia del día</div><div class="vv' + (t.seca ? ' warn' : '') + '">' + t.lluvia.toFixed(1) + ' mm' + (t.seca ? ' · seca' : '') + '</div></div>' +
      '<div class="v-cell"><div class="vl">Energía convectiva (CAPE)</div><div class="vv">' + Math.round(t.capeMax) + ' J/kg</div></div></div></div>';
  }).join('');
}

// Ventanas de peligro de viento: agrupa horas consecutivas con viento ≥25 km/h o ráfagas ≥40.
function renderVentanasViento_(hourly) {
  if (!hourly || !hourly.time) return '<div class="layer-empty-msg">Sin datos horarios.</div>';
  const UMBRAL_V = 25, UMBRAL_R = 40;
  const ventanas = []; let actual = null;
  hourly.time.forEach((t, i) => {
    const v = hourly.wind_speed_10m[i] || 0, r = hourly.wind_gusts_10m[i] || 0, dir = hourly.wind_direction_10m[i];
    const peligro = v >= UMBRAL_V || r >= UMBRAL_R;
    const dia = t.slice(0, 10), hora = t.slice(11, 16);
    if (peligro) {
      if (actual && actual.dia === dia && actual.ultimoIdx === i - 1) { actual.fin = hora; actual.horas++; actual.maxV = Math.max(actual.maxV, v); actual.maxR = Math.max(actual.maxR, r); actual.dirs.push(dir); actual.ultimoIdx = i; }
      else { if (actual) ventanas.push(actual); actual = { dia, inicio: hora, fin: hora, horas: 1, maxV: v, maxR: r, dirs: [dir], ultimoIdx: i }; }
    }
  });
  if (actual) ventanas.push(actual);
  const relevantes = ventanas.filter(w => w.horas >= 2); // al menos 2 h sostenidas
  if (!relevantes.length) return '<div class="layer-empty-msg">✅ Sin ventanas de peligro de viento en los próximos 14 días.</div>';
  return relevantes.slice(0, 8).map(w => {
    const dirDom = dirCardinal_(w.dirs.reduce((a, b) => a + (b || 0), 0) / w.dirs.length);
    const finH = (parseInt(w.fin.slice(0, 2), 10) + 1) % 24;
    return '<div class="ventana-item"><div class="v-head"><span>' + etiquetaDia_(w.dia) + '</span><span class="v-tag">' + w.horas + 'h sostenidas</span></div>' +
      '<div class="v-grid"><div class="v-cell"><div class="vl">Viento máximo</div><div class="vv warn">' + Math.round(w.maxV) + ' km/h</div></div>' +
      '<div class="v-cell"><div class="vl">Ráfaga máxima</div><div class="vv warn">' + Math.round(w.maxR) + ' km/h</div></div>' +
      '<div class="v-cell"><div class="vl">Dir. predominante</div><div class="vv">' + dirDom + '</div></div>' +
      '<div class="v-cell"><div class="vl">Ventana crítica</div><div class="vv">' + w.inicio + ' a ' + String(finH).padStart(2, '0') + ':00 hrs</div></div></div></div>';
  }).join('');
}

// Ventanas de heladas: días con mínima ≤ 2 °C, con horas bajo cero si las hay.
function renderVentanasHeladas_(daily, hourly) {
  if (!daily || !daily.time) return '<div class="layer-empty-msg">Sin datos.</div>';
  const items = [];
  daily.time.forEach((dia, i) => {
    const min = daily.temperature_2m_min[i];
    if (min == null || min > 2) return;
    let horasBajoCero = 0;
    if (hourly && hourly.time) hourly.time.forEach((t, j) => { if (t.slice(0, 10) === dia && (hourly.temperature_2m[j] || 99) <= 0) horasBajoCero++; });
    const severa = min <= 0;
    const intensidad = min <= -2 ? 'Severa' : min <= 0 ? 'Moderada' : 'Leve';
    const tag = severa ? (horasBajoCero + 'h bajo cero') : 'Alerta (cercano a 0 °C)';
    items.push('<div class="ventana-item helada' + (severa ? ' severa' : '') + '"><div class="v-head"><span>' + etiquetaDia_(dia) + '</span><span class="v-tag">' + tag + '</span></div>' +
      '<div class="v-grid"><div class="v-cell"><div class="vl">Temperatura mínima</div><div class="vv cold">' + min.toFixed(1) + ' °C</div></div>' +
      '<div class="v-cell"><div class="vl">Intensidad</div><div class="vv">' + intensidad + '</div></div></div></div>');
  });
  if (!items.length) return '<div class="layer-empty-msg">✅ Sin riesgo de heladas en los próximos 14 días.</div>';
  return items.join('');
}

function mbox_(label, val, unit) {
  return '<div class="meteo-box"><div class="m-label">' + label + '</div><div class="m-value">' + (val != null ? Math.round(val * 10) / 10 : '—') + ' <span class="m-unit">' + unit + '</span></div></div>';
}
// Índice simplificado de riesgo de incendio: temperatura + humedad + viento.
function riesgoIncendio_(temp, hum, viento) {
  temp = temp || 0; hum = hum == null ? 50 : hum; viento = viento || 0;
  let score = 0;
  if (temp >= 30) score += 3; else if (temp >= 25) score += 2; else if (temp >= 20) score += 1;
  if (hum <= 20) score += 3; else if (hum <= 30) score += 2; else if (hum <= 40) score += 1;
  if (viento >= 40) score += 3; else if (viento >= 25) score += 2; else if (viento >= 15) score += 1;
  if (score >= 7) return { nivel: 'extremo', etiqueta: 'EXTREMO', color: '#DC2626', analisis: 'Condiciones críticas: calor, baja humedad y viento fuerte. Máxima probabilidad de ignición y propagación rápida; reforzar copamiento y vigilancia.' };
  if (score >= 5) return { nivel: 'alto', etiqueta: 'ALTO', color: '#EA580C', analisis: 'Riesgo alto de incendio: la combinación de temperatura, humedad y viento favorece la propagación. Mantener recursos en alerta.' };
  if (score >= 3) return { nivel: 'moderado', etiqueta: 'MODERADO', color: '#F59E0B', analisis: 'Riesgo moderado: condiciones parcialmente favorables al fuego. Monitorear evolución del viento y la humedad.' };
  return { nivel: 'bajo', etiqueta: 'BAJO', color: '#16A34A', analisis: 'Riesgo bajo: condiciones desfavorables para la propagación de incendios.' };
}
function analisisSemana_(daily) {
  if (!daily || !daily.time) return '';
  let diasAlto = 0, maxT = -99, maxV = 0;
  daily.time.forEach((t, i) => {
    const r = riesgoIncendio_(daily.temperature_2m_max[i], daily.relative_humidity_2m_min[i], daily.wind_speed_10m_max[i]);
    if (r.nivel === 'alto' || r.nivel === 'extremo') diasAlto++;
    maxT = Math.max(maxT, daily.temperature_2m_max[i] || -99); maxV = Math.max(maxV, daily.wind_speed_10m_max[i] || 0);
  });
  if (diasAlto === 0) return 'En los próximos 7 días no se proyectan jornadas de riesgo alto.';
  return 'Se proyectan ' + diasAlto + ' día(s) con riesgo alto o extremo en la semana (máx. ' + Math.round(maxT) + ' °C, viento hasta ' + Math.round(maxV) + ' km/h).';
}

/* ==================== PANEL DE ADMINISTRACIÓN DEL SISTEMA (solo Admin) ==================== */
// Refresca la sección activa del panel de administración si está visible
function refrescarAdminSiVisible_() {
  if (state.vistaActual === 'admin' && state.adminSeccion) cargarSeccionAdmin_(state.adminSeccion);
}

state.adminSeccion = 'resumen';

function cargarSeccionAdmin_(seccion) {
  state.adminSeccion = seccion;
  document.querySelectorAll('.admin-menu-item').forEach(b => b.classList.toggle('active', b.dataset.seccion === seccion));
  const c = document.getElementById('admin-content');
  c.innerHTML = '<div class="layer-empty-msg">Cargando…</div>';
  const fn = {
    resumen: adminSeccionResumen_, usuarios: adminSeccionUsuarios_, permisosPerfil: adminSeccionPermisosPerfil_, instituciones: adminSeccionInstituciones_,
    recursos: adminSeccionRecursos_, tiposRecurso: adminSeccionTiposRecurso_, patrulleros: adminSeccionPatrulleros_, comunas: adminSeccionComunas_, areaComunas: adminSeccionAreaComunas_, auditoria: adminSeccionAuditoria_, auditoriaPerfiles: adminSeccionAuditoriaPerfiles_, modulosPerfil: adminSeccionModulosPerfil_, actividad: adminSeccionActividad_, sesiones: adminSeccionSesiones_,
    appPatrulleros: adminSeccionAppPatrulleros_, appAcciones: adminSeccionAppAcciones_,
    limpieza: adminSeccionLimpieza_,   // js/37 (SQL 154)
    delegados: adminSeccionDelegados_,   // js/12 (SQL 185): delegados de prevención por área y feriados
    usuariosRecursos: adminSeccionUsuariosRecursos_,   // js/41 (SQL 186): cuentas de los recursos para la App Bitácora
    usuariosSupervisores: adminSeccionUsuariosSupervisores_,   // js/48 (SQL 230): Supervisores de empresa con su RUT
  }[seccion];
  if (fn) fn(c);
}

function adminHead_(titulo, sub, toolbarHtml) {
  return '<div class="admin-head"><div><h2>' + titulo + '</h2><p>' + sub + '</p></div><div class="admin-toolbar">' + (toolbarHtml || '') + '</div></div>';
}

// ---------- RESUMEN DEL SISTEMA ----------
async function adminSeccionResumen_(c) {
  const { data: st } = await supabaseClient.from('v_admin_estadisticas').select('*').maybeSingle();
  const { data: ult } = await supabaseClient.from('auditoria').select('fecha, usuario_nombre, tabla, operacion, descripcion').order('fecha', { ascending: false }).limit(10);
  const s = st || {};
  c.innerHTML = adminHead_('Resumen del sistema', 'Estado general de los mantenedores y actividad reciente') +
    '<div class="dash-kpis" style="margin-bottom:18px;">' +
    kpi_('Usuarios', s.usuarios_total || 0, (s.usuarios_activos || 0) + ' activo(s)') +
    kpi_('Instituciones activas', s.instituciones_activas || 0, 'en el catálogo') +
    kpi_('Recursos maestro', s.recursos_maestro_activos || 0, 'activos') +
    kpi_('Patrulleros', s.patrulleros || 0, 'registrados') +
    kpi_('Comunas', s.comunas || 0, 'en el sistema') +
    kpi_('Periodos activos', s.periodos_activos || 0, 'copamiento vigente') +
    kpi_('Planes de alerta activos', s.planes_activos || 0, 'Amarilla / Roja') +
    kpi_('Cambios (24 h / 7 d)', (s.cambios_24h || 0) + ' / ' + (s.cambios_7d || 0), 'registros de auditoría') +
    '</div>' +
    '<div class="dash-card"><div class="dash-card-title" style="display:flex;justify-content:space-between;"><span>Últimos cambios</span><button class="popup-btn" id="btn-ir-auditoria">Ver auditoría completa →</button></div>' +
    '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Fecha</th><th>Usuario</th><th>Operación</th><th>Detalle</th></tr></thead><tbody>' +
    ((ult || []).map(a => '<tr><td style="white-space:nowrap;">' + new Date(a.fecha).toLocaleString('es-CL') + '</td><td>' + escapeHtml_(a.usuario_nombre || 'Sistema') + '</td><td><span class="audit-op ' + a.operacion + '">' + a.operacion + '</span></td><td>' + escapeHtml_(a.descripcion || a.tabla) + '</td></tr>').join('') || '<tr><td colspan="4" style="padding:14px;color:var(--text-tertiary);">Sin actividad registrada aún.</td></tr>') +
    '</tbody></table></div></div>';
  const b = document.getElementById('btn-ir-auditoria'); if (b) b.addEventListener('click', () => cargarSeccionAdmin_('auditoria'));
}

// ===== Helpers de presentación para mantenedores =====
state.admDensidad = state.admDensidad || 'normal';
const COLORES_AVATAR = ['#2563EB','#7C3AED','#059669','#DC2626','#EA580C','#0891B2','#DB2777','#65A30D'];
function colorAvatar_(txt) { let h = 0; for (const ch of (txt || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORES_AVATAR[h % COLORES_AVATAR.length]; }
function avatar_(nombre, sm) { return '<span class="avatar' + (sm ? ' sm' : '') + '" style="background:' + colorAvatar_(nombre) + '">' + escapeHtml_(initials(nombre)) + '</span>'; }
function badgePerfil_(p) {
  const m = { 'Administrador': 'bdg-admin', 'GRD': 'bdg-grd', 'Visor': 'bdg-visor', 'Jefe de Área Relacionamiento': 'bdg-jefe', 'Subgerente de Relacionamiento': 'bdg-subg', 'Gestor de Relacionamiento Territorial': 'bdg-jefe', 'Asociación de Agricultores': 'bdg-ok' };
  return '<span class="bdg ' + (m[p] || 'bdg-neutral') + '" title="' + escapeHtml_(p || '') + '">' + escapeHtml_(p === 'Jefe de Área Relacionamiento' ? 'Jefe de Área' : p === 'Subgerente de Relacionamiento' ? 'Subgerente' : p === 'Gestor de Relacionamiento Territorial' ? 'GRT' : p === 'Asociación de Agricultores' ? '🌾 Asociación' : p) + '</span>';
}
function admKpi_(ico, bg, label, value, opts) {
  opts = opts || {};
  // click: '' es un filtro válido (= todos, p.ej. la tarjeta "Total"): no evaluar por truthiness.
  const clic = typeof opts.click === 'string';
  return '<div class="adm-kpi' + (clic ? ' clickable' : '') + (opts.activo ? ' activo' : '') + '"' + (clic ? ' data-kpi="' + escapeHtml_(opts.click) + '"' : '') + '>' +
    '<div class="ak-ico" style="background:' + bg + '">' + ico + '</div><div><div class="ak-label">' + label + '</div><div class="ak-value">' + value + '</div></div></div>';
}
function densToggle_() {
  return '<div class="dens-toggle" title="Densidad de la tabla">' + ['compacta','normal','amplia'].map(d =>
    '<button class="dens-btn' + (state.admDensidad === d ? ' active' : '') + '" data-dens="' + d + '">' + d.charAt(0).toUpperCase() + d.slice(1) + '</button>').join('') + '</div>';
}
function bindDensidad_(c, rerender) {
  c.querySelectorAll('[data-dens]').forEach(b => b.addEventListener('click', () => { state.admDensidad = b.dataset.dens; rerender(); }));
}
// Botón de acción compacto con ícono SVG. tipo: editar | clave | activar | desactivar | eliminar | mapa
const ICONOS_ACT = {
  editar:     '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  clave:      '<svg viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>',
  desactivar: '<svg viewBox="0 0 24 24"><path d="M18.36 6.64A9 9 0 1 1 5.64 6.64"/><line x1="12" y1="2" x2="12" y2="12"/></svg>',
  activar:    '<svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  eliminar:   '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  mapa:       '<svg viewBox="0 0 24 24"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>',
};
ICONOS_ACT.permisos = '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>';
const TITULOS_ACT = { editar: 'Editar', clave: 'Resetear clave', desactivar: 'Desactivar', activar: 'Activar', eliminar: 'Eliminar', mapa: 'Ir al mapa', permisos: 'Permisos: módulos, edición y capas' };
function actBtn_(tipo, dataAttrs) {
  const cls = tipo === 'eliminar' ? ' danger' : (tipo === 'desactivar' ? ' warn' : '');
  return '<button class="act-btn' + cls + '" title="' + TITULOS_ACT[tipo] + '" ' + dataAttrs + '>' + ICONOS_ACT[tipo] + '</button>';
}
function grupoRow_(titulo, n, cols) { return '<tr class="grupo-row"><td colspan="' + cols + '">' + escapeHtml_(titulo) + '<span class="g-count">' + n + '</span></td></tr>'; }

// ---------- USUARIOS ----------
/** Sectores de cada gestor (01-12-2026): sale de los contactos oficiales MINGEO por fundo (SQL 179e, `fundos_cmpc_contacto`):
 *  correo del gestor del fundo → «sector» de esos fundos. Devuelve { correo: Set(sector) }. Una vez por sesión; sin la tabla, {}. */
async function sectoresPorCorreo_() {
  if (state.sectoresPorCorreo) return state.sectoresPorCorreo;
  const mapa = {};
  try {
    for (let desde = 0; desde < 20000; desde += 1000) {
      const { data, error } = await supabaseClient.from('fundos_cmpc_contacto').select('sector, email_gestor').range(desde, desde + 999);
      if (error || !data) break;
      data.forEach(x => {
        const m = String(x.email_gestor || '').trim().toLowerCase(); const s = String(x.sector || '').trim();
        if (m && s) (mapa[m] = mapa[m] || new Set()).add(s);
      });
      if (data.length < 1000) break;
    }
  } catch (e) { /* sin SQL 179e */ }
  state.sectoresPorCorreo = mapa;
  return mapa;
}

async function adminSeccionUsuarios_(c) {
  const { data, error } = await supabaseClient.functions.invoke('admin-usuarios', { body: { action: 'listar' } });
  if (error || !data || !data.ok) { c.innerHTML = adminHead_('Usuarios', 'Gestión de accesos') + '<div class="layer-empty-msg">No se pudo cargar: ' + await mensajeErrorEdgeFunction_(data, error) + '</div>'; return; }
  state.usuarios = data.usuarios;
  // Subgerentes (SQL 107): en la BD son Jefe de Área + subgerencia; aquí se muestran con su perfil propio
  state.subgPorPerfil = {};
  try {
    const { data: ps } = await supabaseClient.from('perfil_subgerencias').select('perfil_id, subgerencia');
    (ps || []).forEach(x => { state.subgPorPerfil[x.perfil_id] = x.subgerencia; });
  } catch (e) { /* sin SQL 107 */ }
  state.usuarios.forEach(u => { if (state.subgPorPerfil[u.id]) { u.perfil = 'Subgerente de Relacionamiento'; u.subgerencia = state.subgPorPerfil[u.id]; } });
  // Gestores de Relacionamiento Territorial (SQL 119): Jefe de Área + marca
  state.grtPorPerfil = {};
  try {
    const { data: gs } = await supabaseClient.from('perfil_gestor_territorial').select('perfil_id');
    (gs || []).forEach(x => { state.grtPorPerfil[x.perfil_id] = true; });
  } catch (e) { /* sin SQL 119 */ }
  state.usuarios.forEach(u => { if (state.grtPorPerfil[u.id] && !state.subgPorPerfil[u.id]) u.perfil = PERFIL_GRT; });
  // Asociación de Agricultores (SQL 129): Visor + marca
  state.asocPorPerfil = {};
  try {
    const { data: as } = await supabaseClient.from('perfil_asociacion').select('perfil_id, asociacion');
    (as || []).forEach(x => { state.asocPorPerfil[x.perfil_id] = x.asociacion; });
  } catch (e) { /* sin SQL 129 */ }
  state.usuarios.forEach(u => { if (state.asocPorPerfil[u.id] && u.perfil === 'Visor') u.perfil = PERFIL_ASOC; });
  // Perfil SSO (SQL 184): Visor + marca
  state.ssoPorPerfil = {};
  try {
    const { data: ss } = await supabaseClient.from('perfil_sso').select('perfil_id');
    (ss || []).forEach(x => { state.ssoPorPerfil[x.perfil_id] = true; });
  } catch (e) { /* sin SQL 184 */ }
  state.usuarios.forEach(u => { if (state.ssoPorPerfil[u.id] && u.perfil === 'Visor') u.perfil = PERFIL_SSO; });
  // Supervisor de empresa (SQL 195): Visor + perfil_supervisor (empresa)
  state.supPorPerfil = {}; state.supEmpresaPorPerfil = {};
  try {
    const { data: su } = await supabaseClient.from('perfil_supervisor').select('perfil_id, empresa_id, empresas(nombre)');
    (su || []).forEach(x => { state.supPorPerfil[x.perfil_id] = x.empresa_id; state.supEmpresaPorPerfil[x.perfil_id] = (x.empresas && x.empresas.nombre) || ''; });
  } catch (e) { /* sin SQL 195 */ }
  state.usuarios.forEach(u => { if (state.supPorPerfil[u.id] && u.perfil === 'Visor') u.perfil = PERFIL_SUP; });
  state.admFiltroPerfil = state.admFiltroPerfil || '';
  state.admFiltroArea = state.admFiltroArea || '';
  const ORDEN = ['Administrador','Subgerente de Relacionamiento','Jefe de Área Relacionamiento',PERFIL_GRT,'GRD','Visor',PERFIL_SSO,PERFIL_SUP,PERFIL_ASOC];
  // Filtro por área de relacionamiento (18-10-2026): el usuario tiene el área asignada (Jefe, Subgerente, GRT)
  // o alguna de sus comunas es de esa área (GRD, Visor), según Administración › Comunas por área.
  const comunasDeArea = await comunasPorAreaUsuario_();
  // 01-12-2026: quien tiene áreas ASIGNADAS (Jefe, Subgerente, GRT, Supervisor) cuenta SOLO en ellas. Antes se sumaban también las
  // áreas de sus comunas, y como sus comunas se completan solas con todas las de su área (SQL 113) y desde MINGEO (SQL 179) hay comunas
  // compartidas (Mulchén y Los Ángeles también son de Santa Bárbara), el filtro mezclaba áreas (Mulchén mostraba 47).
  // Por comunas solo se ubica a quien no tiene áreas (GRD, Visor, SSO, Asociación).
  const areasUsuario_ = u => {
    const set = new Set((u.area_ids || []).map(SG_KEY));
    if (set.size || u.perfil === 'Administrador') return set;
    const mias = new Set(u.comuna_ids || []);
    Object.keys(comunasDeArea).forEach(k => { if (comunasDeArea[k].some(id => mias.has(id))) set.add(k); });
    return set;
  };
  state.usuarios.forEach(u => { u._areas = areasUsuario_(u); });
  const nombreAreaK_ = k => { const a = (state.areasCatalogo || []).find(x => SG_KEY(x) === k) || (state.nombreAreaPorClave || {})[k]; return a ? aTitulo_(a) : k; };
  const areaTxt_ = u => u.perfil === 'Administrador' ? 'Todas' : ([...u._areas].map(nombreAreaK_).sort((a, b) => a.localeCompare(b, 'es')).join(', ') || '—');
  // Sector (01-12-2026): el de los fundos donde el usuario figura como gestor en los contactos MINGEO
  const secCorreo = await sectoresPorCorreo_();
  state.usuarios.forEach(u => { u._sectores = [...(secCorreo[String(u.email || '').trim().toLowerCase()] || [])].sort((a, b) => a.localeCompare(b, 'es')); });
  state.admComAbiertas = state.admComAbiertas || new Set();
  // 13-12-2026: los Supervisores de empresa van en su propia vista (👷 Usuarios de Supervisores, js/48); aquí, el resto de las cuentas
  if (state.admFiltroPerfil === PERFIL_SUP) state.admFiltroPerfil = '';
  const render = () => {
    const base = state.usuarios.filter(u => u.perfil !== PERFIL_SUP);
    const q = normalizarBusqueda_((document.getElementById('adm-u-search') || {}).value || '');
    const fP = state.admFiltroPerfil, fA = state.admFiltroArea;
    const lista = base.filter(u => (!fP || u.perfil === fP) && (!fA || u._areas.has(SG_KEY(fA))) &&
      (!q || normalizarBusqueda_(u.nombre_completo + ' ' + u.email + ' ' + u.comuna_ids.map(nombreComuna_).join(' ')).includes(q)));
    const cont = {}; state.usuarios.forEach(u => { cont[u.perfil] = (cont[u.perfil] || 0) + 1; });
    const act = base.filter(u => u.estado === 'activo').length;
    c.innerHTML = adminHead_('👥 Usuarios Copamiento Territorial', 'Accesos, perfiles y asignación de comunas/zonas. Los Supervisores de empresa están en 👷 Usuarios de Supervisores y las cuentas de los recursos en 🔑 Usuarios de Recursos CMPC.',
      '<input id="adm-u-search" class="admin-search" placeholder="Buscar por nombre, correo o comuna…" value="' + escapeHtml_(q) + '">' +
      '<select id="adm-u-area" class="admin-search" style="min-width:0;max-width:230px;' + (fA ? 'border-color:#0F766E;font-weight:700;' : '') + '" title="Usuarios con esa área de relacionamiento (asignada o por sus comunas)">' +
        '<option value="">Todas las áreas</option>' + (state.areasCatalogo || []).slice().sort((a, b) => a.localeCompare(b, 'es')).map(a => {
          const n = base.filter(u => u._areas.has(SG_KEY(a))).length;
          if (!n && a !== fA) return '';   // áreas sin usuarios (ej. Maule Chillán, cerrada en el SQL 179) no se ofrecen
          return '<option value="' + escapeHtml_(a) + '"' + (a === fA ? ' selected' : '') + '>' + escapeHtml_(aTitulo_(a)) + ' (' + n + ')</option>';
        }).join('') + '</select>' +
      '<span class="admin-count">' + lista.length + ' de ' + base.length + '</span>' + densToggle_() +
      '<button class="popup-btn" id="adm-u-excel" style="padding:9px 12px;" title="Descargar a Excel los usuarios que se ven (con los filtros vigentes)">⬇️ Excel</button>' +
      '<button class="btn-primary" id="adm-u-nuevo" style="padding:9px 14px;">+ Nuevo usuario</button>') +
      '<div class="adm-kpis">' +
      admKpi_('👥', '#EFF4FF', 'Total', base.length, { click: '', activo: !fP }) +
      admKpi_('🛡️', '#EDE9FE', 'Administradores', cont['Administrador'] || 0, { click: 'Administrador', activo: fP === 'Administrador' }) +
      admKpi_('📈', '#CCFBF1', 'Subgerentes', cont['Subgerente de Relacionamiento'] || 0, { click: 'Subgerente de Relacionamiento', activo: fP === 'Subgerente de Relacionamiento' }) +
      admKpi_('🧭', '#FEF3C7', 'Jefes de Área', cont['Jefe de Área Relacionamiento'] || 0, { click: 'Jefe de Área Relacionamiento', activo: fP === 'Jefe de Área Relacionamiento' }) +
      admKpi_('🤝', '#E0E7FF', 'Gestores (GRT)', cont[PERFIL_GRT] || 0, { click: PERFIL_GRT, activo: fP === PERFIL_GRT }) +
      admKpi_('🚒', '#DBEAFE', 'GRD', cont['GRD'] || 0, { click: 'GRD', activo: fP === 'GRD' }) +
      admKpi_('👁️', '#F1F5F9', 'Visores', cont['Visor'] || 0, { click: 'Visor', activo: fP === 'Visor' }) +
      admKpi_('🦺', '#FFEDD5', 'Perfil SSO', cont[PERFIL_SSO] || 0, { click: PERFIL_SSO, activo: fP === PERFIL_SSO }) +
      admKpi_('🌾', '#ECFCCB', 'Asociación Agricultores', cont[PERFIL_ASOC] || 0, { click: PERFIL_ASOC, activo: fP === PERFIL_ASOC }) +
      admKpi_('✅', '#DCFCE7', 'Activos / Inactivos', act + ' / ' + (base.length - act)) +
      '</div>' +
      ((cont[PERFIL_SUP] || 0) ? '<div style="margin:-4px 0 10px;font-size:12px;color:var(--text-secondary);">👷 ' + (cont[PERFIL_SUP] || 0) +   // xss-ok: número
        ' Supervisor(es) de empresa: <a href="#" id="adm-u-ir-sup">ver en Usuarios de Supervisores</a></div>' : '') +
      '<div class="admin-table-wrap"><table class="admin-table dens-' + state.admDensidad + '"><thead><tr><th>Usuario</th><th>Perfil</th><th>Área de relacionamiento</th><th>Sector</th><th>Comunas</th><th>Estado</th><th></th></tr></thead><tbody id="adm-u-tbody"></tbody></table></div>';
    // Agrupado por perfil
    let html = '';
    ORDEN.forEach(p => {
      const g = lista.filter(u => u.perfil === p); if (!g.length) return;
      html += grupoRow_(p, g.length, 7);
      g.sort((a,b)=>a.nombre_completo.localeCompare(b.nombre_completo)).forEach(u => {
        // Comunas (01-12-2026): plegadas tras un botón «🏘️ N comunas ▾» (la lista completa atochaba la tabla)
        const coms = (u.comuna_ids || []).map(nombreComuna_).sort((a, b) => a.localeCompare(b, 'es'));
        const extra = u.perfil === 'Subgerente de Relacionamiento' ? 'Subgerencia ' + aTitulo_(u.subgerencia || '')
          : u.perfil === PERFIL_SUP ? '👷 ' + (state.supEmpresaPorPerfil[u.id] || '—') : '';
        const abierta = state.admComAbiertas.has(u.id);
        const asigHtml = u.perfil === 'Administrador' ? '<span style="color:var(--text-tertiary);">Todas</span>'
          : (extra ? '<div style="margin-bottom:3px;">' + escapeHtml_(extra) + '</div>' : '') +
            (coms.length
              ? '<button class="popup-btn" data-com="' + u.id + '" style="padding:3px 9px;font-size:11px;" title="Ver / ocultar las comunas">🏘️ ' + coms.length + ' comuna' + (coms.length === 1 ? '' : 's') + ' ' + (abierta ? '▴' : '▾') + '</button>' +
                (abierta ? '<div style="margin-top:5px;line-height:1.45;">' + escapeHtml_(coms.join(', ')) + '</div>' : '')
              : '<span style="color:var(--text-tertiary);">—</span>');
        const secs = u._sectores || [];
        const secHtml = secs.length
          ? secs.map(s => '<span class="bdg bdg-neutral" style="margin:1px 3px 1px 0;display:inline-block;">' + escapeHtml_(s) + '</span>').join('')
          : '<span style="color:var(--text-tertiary);">—</span>';
        html += '<tr><td><div class="cell-persona">' + avatar_(u.nombre_completo) + '<div><div class="cp-nombre">' + escapeHtml_(u.nombre_completo) + '</div><div class="cp-sub">' + escapeHtml_(u.email) + (u.cargo ? ' · ' + escapeHtml_(u.cargo) : '') + '</div></div></div></td>' +
          '<td>' + badgePerfil_(u.perfil) + '</td>' +
          '<td style="font-size:11.5px;font-weight:600;color:#0F766E;max-width:200px;" title="' + ((u.area_ids || []).length ? 'Área asignada al usuario' : 'Área según sus comunas') + '">' +
            escapeHtml_(areaTxt_(u)) + ((u.area_ids || []).length || u.perfil === 'Administrador' || !u._areas.size ? '' : ' <span style="font-weight:400;color:var(--text-tertiary);">(por comunas)</span>') + '</td>' +
          '<td style="font-size:11px;max-width:220px;" title="Sector de los fundos donde figura como gestor (contactos oficiales MINGEO)">' + secHtml + '</td>' +
          '<td style="font-size:11px;color:var(--text-secondary);max-width:280px;">' + asigHtml + '</td>' +
          '<td>' + (u.estado === 'activo' ? '<span class="bdg bdg-ok">Activo</span>' : '<span class="bdg bdg-off">Inactivo</span>') + (u.debe_cambiar_clave ? ' <span class="bdg bdg-neutral" title="Debe cambiar su clave">🔑</span>' : '') + '</td>' +
          '<td class="acciones-cell"><span class="act-btns">' + actBtn_('editar', 'data-e="' + u.id + '"') +
            (u.perfil !== 'Administrador' ? actBtn_('permisos', 'data-perm="' + u.id + '"') : '') + actBtn_('clave', 'data-k="' + u.id + '" data-m="' + escapeHtml_(u.email) + '"') + actBtn_(u.estado === 'activo' ? 'desactivar' : 'activar', 'data-s="' + u.id + '" data-st="' + u.estado + '"') +
            (u.estado !== 'activo' && !(state.user && state.user.id === u.id) ? actBtn_('eliminar', 'data-del="' + u.id + '"') : '') + '</span></td></tr>';
      });
    });
    document.getElementById('adm-u-tbody').innerHTML = html || '<tr><td colspan="7" style="padding:14px;color:var(--text-tertiary);">Sin resultados.</td></tr>';
    const inp = document.getElementById('adm-u-search'); inp.addEventListener('input', render); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
    document.getElementById('adm-u-area').addEventListener('change', e => { state.admFiltroArea = e.target.value; render(); });
    document.getElementById('adm-u-nuevo').addEventListener('click', () => abrirModalUsuario_(null));
    const irSup = document.getElementById('adm-u-ir-sup'); if (irSup) irSup.addEventListener('click', e => { e.preventDefault(); cargarSeccionAdmin_('usuariosSupervisores'); });
    document.getElementById('adm-u-excel').addEventListener('click', () => descargarUsuariosExcel_(lista, ORDEN, comunasDeArea));
    c.querySelectorAll('[data-kpi]').forEach(k => k.addEventListener('click', () => { state.admFiltroPerfil = k.dataset.kpi; render(); }));
    bindDensidad_(c, render);
    c.querySelectorAll('[data-com]').forEach(b => b.onclick = () => {
      const id = b.dataset.com; const sc = window.scrollY;
      if (state.admComAbiertas.has(id)) state.admComAbiertas.delete(id); else state.admComAbiertas.add(id);
      render(); window.scrollTo(0, sc);
    });
    c.querySelectorAll('[data-e]').forEach(b => b.onclick = () => abrirModalUsuario_(state.usuarios.find(x => x.id === b.dataset.e)));
    c.querySelectorAll('[data-k]').forEach(b => b.onclick = () => resetearClaveUsuario_(b.dataset.k, b.dataset.m));
    c.querySelectorAll('[data-perm]').forEach(b => b.onclick = () => abrirPermisosUsuario_(state.usuarios.find(x => x.id === b.dataset.perm)));
    c.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { await toggleEstadoUsuario_(b.dataset.s, b.dataset.st); });
    c.querySelectorAll('[data-del]').forEach(b => b.onclick = () => eliminarUsuarioInactivo_(state.usuarios.find(x => x.id === b.dataset.del)));
  };
  render();
}

/** ⬇️ Usuarios a Excel (03-11-2026): los que se ven con los filtros (perfil, área, búsqueda), ordenados por perfil y nombre.
 *  Hoja «Usuarios» (datos, perfil, alcance, estado) + hoja «Resumen» (cantidad por perfil, activos / inactivos). */
async function descargarUsuariosExcel_(lista, orden, comunasDeArea) {
  if (!lista || !lista.length) { mostrarToast_('No hay usuarios para descargar con estos filtros.'); return; }
  const fh = v => v ? new Date(v).toLocaleString('es-CL') : '';
  const nombreArea = k => { const a = (state.areasCatalogo || []).find(x => SG_KEY(x) === k); return a ? aTitulo_(a) : k; };
  const filas = lista.slice().sort((a, b) => (orden.indexOf(a.perfil) - orden.indexOf(b.perfil)) || String(a.nombre_completo).localeCompare(String(b.nombre_completo), 'es'))
    .map(u => ({
      'Nombre': u.nombre_completo || '', 'Correo': u.email || '', 'Teléfono': u.telefono || '', 'Cargo': u.cargo || '', 'Perfil': u.perfil || '',
      'Subgerencia': u.subgerencia ? aTitulo_(u.subgerencia) : '',
      'Áreas asignadas': (u.area_ids || []).join(', '),
      'Áreas (asignadas o por sus comunas)': [...(u._areas || [])].map(nombreArea).sort().join(', '),
      'Sector (gestor en contactos MINGEO)': (u._sectores || []).join(', '),
      'Comunas': u.perfil === 'Administrador' ? 'Todas' : (u.comuna_ids || []).map(nombreComuna_).join(', '),
      'N° comunas': u.perfil === 'Administrador' ? '' : (u.comuna_ids || []).length,
      'Estado': u.estado === 'activo' ? 'Activo' : 'Inactivo',
      'Debe cambiar clave': u.debe_cambiar_clave ? 'Sí' : 'No',
      'Último acceso': fh(u.last_sign_in_at || u.ultimo_acceso),
      'Creado': fh(u.created_at || u.creado_en),
    }));
  try {
    const XLSX = await tbCargarSheetJs_();
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(filas);
    ws['!cols'] = [28, 32, 14, 22, 28, 12, 30, 34, 30, 40, 10, 9, 10, 18, 18].map(wch => ({ wch }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length, c: Object.keys(filas[0]).length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, 'Usuarios');
    const resumen = orden.map(p => { const g = lista.filter(u => u.perfil === p); return { 'Perfil': p, 'Usuarios': g.length,
      'Activos': g.filter(u => u.estado === 'activo').length, 'Inactivos': g.filter(u => u.estado !== 'activo').length }; }).filter(r => r.Usuarios);
    resumen.push({ 'Perfil': 'TOTAL', 'Usuarios': lista.length, 'Activos': lista.filter(u => u.estado === 'activo').length, 'Inactivos': lista.filter(u => u.estado !== 'activo').length });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'Resumen');
    const filtro = [state.admFiltroPerfil, state.admFiltroArea].filter(Boolean).map(s => normalizarBusqueda_(s).replace(/[^a-z0-9]+/g, '_')).join('_');
    XLSX.writeFile(wb, 'usuarios_' + (filtro ? filtro + '_' : '') + fechaISO_(new Date()) + '.xlsx');
    mostrarToast_('✅ Descargados ' + lista.length + ' usuario(s).');
  } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
}

/** 🗑️ Eliminar una cuenta INACTIVA (SQL 115): primero simula (qué registros se tocan), luego doble confirmación.
 *  Los datos que creó el usuario (rutas, revisiones, proyectos…) se conservan sin su nombre. */
async function eliminarUsuarioInactivo_(u) {
  if (!u) return;
  if (u.estado === 'activo') { mostrarToast_('Primero desactiva la cuenta.'); return; }
  const { data: sim, error } = await supabaseClient.rpc('eliminar_usuario_inactivo', { p_perfil: u.id, p_simular: true });
  if (error) { mostrarToast_('No se pudo revisar la cuenta: ' + error.message + (/function|does not exist/i.test(error.message) ? ' (¿se ejecutó el SQL 115?)' : '')); return; }
  if (!sim || !sim.ok) { alert('🔒 ' + ((sim && sim.mensaje) || 'No se puede eliminar esta cuenta.')); return; }
  const det = (sim.detalle || []);
  const txt = det.length ? det.map(d => '· ' + d.tabla + ': ' + d.filas + ' registro(s) → ' +
      ({ borrar: 'se borran (son de la cuenta)', anonimizar: 'se conservan sin el usuario', automatico: 'se ajustan solos' }[d.accion] || d.accion)).join('\n')
    : '· Sin registros asociados.';
  if (!confirm('¿Eliminar DEFINITIVAMENTE la cuenta de ' + u.nombre_completo + ' (' + u.email + ')?\n\n' + txt + '\n\nLa persona ya no podrá entrar. Esta acción no se puede deshacer.')) return;
  const escrito = prompt('Para confirmar, escribe ELIMINAR:');
  if ((escrito || '').trim().toUpperCase() !== 'ELIMINAR') { mostrarToast_('Eliminación cancelada.'); return; }
  const { error: e2 } = await supabaseClient.rpc('eliminar_usuario_inactivo', { p_perfil: u.id, p_simular: false });
  if (e2) { mostrarToast_('No se eliminó: ' + e2.message); return; }
  mostrarToast_('🗑️ Cuenta de ' + u.nombre_completo + ' eliminada.');
  cargarUsuariosAdmin();
}

// ---------- 🔎 AUDITORÍA DE PERFILES (17-10-2026) ----------
// Qué puede hacer cada perfil (matriz función × perfil) y cada usuario (nivel efectivo por módulo).
// Catálogo de capacidades según las reglas del sistema (JS + BD). Cada fila: módulo, función, módulo de
// permiso que la gobierna (k) y nivel que exige (n), y la regla por perfil:
//   'si' = puede · 'no' = no puede · texto = puede con esa condición. Las filas con k se ajustan con
//   🛡️ Permisos por perfil (si el perfil quedó por debajo de n, se muestra «restringido por perfil»).
const AUD_PERFILES = ['Administrador', 'Subgerente de Relacionamiento', 'Jefe de Área Relacionamiento', PERFIL_GRT, 'GRD', 'Visor', PERFIL_SSO, PERFIL_SUP, PERFIL_ASOC];
const AUD_CORTO = { 'Administrador': 'Admin', 'Subgerente de Relacionamiento': 'Subgerente', 'Jefe de Área Relacionamiento': 'Jefe de Área', [PERFIL_GRT]: 'GRT', 'GRD': 'GRD', 'Visor': 'Visor', [PERFIL_SSO]: 'SSO', [PERFIL_SUP]: 'Supervisor', [PERFIL_ASOC]: 'Asociación' };
// Orden de las columnas en cada fila: Admin, Subgerente, Jefe, GRT, GRD, Visor, Asociación de Agricultores
const AUD_CAPACIDADES = [
  ['📊 Dashboard', 'Ver el Dashboard y sus indicadores', 'dashboard', 'ver', ['si', 'si', 'si', 'si', 'si', 'si', 'no']],
  ['📊 Dashboard', 'Ver pronóstico meteorológico', 'dashboard', 'ver', ['si', 'no', 'si', 'si', 'si', 'si', 'no']],
  ['🗺️ Mapa', 'Ver capas del mapa (visor)', 'mapa', 'ver', ['si', 'si', 'si', 'si', 'si', 'si', 'no']],
  ['🗺️ Mapa', 'Capa Red Vial CMPC', 'mapa', 'ver', ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Planificar escenario Normal', 'planificador_mapa', 'editar', ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no (consulta)', 'no (consulta)', 'no']],
  ['🧭 Planificador de Alertas', 'Planificar Alerta Amarilla', 'planificador_mapa', 'editar', ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'Sus comunas', 'no (consulta)', 'no']],
  ['🧭 Planificador de Alertas', 'Planificar Alerta Roja', 'planificador_mapa', 'editar', ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'Sus comunas', 'no (consulta)', 'no']],
  ['🧭 Planificador de Alertas', 'Editar / eliminar entidades de CMPC', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'no (solo consulta)', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Usar el catálogo de tipos CMPC', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Tipo «Efecto disuasivo» en rutas / áreas', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'Amarilla y Roja', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Editar forma, cortar, unir y separar rutas', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'Amarilla y Roja, sin CMPC', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Propagar a las demás alertas (⏫)', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'Desde Amarilla/Roja, sin CMPC', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Cambiar la comuna de una ruta (🏘️)', 'planificador_mapa', 'editar', ['si', 'Sus comunas', 'Sus comunas', 'Sus comunas', 'Amarilla y Roja, sin CMPC', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Cambiar la comuna de un recurso (🏘️, SQL 143)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Comunas que comparte una ruta (🔗 Comparte, SQL 141)', 'planificador_mapa', 'editar', ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'Amarilla y Roja, sin CMPC', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Modo Área (interruptor ÁREA)', 'planificador_mapa', 'ver', ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Planificador de Alertas por Área: visor de patrullaje SIGEI de todas las áreas y ⏫ sumar / ⏬ sacar rutas del copamiento (js/47)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🚓 Prevención', 'Comunas de una ruta SIGEI (🔗 Comunas, SQL 141)', null, null, ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Traspasar rutas SIGEI a las alertas', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Sumar el área de influencia de un comité (Red de Prevención) al copamiento', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'Amarilla y Roja', 'no', 'no']],
  ['🚓 Prevención', 'Asignar gestor de relacionamiento a rutas SIGEI (y planilla codificada)', null, null, ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🚓 Prevención', 'Ver rutas SIGEI por gestor (color, filtro y leyenda)', null, null, ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Turnos de Gestores: programar (fines de semana y feriados desde hoy; + delegado de prevención del área, SQL 185)', null, null, ['si (también días pasados)', 'no (solo ve)', 'Sus áreas', 'no (solo ve; salvo delegado)', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Turnos de Gestores de relacionamiento: ver', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['⚙️ Administración', '🔑 Usuarios de Recursos CMPC: crear cuentas de los recursos para la App Bitácora, claves, activar / desactivar (SQL 186)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['⚙️ Administración', '👷 Usuarios de Supervisores: empresa, áreas y RUT de cada Supervisor de empresa (el RUT se propone al entregar GPS, SQL 230)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['📋 Bitácora', 'Bitácora (Reportabilidad): Aperturas, Actividades con fotos, Mapa con ruta asignada e Indicadores, con Excel (js/42, SQL 188/192/193)', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Al crear una ruta (no CMPC): ofrecer agregarla a Amarilla / Roja', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'Desde Amarilla', 'no', 'no']],
  ['🧭 Planificador de Alertas', 'Descargar PDF del plan', 'planificador_mapa', 'ver', ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🔥 Periodo Crítico', 'Ver periodos críticos y copamiento', 'periodo_critico', 'ver', ['si', 'si', 'si', 'si', 'si', 'si', 'no']],
  ['🔥 Periodo Crítico', 'Crear y editar periodos críticos', 'periodo_critico', 'editar', ['si', 'Sus comunas', 'Sus comunas', 'Sus comunas', 'Sus comunas', 'no', 'no']],
  ['🔥 Periodo Crítico', 'Eliminar periodos (activos o cerrados)', 'periodo_critico', 'editar', ['si', 'si', 'si', 'si', 'Solo los que creó (activos)', 'no', 'no']],
  ['📄 Informe', 'Ver y descargar el informe de copamiento', 'informe', 'ver', ['si', 'si', 'si', 'si', 'si', 'si', 'no']],
  ['📅 Turnos', 'Calendario de turnos de recursos', 'turnos', 'editar', ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['📅 Turnos', 'Calendario de turnos de recursos: ver (solo consulta)', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['📅 Turnos', 'Calendario de turnos de recursos: cambiar días PASADOS (anteriores a hoy) (SQL 228)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['📋 Bitácora', 'App Bitácora: ver la ubicación en vivo y el recorrido del día de los recursos (SQL 195)', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['📋 Bitácora', 'Eliminar una apertura (web y App Bitácora; la cuenta del recurso, solo la suya abierta y sin actividades) (SQL 219)', null, null, ['si (también con actividades)', 'Sin actividades, sus áreas', 'Sin actividades, sus áreas', 'Sin actividades, sus áreas', 'no', 'no', 'no']],
  ['📋 PPA', 'Ver el PPA: Detalle, Metas (consulta) y 🧩 Avance por sector, con fotos y ubicación de las acciones', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['📋 PPA', 'Tablero de Avance (el del Seguimiento: indicadores, área / sector, grupos y mapa de acciones)', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['📋 PPA', 'Resumen y Tablero de Gestión del PPA', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['📋 PPA', 'Subir / descargar el Excel del PPA y editar metas por fecha', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['📋 PPA', 'Editar directamente las acciones del PPA (área, sector, acción, grupo, causa, plazo, meta…)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['📋 PPA', 'Agregar acciones al PPA de un área (id AC### correlativo, con sus metas por fecha) y eliminar acciones sin registros asociados (con respaldo)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['📋 PPA', 'Registrar avances del PPA (SOLO desde la PWA; la web no los registra)', null, null, ['PWA', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Planificador gráfico / Tablero de recursos (solo el Admin ve todas las áreas)', 'planificador_grafico', 'ver', ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'Sus áreas (consulta)', 'no']],
  ['🌲 Planificador CMPC', 'Mover / ubicar recursos en el mapa', 'planificador_grafico', 'editar', ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Gestión de Recursos: editar datos y contacto', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Gestión de Recursos: 👥 personas del recurso y titular (SQL 147)', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Gestión de Recursos: 📋 plantilla y ⬆️ carga masiva de personas (SQL 149)', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🗺️ Gestión SIG', 'Planificación Territorial Comuna: ver entidades, incendios registrados, exportar y tablero (SQL 151)', 'mapa', 'ver', ['si', 'si', 'si', 'si', 'si', 'si', 'no']],
  ['🗺️ Gestión SIG', 'Planificación Territorial Comuna: dibujar / importar / editar entidades e incendios', 'planificador_mapa', 'editar', ['si', 'si', 'si', 'si', 'Su comuna', 'no', 'no']],
  ['🗺️ Gestión SIG', 'Planificación Territorial Comuna: catálogo de entidades', null, null, ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🛡️ Prevención', '🌾 Administración Agricultores: ver predios y descargar (SQL 150; también la Asociación)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'si']],   // 13-12-2026: sin menú para Jefe / Subgerente / GRT
  ['🛡️ Prevención', '🌾 Administración Agricultores: subir / eliminar capas de predios', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Gestión de Recursos: nuevo recurso, carga Excel, empresas', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Gestión de Recursos: eliminar recurso (sin rutas)', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', 'Descargas geográficas: recursos, rutas, SIGEI y entidades en KML / GeoJSON', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', '📦 Insumos: stock por talla, entregas y préstamos a las EESS con fotos y firma (web y App Prevención, SQL 216)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', '🛰️ GPS: entrega masiva, GPS por empresa y tablero (web y App Prevención, SQL 222 / 223)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🌲 Planificador CMPC', '🛰️ GPS de la empresa: ver y asignar el recurso de cada GPS (App Bitácora, SQL 223)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🚓 Prevención', 'Gestión Patrullajes SIGEI', 'patrullajes', 'editar', ['si', 'no', 'no', 'no', 'no', 'no', 'no']],   // 13-12-2026: solo Admin
  ['🚓 Prevención', 'Comunas Prioritarias: consultar', 'prioridad', 'ver', ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🚓 Prevención', 'Comunas Prioritarias: editar parámetros y responsables', 'prioridad', 'editar', ['si', 'si', 'si', 'si', 'no', 'no', 'no']],
  ['🚓 Prevención', 'Acciones de Riesgo (Central de Transporte)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],   // 13-12-2026: solo Admin
  ['🚓 Prevención', 'Reportes de la App de Patrullaje (estado y respuesta al patrullero)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],   // 13-12-2026: solo Admin
  ['🚓 Prevención', '🛰️ Monitor de Patrullaje: monitor en vivo (patrulleros y reportes), aprobar patrulleros de la App y asignar rutas en el mapa con periodo crítico (SQL 210 / 212)', null, null, ['si', 'no', 'no', 'no', 'Sus comunas', 'no', 'no']],
  ['🚓 Prevención', 'Implementación por comuna (7 etapas, 24 comunas) — marcar etapas', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['🚓 Prevención', 'Implementación por comuna — ver avance', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],   // 13-12-2026: solo Admin
  ['🚓 Prevención', 'Bosques recreativos: consultar', null, null, ['si', 'Su subgerencia', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🚓 Prevención', 'Bosques recreativos: administración, acceso e inversión', null, null, ['si', 'Sus áreas', 'Sus áreas', 'Sus áreas', 'no', 'no', 'no']],
  ['🚓 Prevención', 'Bosques recreativos: crear o eliminar bosques', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['📈 Seguimiento', 'Tablero de Seguimiento (comunas, recursos, turnos, personas por área)', null, null, ['Ambas subgerencias', 'Su subgerencia', 'no', 'no', 'no', 'no', 'no']],
  ['📈 Seguimiento', '🖥️ Uso del sistema por área: % de usuarios que ingresan, sesiones, tiempo y cambios (SQL 197)', null, null, ['Ambas subgerencias', 'Su subgerencia', 'no', 'no', 'no', 'no', 'no']],
  ['📈 Seguimiento', '🧑‍🤝‍🧑 Turnos de gestores: quién está de turno cada día del mes por área (solo consulta; se programa en 👥 Turnos de Gestores)', null, null, ['Ambas subgerencias', 'Su subgerencia', 'no', 'no', 'no', 'no', 'no']],
  ['🌾 Agricultores', 'Tablero Gestión Asociación Malleco (ver)', null, null, ['si', 'Si tiene el área Victoria', 'Área Victoria', 'Área Victoria', 'no', 'no', 'si']],
  ['🌾 Agricultores', 'Registrar actividades, agricultores y planificación (web y app de terreno)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'si']],
  ['🌾 Agricultores', 'Modificar o eliminar registros y planificaciones (SQL 154)', null, null, ['Todos', 'no', 'no', 'no', 'no', 'no', 'Solo los que creó']],
  ['🌾 Agricultores', 'Metas mensuales de las actividades', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'Solo escuelas (A8)']],
  ['🌾 Agricultores', 'Patrullaje en días de alerta desde la app (misma sesión)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'si']],
  ['🌾 Agricultores', 'Resto del sistema (mapa, dashboard, planificadores)', null, null, ['si', 'si', 'si', 'si', 'si', 'si', 'no']],
  ['⚙️ Administración', 'Usuarios: crear, editar, desactivar, clave', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['⚙️ Administración', 'Eliminar cuentas inactivas', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['⚙️ Administración', 'Permisos por perfil y por usuario', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['⚙️ Administración', 'Instituciones, catálogo, comunas por área', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['⚙️ Administración', 'Sesiones, actividad y auditoría', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['⚙️ Administración', '🧹 Limpieza de datos: eliminar datos basura (con papelera y restaurar)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['⚙️ Administración', '🔎 Auditoría y control del sistema: nivel de información por área y comuna prioritaria (SQL 206)', null, null, ['si', 'no', 'no', 'no', 'no', 'no', 'no']],
  ['⚙️ Administración', '«Ver como…» otro perfil', null, null, ['si', 'Solo Modo GRD (sus comunas)', 'Solo Modo GRD (sus comunas)', 'Solo Modo GRD (sus comunas)', 'no', 'no', 'no']],
];
/* 21-11-2026 (SQL 184): columna del Perfil SSO (va entre Visor y Asociación, igual que en AUD_PERFILES). Solo consulta del Planificador gráfico /
 * Tablero y de la Gestión de Recursos (con personas) de todas las áreas; nada más. Se inserta aquí para no repetirla en cada fila. */
const AUD_SSO_SI = {
  'Planificador gráfico / Tablero de recursos (solo el Admin ve todas las áreas)': 'Todas las áreas (consulta)',
  'Gestión de Recursos: editar datos y contacto': 'no (consulta de todas las áreas)',
  'Gestión de Recursos: 👥 personas del recurso y titular (SQL 147)': 'no (consulta de todas las áreas)',
};
AUD_CAPACIDADES.forEach(f => { if (f[4].length === 7) f[4].splice(6, 0, AUD_SSO_SI[f[1]] || 'no'); });
// Supervisor de empresa (SQL 195): columna insertada después de SSO (antes de la Asociación). Solo Turnos y Bitácora de su empresa.
const AUD_SUP_SI = {
  'Calendario de turnos de recursos: ver (solo consulta)': 'Su empresa en sus áreas',
  // 27-11-2026 (SQL 201): edita Turnos, Mapa de recursos y Gestión de Recursos de los recursos de su empresa en sus áreas
  'Calendario de turnos de recursos': 'Su empresa en sus áreas',
  'Planificador gráfico / Tablero de recursos (solo el Admin ve todas las áreas)': 'Su empresa en sus áreas',
  'Mover / ubicar recursos en el mapa': 'Su empresa en sus áreas',
  'Gestión de Recursos: editar datos y contacto': 'Su empresa en sus áreas (sin cambiar la empresa)',
  'Gestión de Recursos: 👥 personas del recurso y titular (SQL 147)': 'Su empresa en sus áreas (con tallas, SQL 201)',
  'Gestión de Recursos: 📋 plantilla y ⬆️ carga masiva de personas (SQL 149)': 'Su empresa en sus áreas',
  'Bitácora (Reportabilidad): Aperturas, Actividades con fotos, Mapa con ruta asignada e Indicadores, con Excel (js/42, SQL 188/192/193)': 'Su empresa en sus áreas (consulta)',
  'App Bitácora: ver la ubicación en vivo y el recorrido del día de los recursos (SQL 195)': 'Su empresa en sus áreas',
  // 12-12-2026 (SQL 223): GPS entregados a su empresa; asigna el recurso solo entre los de su empresa en sus áreas
  '🛰️ GPS de la empresa: ver y asignar el recurso de cada GPS (App Bitácora, SQL 223)': 'Su empresa en sus áreas',
};
AUD_CAPACIDADES.forEach(f => { if (f[4].length === 8) f[4].splice(7, 0, AUD_SUP_SI[f[1]] || 'no'); });
state.audp = { vista: 'matriz', q: '', perfil: '', permPerfil: null, permUsuario: null };
/** Nivel del perfil en un módulo: mínimo(máximo técnico, ajuste en 🛡️ Permisos por perfil). */
function audNivelPerfil_(perfil, k) {
  let n = nivelMaximoPerfil_(perfil, k);
  const cfg = (state.audp.permPerfil || {})[perfil];
  const v = cfg && cfg.modulos && cfg.modulos[k];
  if (v && ORDEN_NIVEL_PERMISO[v] < ORDEN_NIVEL_PERMISO[n]) n = v;
  return n;
}
/** Celda de la matriz: { txt, cls } (si / condición / no / restringido por perfil). */
function audCelda_(fila, i) {
  const [, , k, n, reglas] = fila, regla = reglas[i], perfil = AUD_PERFILES[i];
  if (regla === 'no' || /^no\b/.test(regla)) return { txt: regla === 'no' ? '—' : regla.replace(/^no\s*/, '').replace(/[()]/g, '') || '—', cls: 'no' };
  if (k && ORDEN_NIVEL_PERMISO[audNivelPerfil_(perfil, k)] < ORDEN_NIVEL_PERMISO[n]) return { txt: 'Restringido por perfil', cls: 'restr' };
  return regla === 'si' ? { txt: '✔', cls: 'si' } : { txt: regla, cls: 'cond' };
}
/* ── 🧩 Módulos por perfil (19-10-2026): TODOS los menús del sistema y qué ve / edita cada perfil, calculado con las
 *  MISMAS reglas de los menús (MENU_MODULOS) simulando cada perfil con sus permisos guardados (permisos_perfil). ── */
function conPerfilSimulado_(perfilVisible, permPerfil, fn) {
  const g = { perfil: state.perfil, subgerencia: state.subgerencia, esGRT: state.esGRT, pp: state.permisosPerfilRol, pu: state.permisosUsuario,
    asoc: state.asociacion, sso: state.sso, sup: state.supervisor, areas: state.misAreasIds, nums: state.misAreaNums };
  try {
    state.misAreaNums = [];
    state.supervisor = perfilVisible === PERFIL_SUP ? { empresa_id: '', empresa: 'Empresa' } : null;
    state.perfil = Object.assign({}, state.perfil || {}, { perfil: perfilBase_(perfilVisible) });
    state.subgerencia = perfilVisible === 'Subgerente de Relacionamiento' ? 'NORTE' : null;
    state.esGRT = perfilVisible === PERFIL_GRT;
    state.asociacion = perfilVisible === PERFIL_ASOC ? 'MALLECO' : null;
    state.sso = perfilVisible === PERFIL_SSO;
    // Jefe / Subgerente / GRT simulados con el área de la Asociación: así la matriz muestra quién ve 🌾 Agricultores
    if (esJefeAreaPerfil_(perfilBase_(perfilVisible))) state.misAreasIds = [AGR_AREA_VISIBLE];
    state.permisosPerfilRol = (permPerfil || {})[perfilVisible] || null;
    state.permisosUsuario = null;   // sin restricciones propias de un usuario
    return fn();
  } finally {
    state.perfil = g.perfil; state.subgerencia = g.subgerencia; state.esGRT = g.esGRT; state.permisosPerfilRol = g.pp; state.permisosUsuario = g.pu;
    state.asociacion = g.asoc; state.sso = g.sso; state.supervisor = g.sup; state.misAreasIds = g.areas; state.misAreaNums = g.nums;
  }
}
function matrizModulosPerfil_(permPerfil) {
  return MENU_MODULOS.map(m => ({ m, celdas: AUD_PERFILES.map(p => conPerfilSimulado_(p, permPerfil, () => {
    let ve = false, nivel = 'no', nota = '';
    try { ve = menuVisible_(m); if (ve) { nivel = m.nivel ? m.nivel() : 'ver'; nota = m.nota ? m.nota() : ''; } } catch (e) { ve = false; }
    return { ve, nivel: ve ? (nivel === 'no' ? 'ver' : nivel) : 'no', nota };
  })) }));
}
async function adminSeccionModulosPerfil_(c) {
  c.innerHTML = adminHead_('🧩 Módulos por perfil', 'Cargando…');
  const permPerfil = {};
  try { const { data } = await supabaseClient.from('permisos_perfil').select('*'); (data || []).forEach(f => { permPerfil[f.perfil] = f; }); } catch (e) { /* sin SQL 119 */ }
  const filas = matrizModulosPerfil_(permPerfil);
  const ICO = { editar: ['✏️', 'Editar', 'mp-ed'], ver: ['👁️', 'Ver', 'mp-ver'], no: ['—', 'No ve', 'mp-no'] };
  const totales = AUD_PERFILES.map((p, i) => filas.filter(f => f.celdas[i].ve).length);
  let grupo = '';
  c.innerHTML = adminHead_('🧩 Módulos por perfil', 'Todos los menús del sistema y lo que ve cada perfil. Se calcula con las mismas reglas que muestran los menús, con los permisos por perfil guardados.',
      '<button class="popup-btn" id="mp-excel" style="padding:9px 12px;">⬇️ Excel</button>') +
    '<div class="mp-leyenda"><span class="mp-ed">✏️ Editar</span><span class="mp-ver">👁️ Solo ver</span><span class="mp-no">— No lo ve</span>' +
      '<span style="margin-left:auto;">Para cambiar un perfil: <a href="#" data-mp-ir="permisosPerfil">🛡️ Permisos por perfil</a> · por usuario: <a href="#" data-mp-ir="usuarios">👥 Usuarios</a></span></div>' +
    '<div class="admin-table-wrap" style="max-height:72vh;"><table class="admin-table mp-tabla"><thead><tr><th>Módulo</th>' +
      AUD_PERFILES.map((p, i) => '<th>' + escapeHtml_(AUD_CORTO[p] || p) + '<small>' + totales[i] + ' de ' + filas.length + '</small></th>').join('') + '</tr></thead><tbody>' +
      filas.map(f => {
        const cab = f.m.grupo !== grupo ? '<tr class="mp-grupo"><td colspan="' + (AUD_PERFILES.length + 1) + '">' + escapeHtml_(f.m.grupo) + '</td></tr>' : '';
        grupo = f.m.grupo;
        return cab + '<tr><td><b>' + escapeHtml_(f.m.nombre) + '</b></td>' + f.celdas.map(x => {
          const [ico, txt, cls] = ICO[x.nivel] || ICO.no;
          return '<td class="' + cls + '" title="' + escapeHtml_(txt + (x.nota ? ' · ' + x.nota : '')) + '"><span>' + ico + ' ' + txt + '</span>' + (x.nota ? '<small>' + escapeHtml_(x.nota) + '</small>' : '') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  c.querySelectorAll('[data-mp-ir]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); state.adminSeccion = a.dataset.mpIr; cargarSeccionAdmin_(a.dataset.mpIr); }));
  document.getElementById('mp-excel').addEventListener('click', async () => {
    try {
      const XLSX = await tbCargarSheetJs_();
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.map(f => Object.assign({ 'Menú': f.m.grupo, 'Módulo': f.m.nombre },
        ...AUD_PERFILES.map((p, i) => ({ [p]: (ICO[f.celdas[i].nivel] || ICO.no)[1] + (f.celdas[i].nota ? ' (' + f.celdas[i].nota + ')' : '') }))))), 'Módulos por perfil');
      XLSX.writeFile(wb, 'modulos_por_perfil_' + tbHoyISO_() + '.xlsx');
    } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
  });
}

async function adminSeccionAuditoriaPerfiles_(c) {
  const S = state.audp;
  c.innerHTML = adminHead_('🔎 Auditoría de perfiles', 'Cargando…');
  // Ajustes por perfil (SQL 119), restricciones por usuario (SQL 83) y usuarios
  S.permPerfil = {};
  try { const { data } = await supabaseClient.from('permisos_perfil').select('*'); (data || []).forEach(f => { S.permPerfil[f.perfil] = f; }); } catch (e) {}
  S.permUsuario = {};
  try { const { data } = await supabaseClient.from('permisos_usuario').select('perfil_id, modulos, capas_ocultas'); (data || []).forEach(f => { S.permUsuario[f.perfil_id] = f; }); } catch (e) {}
  if (!state.usuarios || !state.usuarios.length) {
    try {
      const { data } = await supabaseClient.functions.invoke('admin-usuarios', { body: { action: 'listar' } });
      state.usuarios = (data && data.usuarios) || [];
      const [{ data: ps }, { data: gs }, { data: ao }] = await Promise.all([
        supabaseClient.from('perfil_subgerencias').select('perfil_id, subgerencia'),
        supabaseClient.from('perfil_gestor_territorial').select('perfil_id'),
        supabaseClient.from('perfil_asociacion').select('perfil_id'),
      ]);
      let sso = new Set();
      try { const { data: so } = await supabaseClient.from('perfil_sso').select('perfil_id'); sso = new Set((so || []).map(x => x.perfil_id)); } catch (e) { /* sin SQL 184 */ }
      let sup = new Set();
      try { const { data: su } = await supabaseClient.from('perfil_supervisor').select('perfil_id'); sup = new Set((su || []).map(x => x.perfil_id)); } catch (e) { /* sin SQL 195 */ }
      state.usuarios.forEach(u => { if (sup.has(u.id) && u.perfil === 'Visor') u.perfil = PERFIL_SUP; });
      const sg = {}; (ps || []).forEach(x => { sg[x.perfil_id] = x.subgerencia; });
      const gt = new Set((gs || []).map(x => x.perfil_id)), asc = new Set((ao || []).map(x => x.perfil_id));
      state.usuarios.forEach(u => { if (sg[u.id]) { u.perfil = 'Subgerente de Relacionamiento'; u.subgerencia = sg[u.id]; } else if (gt.has(u.id)) u.perfil = PERFIL_GRT;
        else if (asc.has(u.id) && u.perfil === 'Visor') u.perfil = PERFIL_ASOC; else if (sso.has(u.id) && u.perfil === 'Visor') u.perfil = PERFIL_SSO; });
    } catch (e) { state.usuarios = state.usuarios || []; }
  }
  renderAuditoriaPerfiles_(c);
}
function audNivelUsuario_(u, k) {
  let n = audNivelPerfil_(u.perfil, k);
  const pu = state.audp.permUsuario[u.id], v = pu && pu.modulos && pu.modulos[k];
  if (v && ORDEN_NIVEL_PERMISO[v] < ORDEN_NIVEL_PERMISO[n]) n = v;
  return n;
}
function renderAuditoriaPerfiles_(c) {
  const S = state.audp;
  const NIV = { no: ['⛔', 'No'], ver: ['👁', 'Ver'], editar: ['✏️', 'Editar'] };
  const cuentaPerfil = p => (state.usuarios || []).filter(u => u.perfil === p && u.estado === 'activo').length;
  const tabs = '<div class="sg-chips" style="margin-bottom:12px;">' +
    [['matriz', '🧩 Qué puede hacer cada perfil'], ['modulos', '🛡️ Niveles por módulo y perfil'], ['usuarios', '👥 Permisos efectivos por usuario']].map(([v, t]) =>
      '<button class="sg-chip' + (S.vista === v ? ' on' : '') + '" data-aud-vista="' + v + '">' + t + '</button>').join('') +
    '<button class="btn-primary" id="aud-excel" style="flex:none;padding:7px 14px;margin-left:auto;">⬇️ Excel</button></div>';
  let cuerpo = '';
  if (S.vista === 'matriz') {
    let grupo = '';
    cuerpo = '<div class="admin-table-wrap" style="max-height:70vh;"><table class="admin-table aud-tabla"><thead><tr><th>Función</th>' +
      AUD_PERFILES.map(p => '<th class="c">' + escapeHtml_(AUD_CORTO[p]) + '<br><small>' + cuentaPerfil(p) + ' activo(s)</small></th>').join('') + '</tr></thead><tbody>' +
      AUD_CAPACIDADES.map(f => {
        const cab = f[0] !== grupo ? (grupo = f[0], '<tr class="grupo-row"><td colspan="' + (AUD_PERFILES.length + 1) + '">' + escapeHtml_(f[0]) + '</td></tr>') : '';
        return cab + '<tr><td>' + escapeHtml_(f[1]) + (f[2] ? ' <small style="color:var(--text-tertiary);">· módulo ' + escapeHtml_(f[2]) + '</small>' : '') + '</td>' +
          AUD_PERFILES.map((p, i) => { const x = audCelda_(f, i); return '<td class="c aud-' + x.cls + '">' + escapeHtml_(x.txt) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<p style="font-size:11.5px;color:var(--text-tertiary);margin-top:8px;line-height:1.5;">✔ puede · texto = puede con esa condición · — no puede · «Restringido por perfil» = lo quitó el Administrador en 🛡️ Permisos por perfil. ' +
      'Además, a cada usuario se le pueden restringir módulos y capas (pestaña 👥). «Sus áreas» = áreas de relacionamiento asignadas (con sus comunas); «Sus comunas» = comunas asignadas.</p>';
  } else if (S.vista === 'modulos') {
    cuerpo = '<div class="admin-table-wrap"><table class="admin-table aud-tabla"><thead><tr><th>Módulo</th>' + AUD_PERFILES.map(p => '<th class="c">' + escapeHtml_(AUD_CORTO[p]) + '</th>').join('') + '</tr></thead><tbody>' +
      MODULOS_PERMISO.map(m => '<tr><td>' + m.nombre + '</td>' + AUD_PERFILES.map(p => {
        const max = nivelMaximoPerfil_(p, m.k), n = audNivelPerfil_(p, m.k);
        return '<td class="c aud-' + n + '" title="Máximo del perfil: ' + NIV[max][1] + '">' + NIV[n][0] + ' ' + NIV[n][1] + (n !== max ? ' <small>(máx. ' + NIV[max][1] + ')</small>' : '') + '</td>';
      }).join('') + '</tr>').join('') +
      '<tr><td>Capas ocultas</td>' + AUD_PERFILES.map(p => {
        const ocultas = capasOcultasPerfil_(perfilBase_(p)).concat(((S.permPerfil[p] || {}).capas_ocultas) || []);
        const nom = k => (CAPAS_PERMISO.find(x => x.k === k) || { nombre: k }).nombre;
        return '<td class="c" style="font-size:11px;">' + (ocultas.length ? escapeHtml_([...new Set(ocultas)].map(nom).join(', ')) : '—') + '</td>';
      }).join('') + '</tr></tbody></table></div>';
  } else {
    const q = normalizarBusqueda_(S.q || '');
    const lista = (state.usuarios || []).filter(u => (!S.perfil || u.perfil === S.perfil) && (!q || normalizarBusqueda_(u.nombre_completo + ' ' + u.email).includes(q)))
      .sort((a, b) => AUD_PERFILES.indexOf(a.perfil) - AUD_PERFILES.indexOf(b.perfil) || String(a.nombre_completo).localeCompare(String(b.nombre_completo), 'es'));
    cuerpo = '<div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;"><input id="aud-q" class="admin-search" placeholder="Buscar usuario…" value="' + escapeHtml_(S.q || '') + '">' +
      '<select id="aud-perfil" class="admin-search" style="min-width:0;"><option value="">Todos los perfiles</option>' + AUD_PERFILES.map(p => '<option' + (S.perfil === p ? ' selected' : '') + '>' + escapeHtml_(p) + '</option>').join('') + '</select>' +
      '<span class="admin-count">' + lista.length + ' usuario(s)</span></div>' +
      '<div class="admin-table-wrap" style="max-height:70vh;"><table class="admin-table aud-tabla"><thead><tr><th>Usuario</th><th>Perfil</th><th>Estado</th>' +
      MODULOS_PERMISO.map(m => '<th class="c" title="' + escapeHtml_(m.nombre) + '">' + m.nombre.split(' ')[0] + '<br><small>' + escapeHtml_(m.k.replace('_', ' ')) + '</small></th>').join('') + '<th>Ajustes propios</th></tr></thead><tbody>' +
      lista.map(u => {
        const pu = S.permUsuario[u.id];
        const propios = pu ? Object.keys(pu.modulos || {}).length + (pu.capas_ocultas || []).length : 0;
        return '<tr><td><b>' + escapeHtml_(u.nombre_completo || '—') + '</b><br><small style="color:var(--text-tertiary);">' + escapeHtml_(u.email || '') + '</small></td>' +
          '<td>' + badgePerfil_(u.perfil) + (u.subgerencia ? ' <small>' + escapeHtml_(aTitulo_(u.subgerencia)) + '</small>' : '') + '</td>' +
          '<td>' + (u.estado === 'activo' ? '<span class="bdg bdg-ok">Activo</span>' : '<span class="bdg bdg-off">Inactivo</span>') + '</td>' +
          MODULOS_PERMISO.map(m => { const n = audNivelUsuario_(u, m.k); return '<td class="c aud-' + n + '">' + NIV[n][0] + '</td>'; }).join('') +
          '<td style="font-size:11px;">' + (propios ? '🔐 ' + propios + ' restricción(es)' : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p style="font-size:11.5px;color:var(--text-tertiary);margin-top:8px;">✏️ Editar · 👁 Ver · ⛔ Sin acceso — nivel efectivo = mínimo entre el perfil, 🛡️ Permisos por perfil y las restricciones propias del usuario.</p>';
  }
  c.innerHTML = adminHead_('🔎 Auditoría de perfiles', 'Todo lo que puede hacer cada perfil y cada usuario en el sistema') + tabs + cuerpo;
  c.querySelectorAll('[data-aud-vista]').forEach(b => b.addEventListener('click', () => { S.vista = b.dataset.audVista; renderAuditoriaPerfiles_(c); }));
  const qi = document.getElementById('aud-q');
  if (qi) { let t = null; qi.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { S.q = qi.value; renderAuditoriaPerfiles_(c); const n = document.getElementById('aud-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); }); }
  const ps = document.getElementById('aud-perfil'); if (ps) ps.addEventListener('change', () => { S.perfil = ps.value; renderAuditoriaPerfiles_(c); });
  document.getElementById('aud-excel').addEventListener('click', descargarAuditoriaPerfiles_);
}
async function descargarAuditoriaPerfiles_() {
  try {
    const XLSX = await tbCargarSheetJs_();
    const S = state.audp, NIV = { no: 'No', ver: 'Ver', editar: 'Editar' };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(AUD_CAPACIDADES.map(f => Object.assign({ 'Módulo': f[0], 'Función': f[1], 'Módulo de permiso': f[2] || '' },
      Object.fromEntries(AUD_PERFILES.map((p, i) => { const x = audCelda_(f, i); return [AUD_CORTO[p], x.cls === 'si' ? 'Sí' : x.cls === 'no' ? (x.txt === '—' ? 'No' : 'No (' + x.txt + ')') : x.txt]; }))))), 'Funciones por perfil');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(MODULOS_PERMISO.map(m => Object.assign({ 'Módulo': m.nombre },
      Object.fromEntries(AUD_PERFILES.map(p => [AUD_CORTO[p], NIV[audNivelPerfil_(p, m.k)]]))))), 'Niveles por perfil');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((state.usuarios || []).map(u => Object.assign({
      'Usuario': u.nombre_completo, 'Correo': u.email, 'Perfil': u.perfil, 'Subgerencia': u.subgerencia || '', 'Estado': u.estado,
      'Áreas': (u.area_ids || []).join(', '), 'Comunas': (u.comuna_ids || []).length },
      Object.fromEntries(MODULOS_PERMISO.map(m => [m.nombre.replace(/^\S+\s/, ''), NIV[audNivelUsuario_(u, m.k)]])),
      { 'Restricciones propias': S.permUsuario[u.id] ? JSON.stringify(S.permUsuario[u.id].modulos || {}) : '' }))), 'Usuarios');
    XLSX.writeFile(wb, 'auditoria_perfiles_' + fechaISO_(new Date()) + '.xlsx');
    mostrarToast_('✅ Auditoría de perfiles descargada.');
  } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
}

// ---------- 🛡️ PERMISOS POR PERFIL (17-10-2026, SQL 119) ----------
// Matriz módulo × nivel y capas visibles para TODOS los usuarios de un perfil. El tope de cada módulo es lo
// que el perfil puede hacer técnicamente (nivelMaximoPerfil_; la BD no deja subir más). Encima se siguen
// aplicando las restricciones por usuario (🔐 en la lista de usuarios). El panel de Administración no se restringe.
state.pp = { perfil: 'Jefe de Área Relacionamiento' };
async function adminSeccionPermisosPerfil_(c) {
  const S = state.pp;
  c.innerHTML = adminHead_('🛡️ Permisos por perfil', 'Cargando…');
  const { data: filas, error } = await supabaseClient.from('permisos_perfil').select('*');
  if (error) {
    c.innerHTML = adminHead_('🛡️ Permisos por perfil', 'Permisos masivos para todos los usuarios de cada perfil') +
      '<div class="layer-empty-msg">No se pudieron leer los permisos por perfil: ' + escapeHtml_(error.message) + '<br>¿Ya se ejecutó <b>119_perfil_grt_y_permisos_por_perfil.sql</b> en Supabase?</div>';
    return;
  }
  const porPerfil = {}; (filas || []).forEach(f => { porPerfil[f.perfil] = f; });
  const fila = porPerfil[S.perfil] || { modulos: {}, capas_ocultas: [] };
  const usuariosDe = p => (state.usuarios || []).filter(u => u.perfil === p).length;
  const NOMBRE_NIVEL = { no: 'No acceso', ver: 'Ver', editar: 'Editar' };
  const resumen = p => { const f = porPerfil[p]; const n = f ? Object.keys(f.modulos || {}).length + (f.capas_ocultas || []).length : 0; return n ? n + ' ajuste(s)' : 'sin ajustes'; };
  let tabla = '<table class="perm-tabla"><thead><tr><th>Módulo</th><th class="c">No acceso</th><th class="c">Ver</th><th class="c">Editar</th><th>Máximo del perfil</th></tr></thead><tbody>';
  MODULOS_PERMISO.forEach(m => {
    const max = nivelMaximoPerfil_(S.perfil, m.k);
    const g = fila.modulos && fila.modulos[m.k];
    const actual = (g && ORDEN_NIVEL_PERMISO[g] < ORDEN_NIVEL_PERMISO[max]) ? g : max;
    tabla += '<tr><td>' + m.nombre + '</td>' + ['no', 'ver', 'editar'].map(nv => {
      const posible = m.niveles.includes(nv) && ORDEN_NIVEL_PERMISO[nv] <= ORDEN_NIVEL_PERMISO[max];
      return '<td class="c"><input type="radio" name="pp-' + m.k + '" value="' + nv + '" title="' + NOMBRE_NIVEL[nv] + '"' + (actual === nv ? ' checked' : '') + (posible ? '' : ' disabled') + '></td>';
    }).join('') + '<td style="font-size:11px;color:var(--text-tertiary);">' + NOMBRE_NIVEL[max] + '</td></tr>';
  });
  tabla += '</tbody></table>';
  const ocultas = Array.isArray(fila.capas_ocultas) ? fila.capas_ocultas : [];
  const capas = CAPAS_PERMISO.map(cp => {
    const fija = capasOcultasPerfil_(perfilBase_(S.perfil)).includes(cp.k);
    return '<label' + (fija ? ' style="opacity:.45;cursor:not-allowed;" title="Este perfil no incluye esta capa"' : '') + '>' +
      '<input type="checkbox" data-pp-capa="' + cp.k + '"' + (fija ? ' disabled' : (ocultas.includes(cp.k) ? '' : ' checked')) + '><span>' + escapeHtml_(cp.nombre) + '</span></label>';
  }).join('');
  c.innerHTML = adminHead_('🛡️ Permisos por perfil', 'Lo que se define aquí se aplica a TODOS los usuarios del perfil (al volver a entrar al sistema)') +
    '<div class="sg-chips" style="margin-bottom:12px;">' + PERFILES_CONFIGURABLES.map(p =>
      '<button class="sg-chip' + (p === S.perfil ? ' on' : '') + '" data-pp-perfil="' + escapeHtml_(p) + '">' + escapeHtml_(p === PERFIL_GRT ? 'GRT · Gestor de Relacionamiento Territorial' : p) +
      ' <small>' + resumen(p) + '</small></button>').join('') + '</div>' +
    '<div class="dash-card" style="max-width:860px;">' +
      '<div class="dash-card-title" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;"><span>' + escapeHtml_(S.perfil) + '</span>' +
        '<span style="font-size:11.5px;font-weight:600;color:var(--text-tertiary);">' + (state.usuarios ? usuariosDe(S.perfil) + ' usuario(s) con este perfil' : '') +
        (porPerfil[S.perfil] && porPerfil[S.perfil].actualizado_en ? ' · modificado ' + new Date(porPerfil[S.perfil].actualizado_en).toLocaleString('es-CL') : '') + '</span></div>' +
      (S.perfil === 'Administrador' ? '<div class="pl-aviso warn" style="margin-bottom:10px;">⚠️ Restringir al Administrador afecta a todos los administradores (el panel de Administración siempre queda disponible).</div>' : '') +
      tabla +
      '<p class="section-label" style="margin:12px 0 8px;">Capas que puede ver en el mapa</p><div class="perm-capas">' + capas + '</div>' +
      '<p style="font-size:11px;color:var(--text-tertiary);margin-top:10px;line-height:1.45;">Los niveles grises superan lo que el perfil puede hacer. Las ediciones se bloquean también en la base de datos. ' +
        'Las restricciones por usuario (🔐 en Usuarios) se aplican además de estas.</p>' +
      '<div style="display:flex;gap:8px;margin-top:12px;"><button class="btn-primary" id="pp-guardar" style="flex:none;padding:9px 16px;">💾 Guardar para todo el perfil</button>' +
        '<button class="btn-secondary" id="pp-restablecer" style="flex:none;padding:9px 16px;">↺ Restablecer (sin ajustes)</button></div>' +
    '</div>';
  c.querySelectorAll('[data-pp-perfil]').forEach(b => b.addEventListener('click', () => { S.perfil = b.dataset.ppPerfil; adminSeccionPermisosPerfil_(c); }));
  document.getElementById('pp-guardar').addEventListener('click', async () => {
    const modulos = {};
    MODULOS_PERMISO.forEach(m => {
      const sel = c.querySelector('input[name="pp-' + m.k + '"]:checked'); if (!sel) return;
      if (ORDEN_NIVEL_PERMISO[sel.value] < ORDEN_NIVEL_PERMISO[nivelMaximoPerfil_(S.perfil, m.k)]) modulos[m.k] = sel.value;   // solo lo restringido
    });
    const capasOc = [...c.querySelectorAll('[data-pp-capa]')].filter(i => !i.disabled && !i.checked).map(i => i.dataset.ppCapa);
    if (!confirm('¿Aplicar estos permisos a TODOS los usuarios con perfil «' + S.perfil + '»?\nSe aplican la próxima vez que cada usuario entre al sistema.')) return;
    const { error: e2 } = await supabaseClient.from('permisos_perfil').upsert({ perfil: S.perfil, modulos, capas_ocultas: capasOc, actualizado_en: new Date().toISOString(), actualizado_por: state.user && state.user.id });
    if (e2) { mostrarToast_('No se guardó: ' + e2.message); return; }
    mostrarToast_('🛡️ Permisos del perfil «' + S.perfil + '» guardados.');
    adminSeccionPermisosPerfil_(c);
  });
  document.getElementById('pp-restablecer').addEventListener('click', async () => {
    if (!porPerfil[S.perfil]) { mostrarToast_('Este perfil no tiene ajustes.'); return; }
    if (!confirm('¿Quitar todos los ajustes del perfil «' + S.perfil + '»? Vuelve a sus permisos por defecto.')) return;
    const { error: e3 } = await supabaseClient.from('permisos_perfil').delete().eq('perfil', S.perfil);
    if (e3) { mostrarToast_('No se pudo restablecer: ' + e3.message); return; }
    mostrarToast_('↺ Perfil «' + S.perfil + '» restablecido.');
    adminSeccionPermisosPerfil_(c);
  });
}

// ---------- PERMISOS POR USUARIO (11-10-2026, SQL 83) ----------
// Matriz módulo × nivel (No acceso / Ver / Editar) + capas visibles. Solo se
// puede RESTRINGIR lo que el perfil ya permite: los niveles por encima del
// perfil aparecen deshabilitados. Se guardan solo las restricciones.
state.permEdit = null;
async function abrirPermisosUsuario_(u) {
  if (!u) return;
  const ov = document.getElementById('permisos-overlay');
  const cuerpo = document.getElementById('perm-cuerpo');
  const err = document.getElementById('perm-error'); err.classList.remove('show');
  document.getElementById('perm-nombre').textContent = u.nombre_completo || u.email || '—';
  document.getElementById('perm-sub').textContent = 'Perfil: ' + u.perfil + '. Aquí solo se puede restringir lo que su perfil ya permite (los niveles grises no aplican a este perfil).';
  cuerpo.innerHTML = '<div class="layer-empty-msg">Cargando permisos…</div>';
  ov.classList.add('show');
  const { data, error } = await supabaseClient.from('permisos_usuario').select('modulos, capas_ocultas').eq('perfil_id', u.id).maybeSingle();
  if (error) {
    cuerpo.innerHTML = '<div class="layer-empty-msg">No se pudieron leer los permisos: ' + escapeHtml_(error.message) +
      '<br>¿Ya se ejecutó <b>sql/pendientes/83_permisos_usuario.sql</b> en Supabase?</div>';
    return;
  }
  const fila = data || { modulos: {}, capas_ocultas: [] };
  state.permEdit = { u };
  const NOMBRE_NIVEL = { no: 'No acceso', ver: 'Ver', editar: 'Editar' };
  let html = '<table class="perm-tabla"><thead><tr><th>Módulo</th><th class="c">No acceso</th><th class="c">Ver</th><th class="c">Editar</th></tr></thead><tbody>';
  MODULOS_PERMISO.forEach(m => {
    const max = nivelMaximoPerfil_(u.perfil, m.k);
    const guardado = fila.modulos && fila.modulos[m.k];
    const actual = (guardado && ORDEN_NIVEL_PERMISO[guardado] < ORDEN_NIVEL_PERMISO[max]) ? guardado : max;
    html += '<tr><td>' + m.nombre + '</td>' + ['no', 'ver', 'editar'].map(nv => {
      const posible = m.niveles.includes(nv) && ORDEN_NIVEL_PERMISO[nv] <= ORDEN_NIVEL_PERMISO[max];
      return '<td class="c"><input type="radio" name="perm-' + m.k + '" value="' + nv + '" title="' + NOMBRE_NIVEL[nv] + '"' +
        (actual === nv ? ' checked' : '') + (posible ? '' : ' disabled') + '></td>';
    }).join('') + '</tr>';
  });
  html += '</tbody></table>';
  const ocultas = Array.isArray(fila.capas_ocultas) ? fila.capas_ocultas : [];
  html += '<p class="section-label" style="margin:4px 0 8px;">Capas que puede ver en el mapa</p><div class="perm-capas">' +
    CAPAS_PERMISO.map(cp => {
      const porPerfil = capasOcultasPerfil_(u.perfil).includes(cp.k);   // el perfil no la ve nunca
      return '<label' + (porPerfil ? ' style="opacity:.45;cursor:not-allowed;" title="Su perfil no incluye esta capa"' : '') + '>' +
        '<input type="checkbox" data-capa="' + cp.k + '"' + (porPerfil ? ' disabled' : (ocultas.includes(cp.k) ? '' : ' checked')) + '>' +
        '<span>' + escapeHtml_(cp.nombre) + '</span></label>';
    }).join('') +
    '</div><p style="font-size:11px;color:var(--text-tertiary);margin-top:10px;line-height:1.45;">' +
    'Las ediciones se bloquean también en la base de datos. La visibilidad de capas se aplica en el panel de capas del mapa. ' +
    'Los cambios se aplican la próxima vez que el usuario entre al sistema.</p>';
  cuerpo.innerHTML = html;
}
async function guardarPermisosUsuario_(restablecer) {
  const pe = state.permEdit; if (!pe || !pe.u) return;
  const err = document.getElementById('perm-error'); err.classList.remove('show');
  const u = pe.u;
  let error;
  if (restablecer) {
    if (!confirm('¿Quitar todas las restricciones de ' + (u.nombre_completo || u.email) + '? Quedará con todo lo que permite su perfil.')) return;
    ({ error } = await supabaseClient.from('permisos_usuario').delete().eq('perfil_id', u.id));
  } else {
    const modulos = {};
    MODULOS_PERMISO.forEach(m => {
      const r = document.querySelector('input[name="perm-' + m.k + '"]:checked');
      const max = nivelMaximoPerfil_(u.perfil, m.k);
      if (r && ORDEN_NIVEL_PERMISO[r.value] < ORDEN_NIVEL_PERMISO[max]) modulos[m.k] = r.value;   // solo restricciones
    });
    // Solo restricciones propias del usuario (las del perfil ya se aplican siempre)
    const capas_ocultas = Array.from(document.querySelectorAll('#perm-cuerpo [data-capa]')).filter(x => !x.checked && !x.disabled).map(x => x.dataset.capa);
    if (!Object.keys(modulos).length && !capas_ocultas.length) {
      ({ error } = await supabaseClient.from('permisos_usuario').delete().eq('perfil_id', u.id));
    } else {
      ({ error } = await supabaseClient.from('permisos_usuario').upsert({
        perfil_id: u.id, modulos, capas_ocultas, actualizado_en: new Date().toISOString(), actualizado_por: state.user.id,
      }, { onConflict: 'perfil_id' }));
    }
  }
  if (error) { err.textContent = 'No se pudo guardar: ' + error.message; err.classList.add('show'); return; }
  document.getElementById('permisos-overlay').classList.remove('show');
  mostrarToast_('🔐 Permisos de ' + (u.nombre_completo || u.email) + ' ' + (restablecer ? 'restablecidos según su perfil.' : 'guardados.'));
}

// ---------- INSTITUCIONES ----------
async function adminSeccionInstituciones_(c) {
  const { data, error } = await supabaseClient.from('instituciones').select('*').order('nombre');
  if (error) { c.innerHTML = adminHead_('Instituciones', '') + '<div class="layer-empty-msg">' + error.message + '</div>'; return; }
  state.instituciones = data || [];
  const render = () => {
    const conLogo = state.instituciones.filter(i => i.logo_url).length;
    const activas = state.instituciones.filter(i => i.estado === 'activo').length;
    c.innerHTML = adminHead_('Instituciones', 'Catálogo de instituciones y empresas, con color y logo',
      densToggle_() + '<button class="btn-primary" id="adm-i-nuevo" style="padding:9px 14px;">+ Nueva institución</button>') +
      '<div class="adm-kpis">' +
      admKpi_('🏢', '#EFF4FF', 'Total', state.instituciones.length) +
      admKpi_('✅', '#DCFCE7', 'Activas', activas) +
      admKpi_('⏸️', '#FEE2E2', 'Inactivas', state.instituciones.length - activas) +
      admKpi_('🖼️', '#FEF3C7', 'Con logo', conLogo) +
      admKpi_('◻️', '#F1F5F9', 'Sin logo', state.instituciones.length - conLogo) +
      '</div>' +
      '<div class="admin-table-wrap"><table class="admin-table dens-' + state.admDensidad + '"><thead><tr><th>Institución</th><th>Color</th><th>Logo</th><th>Estado</th><th></th></tr></thead><tbody>' +
      grupoRow_('Activas', activas, 5) +
      state.instituciones.filter(i => i.estado === 'activo').map(filaInst_).join('') +
      (state.instituciones.length - activas > 0 ? grupoRow_('Inactivas', state.instituciones.length - activas, 5) + state.instituciones.filter(i => i.estado !== 'activo').map(filaInst_).join('') : '') +
      '</tbody></table></div>';
    document.getElementById('adm-i-nuevo').addEventListener('click', () => abrirModalInstitucion_(null));
    bindDensidad_(c, render);
    c.querySelectorAll('[data-e]').forEach(b => b.onclick = () => abrirModalInstitucion_(state.instituciones.find(x => x.id === b.dataset.e)));
    c.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { await toggleEstadoInstitucion_(b.dataset.s, b.dataset.st); });
  };
  const filaInst_ = (i) => '<tr><td><div class="cell-persona"><span class="swatch-lg" style="background:' + i.color_hex + '"></span><div><div class="cp-nombre">' + escapeHtml_(i.nombre) + '</div><div class="cp-sub">' + escapeHtml_(i.icono_key || '') + '</div></div></div></td>' +
    '<td><span style="font-family:monospace;font-size:11px;">' + i.color_hex + '</span></td>' +
    '<td>' + (i.logo_url ? '<img class="logo-cell" src="' + escapeHtml_(i.logo_url) + '">' : '<span class="logo-empty">+</span>') + '</td>' +
    '<td>' + (i.estado === 'activo' ? '<span class="bdg bdg-ok">Activa</span>' : '<span class="bdg bdg-off">Inactiva</span>') + '</td>' +
    '<td class="acciones-cell"><span class="act-btns">' + actBtn_('editar', 'data-e="' + i.id + '"') + actBtn_(i.estado === 'activo' ? 'desactivar' : 'activar', 'data-s="' + i.id + '" data-st="' + i.estado + '"') + '</span></td></tr>';
  render();
}

// ---------- CATÁLOGO DE RECURSOS ----------
/* ---------- 🏷️ TIPOS DE RECURSO Y SU INSTITUCIÓN (22-10-2026, SQL 138) ----------
 * Izquierda: catálogo tipos_recurso (crear / editar etiqueta, emoji, color, orden, activo; el NOMBRE no cambia porque los recursos
 * guardan el tipo por su nombre). Derecha: elegir una institución y marcar los tipos que puede usar al planificar.
 * Sin tipos asociados, la institución sigue con la regla anterior (CMPC = catálogo completo; resto = genéricos). */
async function adminSeccionTiposRecurso_(c) {
  const [tr, tri] = await Promise.all([
    supabaseClient.from('tipos_recurso').select('*').order('orden', { ascending: true }).order('nombre', { ascending: true }),
    supabaseClient.from('tipo_recurso_institucion').select('institucion_id, tipo_nombre'),
  ]);
  if (tr.error) { c.innerHTML = adminHead_('Tipos de recurso', '') + '<div class="layer-empty-msg">' + escapeHtml_(tr.error.message) + '</div>'; return; }
  const sinSql = !!tri.error;
  const tipos = (tr.data || []).slice().sort((a, b) => rangoTipoRecurso_(a.nombre) - rangoTipoRecurso_(b.nombre) || (a.orden || 0) - (b.orden || 0));
  const asoc = {}; (tri.data || []).forEach(x => { (asoc[x.institucion_id] = asoc[x.institucion_id] || new Set()).add(String(x.tipo_nombre).toUpperCase()); });
  const insts = (state.instituciones || []).slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  const instDeTipo = n => insts.filter(i => asoc[i.id] && asoc[i.id].has(String(n).toUpperCase()));
  state.admTipos = { tipos, asoc, inst: (state.admTipos && state.admTipos.inst) || (insts[0] ? insts[0].id : '') };
  const S = state.admTipos;
  const render = () => {
    const instSel = insts.find(i => String(i.id) === String(S.inst));
    const marcados = (instSel && asoc[instSel.id]) || new Set();
    c.innerHTML = adminHead_('🏷️ Tipos de recurso', 'Catálogo de tipos y qué tipos puede usar cada institución al planificar',
        '<button class="btn-primary" id="adm-tr-nuevo" style="padding:9px 14px;">+ Nuevo tipo</button>') +
      (sinSql ? '<div class="gr-aviso" style="display:block;margin-bottom:12px;">⚠️ Falta ejecutar en Supabase <b>138_tipos_recurso_por_institucion.sql</b>: sin él no se pueden crear tipos ni asociarlos.</div>' : '') +
      '<div class="adm-tr-grid">' +
        '<div class="dash-card"><div class="dash-card-title">Catálogo de tipos <small style="font-weight:500;color:var(--text-tertiary);">' + tipos.length + ' tipos · ' + tipos.filter(t => t.activo).length + ' activos</small></div>' +
          '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Tipo</th><th>Color</th><th>Orden</th><th>Instituciones</th><th>Estado</th><th></th></tr></thead><tbody>' +
          tipos.map(t => '<tr' + (t.activo ? '' : ' style="opacity:.55;"') + '><td><b>' + escapeHtml_((t.emoji ? t.emoji + ' ' : '') + (t.etiqueta || aTitulo_(t.nombre))) + '</b><br><small style="color:var(--text-tertiary);">' + escapeHtml_(t.nombre) + '</small></td>' +
            '<td><span class="swatch-lg" style="background:' + escapeHtml_(t.color_hex || '#64748B') + ';width:16px;height:16px;"></span></td><td>' + (t.orden != null ? t.orden : '—') + '</td>' +
            '<td style="font-size:11px;">' + (instDeTipo(t.nombre).map(i => escapeHtml_(i.nombre)).join(', ') || '<span style="color:var(--text-tertiary);">—</span>') + '</td>' +
            '<td>' + (t.activo ? '<span class="bdg bdg-ok">Activo</span>' : '<span class="bdg bdg-off">Inactivo</span>') + '</td>' +
            '<td class="acciones-cell"><span class="act-btns">' + actBtn_('editar', 'data-tr-e="' + escapeHtml_(t.nombre) + '"') + '</span></td></tr>').join('') +
          '</tbody></table></div></div>' +
        '<div class="dash-card"><div class="dash-card-title">Tipos por institución</div>' +
          '<label style="font-size:12px;font-weight:700;color:var(--text-secondary);">Institución</label>' +
          '<select id="adm-tr-inst" class="admin-search" style="width:100%;margin:4px 0 10px;">' + insts.map(i => '<option value="' + escapeHtml_(i.id) + '"' + (String(i.id) === String(S.inst) ? ' selected' : '') + '>' + escapeHtml_(i.nombre) + (asoc[i.id] ? ' (' + asoc[i.id].size + ')' : '') + '</option>').join('') + '</select>' +
          '<p style="font-size:11.5px;color:var(--text-tertiary);margin:0 0 8px;">Marca los tipos que esta institución puede elegir al planificar. ' +
            (marcados.size ? '' : '<b>Sin tipos marcados</b> usa la regla anterior' + (instSel && esInstitucionCmpc_(instSel) ? ' (catálogo completo de CMPC).' : ' (solo tipos genéricos: Personal, Vehículo, Punto de Control…).')) + '</p>' +
          '<div class="adm-tr-lista">' + tipos.filter(t => t.activo).map(t => '<label><input type="checkbox" value="' + escapeHtml_(t.nombre) + '"' + (marcados.has(String(t.nombre).toUpperCase()) ? ' checked' : '') + '> ' +
            '<span class="swatch-lg" style="background:' + escapeHtml_(t.color_hex || '#64748B') + ';width:10px;height:10px;"></span>' + escapeHtml_((t.emoji ? t.emoji + ' ' : '') + (t.etiqueta || aTitulo_(t.nombre))) + '</label>').join('') + '</div>' +
          '<div style="display:flex;gap:8px;margin-top:10px;"><button class="btn-secondary" id="adm-tr-ninguno">Quitar todos</button><button class="btn-primary" id="adm-tr-guardar"' + (sinSql ? ' disabled' : '') + '>Guardar tipos de la institución</button></div>' +
        '</div>' +
      '</div>';
    document.getElementById('adm-tr-nuevo').onclick = () => abrirModalTipoRecurso_(null);
    c.querySelectorAll('[data-tr-e]').forEach(b => b.onclick = () => abrirModalTipoRecurso_(tipos.find(t => t.nombre === b.dataset.trE)));
    document.getElementById('adm-tr-inst').onchange = e => { S.inst = e.target.value; render(); };
    document.getElementById('adm-tr-ninguno').onclick = () => c.querySelectorAll('.adm-tr-lista input').forEach(x => { x.checked = false; });
    document.getElementById('adm-tr-guardar').onclick = async () => {
      const sel = [...c.querySelectorAll('.adm-tr-lista input:checked')].map(x => x.value);
      const { data: n, error } = await supabaseClient.rpc('asignar_tipos_institucion', { p_institucion: S.inst, p_tipos: sel });
      if (error) { mostrarToast_('No se pudo guardar: ' + error.message); return; }
      mostrarToast_('✅ ' + (instSel ? instSel.nombre : 'Institución') + ': ' + (n || 0) + ' tipo(s) asociados' + (n ? '' : ' (vuelve a la regla anterior)') + '.');
      await cargarTiposRecurso_(true);
      adminSeccionTiposRecurso_(c);
    };
  };
  render();
}
/** Ventana para crear o editar un tipo de recurso (el nombre solo se escribe al crear). */
function abrirModalTipoRecurso_(t) {
  const nuevo = !t;
  const ov = document.createElement('div');
  ov.className = 'modal-overlay show';
  ov.innerHTML = '<div class="modal-card" style="max-width:440px;"><h3>' + (nuevo ? 'Nuevo tipo de recurso' : 'Editar tipo de recurso') + '</h3>' +
    '<div class="form-group"><label>Nombre (código, no se puede cambiar después)</label><input type="text" id="tr-nombre" value="' + escapeHtml_(t ? t.nombre : '') + '"' + (nuevo ? '' : ' disabled') + ' placeholder="Ej.: VIGIA BICICLETA"></div>' +
    '<div class="form-group"><label>Etiqueta visible</label><input type="text" id="tr-etiqueta" value="' + escapeHtml_(t && t.etiqueta ? t.etiqueta : '') + '" placeholder="Ej.: Vigía Bicicleta"></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">' +
      '<div class="form-group"><label>Emoji</label><input type="text" id="tr-emoji" maxlength="4" value="' + escapeHtml_(t && t.emoji ? t.emoji : '') + '"></div>' +
      '<div class="form-group"><label>Color</label><input type="color" id="tr-color" value="' + escapeHtml_(t && /^#[0-9A-Fa-f]{6}$/.test(t.color_hex || '') ? t.color_hex : '#64748B') + '" style="width:100%;height:36px;"></div>' +
      '<div class="form-group"><label>Orden</label><input type="number" id="tr-orden" value="' + (t && t.orden != null ? t.orden : 100) + '"></div>' +
    '</div>' +
    '<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:4px 0 10px;"><input type="checkbox" id="tr-activo"' + (!t || t.activo ? ' checked' : '') + '> Activo (aparece en los formularios y filtros)</label>' +
    '<p class="form-error" id="tr-error"></p>' +
    '<div class="modal-actions"><button class="btn-secondary" id="tr-cancelar">Cancelar</button><button class="btn-primary" id="tr-guardar">Guardar</button></div></div>';
  document.body.appendChild(ov);
  const cerrar = () => ov.remove();
  ov.addEventListener('click', e => { if (e.target === ov) cerrar(); });
  ov.querySelector('#tr-cancelar').onclick = cerrar;
  ov.querySelector('#tr-guardar').onclick = async () => {
    const err = ov.querySelector('#tr-error'); err.classList.remove('show');
    const nombre = ov.querySelector('#tr-nombre').value.trim();
    if (!nombre) { err.textContent = 'El nombre es obligatorio.'; err.classList.add('show'); return; }
    const { error } = await supabaseClient.rpc('guardar_tipo_recurso', {
      p_nombre: nombre, p_etiqueta: ov.querySelector('#tr-etiqueta').value, p_emoji: ov.querySelector('#tr-emoji').value,
      p_color: ov.querySelector('#tr-color').value, p_orden: Number(ov.querySelector('#tr-orden').value) || 100,
      p_activo: ov.querySelector('#tr-activo').checked, p_nuevo: nuevo,
    });
    if (error) { err.textContent = /guardar_tipo_recurso|does not exist/i.test(error.message) ? 'Falta ejecutar el SQL 138 en Supabase.' : error.message; err.classList.add('show'); return; }
    cerrar();
    mostrarToast_('✅ Tipo ' + (nuevo ? 'creado' : 'actualizado') + ': ' + nombre.toUpperCase());
    await cargarTiposRecurso_(true);
    cargarSeccionAdmin_('tiposRecurso');
  };
}

async function adminSeccionRecursos_(c) {
  const { data, error } = await supabaseClient.from('recursos_maestro').select('*, instituciones(nombre, color_hex, logo_url)').order('created_at', { ascending: false });
  if (error) { c.innerHTML = adminHead_('Catálogo de recursos', '') + '<div class="layer-empty-msg">' + error.message + '</div>'; return; }
  state.recursosMaestroLista = data || [];
  const render = () => {
    const L = state.recursosMaestroLista;
    const porTipo = {}; L.forEach(r => { porTipo[r.tipo_recurso] = (porTipo[r.tipo_recurso] || 0) + 1; });
    const personas = L.reduce((a, r) => a + (r.cantidad_personas || 0), 0);
    const activos = L.filter(r => r.activo).length;
    c.innerHTML = adminHead_('Catálogo de recursos', 'Tabla maestra de recursos que luego se asignan por zona',
      densToggle_() + '<button class="btn-primary" id="adm-r-nuevo" style="padding:9px 14px;">+ Nuevo recurso</button>') +
      '<div class="adm-kpis">' +
      admKpi_('📦', '#EFF4FF', 'Total', L.length) +
      admKpi_('✅', '#DCFCE7', 'Activos', activos) +
      admKpi_('🧑‍🚒', '#FEF3C7', 'Brigadas', porTipo['Brigada'] || 0) +
      admKpi_('👁️', '#EDE9FE', 'Vigías', porTipo['Vigía'] || 0) +
      admKpi_('🚓', '#DBEAFE', 'Patrullaje', porTipo['Patrullaje'] || 0) +
      admKpi_('👥', '#F1F5F9', 'Personas totales', personas) +
      '</div>' +
      '<div class="admin-table-wrap"><table class="admin-table dens-' + state.admDensidad + '"><thead><tr><th>Recurso</th><th>Tipo</th><th>Móvil</th><th>Personas</th><th>Estado</th><th></th></tr></thead><tbody id="adm-r-tbody"></tbody></table></div>';
    // Agrupado por institución
    const porInst = {}; L.forEach(r => { const n = (r.instituciones && r.instituciones.nombre) || 'Sin institución'; (porInst[n] = porInst[n] || []).push(r); });
    let html = '';
    Object.keys(porInst).sort().forEach(n => {
      const g = porInst[n]; const inst = g[0].instituciones || { color_hex: '#64748B' };
      html += '<tr class="grupo-row"><td colspan="6"><span class="swatch-lg" style="background:' + inst.color_hex + ';width:12px;height:12px;margin-right:8px;"></span>' + escapeHtml_(n) + '<span class="g-count">' + g.length + ' · ' + g.reduce((a, r) => a + (r.cantidad_personas || 0), 0) + ' pers.</span></td></tr>';
      g.forEach(r => {
        html += '<tr><td><div class="cell-persona"><div><div class="cp-nombre">' + escapeHtml_(r.nombre_recurso || '—') + '</div><div class="cp-sub">' + escapeHtml_(r.descripcion_funcion || '') + '</div></div></div></td>' +
          '<td><span class="bdg bdg-neutral">' + escapeHtml_(r.tipo_recurso) + '</span></td><td>' + escapeHtml_(r.tipo_movil && r.tipo_movil !== 'No Aplica' ? r.tipo_movil : '—') + '</td><td><b>' + (r.cantidad_personas || 0) + '</b></td>' +
          '<td>' + (r.activo ? '<span class="bdg bdg-ok">Activo</span>' : '<span class="bdg bdg-off">Inactivo</span>') + '</td>' +
          '<td class="acciones-cell"><span class="act-btns">' + actBtn_('editar', 'data-e="' + r.id + '"') + actBtn_(r.activo ? 'desactivar' : 'activar', 'data-s="' + r.id + '" data-st="' + r.activo + '"') + actBtn_('eliminar', 'data-d="' + r.id + '"') + '</span></td></tr>';
      });
    });
    document.getElementById('adm-r-tbody').innerHTML = html || '<tr><td colspan="6" style="padding:14px;color:var(--text-tertiary);">Sin recursos.</td></tr>';
    document.getElementById('adm-r-nuevo').addEventListener('click', () => abrirModalRecursoMaestro_(null));
    bindDensidad_(c, render);
    c.querySelectorAll('[data-e]').forEach(b => b.onclick = () => abrirModalRecursoMaestro_(state.recursosMaestroLista.find(x => x.id === b.dataset.e)));
    c.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { await toggleActivoRecursoMaestro_(b.dataset.s, b.dataset.st === 'true'); });
    c.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { await eliminarRecursoMaestro_(b.dataset.d); });
  };
  render();
}

// ---------- PATRULLEROS ----------

// ══════════════════════════════════════════════════════════════════════════
// ADMIN APP — PATRULLEROS (crear / editar usuarios de la app móvil)
// ══════════════════════════════════════════════════════════════════════════
async function adminSeccionAppPatrulleros_(c) {
  c.innerHTML = adminHead_('📱 Patrulleros App',
    'Usuarios registrados en la app móvil de patrullaje',
    '<button class="btn-admin-action" id="btn-nuevo-patrullero-app">+ Nuevo patrullero</button>'
  ) + '<div id="app-pat-contenido"><div class="layer-empty-msg">Cargando…</div></div>';

  c.querySelector('#btn-nuevo-patrullero-app').addEventListener('click', () => abrirModalPatrulleroApp_());
  await renderAppPatrullerosList_(c.querySelector('#app-pat-contenido'));
}

async function renderAppPatrullerosList_(cont) {
  const { data, error } = await supabaseClient
    .from('app_usuarios')
    .select('*, comunas(comuna)')
    .order('creado_en', { ascending: false });

  if (error || !data || !data.length) {
    cont.innerHTML = '<div class="layer-empty-msg">Sin patrulleros registrados aún.<br><small>Usa el botón "+ Nuevo patrullero" para agregar.</small></div>';
    return;
  }

  cont.innerHTML = '<div class="admin-table-wrap"><table class="admin-table"><thead><tr>' +
    '<th>Patrullero</th><th>Teléfono</th><th>Institución</th><th>Comuna</th><th>Último acceso</th><th>Estado</th><th>Acciones</th>' +
    '</tr></thead><tbody>' +
    data.map(u => {
      const ini = (u.nombre||'?').split(' ').map(n=>n[0]).join('').substring(0,2).toUpperCase();
      const col = colorAvatar_(u.nombre);
      const acceso = u.ultimo_acceso
        ? new Date(u.ultimo_acceso).toLocaleString('es-CL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})
        : 'Nunca';
      const estadoColor = u.activo ? '#DCFCE7' : '#F1F5F9';
      const estadoTxt   = u.activo ? '#166534' : '#64748B';
      return '<tr>' +
        '<td style="display:flex;align-items:center;gap:8px;padding:10px 8px;">' +
          '<span class="avatar sm" style="background:'+col+'">'+escapeHtml_(ini)+'</span>' +
          '<span>'+escapeHtml_(u.nombre||'—')+'</span></td>' +
        '<td>'+escapeHtml_(u.telefono)+'</td>' +
        '<td>'+escapeHtml_(u.institucion||'—')+'</td>' +
        '<td>'+escapeHtml_(u.comunas?.comuna||'—')+'</td>' +
        '<td style="white-space:nowrap;">'+acceso+'</td>' +
        '<td><span class="rol-badge" style="background:'+estadoColor+';color:'+estadoTxt+'">'+(u.activo?'Activo':'Inactivo')+'</span></td>' +
        '<td><div style="display:flex;gap:6px;">' +
          '<button class="popup-btn btn-edit-pat-app" data-id="'+u.id+'" title="Editar">✏️ Editar</button>' +
          '<button class="popup-btn btn-toggle-pat-app" data-id="'+u.id+'" data-activo="'+u.activo+'" title="'+(u.activo?'Desactivar':'Activar')+'">'+(u.activo?'🔒 Desactivar':'🔓 Activar')+'</button>' +
        '</div></td>' +
        '</tr>';
    }).join('') +
    '</tbody></table></div>';

  // Listeners con data-id (sin onclick inline)
  cont.querySelectorAll('.btn-edit-pat-app').forEach(btn =>
    btn.addEventListener('click', () => abrirModalPatrulleroApp_(btn.dataset.id))
  );
  cont.querySelectorAll('.btn-toggle-pat-app').forEach(btn =>
    btn.addEventListener('click', async () => {
      const nuevoEstado = btn.dataset.activo === 'true' ? false : true;
      await supabaseClient.from('app_usuarios').update({ activo: nuevoEstado }).eq('id', btn.dataset.id);
      mostrarToast_(nuevoEstado ? '✅ Patrullero activado' : 'Patrullero desactivado');
      cargarSeccionAdmin_('appPatrulleros');
    })
  );
}

async function abrirModalPatrulleroApp_(id) {
  // Cargar datos existentes si es edición
  let u = null;
  if (id) {
    const { data } = await supabaseClient.from('app_usuarios').select('*').eq('id', id).maybeSingle();
    u = data;
  }

  // Cargar instituciones actualizadas desde BD
  const { data: insts } = await supabaseClient.from('instituciones')
    .select('id, nombre').eq('estado','activo').order('nombre');
  const instOpts = (insts||[]).map(i =>
    '<option value="'+escapeHtml_(i.nombre)+'"'+(u?.institucion===i.nombre?' selected':'')+'>'+escapeHtml_(i.nombre)+'</option>'
  ).join('');

  // Comunas
  const comunasOpts = (state.comunas||[]).map(c =>
    '<option value="'+escapeHtml_(c.id)+'"'+(u?.comuna_id===c.id?' selected':'')+'>'+escapeHtml_(c.comuna)+'</option>'
  ).join('');

  // Quitar modal previo si existe
  document.getElementById('modal-patrullero-app')?.remove();

  const modal = document.createElement('div');
  modal.className = 'modal-overlay show';
  modal.id = 'modal-patrullero-app';
  modal.innerHTML = `
    <div class="modal-card" style="max-width:520px;width:95vw;max-height:90vh;overflow-y:auto;">
      <h3 style="margin-bottom:20px;font-size:16px;">${id ? '✏️ Editar Patrullero' : '➕ Nuevo Patrullero App'}</h3>

      <div class="form-group">
        <label class="form-label">Nombre completo</label>
        <input type="text" id="app-p-nombre" class="form-control" value="${escapeHtml_(u?.nombre||'')}" placeholder="Juan Pérez">
      </div>

      <div class="form-group">
        <label class="form-label">Teléfono <small style="color:var(--text-tertiary)">(es el usuario de ingreso)</small></label>
        <input type="tel" id="app-p-tel" class="form-control" value="${escapeHtml_(u?.telefono||'')}" placeholder="+56912345678" ${id?'readonly style="background:#F8FAFC"':''}>
      </div>

      <div class="form-group">
        <label class="form-label">Contraseña ${id?'<small style="color:var(--text-tertiary)">(vacío = no cambia)</small>':''}</label>
        <input type="text" id="app-p-clave" class="form-control" placeholder="Ej: collipulli">
        <p style="font-size:11px;color:var(--text-tertiary);margin-top:4px;">Se guarda cifrada. El patrullero la ingresa en la app.</p>
      </div>

      <div class="form-group">
        <label class="form-label">Institución</label>
        <select id="app-p-inst" class="form-control">
          <option value="">— Selecciona institución —</option>
          ${instOpts}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">Comuna asignada</label>
        <select id="app-p-comuna" class="form-control">
          <option value="">— Selecciona comuna —</option>
          ${comunasOpts}
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">Estado</label>
        <select id="app-p-activo" class="form-control">
          <option value="true" ${u?.activo!==false?'selected':''}>✅ Activo</option>
          <option value="false" ${u?.activo===false?'selected':''}>🔒 Inactivo</option>
        </select>
      </div>

      <p class="form-error" id="app-p-error" style="min-height:16px;color:var(--red);font-size:12px;margin-top:4px;"></p>

      <div style="display:flex;gap:10px;margin-top:16px;justify-content:flex-end;">
        <button class="popup-btn" id="btn-cancelar-pat-app">Cancelar</button>
        <button class="popup-btn primary" id="btn-guardar-pat-app">${id ? 'Guardar cambios' : 'Crear patrullero'}</button>
      </div>
    </div>`;

  document.body.appendChild(modal);

  // Listeners dentro del modal (sin onclick inline)
  document.getElementById('btn-cancelar-pat-app').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });

  document.getElementById('btn-guardar-pat-app').addEventListener('click', async () => {
    const btnGuardar = document.getElementById('btn-guardar-pat-app');
    const errEl      = document.getElementById('app-p-error');
    errEl.textContent = '';

    const nombre   = document.getElementById('app-p-nombre').value.trim();
    const telefono = document.getElementById('app-p-tel').value.trim().replace(/\s/g,'');
    const claveRaw = document.getElementById('app-p-clave').value.trim();
    const inst     = document.getElementById('app-p-inst').value;
    const comunaId = document.getElementById('app-p-comuna').value;
    const activo   = document.getElementById('app-p-activo').value === 'true';

    if (!nombre)              { errEl.textContent = 'El nombre es obligatorio.'; return; }
    if (!id && !telefono)     { errEl.textContent = 'El teléfono es obligatorio.'; return; }
    if (!id && !claveRaw)     { errEl.textContent = 'La contraseña es obligatoria.'; return; }
    if (!inst)                { errEl.textContent = 'Selecciona una institución.'; return; }

    btnGuardar.textContent = 'Guardando…'; btnGuardar.disabled = true;

    // Hash SHA-256
    let claveHash = null;
    if (claveRaw) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(claveRaw.toLowerCase().trim()));
      claveHash = Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
    }

    const payload = { nombre, institucion: inst, comuna_id: comunaId||null, activo };
    if (claveHash) payload.clave_hash = claveHash;

    let error;
    if (id) {
      ({ error } = await supabaseClient.from('app_usuarios').update(payload).eq('id', id));
    } else {
      payload.telefono = telefono;
      ({ error } = await supabaseClient.from('app_usuarios').insert(payload));
    }

    btnGuardar.textContent = id ? 'Guardar cambios' : 'Crear patrullero';
    btnGuardar.disabled = false;

    if (error) { errEl.textContent = 'Error: ' + error.message; return; }

    modal.remove();
    mostrarToast_(id ? '✅ Patrullero actualizado' : '✅ Patrullero creado — ya puede ingresar a la app');
    cargarSeccionAdmin_('appPatrulleros');
  });
}

// ══════════════════════════════════════════════════════════════════════════
// ADMIN APP — ACCIONES DE PELIGRO (mantenedor tipos de reporte)
// ══════════════════════════════════════════════════════════════════════════
const APP_ICONOS = ['🚧','🔥','🆘','👁️','🌊','💨','⚡','🐾','🏚️','🪵','🛑','⛽','🚗','🔒','📡','☢️','🌿','🦁','⛰️','🌪️'];
const APP_COLORES = ['#EF4444','#F97316','#F59E0B','#22C55E','#2563EB','#A855F7','#EC4899','#0EA5E9','#64748B','#DC2626'];

async function adminSeccionAppAcciones_(c) {
  const { data } = await supabaseClient.from('app_tipos_accion').select('*').order('por_defecto', { ascending: false });
  const tipos = data || [];

  // Auditoría 03 · X3 (08-12-2026): app_tipos_accion la escriben también Jefes / GRT / Subgerentes (SQL 122) → ícono escapado,
  // color validado y SIN onclick en línea (dentro de un atributo onclick ningún escape protege).
  c.innerHTML = adminHead_('⚠️ Acciones de Peligro',
    'Tipos de reporte disponibles en la app móvil',
    '<button class="admin-btn primary" data-acc-nueva>+ Nueva acción</button>'
  ) +
  '<div class="admin-table-wrap"><table class="admin-table"><thead><tr>' +
  '<th>Acción</th><th>Ícono</th><th>Color</th><th>Estado</th><th>Tipo</th><th></th>' +
  '</tr></thead><tbody>' +
  tipos.map(t => '<tr>' +
    '<td><b>' + escapeHtml_(t.nombre) + '</b></td>' +
    '<td style="font-size:20px;text-align:center;">' + escapeHtml_(t.icono) + '</td>' +
    '<td><span style="display:inline-block;width:22px;height:22px;border-radius:6px;background:' + colorSeguro_(t.color) + ';vertical-align:middle;"></span></td>' +
    '<td><span class="rol-badge" style="background:' + (t.activo ? '#DCFCE7' : '#F1F5F9') + ';color:' + (t.activo ? '#166534' : '#64748B') + '">' +
      (t.activo ? 'Activa' : 'Inactiva') + '</span></td>' +
    '<td>' + (t.por_defecto ? '⭐ Por defecto' : 'Personalizada') + '</td>' +
    '<td style="display:flex;gap:6px;">' +
      '<button class="admin-btn sm" data-acc-editar="' + escapeHtml_(t.id) + '">✏️</button>' +
      (t.por_defecto ? '' : '<button class="admin-btn sm danger" data-acc-toggle="' + escapeHtml_(t.id) + '">' + (t.activo?'🔒':'🔓') + '</button>') +
    '</td>' +
    '</tr>'
  ).join('') +
  '</tbody></table></div>';
  c.querySelector('[data-acc-nueva]').addEventListener('click', () => abrirModalAccionApp_());
  c.querySelectorAll('[data-acc-editar]').forEach(b => b.addEventListener('click', () => {
    const t = tipos.find(x => String(x.id) === b.dataset.accEditar);
    if (t) abrirModalAccionApp_(t.id, t.nombre, t.icono, t.color);
  }));
  c.querySelectorAll('[data-acc-toggle]').forEach(b => b.addEventListener('click', () => {
    const t = tipos.find(x => String(x.id) === b.dataset.accToggle);
    if (t) toggleAccionApp_(t.id, !t.activo);
  }));
}

function abrirModalAccionApp_(id, nombre, icono, color) {
  const esEdicion = !!id;
  const icoSel = icono || '⚠️';
  const colSel = colorSeguro_(color, '#EF4444');

  const modal = document.createElement('div');
  modal.className = 'modal-overlay show';
  modal.id = 'modal-accion-app';
  modal.innerHTML = '<div class="modal-card" style="max-width:440px;width:94vw;">' +
    '<h3 style="margin-bottom:18px;">' + (esEdicion ? '✏️ Editar Acción' : '➕ Nueva Acción de Peligro') + '</h3>' +
    '<div class="form-group"><label>Nombre</label>' +
      '<input type="text" id="accion-nombre" class="admin-input" value="' + escapeHtml_(nombre || '') + '" placeholder="Ej: Árbol Caído"></div>' +
    '<div class="form-group"><label>Ícono</label>' +
      '<div style="display:grid;grid-template-columns:repeat(10,1fr);gap:6px;" id="accion-ico-grid">' +
        APP_ICONOS.map(i => '<button style="font-size:20px;padding:6px;border-radius:8px;border:2px solid ' + (i===icoSel?'#2563EB':'#E2E8F0') + ';background:' + (i===icoSel?'#EFF4FF':'#fff') + ';cursor:pointer;" data-ico="' + i + '">' + i + '</button>').join('') +
      '</div></div>' +
    '<div class="form-group"><label>Color</label>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;" id="accion-col-grid">' +
        APP_COLORES.map(col => '<button style="width:32px;height:32px;border-radius:50%;background:'+col+';border:3px solid '+(col===colSel?'#1E293B':'transparent')+';cursor:pointer;" data-col="' + col + '"></button>').join('') +
      '</div></div>' +
    '<input type="hidden" id="accion-ico-val" value="' + escapeHtml_(icoSel) + '">' +
    '<input type="hidden" id="accion-col-val" value="' + colSel + '">' +
    '<p class="form-error" id="accion-error" style="min-height:16px;color:var(--red);font-size:12px;"></p>' +
    '<div style="display:flex;gap:10px;margin-top:12px;">' +
      '<button class="popup-btn" data-acc-cancelar>Cancelar</button>' +
      '<button class="popup-btn primary" data-acc-guardar>Guardar</button>' +
    '</div></div>';

  document.body.appendChild(modal);
  modal.querySelectorAll('#accion-ico-grid button').forEach(b => b.addEventListener('click', () => selAccionIco(b, b.dataset.ico)));
  modal.querySelectorAll('#accion-col-grid button').forEach(b => b.addEventListener('click', () => selAccionCol(b, b.dataset.col)));
  modal.querySelector('[data-acc-cancelar]').addEventListener('click', () => modal.remove());
  modal.querySelector('[data-acc-guardar]').addEventListener('click', () => guardarAccionApp_(id || ''));
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}

function selAccionIco(btn, ico) {
  document.querySelectorAll('#accion-ico-grid button').forEach(b => {
    b.style.borderColor = '#E2E8F0'; b.style.background = '#fff';
  });
  btn.style.borderColor = '#2563EB'; btn.style.background = '#EFF4FF';
  document.getElementById('accion-ico-val').value = ico;
}

function selAccionCol(btn, col) {
  document.querySelectorAll('#accion-col-grid button').forEach(b => b.style.borderColor = 'transparent');
  btn.style.borderColor = '#1E293B';
  document.getElementById('accion-col-val').value = col;
}

async function guardarAccionApp_(id) {
  const nombre = document.getElementById('accion-nombre').value.trim();
  const icono  = document.getElementById('accion-ico-val').value;
  const color  = document.getElementById('accion-col-val').value;
  const errEl  = document.getElementById('accion-error');
  if (!nombre) { errEl.textContent = 'El nombre es obligatorio.'; return; }

  const payload = { nombre, icono, color };
  let error;
  if (id) {
    ({ error } = await supabaseClient.from('app_tipos_accion').update(payload).eq('id', id));
  } else {
    payload.activo = true; payload.por_defecto = false;
    ({ error } = await supabaseClient.from('app_tipos_accion').insert(payload));
  }
  if (error) { errEl.textContent = 'Error: ' + error.message; return; }
  document.querySelector('.modal-overlay')?.remove();
  mostrarToast_(id ? '✅ Acción actualizada' : '✅ Acción "' + nombre + '" creada');
  cargarSeccionAdmin_('appAcciones');
}

async function toggleAccionApp_(id, nuevoEstado) {
  await supabaseClient.from('app_tipos_accion').update({ activo: nuevoEstado }).eq('id', id);
  mostrarToast_(nuevoEstado ? '✅ Acción activada' : 'Acción desactivada');
  cargarSeccionAdmin_('appAcciones');
}
async function adminSeccionPatrulleros_(c) {
  const { data, error } = await supabaseClient.from('tb_patrulleros').select('*').order('id_patrullero');
  if (error) { c.innerHTML = adminHead_('Patrulleros', '') + '<div class="layer-empty-msg">' + error.message + '</div>'; return; }
  state.patrulleros = data || [];
  const render = () => {
    const q = normalizarBusqueda_((document.getElementById('adm-p-search') || {}).value || '');
    const L = state.patrulleros;
    const lista = L.filter(p => !q || normalizarBusqueda_([p.nombre_colaborador, p.correo_colaborador, p.cargo, p.area_relacionamiento, p.gerencia].join(' ')).includes(q));
    const enAreas = L.filter(p => p.id_area_trabajo >= 1 && p.id_area_trabajo <= 16).length;   // ids de área homologados 1..16 (SQL 156)
    const conCam = L.filter(p => /^si/i.test(p.tiene_camioneta || '')).length;
    const vigentes = L.filter(p => /^s/i.test(p.vigente || '')).length;
    c.innerHTML = adminHead_('Patrulleros', 'Consolidado de personal de patrullaje y corporativo',
      '<input id="adm-p-search" class="admin-search" placeholder="Buscar por nombre, correo, cargo, área o gerencia…" value="' + escapeHtml_(q) + '"><span class="admin-count">' + lista.length + ' de ' + L.length + '</span>' + densToggle_() +
      '<button class="btn-primary" id="adm-p-nuevo" style="padding:9px 14px;">+ Nuevo</button>' +
      '<button class="popup-btn" id="adm-p-import" style="padding:9px 12px;">⬆ Importar</button><button class="popup-btn" id="adm-p-export" style="padding:9px 12px;">⬇ Exportar</button>') +
      '<div class="adm-kpis">' +
      admKpi_('🚓', '#EFF4FF', 'Total', L.length) +
      admKpi_('🌲', '#DCFCE7', 'En áreas de patrullaje', enAreas) +
      admKpi_('🏢', '#F1F5F9', 'Corporativo / otros', L.length - enAreas) +
      admKpi_('🚐', '#FEF3C7', 'Con camioneta', conCam) +
      admKpi_('✅', '#DBEAFE', 'Vigentes', vigentes) +
      '</div>' +
      '<div class="admin-table-wrap"><table class="admin-table dens-' + state.admDensidad + '"><thead><tr><th>Patrullero</th><th>Cargo</th><th>Área</th><th>Camioneta</th><th>Vigente</th><th></th></tr></thead><tbody id="adm-p-tbody"></tbody></table></div>';
    // Agrupado por gerencia
    const porGer = {}; lista.forEach(p => { const g = p.gerencia || 'Sin gerencia'; (porGer[g] = porGer[g] || []).push(p); });
    let html = '';
    Object.keys(porGer).sort().forEach(g => {
      html += grupoRow_(g, porGer[g].length, 6);
      porGer[g].sort((a,b)=>(a.nombre_colaborador||'').localeCompare(b.nombre_colaborador||'')).forEach(p => {
        const cam = /^si/i.test(p.tiene_camioneta || '');
        html += '<tr><td><div class="cell-persona">' + avatar_(p.nombre_colaborador || p.id_patrullero, true) + '<div><div class="cp-nombre">' + escapeHtml_(p.nombre_colaborador || '') + ' <span style="font-weight:600;color:var(--text-tertiary);font-size:10px;">' + escapeHtml_(p.id_patrullero) + '</span></div><div class="cp-sub">' + escapeHtml_(p.correo_colaborador || '') + '</div></div></div></td>' +
          '<td style="font-size:11.5px;">' + escapeHtml_(p.cargo || '—') + '</td><td style="font-size:11.5px;">' + escapeHtml_(p.area_relacionamiento || '—') + (p.sector ? '<div class="cp-sub">' + escapeHtml_(p.sector) + '</div>' : '') + '</td>' +
          '<td>' + (cam ? '<span class="bdg bdg-si">🚐 Sí</span>' : '<span class="bdg bdg-no">No</span>') + (p.patente_movil ? '<div class="cp-sub">' + escapeHtml_(p.patente_movil) + '</div>' : '') + '</td>' +
          '<td>' + (/^s/i.test(p.vigente || '') ? '<span class="bdg bdg-ok">Sí</span>' : '<span class="bdg bdg-neutral">' + escapeHtml_(p.vigente || '—') + '</span>') + '</td>' +
          '<td class="acciones-cell"><span class="act-btns">' + actBtn_('editar', 'data-e="' + escapeHtml_(p.id_patrullero) + '"') + actBtn_('eliminar', 'data-d="' + escapeHtml_(p.id_patrullero) + '"') + '</span></td></tr>';
      });
    });
    document.getElementById('adm-p-tbody').innerHTML = html || '<tr><td colspan="6" style="padding:14px;color:var(--text-tertiary);">Sin resultados.</td></tr>';
    const inp = document.getElementById('adm-p-search'); inp.addEventListener('input', render); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
    document.getElementById('adm-p-nuevo').addEventListener('click', () => abrirFormPatrullero_(null));
    document.getElementById('adm-p-export').addEventListener('click', exportarPatrulleros_);
    document.getElementById('adm-p-import').addEventListener('click', () => document.getElementById('input-import-patrulleros').click());
    bindDensidad_(c, render);
    c.querySelectorAll('[data-e]').forEach(b => b.onclick = () => abrirFormPatrullero_(b.dataset.e));
    c.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { await eliminarPatrullero_(b.dataset.d); });
  };
  render();
}

// ---------- COMUNAS ----------
/* ---------- COMUNAS POR ÁREA (13-10-2026, SQL 93 + 94) ----------
 * Dos relaciones comuna ↔ área:
 *   · ADMINISTRATIVA (v_area_comunas_admin, SQL 94): qué comunas revisa cada área / Jefe de Área.
 *     Automática por los RECURSOS ubicados en la comuna, o la que fije el Administrador
 *     (reasignar / agregar / quitar; «↺ Automático» vuelve a la regla). Una comuna puede
 *     quedar en una sola área (reasignar) o en varias (agregar).
 *   · TERRITORIAL (fundos): los FUNDOS siempre conservan su propia área (fundos_cmpc.area),
 *     aunque la comuna donde están la administre otra área. No se edita aquí.
 * La administrativa la usan el filtro 🧭 Área del mapa, «Recurso asociado» de las rutas y
 * «Ver como…» Jefe de Área. La territorial: capa Fundos, red vial e incendios del área. */
state.ac = { area: '', datos: null };
async function leerTodasFilas_(tabla, cols) {
  const filas = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await supabaseClient.from(tabla).select(cols).range(d, d + 999);
    if (error) throw error;
    filas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return filas;
}
async function adminSeccionAreaComunas_(c, recargar) {
  const claveA = a => plNorm_(a || '').replace(/[^A-Z0-9]/g, '');
  if (!state.ac.datos || recargar) {
    try {
      const [fundos, recursos] = await Promise.all([
        leerTodasFilas_('fundos_cmpc', 'area, id_comuna'),
        leerTodasFilas_('recursos_disponibles_area_geojson', 'id, area, id_comuna'),
      ]);
      let admin = [], manual = [], sinSql94 = false;
      try {
        [admin, manual] = await Promise.all([
          leerTodasFilas_('v_area_comunas_admin', 'area_norm, area, id_comuna, origen'),
          leerTodasFilas_('area_comunas_manual', 'area_norm, area, id_comuna'),
        ]);
      } catch (e) { sinSql94 = true; }
      state.ac.datos = { fundos, recursos, admin, manual, sinSql94 };
    } catch (e) {
      c.innerHTML = adminHead_('🧩 Comunas por área', 'Asociación de comunas a cada área de relacionamiento') +
        '<div class="layer-empty-msg">No se pudieron leer los datos: ' + escapeHtml_(e.message || String(e)) + '</div>';
      return;
    }
  }
  const D = state.ac.datos;
  const comunaPorId = {}; (state.comunas || []).forEach(x => { comunaPorId[Number(x.id_comuna)] = x; });
  const nombreC = id => (comunaPorId[id] && comunaPorId[id].comuna) || ('Comuna ' + id);
  const areas = (state.areasCatalogo || []).slice().sort((a, b) => a.localeCompare(b, 'es'));
  if (!state.ac.area || !areas.includes(state.ac.area)) state.ac.area = areas[0] || '';
  const kSel = claveA(state.ac.area);
  const nombreArea = k => { const a = areas.find(x => claveA(x) === k); return aTitulo_(a || k); };

  // Conteos por (área, comuna): fundos y recursos de ESTA área en cada comuna
  const cuenta = (filas, campoArea) => { const m = {}; filas.forEach(x => {
    if (x.id_comuna == null || claveA(x[campoArea]) !== kSel) return; const k = Number(x.id_comuna); m[k] = (m[k] || 0) + 1; }); return m; };
  const fundosAqui = cuenta(D.fundos, 'area'), recursosAqui = cuenta(D.recursos, 'area');
  const sinUbicar = D.recursos.filter(x => x.id_comuna == null && claveA(x.area) === kSel).length;
  // Asignación administrativa
  const adminPorComuna = {};   // id_comuna → [{ area_norm, origen }]
  D.admin.forEach(a => { (adminPorComuna[Number(a.id_comuna)] = adminPorComuna[Number(a.id_comuna)] || []).push(a); });
  const manualComunas = new Set(D.manual.map(m => Number(m.id_comuna)));
  const administradas = Object.entries(adminPorComuna).filter(([, l]) => l.some(a => a.area_norm === kSel)).map(([id]) => Number(id))
    .sort((a, b) => nombreC(a).localeCompare(nombreC(b), 'es'));
  const adm = new Set(administradas);
  // Comunas donde el área tiene fundos o recursos pero que NO administra
  const vinculadas = [...new Set([...Object.keys(fundosAqui), ...Object.keys(recursosAqui)].map(Number))].filter(id => !adm.has(id))
    .sort((a, b) => nombreC(a).localeCompare(nombreC(b), 'es'));
  const otrasDe = id => (adminPorComuna[id] || []).filter(a => a.area_norm !== kSel).map(a => nombreArea(a.area_norm));
  const optAreas = (excluir) => '<option value="">↪ Reasignar a…</option>' + areas.filter(a => claveA(a) !== excluir)
    .map(a => '<option value="' + escapeHtml_(a) + '">' + escapeHtml_(aTitulo_(a)) + '</option>').join('');
  const chip = (txt, col, bg) => '<span style="display:inline-block;padding:1px 7px;border-radius:99px;font-size:10.5px;font-weight:700;margin-right:4px;color:' + col + ';background:' + bg + ';">' + txt + '</span>';
  const n = v => v ? v : '<span style="color:var(--text-tertiary);">—</span>';

  const filasAdm = administradas.map(id => {
    const manual = manualComunas.has(id);
    return '<tr><td><b>' + escapeHtml_(nombreC(id)) + '</b> <small style="color:var(--text-tertiary);">' + id + '</small></td>' +
      '<td>' + (manual ? chip('✋ Asignada', '#7C3AED', '#EDE9FE') : chip('⚙️ Automática (recursos)', '#1D4ED8', '#DBEAFE')) + '</td>' +
      '<td style="text-align:right;">' + n(recursosAqui[id]) + '</td><td style="text-align:right;">' + n(fundosAqui[id]) + '</td>' +
      '<td style="font-size:11.5px;color:var(--text-secondary);">' + escapeHtml_(otrasDe(id).join(', ') || '—') + '</td>' +
      '<td style="text-align:right;white-space:nowrap;">' + (D.sinSql94 ? '' :
        '<select class="admin-search" data-ac-reasignar="' + id + '" style="max-width:150px;padding:4px 6px;font-size:11.5px;">' + optAreas(kSel) + '</select> ' +
        '<button class="popup-btn" data-ac-quitar="' + id + '" title="Esta área deja de administrar la comuna">✕ Quitar</button>' +
        (manual ? ' <button class="popup-btn" data-ac-auto="' + id + '" title="Volver a la asignación automática (por recursos)">↺ Automática</button>' : '')) + '</td></tr>';
  }).join('');
  const filasVinc = vinculadas.map(id => '<tr><td><b>' + escapeHtml_(nombreC(id)) + '</b> <small style="color:var(--text-tertiary);">' + id + '</small></td>' +
    '<td style="text-align:right;">' + n(recursosAqui[id]) + '</td><td style="text-align:right;">' + n(fundosAqui[id]) + '</td>' +
    '<td style="font-size:11.5px;">' + escapeHtml_(otrasDe(id).join(', ') || (manualComunas.has(id) ? 'Sin área (quitada)' : 'Ninguna')) + '</td>' +
    '<td style="text-align:right;white-space:nowrap;">' + (D.sinSql94 ? '' :
      '<button class="popup-btn" data-ac-agregar="' + id + '" title="Agregar: la comuna queda también en esta área">➕ Agregar</button> ' +
      '<button class="popup-btn" data-ac-solo="' + id + '" title="Reasignar: la comuna queda SOLO en esta área">↪ Solo esta área</button>') + '</td></tr>').join('');
  const opcionesTodas = (state.comunas || []).filter(x => !adm.has(Number(x.id_comuna)))
    .sort((a, b) => String(a.comuna).localeCompare(String(b.comuna), 'es'))
    .map(x => '<option value="' + Number(x.id_comuna) + '">' + escapeHtml_(x.comuna) + (x.region ? ' · ' + escapeHtml_(x.region) : '') + '</option>').join('');
  const fundosFuera = vinculadas.reduce((s, id) => s + (fundosAqui[id] || 0), 0);
  const tabla = (cab, cuerpo, vacio) => '<div class="admin-table-wrap"><table class="admin-table"><thead><tr>' + cab + '</tr></thead><tbody>' +
    (cuerpo || '<tr><td colspan="6" style="padding:14px;color:var(--text-tertiary);">' + vacio + '</td></tr>') + '</tbody></table></div>';

  c.innerHTML = adminHead_('🧩 Comunas por área',
      'Comunas que <b>administra</b> cada área (las ve su Jefe de Área y el filtro 🧭 Área del mapa). Los <b>fundos</b> conservan siempre su propia área.',
      '<select id="ac-area" class="admin-search" style="min-width:220px;">' + areas.map(a => '<option value="' + escapeHtml_(a) + '"' + (a === state.ac.area ? ' selected' : '') + '>' + escapeHtml_(aTitulo_(a)) + '</option>').join('') + '</select>' +
      (D.sinSql94 ? '' : '<button class="btn-primary" id="ac-multi" style="flex:none;padding:9px 14px;" title="Marcar y desmarcar varias comunas del área de una vez">📝 Agregar / quitar comunas</button>')) +
    (D.sinSql94 ? '<div class="pl-aviso warn" style="margin-bottom:12px;">⚠️ Falta ejecutar el SQL 94 (<b>sql/pendientes/94_comunas_area_administrativa.sql</b>): por ahora no se puede reasignar.</div>' : '') +
    '<div class="dash-kpis" style="margin-bottom:14px;">' +
      kpi_('Comunas que administra', administradas.length, administradas.filter(id => manualComunas.has(id)).length + ' asignada(s) a mano') +
      kpi_('Fundos en comunas de otras áreas', fundosFuera, 'siguen siendo de esta área') +
      kpi_('Recursos sin ubicar', sinUbicar, sinUbicar ? 'ubicarlos en el Planificador gráfico' : 'todos ubicados') +
    '</div>' +
    '<div class="dash-card"><div class="dash-card-title">🗂️ Comunas que administra ' + escapeHtml_(aTitulo_(state.ac.area)) + '</div>' +
      tabla('<th>Comuna</th><th>Asignación</th><th style="text-align:right;">Recursos del área</th><th style="text-align:right;">Fundos del área</th><th>También la administra</th><th></th>',
        filasAdm, 'Esta área no administra comunas. Agrégalas abajo.') +
      (D.sinSql94 ? '' : '<div style="display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap;">' +
        '<select id="ac-comuna" class="admin-search" style="min-width:260px;"><option value="">— Elegir otra comuna —</option>' + opcionesTodas + '</select>' +
        '<button class="btn-primary" id="ac-agregar" style="flex:none;padding:8px 14px;" title="La comuna queda también en esta área">➕ Agregar a esta área</button>' +
        '<button class="btn-secondary" id="ac-solo" style="flex:none;padding:8px 14px;" title="La comuna queda SOLO en esta área (se quita de las demás)">↪ Reasignar solo a esta área</button></div>') +
    '</div>' +
    '<div class="dash-card" style="margin-top:14px;"><div class="dash-card-title">🌲 Comunas con fundos o recursos de ' + escapeHtml_(aTitulo_(state.ac.area)) + ' que administra otra área</div>' +
      '<p style="font-size:11.5px;color:var(--text-tertiary);margin:0 0 8px;">Los fundos y recursos listados siguen siendo de esta área (capa Fundos, Gestión de Recursos, red vial e incendios del área). Solo cambia quién administra la comuna.</p>' +
      tabla('<th>Comuna</th><th style="text-align:right;">Recursos del área</th><th style="text-align:right;">Fundos del área</th><th>La administra</th><th></th>',
        filasVinc, 'No hay fundos ni recursos de esta área en comunas de otras áreas.') +
    '</div>';

  document.getElementById('ac-area').addEventListener('change', e => { state.ac.area = e.target.value; adminSeccionAreaComunas_(c); });
  const bMulti = document.getElementById('ac-multi');
  if (bMulti) bMulti.addEventListener('click', () => editarComunasAreaMultiple_(c, state.ac.area, administradas, otrasDe));
  const rpc = async (fn, args, msg) => {
    const { error } = await supabaseClient.rpc(fn, args);
    if (error) { mostrarToast_('No se pudo guardar: ' + error.message); return; }
    mostrarToast_(msg);
    adminSeccionAreaComunas_(c, true);
  };
  const agregar = id => rpc('asignar_comuna_area', { p_area: state.ac.area, p_id_comuna: id, p_asignar: true }, '✅ ' + nombreC(id) + ' agregada a ' + aTitulo_(state.ac.area) + '.');
  const solo = id => { if (confirm('¿Reasignar ' + nombreC(id) + ' SOLO al área ' + aTitulo_(state.ac.area) + '? Se quita de las demás áreas (sus fundos no cambian).'))
    rpc('reasignar_comuna_area', { p_id_comuna: id, p_area: state.ac.area }, '↪ ' + nombreC(id) + ' reasignada a ' + aTitulo_(state.ac.area) + '.'); };
  const bAg = document.getElementById('ac-agregar'), bSo = document.getElementById('ac-solo'), sCo = document.getElementById('ac-comuna');
  if (bAg) bAg.addEventListener('click', () => { if (!sCo.value) { mostrarToast_('Elige una comuna.'); return; } agregar(Number(sCo.value)); });
  if (bSo) bSo.addEventListener('click', () => { if (!sCo.value) { mostrarToast_('Elige una comuna.'); return; } solo(Number(sCo.value)); });
  c.querySelectorAll('[data-ac-agregar]').forEach(b => b.addEventListener('click', () => agregar(Number(b.dataset.acAgregar))));
  c.querySelectorAll('[data-ac-solo]').forEach(b => b.addEventListener('click', () => solo(Number(b.dataset.acSolo))));
  c.querySelectorAll('[data-ac-quitar]').forEach(b => b.addEventListener('click', () => {
    const id = Number(b.dataset.acQuitar);
    if (confirm('¿Quitar ' + nombreC(id) + ' del área ' + aTitulo_(state.ac.area) + '? Sus fundos y recursos siguen siendo del área.'))
      rpc('asignar_comuna_area', { p_area: state.ac.area, p_id_comuna: id, p_asignar: false }, nombreC(id) + ' ya no la administra ' + aTitulo_(state.ac.area) + '.');
  }));
  c.querySelectorAll('[data-ac-auto]').forEach(b => b.addEventListener('click', () => {
    const id = Number(b.dataset.acAuto);
    if (confirm('¿Volver ' + nombreC(id) + ' a la asignación automática (por sus recursos)?'))
      rpc('restablecer_comuna_area', { p_id_comuna: id }, '↺ ' + nombreC(id) + ' vuelve a la asignación automática.');
  }));
  c.querySelectorAll('[data-ac-reasignar]').forEach(s => s.addEventListener('change', () => {
    const id = Number(s.dataset.acReasignar), destino = s.value;
    if (!destino) return;
    if (!confirm('¿Reasignar ' + nombreC(id) + ' al área ' + aTitulo_(destino) + '? Deja de administrarla ' + aTitulo_(state.ac.area) + ' (sus fundos no cambian).')) { s.value = ''; return; }
    rpc('reasignar_comuna_area', { p_id_comuna: id, p_area: destino }, '↪ ' + nombreC(id) + ' reasignada a ' + aTitulo_(destino) + '.');
  }));
}

/** 📝 Formulario: marcar / desmarcar varias comunas de un área de una vez (por región, con buscador).
 *  Guarda solo las diferencias con asignar_comuna_area. Las cuentas de los Jefes y Subgerentes de esa
 *  área reciben solas las comunas nuevas (SQL 113). */
function editarComunasAreaMultiple_(c, area, administradas, otrasDe) {
  const actuales = new Set(administradas.map(Number));
  const porReg = {};
  (state.comunas || []).forEach(x => { (porReg[x.region || 'Sin región'] = porReg[x.region || 'Sin región'] || []).push(x); });
  const o = document.createElement('div');
  o.className = 'br-modal-overlay';
  o.innerHTML = '<div class="br-modal" style="width:min(760px,96vw);display:flex;flex-direction:column;">' +
    '<div class="br-ficha-cab" style="--c:#7C3AED"><div><div class="id">Comunas por área</div><h3>🧩 ' + escapeHtml_(aTitulo_(area)) + '</h3>' +
      '<div class="sub">Marca las comunas que administra esta área y desmarca las que deja. Las cuentas de sus Jefes de Área y Subgerentes las reciben automáticamente.</div></div>' +
      '<button class="br-x" data-ac-cerrar>✕</button></div>' +
    '<div style="padding:12px 20px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-bottom:1px solid var(--border);">' +
      '<input id="acm-q" class="admin-search" style="min-width:0;flex:1;" placeholder="Buscar comuna…">' +
      '<label style="font-size:12px;display:flex;gap:5px;align-items:center;"><input type="checkbox" id="acm-solo"> Solo marcadas</label>' +
      '<span id="acm-cuenta" style="font-size:12px;font-weight:700;color:var(--text-secondary);"></span></div>' +
    '<div id="acm-lista" style="padding:8px 20px;overflow:auto;max-height:55vh;">' +
      Object.keys(porReg).sort((a, b) => a.localeCompare(b, 'es')).map(reg => '<div class="acm-reg"><div style="font-size:11px;font-weight:800;color:var(--text-tertiary);text-transform:uppercase;margin:10px 0 4px;">' + escapeHtml_(reg) + '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:3px 10px;">' +
        porReg[reg].sort((a, b) => String(a.comuna).localeCompare(String(b.comuna), 'es')).map(x => {
          const id = Number(x.id_comuna), otras = otrasDe(id);
          return '<label class="acm-item" data-n="' + escapeHtml_(normalizarBusqueda_(x.comuna)) + '" style="display:flex;gap:6px;align-items:center;font-size:12.5px;padding:3px 4px;border-radius:6px;">' +
            '<input type="checkbox" value="' + id + '"' + (actuales.has(id) ? ' checked' : '') + '> ' + escapeHtml_(x.comuna) +
            (otras.length ? ' <small style="color:var(--text-tertiary);" title="También la administra">· ' + escapeHtml_(otras.join(', ')) + '</small>' : '') + '</label>';
        }).join('') + '</div></div>').join('') + '</div>' +
    '<div style="padding:12px 20px;border-top:1px solid var(--border);display:flex;gap:8px;justify-content:flex-end;align-items:center;">' +
      '<span id="acm-cambios" style="font-size:12px;color:var(--text-secondary);margin-right:auto;"></span>' +
      '<button class="btn-secondary" data-ac-cerrar style="flex:none;padding:9px 16px;">Cancelar</button>' +
      '<button class="btn-primary" id="acm-guardar" style="flex:none;padding:9px 16px;">💾 Guardar cambios</button></div></div>';
  document.body.appendChild(o);
  const cajas = () => [...o.querySelectorAll('#acm-lista input[type="checkbox"]')];
  const diff = () => { const marc = new Set(cajas().filter(i => i.checked).map(i => Number(i.value)));
    return { agregar: [...marc].filter(id => !actuales.has(id)), quitar: [...actuales].filter(id => !marc.has(id)), total: marc.size }; };
  const refrescar = () => {
    const q = normalizarBusqueda_(o.querySelector('#acm-q').value), solo = o.querySelector('#acm-solo').checked;
    o.querySelectorAll('.acm-item').forEach(l => { const ok = (!q || l.dataset.n.includes(q)) && (!solo || l.querySelector('input').checked);
      l.style.display = ok ? 'flex' : 'none'; l.style.background = l.querySelector('input').checked ? 'color-mix(in srgb,#7C3AED 9%,transparent)' : ''; });
    o.querySelectorAll('.acm-reg').forEach(g => { g.style.display = [...g.querySelectorAll('.acm-item')].some(l => l.style.display !== 'none') ? '' : 'none'; });
    const d = diff();
    o.querySelector('#acm-cuenta').textContent = d.total + ' comuna(s) marcadas';
    o.querySelector('#acm-cambios').textContent = d.agregar.length || d.quitar.length ? '➕ ' + d.agregar.length + ' por agregar · ✕ ' + d.quitar.length + ' por quitar' : 'Sin cambios';
  };
  o.addEventListener('input', refrescar); o.addEventListener('change', refrescar);
  o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-ac-cerrar]')) o.remove(); });
  o.querySelector('#acm-guardar').addEventListener('click', async () => {
    const d = diff();
    if (!d.agregar.length && !d.quitar.length) { o.remove(); return; }
    if (d.quitar.length && !confirm('Se quitarán ' + d.quitar.length + ' comuna(s) del área ' + aTitulo_(area) + ' (sus fundos y recursos no cambian). ¿Continuar?')) return;
    const b = o.querySelector('#acm-guardar'); b.disabled = true;
    let errores = 0;
    for (const id of d.agregar) { b.textContent = 'Guardando…'; const { error } = await supabaseClient.rpc('asignar_comuna_area', { p_area: area, p_id_comuna: id, p_asignar: true }); if (error) errores++; }
    for (const id of d.quitar) { const { error } = await supabaseClient.rpc('asignar_comuna_area', { p_area: area, p_id_comuna: id, p_asignar: false }); if (error) errores++; }
    o.remove();
    state.comunasPorAreaUsr = null;   // el formulario de usuario vuelve a leer las comunas por área
    mostrarToast_(errores ? '⚠️ ' + errores + ' cambio(s) no se guardaron.' : '✅ ' + aTitulo_(area) + ': ' + d.agregar.length + ' agregada(s), ' + d.quitar.length + ' quitada(s).');
    adminSeccionAreaComunas_(c, true);
  });
  refrescar();
  o.querySelector('#acm-q').focus();
}

async function adminSeccionComunas_(c) {
  const [{ data: logos }, { data: periodos }, { data: planes }] = await Promise.all([
    supabaseClient.from('comuna_logo_municipal').select('comuna_id, logo_url'),
    supabaseClient.from('config_periodos').select('comuna_id').eq('estado_periodo', 'activo'),
    supabaseClient.from('planes_contingencia').select('comuna_id, escenario').eq('activo', true),
  ]);
  const logoPor = {}; (logos || []).forEach(l => { logoPor[l.comuna_id] = l.logo_url; });
  const periodoPor = new Set((periodos || []).map(p => p.comuna_id));
  const alertaPor = {}; (planes || []).forEach(p => { (alertaPor[p.comuna_id] = alertaPor[p.comuna_id] || []).push(p.escenario); });
  const render = () => {
    const q = normalizarBusqueda_((document.getElementById('adm-c-search') || {}).value || '');
    const lista = state.comunas.filter(cm => !q || normalizarBusqueda_(cm.comuna + ' ' + cm.region + ' ' + cm.provincia).includes(q));
    c.innerHTML = adminHead_('Comunas', state.comunas.length + ' comunas en el sistema · estado operativo y logo municipal',
      '<input id="adm-c-search" class="admin-search" placeholder="Buscar comuna, provincia o región…" value="' + escapeHtml_(q) + '"><span class="admin-count">' + lista.length + ' de ' + state.comunas.length + '</span>' + densToggle_()) +
      '<div class="adm-kpis">' +
      admKpi_('🗺️', '#EFF4FF', 'Comunas', state.comunas.length) +
      admKpi_('🏛️', '#FEF3C7', 'Con logo propio', Object.keys(logoPor).length) +
      admKpi_('🔥', '#DCFCE7', 'Con periodo activo', periodoPor.size) +
      admKpi_('⚠️', '#FEE2E2', 'Con alerta activa', Object.keys(alertaPor).length) +
      admKpi_('⭐', '#EDE9FE', 'Favoritas (mías)', (state.comunasFavoritas || new Set()).size) +
      '</div>' +
      '<div class="admin-table-wrap"><table class="admin-table dens-' + state.admDensidad + '"><thead><tr><th>Comuna</th><th>Provincia</th><th>ID</th><th>Estado operativo</th><th>Logo</th><th></th></tr></thead><tbody id="adm-c-tbody"></tbody></table></div>';
    // Agrupado por región
    const porReg = {}; lista.forEach(cm => { (porReg[cm.region || 'Sin región'] = porReg[cm.region || 'Sin región'] || []).push(cm); });
    let html = '';
    Object.keys(porReg).sort().forEach(reg => {
      html += grupoRow_(reg, porReg[reg].length, 6);
      porReg[reg].sort((a,b)=>a.comuna.localeCompare(b.comuna)).forEach(cm => {
        const fav = (state.comunasFavoritas || new Set()).has(cm.id);
        const al = alertaPor[cm.id] || [];
        html += '<tr><td><div class="cp-nombre">' + (fav ? '⭐ ' : '') + escapeHtml_(cm.comuna) + '</div></td><td style="font-size:11.5px;">' + escapeHtml_(cm.provincia || '—') + '</td><td style="font-family:monospace;font-size:11px;color:var(--text-tertiary);">' + (cm.id_comuna || '—') + '</td>' +
          '<td>' + (periodoPor.has(cm.id) ? '<span class="bdg bdg-ok">Periodo activo</span> ' : '') + al.map(e => '<span class="bdg" style="background:' + (e === 'Amarilla' ? '#FEF3C7;color:#92400E' : '#FEE2E2;color:#991B1B') + '">' + (e === 'Amarilla' ? '🟡' : '🔴') + ' ' + e + '</span> ').join('') + (!periodoPor.has(cm.id) && !al.length ? '<span class="bdg bdg-neutral">Sin actividad</span>' : '') + '</td>' +
          '<td>' + (logoPor[cm.id] ? '<img class="logo-cell sq" src="' + escapeHtml_(logoPor[cm.id]) + '">' : '<span class="cp-sub">genérico</span>') + '</td>' +
          '<td class="acciones-cell"><span class="act-btns">' + actBtn_('mapa', 'data-m="' + cm.id + '"') + '</span></td></tr>';
      });
    });
    document.getElementById('adm-c-tbody').innerHTML = html || '<tr><td colspan="6" style="padding:14px;color:var(--text-tertiary);">Sin resultados.</td></tr>';
    const inp = document.getElementById('adm-c-search'); inp.addEventListener('input', render); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
    bindDensidad_(c, render);
    c.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { setActiveComuna(b.dataset.m, true); const sel = document.getElementById('comuna-select'); if (sel && sel.style.display !== 'none') sel.value = b.dataset.m; mostrarVista_('mapa'); });
  };
  render();
}

// ---------- ACTIVIDAD / EN LÍNEA ----------
async function adminSeccionActividad_(c) {
  const { data, error } = await supabaseClient.from('v_usuarios_actividad').select('*');
  if (error) { c.innerHTML = adminHead_('Actividad / En línea', '') + '<div class="layer-empty-msg">' + error.message + '</div>'; return; }
  const usuarios = data || [];
  const enLinea = usuarios.filter(u => u.en_linea);
  const hoy = usuarios.filter(u => u.ultimo_login && new Date(u.ultimo_login).toDateString() === new Date().toDateString());
  const fmt = (f) => { if (!f) return 'Nunca'; const d = new Date(f); const min = Math.round((Date.now() - d) / 60000); if (min < 1) return 'Ahora'; if (min < 60) return 'hace ' + min + ' min'; if (min < 1440) return 'hace ' + Math.round(min/60) + ' h'; return d.toLocaleDateString('es-CL') + ' ' + d.toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'}); };

  // Historial de accesos reciente
  const { data: accesos } = await supabaseClient.from('usuario_accesos').select('perfil_id, fecha, tipo').order('fecha',{ascending:false}).limit(50);
  const nombrePorId = {}; usuarios.forEach(u => { nombrePorId[u.id] = u.nombre_completo; });

  const render = () => {
    c.innerHTML = adminHead_('Actividad / En línea', 'Uso del sistema en tiempo real e historial de accesos',
      '<button class="popup-btn" id="adm-act-refresh" style="padding:9px 12px;">🔄 Actualizar</button>') +
      '<div class="adm-kpis">' +
      admKpi_('🟢', '#DCFCE7', 'En línea ahora', enLinea.length, {}) +
      admKpi_('📅', '#DBEAFE', 'Entraron hoy', new Set(hoy.map(u=>u.id)).size) +
      admKpi_('👥', '#EFF4FF', 'Usuarios totales', usuarios.length) +
      admKpi_('🔑', '#FEF3C7', 'Accesos totales', usuarios.reduce((a,u)=>a+(u.total_accesos||0),0)) +
      '</div>' +
      '<div class="dash-grid"><div class="dash-card"><div class="dash-card-title">Estado de usuarios</div>' +
      '<div class="admin-table-wrap" style="max-height:340px;"><table class="admin-table"><thead><tr><th>Usuario</th><th>Estado</th><th>Última actividad</th><th>Accesos</th></tr></thead><tbody>' +
      usuarios.sort((a,b)=> (b.en_linea-a.en_linea) || (new Date(b.ultima_vez||0)-new Date(a.ultima_vez||0))).map(u =>
        '<tr><td><div class="cell-persona">' + avatar_(u.nombre_completo, true) + '<div><div class="cp-nombre">' + escapeHtml_(u.nombre_completo) + '</div><div class="cp-sub">' + escapeHtml_(u.perfil) + '</div></div></div></td>' +
        '<td>' + (u.en_linea ? '<span class="bdg bdg-ok">🟢 En línea</span>' : '<span class="bdg bdg-neutral">' + fmt(u.ultima_vez) + '</span>') + '</td>' +
        '<td style="font-size:11px;">' + fmt(u.ultima_vez) + (u.ultima_vista ? ' · ' + escapeHtml_(u.ultima_vista) : '') + '</td>' +
        '<td><b>' + (u.total_accesos||0) + '</b><div class="cp-sub">últ: ' + (u.ultimo_login ? new Date(u.ultimo_login).toLocaleDateString('es-CL') : '—') + '</div></td></tr>').join('') +
      '</tbody></table></div></div>' +
      '<div class="dash-card"><div class="dash-card-title">Historial de accesos reciente</div>' +
      '<div class="admin-table-wrap" style="max-height:340px;"><table class="admin-table"><thead><tr><th>Fecha</th><th>Usuario</th><th>Tipo</th></tr></thead><tbody>' +
      ((accesos||[]).map(a => '<tr><td style="white-space:nowrap;font-size:11px;">' + new Date(a.fecha).toLocaleString('es-CL') + '</td><td>' + escapeHtml_(nombrePorId[a.perfil_id] || '—') + '</td><td><span class="bdg bdg-grd">' + escapeHtml_(a.tipo) + '</span></td></tr>').join('') || '<tr><td colspan="3" style="padding:14px;color:var(--text-tertiary);">Sin accesos registrados aún.</td></tr>') +
      '</tbody></table></div></div></div>';
    const btn = document.getElementById('adm-act-refresh'); if (btn) btn.addEventListener('click', () => adminSeccionActividad_(c));
  };
  render();
}

// ---------- ⏱️ SESIONES DE USUARIOS (17-10-2026, SQL 116; solo Administrador) ----------
// Número de sesiones por usuario, fechas y tiempo conectado (inicio → último latido / salida).
state.ses = { dias: 30, perfil: '', area: '', q: '', abierto: '', filas: null, chart: null };
/** Perfil de la sesión para filtrar: Subgerente y GRT son Jefes de Área en la BD (02-11-2026: + GRT). */
function perfilClaveSes_(s) { return s.subgerencia ? 'Subgerente de Relacionamiento' : s.es_grt ? PERFIL_GRT : s.perfil; }
function fmtMinutosSes_(m) {
  m = Math.round(Number(m || 0));
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60), r = m % 60;
  return h + ' h' + (r ? ' ' + r + ' min' : '');
}
/** Perfil para mostrar en Sesiones: Subgerente con su subgerencia y GRD con su comuna (19-10-2026). */
function perfilSesion_(s) {
  if (s.subgerencia) return 'Subgerente · ' + aTitulo_(s.subgerencia);
  if (s.es_grt) return 'GRT';
  if (s.perfil === 'GRD') {
    const slugs = ((state.ses && state.ses.comunaGrd) || {})[s.perfil_id] || [];
    const nombres = slugs.map(id => { const c = (state.comunas || []).find(x => x.id === id); return c ? c.comuna : String(id).replace(/-/g, ' ').replace(/(^|\s)\S/g, m => m.toUpperCase()); });
    return nombres.length ? 'GRD (' + nombres.join(', ') + ')' : 'GRD';
  }
  return s.perfil;
}
async function adminSeccionSesiones_(c, recargar) {
  const S = state.ses;
  if (!S.filas || recargar) {
    c.innerHTML = adminHead_('⏱️ Sesiones de usuarios', 'Cargando…');
    const desde = new Date(Date.now() - S.dias * 864e5).toISOString();
    const filas = [];
    for (let d = 0; ; d += 1000) {
      const { data, error } = await supabaseClient.from('v_sesiones_usuarios').select('*').gte('inicio', desde).order('inicio', { ascending: false }).range(d, d + 999);
      if (error) {
        c.innerHTML = adminHead_('⏱️ Sesiones de usuarios', 'Número de sesiones, fechas y tiempo de conexión') +
          '<div class="layer-empty-msg">No se pudieron leer las sesiones: ' + escapeHtml_(error.message) + '<br>¿Ya se ejecutó <b>116_sesiones_usuarios.sql</b> en Supabase?</div>';
        return;
      }
      filas.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    S.filas = filas;
    // 19-10-2026: comuna de cada GRD («GRD (Victoria)»): perfiles.comuna_id + perfil_comunas
    S.comunaGrd = {};
    const idsGrd = [...new Set(filas.filter(s => s.perfil === 'GRD').map(s => s.perfil_id))];
    if (idsGrd.length) {
      try {
        const [pf, pc] = await Promise.all([
          supabaseClient.from('perfiles').select('id, comuna_id').in('id', idsGrd),
          supabaseClient.from('perfil_comunas').select('perfil_id, comuna_id').in('perfil_id', idsGrd),
        ]);
        const add = (id, slug) => { if (!slug) return; const l = S.comunaGrd[id] = S.comunaGrd[id] || []; if (!l.includes(slug)) l.push(slug); };
        (pf.data || []).forEach(p => add(p.id, p.comuna_id));
        (pc.data || []).forEach(p => add(p.perfil_id, p.comuna_id));
      } catch (e) { /* sin comuna: se muestra solo «GRD» */ }
    }
    // 02-11-2026: ÁREA de relacionamiento de cada usuario (Jefe / Subgerente / GRT: perfil_areas; GRD: el área de su comuna)
    // y CAMBIOS guardados en cada sesión (auditoria, SQL 146)
    S.areasDe = {}; S.acciones = {};
    const ids = [...new Set(filas.map(s => s.perfil_id))];
    const nombreArea = {};
    const addArea = (id, a) => { if (!a) return; const k = SG_KEY(a); if (!nombreArea[k] || /[^\x00-\x7F]/.test(a)) nombreArea[k] = a; const l = S.areasDe[id] = S.areasDe[id] || []; if (!l.includes(k)) l.push(k); };
    try {
      const slugsGrd = [...new Set(Object.values(S.comunaGrd).flat())];
      const idsCom = slugsGrd.map(sl => ((state.comunas || []).find(c => c.id === sl) || {}).id_comuna).filter(v => v != null);
      const [pa, ac, acc] = await Promise.all([
        ids.length ? supabaseClient.from('perfil_areas').select('perfil_id, area').in('perfil_id', ids) : { data: [] },
        idsCom.length ? supabaseClient.from('v_area_comunas_admin').select('area, id_comuna').in('id_comuna', idsCom) : { data: [] },
        supabaseClient.rpc('acciones_sesiones', { p_desde: desde }),
      ]);
      (pa.data || []).forEach(x => addArea(x.perfil_id, x.area));
      const areasCom = {}; (ac.data || []).forEach(x => { (areasCom[Number(x.id_comuna)] = areasCom[Number(x.id_comuna)] || []).push(x.area); });
      Object.keys(S.comunaGrd).forEach(id => S.comunaGrd[id].forEach(sl => {
        const c = (state.comunas || []).find(x => x.id === sl); (c ? areasCom[Number(c.id_comuna)] || [] : []).forEach(a => addArea(id, a));
      }));
      if (!acc.error) (acc.data || []).forEach(x => { S.acciones[x.sesion_id] = x; });
    } catch (e) { /* sin áreas o sin el SQL 146: se omiten */ }
    S.nombreArea = nombreArea;
  }
  const q = normalizarBusqueda_(S.q || '');
  S.areasDe = S.areasDe || {}; S.acciones = S.acciones || {};
  const ses = S.filas.filter(s => (!S.perfil || perfilClaveSes_(s) === S.perfil) && (!S.area || (S.areasDe[s.perfil_id] || []).includes(S.area)) &&
    (!q || normalizarBusqueda_(s.nombre_completo || '').includes(q)));
  const accDe = s => S.acciones[s.id] || null;
  const nAcc = s => { const a = accDe(s); return a ? (a.altas || 0) + (a.ediciones || 0) + (a.eliminaciones || 0) : 0; };
  // Por usuario
  const porU = {};
  ses.forEach(s => {
    const u = porU[s.perfil_id] = porU[s.perfil_id] || { id: s.perfil_id, nombre: s.nombre_completo, perfil: perfilSesion_(s), estado: s.estado, n: 0, min: 0, inter: 0, acc: 0,
      areas: (S.areasDe[s.perfil_id] || []).map(k => aTitulo_(S.nombreArea[k] || k)), dias: new Set(), ultima: null, primera: null, enCurso: false, lista: [] };
    u.n++; u.min += Number(s.minutos || 0); u.inter += Number(s.interacciones || 0); u.acc += nAcc(s); u.dias.add(String(s.inicio).slice(0, 10)); u.lista.push(s);
    if (!u.ultima || s.inicio > u.ultima) u.ultima = s.inicio;
    if (!u.primera || s.inicio < u.primera) u.primera = s.inicio;
    if (s.en_curso) u.enCurso = true;
  });
  const usuarios = Object.values(porU).sort((a, b) => b.min - a.min);
  const totMin = ses.reduce((t, s) => t + Number(s.minutos || 0), 0);
  const fh = iso => iso ? new Date(iso).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const perfiles = ['Administrador', 'Subgerente de Relacionamiento', 'Jefe de Área Relacionamiento', PERFIL_GRT, 'GRD', 'Visor'];
  const areasOpc = Object.keys(S.nombreArea || {}).sort((a, b) => S.nombreArea[a].localeCompare(S.nombreArea[b], 'es'));
  const txtAcc = s => {
    const a = accDe(s); if (!a || !nAcc(s)) return '<span style="color:var(--text-tertiary);">—</span>';
    return '<b>' + nAcc(s) + '</b> <span style="font-size:10.5px;color:var(--text-tertiary);">(' + [a.altas && '＋' + a.altas, a.ediciones && '✏️' + a.ediciones, a.eliminaciones && '🗑️' + a.eliminaciones].filter(Boolean).join(' ') +
      ')</span><div style="font-size:10px;color:var(--text-tertiary);">' + escapeHtml_((a.tablas || []).join(', ')) + '</div>';
  };
  const detalle = u => '<tr class="ses-det"><td colspan="10" style="background:var(--bg-light);padding:8px 14px;">' +
    '<table class="admin-table" style="background:var(--white);"><thead><tr><th>Inicio</th><th>Fin</th><th title="Tiempo con actividad real (clics, teclas, toques). Las pausas no suman.">Tiempo activo</th>' +
      '<th>Interacciones</th><th>Cambios guardados</th><th>Vistas</th><th>Equipo</th></tr></thead><tbody>' +
    u.lista.map(s => '<tr><td>' + fh(s.inicio) + '</td><td>' + (s.en_curso ? '<span class="bdg bdg-ok">🟢 En curso</span>' : fh(s.fin)) + '</td>' +
      '<td><b>' + fmtMinutosSes_(s.minutos) + '</b>' + (s.medicion_activa === false ? ' <span title="Sesión anterior a la medición de actividad: tiempo bruto (incluye pausas)" style="font-size:10px;color:#B45309;">⚠️ bruto</span>'
        : (Number(s.minutos_brutos || 0) - Number(s.minutos || 0) >= 1 ? '<div style="font-size:10px;color:var(--text-tertiary);">abierta ' + fmtMinutosSes_(s.minutos_brutos) + '</div>' : '')) + '</td>' +
      '<td>' + (s.medicion_activa === false ? '—' : Number(s.interacciones || 0).toLocaleString('es-CL')) + '</td><td>' + txtAcc(s) + '</td>' +
      '<td style="font-size:11px;">' + escapeHtml_((s.vistas || []).join(', ') || '—') + '</td>' +
      '<td style="font-size:11px;color:var(--text-tertiary);" title="' + escapeHtml_(s.agente || '') + '">' + escapeHtml_(dispositivoSes_(s.agente)) + (s.pantalla ? ' · ' + escapeHtml_(s.pantalla) : '') + '</td></tr>').join('') +
    '</tbody></table></td></tr>';
  c.innerHTML = adminHead_('⏱️ Sesiones de usuarios', 'Sesiones, tiempo ACTIVO (solo con clics, teclas o toques: una pantalla abierta sin uso no suma) y lo que hizo cada usuario',
      '<select id="ses-dias" class="admin-search" style="min-width:0;">' + [[1, 'Hoy (24 h)'], [7, 'Últimos 7 días'], [30, 'Últimos 30 días'], [90, 'Últimos 90 días'], [365, 'Último año']]
        .map(([v, t]) => '<option value="' + v + '"' + (S.dias === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
      '<select id="ses-perfil" class="admin-search" style="min-width:0;"><option value="">Todos los perfiles</option>' + perfiles.map(p => '<option value="' + escapeHtml_(p) + '"' + (S.perfil === p ? ' selected' : '') + '>' + (p === PERFIL_GRT ? 'GRT (Gestor de Relacionamiento Territorial)' : p) + '</option>').join('') + '</select>' +
      '<select id="ses-area" class="admin-search" style="min-width:0;"><option value="">Todas las áreas</option>' + areasOpc.map(k => '<option value="' + escapeHtml_(k) + '"' + (S.area === k ? ' selected' : '') + '>🧭 ' + escapeHtml_(aTitulo_(S.nombreArea[k])) + '</option>').join('') + '</select>' +
      '<input id="ses-q" class="admin-search" style="min-width:180px;" placeholder="Buscar usuario…" value="' + escapeHtml_(S.q || '') + '">' +
      '<button class="popup-btn" id="ses-recargar" style="padding:9px 12px;">🔄</button><button class="popup-btn" id="ses-excel" style="padding:9px 12px;">⬇️ Excel</button>') +
    '<div class="adm-kpis">' +
      admKpi_('🔐', '#EFF4FF', 'Sesiones', ses.length) +
      admKpi_('👥', '#DBEAFE', 'Usuarios que entraron', usuarios.length) +
      admKpi_('⏱️', '#DCFCE7', 'Tiempo activo total', fmtMinutosSes_(totMin)) +
      admKpi_('📊', '#FEF3C7', 'Promedio activo por sesión', ses.length ? fmtMinutosSes_(totMin / ses.length) : '—') +
      admKpi_('✏️', '#EDE9FE', 'Cambios guardados', ses.reduce((t, s) => t + nAcc(s), 0).toLocaleString('es-CL')) +
      admKpi_('🟢', '#DCFCE7', 'En curso (activos últimos 5 min)', ses.filter(s => s.en_curso).length) +
    '</div>' +
    '<div class="dash-card" style="margin-bottom:14px;"><div class="dash-card-title">Sesiones y horas activas por día</div><div style="height:220px;position:relative;"><canvas id="ses-chart"></canvas></div></div>' +
    '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Usuario</th><th>Perfil</th><th>Área</th><th style="text-align:right;">Sesiones</th><th style="text-align:right;">Días con uso</th>' +
      '<th style="text-align:right;" title="Solo tiempo con actividad real">Tiempo activo</th><th style="text-align:right;">Promedio</th><th style="text-align:right;" title="Altas, ediciones y eliminaciones guardadas en la base">Cambios</th><th>Última sesión</th><th>Primera del periodo</th></tr></thead><tbody>' +
      (usuarios.map(u => '<tr data-ses-u="' + u.id + '" style="cursor:pointer;"><td><div class="cell-persona">' + avatar_(u.nombre, u.enCurso) + '<div><div class="cp-nombre">' + escapeHtml_(u.nombre || '—') + '</div>' +
          '<div class="cp-sub">' + (u.enCurso ? '🟢 activo ahora' : '') + (u.estado === 'inactivo' ? ' · cuenta inactiva' : '') + '</div></div></div></td>' +
        '<td style="font-size:11.5px;">' + escapeHtml_(u.perfil || '') + '</td><td style="font-size:11px;">' + escapeHtml_(u.areas.join(' / ') || '—') + '</td>' +
        '<td style="text-align:right;"><b>' + u.n + '</b></td><td style="text-align:right;">' + u.dias.size + '</td>' +
        '<td style="text-align:right;"><b>' + fmtMinutosSes_(u.min) + '</b></td><td style="text-align:right;">' + fmtMinutosSes_(u.min / u.n) + '</td>' +
        '<td style="text-align:right;">' + (u.acc ? '<b>' + u.acc.toLocaleString('es-CL') + '</b>' : '—') + '</td>' +
        '<td style="font-size:11.5px;">' + fh(u.ultima) + '</td><td style="font-size:11.5px;">' + fh(u.primera) + '</td></tr>' +
        (S.abierto === u.id ? detalle(u) : '')).join('') ||
        '<tr><td colspan="10" style="padding:14px;color:var(--text-tertiary);">Sin sesiones en el periodo con estos filtros.</td></tr>') +
    '</tbody></table></div>';
  document.getElementById('ses-dias').addEventListener('change', e => { S.dias = Number(e.target.value); adminSeccionSesiones_(c, true); });
  document.getElementById('ses-perfil').addEventListener('change', e => { S.perfil = e.target.value; adminSeccionSesiones_(c); });
  document.getElementById('ses-area').addEventListener('change', e => { S.area = e.target.value; adminSeccionSesiones_(c); });
  let t = null;
  document.getElementById('ses-q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value; adminSeccionSesiones_(c); const i = document.getElementById('ses-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); });
  document.getElementById('ses-recargar').addEventListener('click', () => adminSeccionSesiones_(c, true));
  document.getElementById('ses-excel').addEventListener('click', () => descargarSesiones_(ses));
  c.querySelectorAll('[data-ses-u]').forEach(tr => tr.addEventListener('click', () => { S.abierto = S.abierto === tr.dataset.sesU ? '' : tr.dataset.sesU; adminSeccionSesiones_(c); }));
  // Gráfico por día
  if (S.chart) { try { S.chart.destroy(); } catch (e) {} S.chart = null; }
  if (window.Chart) {
    const dias = []; const n = Math.min(S.dias, 90);
    for (let i = n - 1; i >= 0; i--) dias.push(fechaISO_(new Date(Date.now() - i * 864e5)));
    const porDia = {}; ses.forEach(s => { const k = fechaISO_(new Date(s.inicio)); const x = porDia[k] = porDia[k] || { n: 0, min: 0 }; x.n++; x.min += Number(s.minutos || 0); });
    S.chart = new Chart(document.getElementById('ses-chart'), {
      data: { labels: dias.map(d => { const p = parseISOLocal_(d); return p.getDate() + '/' + (p.getMonth() + 1); }),
        datasets: [{ type: 'bar', label: 'Sesiones', data: dias.map(d => (porDia[d] || {}).n || 0), backgroundColor: '#3B82F6', borderRadius: 3, yAxisID: 'y' },
                   { type: 'line', label: 'Horas activas', data: dias.map(d => Math.round(((porDia[d] || {}).min || 0) / 6) / 10), borderColor: '#16A34A', backgroundColor: '#16A34A', tension: 0.3, yAxisID: 'y2', pointRadius: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Sesiones' } },
                  y2: { position: 'right', beginAtZero: true, grid: { display: false }, title: { display: true, text: 'Horas' } } } },
    });
  }
}
function dispositivoSes_(ua) {
  ua = String(ua || '');
  const so = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : '';
  const nav = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return [nav, so].filter(Boolean).join(' · ') || '—';
}
async function descargarSesiones_(ses) {
  try {
    const XLSX = await tbCargarSheetJs_();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ses.map(s => ({
      'Usuario': s.nombre_completo, 'Perfil': perfilSesion_(s),
      'Área': ((state.ses.areasDe || {})[s.perfil_id] || []).map(k => aTitulo_((state.ses.nombreArea || {})[k] || k)).join(' / '),
      'Inicio': new Date(s.inicio).toLocaleString('es-CL'),
      'Fin': s.en_curso ? 'En curso' : (s.fin ? new Date(s.fin).toLocaleString('es-CL') : ''),
      'Minutos activos': Number(s.minutos || 0), 'Minutos abierta': Number(s.minutos_brutos != null ? s.minutos_brutos : s.minutos || 0),
      'Medición': s.medicion_activa === false ? 'Bruta (anterior al SQL 146)' : 'Actividad real',
      'Interacciones': Number(s.interacciones || 0),
      'Altas': ((state.ses.acciones || {})[s.id] || {}).altas || 0, 'Ediciones': ((state.ses.acciones || {})[s.id] || {}).ediciones || 0,
      'Eliminaciones': ((state.ses.acciones || {})[s.id] || {}).eliminaciones || 0, 'Tablas': (((state.ses.acciones || {})[s.id] || {}).tablas || []).join(', '),
      'Vistas': (s.vistas || []).join(', '), 'Equipo': dispositivoSes_(s.agente), 'Pantalla': s.pantalla || '' }))), 'Sesiones');
    XLSX.writeFile(wb, 'sesiones_usuarios_' + fechaISO_(new Date()) + '.xlsx');
  } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
}

// ---------- AUDITORÍA ----------
async function adminSeccionAuditoria_(c) {
  const render = async () => {
    const tabla = document.getElementById('adm-a-tabla').value;
    const op = document.getElementById('adm-a-op').value;
    const q = normalizarBusqueda_(document.getElementById('adm-a-search').value);
    let query = supabaseClient.from('auditoria').select('id, fecha, usuario_nombre, tabla, operacion, registro_id, descripcion, datos_antes, datos_despues').order('fecha', { ascending: false }).limit(300);
    if (tabla) query = query.eq('tabla', tabla);
    if (op) query = query.eq('operacion', op);
    const { data, error } = await query;
    const tb = document.getElementById('adm-a-tbody');
    if (error) { tb.innerHTML = '<tr><td colspan="5" style="padding:14px;color:#B91C1C;">' + escapeHtml_(error.message) + '</td></tr>'; return; }
    const lista = (data || []).filter(a => !q || normalizarBusqueda_((a.usuario_nombre || '') + ' ' + (a.descripcion || '')).includes(q));
    document.getElementById('adm-a-count').textContent = lista.length + ' registro(s)';
    tb.innerHTML = lista.map(a => {
      const cambios = diffAuditoria_(a.datos_antes, a.datos_despues);
      return '<tr class="audit-row" data-id="' + a.id + '" style="cursor:pointer;"><td style="white-space:nowrap;">' + new Date(a.fecha).toLocaleString('es-CL') + '</td><td>' + escapeHtml_(a.usuario_nombre || 'Sistema') + '</td><td><span class="audit-op ' + a.operacion + '">' + a.operacion + '</span></td><td><b>' + escapeHtml_(a.tabla) + '</b></td><td>' + escapeHtml_(a.descripcion || '') + '</td></tr>' +
        '<tr class="audit-detalle-row" style="display:none;"><td colspan="5" style="background:#FAFBFC;"><div class="audit-diff">' + escapeHtml_(cambios) + '</div></td></tr>';
    }).join('') || '<tr><td colspan="5" style="padding:14px;color:var(--text-tertiary);">Sin registros.</td></tr>';
    tb.querySelectorAll('.audit-row').forEach(r => r.addEventListener('click', () => { const d = r.nextElementSibling; d.style.display = d.style.display === 'none' ? '' : 'none'; }));
  };
  c.innerHTML = adminHead_('Auditoría', 'Quién cambió qué y cuándo. Clic en una fila para ver el detalle del cambio.',
    '<select id="adm-a-tabla" class="admin-search" style="min-width:170px;"><option value="">Todas las tablas</option>' +
    ['perfiles','instituciones','recursos_maestro','tb_patrulleros','config_periodos','copamiento_recursos','planes_contingencia','planificacion_recursos','tb_carga_patrullaje_por_dia'].map(t => '<option>' + t + '</option>').join('') + '</select>' +
    '<select id="adm-a-op" class="admin-search" style="min-width:130px;"><option value="">Toda operación</option><option>INSERT</option><option>UPDATE</option><option>DELETE</option></select>' +
    '<input id="adm-a-search" class="admin-search" placeholder="Buscar usuario o detalle…"><span class="admin-count" id="adm-a-count"></span>') +
    '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Fecha</th><th>Usuario</th><th>Op.</th><th>Tabla</th><th>Detalle</th></tr></thead><tbody id="adm-a-tbody"></tbody></table></div>';
  ['adm-a-tabla','adm-a-op'].forEach(id => document.getElementById(id).addEventListener('change', render));
  document.getElementById('adm-a-search').addEventListener('input', render);
  render();
}

// Resume qué campos cambiaron entre antes y después (para el detalle de auditoría)
function diffAuditoria_(antes, despues) {
  const OMITIR = new Set(['geom','updated_at','actualizado_en','fecha_registro']);
  if (!antes && despues) return 'CREADO:\n' + Object.keys(despues).filter(k => !OMITIR.has(k) && despues[k] != null).map(k => '  ' + k + ' = ' + JSON.stringify(despues[k])).join('\n');
  if (antes && !despues) return 'ELIMINADO:\n' + Object.keys(antes).filter(k => !OMITIR.has(k) && antes[k] != null).map(k => '  ' + k + ' = ' + JSON.stringify(antes[k])).join('\n');
  if (!antes || !despues) return '';
  const cambios = Object.keys(despues).filter(k => !OMITIR.has(k) && JSON.stringify(antes[k]) !== JSON.stringify(despues[k]));
  if (!cambios.length) return 'Sin cambios en campos visibles (posible actualización de geometría).';
  return 'MODIFICADO:\n' + cambios.map(k => '  ' + k + ': ' + JSON.stringify(antes[k]) + '  →  ' + JSON.stringify(despues[k])).join('\n');
}

