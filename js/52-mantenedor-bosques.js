/* ==================== 🛠️ MANTENEDOR DE BOSQUES RECREATIVOS (17-12-2026, SQL 241) ====================
 * Pestaña «🛠️ Mantenedor» de 🌳 Gestión Bosque Recreativo (js/08), SOLO Administrador: cambiar el nombre y los datos base de un bosque y agregar bosques.
 *   · El ID (BR-##) NUNCA cambia: aquí se muestra con 🔒 y la base rechaza cualquier cambio. En un bosque nuevo lo asigna la base (siguiente correlativo).
 *   · Guarda siempre con la RPC br_bosque_guardar (crear sin id_br, editar con id_br). Comuna, área y sector salen de los catálogos.
 *   · Al marcar el punto, br_bosque_lugar dice en qué comuna, área, sector y fundo cae: en un bosque nuevo completa lo que no se haya elegido a mano; al
 *     editar solo lo propone (📍 Usar estos datos).
 *   · No hay «eliminar»: de un bosque cuelgan visitas, revisiones, inversión y monitores. Para sacarlo de uso: estado Cerrado.
 * Administración y acceso se siguen editando en la ficha del bosque (Administrador y Jefe del área). */
state.bqm = { areas: null, sectores: [], q: '' };
const BQM_ESTADOS = [['NUEVO', 'Nuevo'], ['EJECUTADO', 'Ejecutado'], ['CERRADO', 'Cerrado']];
/** Vigente / No vigente y Con monitor / Sin monitor (SQL 244). Sin el 244 la vista no trae las columnas: se tratan como vigente y con monitor. */
const bqmVigente_ = b => b.vigente !== false, bqmConMonitor_ = b => b.con_monitor !== false;
const bqmCon244_ = () => (state.br.datos || []).some(b => 'vigente' in b);
const bqmOps_ = (lista, actual, vacio) => (vacio == null ? '' : '<option value="">' + escapeHtml_(vacio) + '</option>') +   // xss-ok: lista pasa por escapeHtml_ en la línea siguiente
  lista.map(([v, t]) => '<option value="' + escapeHtml_(v) + '"' + (String(v) === String(actual == null ? '' : actual) ? ' selected' : '') + '>' + escapeHtml_(t) + '</option>').join('');   // xss-ok: v y t van con escapeHtml_
const bqmError_ = e => { const m = (e && e.message) || String(e); return /schema cache|could not find the function|br_bosque_\w+.*does not exist/i.test(m) ? 'Falta ejecutar en Supabase el SQL 241 (mantenedor de bosques).' : m; };
/** Qué le falta a un bosque en sus datos base. */
function bqmFalta_(b) {
  return [[b.id_area == null, 'área'], [b.id_sector == null, 'sector'], [b.id_comuna == null, 'comuna'], [b.lat == null, 'ubicación'], [!b.anio_implementacion, 'año'], [!b.fundo, 'fundo']]
    .filter(x => x[0]).map(x => x[1]);
}

function renderBrMantenedor_(lista, cuerpo) {
  const filas = lista.slice().sort((a, b) => a.id_br.localeCompare(b.id_br, 'es', { numeric: true })).map(b => {
    const falta = bqmFalta_(b), est = { NUEVO: '#2563EB', CERRADO: '#DC2626' }[b.estado] || '#15803D';
    return '<tr><td style="white-space:nowrap;"><span class="bqm-id">🔒 ' + escapeHtml_(b.id_br) + '</span></td>' +
      '<td><b>' + escapeHtml_(b.nombre) + '</b>' + (falta.length ? '<br><small style="color:#D97706;">Falta: ' + escapeHtml_(falta.join(', ')) + '</small>' : '') + '</td>' +
      '<td><span class="br-badge suave" style="--c:' + colorSeguro_(est) + '">' + escapeHtml_(aTitulo_(b.estado || '')) + '</span></td>' +
      '<td><span class="br-badge suave" style="--c:' + (bqmVigente_(b) ? '#15803D' : '#6B7280') + '">' + (bqmVigente_(b) ? 'Vigente' : 'No vigente') + '</span></td>' +   // xss-ok: colores y textos fijos
      '<td><span class="br-badge suave" style="--c:' + (bqmConMonitor_(b) ? '#0E7490' : '#6B7280') + '">' + (bqmConMonitor_(b) ? '👷 Con monitor' : 'Sin monitor') + '</span></td>' +   // xss-ok: colores y textos fijos
      '<td>' + escapeHtml_(aTitulo_(b.area || '—')) + '<br><small>' + escapeHtml_(b.sector ? 'Sector ' + aTitulo_(b.sector) : 'Sin sector') + '</small></td>' +
      '<td>' + escapeHtml_(b.comuna || '—') + '</td><td>' + escapeHtml_(b.fundo || '—') + '</td><td>' + escapeHtml_(b.anio_implementacion || '—') + '</td>' +
      '<td style="white-space:nowrap;"><button class="br-mini" data-bqm-editar="' + escapeHtml_(b.id_br) + '">✏️ Editar</button> <button class="br-mini" data-br-ficha="' + escapeHtml_(b.id_br) + '" title="Administración, acceso, visitas e inversión">📄 Ficha</button></td></tr>';
  }).join('');
  const total = state.br.datos.length;
  cuerpo.innerHTML = '<div class="br-card"><div class="br-sec">🛠️ Datos base de los bosques <small>' + Number(lista.length) + (lista.length < total ? ' de ' + Number(total) + ' (con los filtros de arriba)' : ' bosques') + '</small>' +
      '<button class="turnos-btn br-guardar" id="bqm-nuevo" style="margin-left:auto;">➕ Agregar bosque</button></div>' +
    (bqmCon244_() || !total ? '' : '<div class="gr-aviso">⚠️ Falta ejecutar en Supabase el <b>SQL 244</b> para guardar «Vigente / No vigente» y «Con monitor / Sin monitor».</div>') +
    '<p class="br-nota">Cambia el nombre, el área, la comuna, el fundo, el año, el estado, la vigencia, si lleva monitor o la ubicación. Solo los bosques <b>vigentes y con monitor</b> se pueden asignar a un monitor. El <b>ID no se puede cambiar</b>: de él dependen las visitas, revisiones, inversión y monitores del bosque.</p>' +
    (filas ? '<div class="br-tabla-wrap bqm-tabla"><table class="admin-table br-tabla"><thead><tr><th>ID</th><th>Bosque</th><th>Estado</th><th>Vigencia</th><th>Monitor</th><th>Área · sector</th><th>Comuna</th><th>Fundo</th><th>Año</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>'   // xss-ok: filas armado arriba con escapeHtml_
      : '<div class="tb-vacio">Ningún bosque con esos filtros.</div>') + '</div>';
  cuerpo.querySelector('#bqm-nuevo').addEventListener('click', () => bqmAbrir_(null));
  cuerpo.querySelectorAll('[data-bqm-editar]').forEach(el => el.addEventListener('click', () => bqmAbrir_(el.dataset.bqmEditar)));
}

/** Catálogos del formulario: áreas vigentes y sus sectores (las comunas ya están en state.comunas). */
async function bqmCatalogos_() {
  const S = state.bqm;
  if (S.areas) return;
  const [a, s] = await Promise.all([
    supabaseClient.from('area_homologacion').select('id_area, nombre, area, vigente').order('nombre'),
    supabaseClient.from('sector_homologacion').select('id_area, id_sector, sector').order('id_sector'),
  ]);
  if (a.error || s.error) throw (a.error || s.error);
  S.areas = a.data || []; S.sectores = s.data || [];
}

/** Formulario. id = null → bosque nuevo. volverAFicha: al guardar se abre otra vez la ficha desde la que se llegó. */
async function bqmAbrir_(id, volverAFicha) {
  if (!brEsAdmin_()) return;
  const b = id ? brById_(id) : null, S = state.bqm;
  if (id && !b) return;
  try { await bqmCatalogos_(); } catch (e) { mostrarToast_('No se pudieron leer las áreas y sectores: ' + bqmError_(e)); return; }
  const V = b || {}, tit = b ? '✏️ ' + b.nombre : '➕ Agregar bosque recreativo';
  const areas = S.areas.filter(x => x.vigente !== false || x.id_area === V.id_area).map(x => [x.id_area, x.nombre || aTitulo_(x.area)]);
  const comunas = (state.comunas || []).filter(c => c.id_comuna != null).map(c => [c.id_comuna, c.comuna]).sort((x, y) => String(x[1]).localeCompare(String(y[1]), 'es'));
  if (V.id_comuna != null && !comunas.some(c => Number(c[0]) === Number(V.id_comuna))) comunas.unshift([V.id_comuna, V.comuna]);
  const campo = (t, control) => '<label class="br-campo"><span>' + escapeHtml_(t) + '</span>' + control + '</label>';   // xss-ok: control armado abajo con escapeHtml_
  const texto = (idc, v, ph) => '<input id="' + escapeHtml_(idc) + '" autocomplete="off" value="' + escapeHtml_(v == null ? '' : v) + '" placeholder="' + escapeHtml_(ph) + '">';   // xss-ok: todo con escapeHtml_
  const htmlDatos = '<div class="bqm-cod"><span>ID</span><b id="bqm-id">' + (b ? '🔒 ' + escapeHtml_(b.id_br) : 'Se asigna al guardar') + '</b><small>' + (b ? 'No se puede cambiar' : 'Correlativo automático') + '</small></div>' +
    campo('Nombre del bosque *', texto('bqm-nombre', V.nombre, 'Ej.: Salto Caillín')) +
    '<div class="br-2col">' + campo('Estado *', '<select id="bqm-estado">' + bqmOps_(BQM_ESTADOS, b ? b.estado : 'NUEVO') + '</select>') +   // xss-ok: bqmOps_ escapa todo
      campo('Año de implementación', '<input id="bqm-anio" type="number" min="1980" max="' + (new Date().getFullYear() + 2) + '" value="' + escapeHtml_(b ? b.anio_implementacion || '' : new Date().getFullYear()) + '">') + '</div>' +
    '<div class="br-2col">' + campo('Vigencia *', '<select id="bqm-vig">' + bqmOps_([['1', 'Vigente'], ['0', 'No vigente']], !b || bqmVigente_(b) ? '1' : '0') + '</select>') +   // xss-ok: bqmOps_ escapa todo
      campo('¿Va con monitor? *', '<select id="bqm-mon">' + bqmOps_([['1', '👷 Con monitor'], ['0', 'Sin monitor']], !b || bqmConMonitor_(b) ? '1' : '0') + '</select>') + '</div>' +   // xss-ok: bqmOps_ escapa todo
    '<p class="br-nota" id="bqm-mon-nota" style="margin-top:-4px;"></p>' +
    campo('Área de Relacionamiento *', '<select id="bqm-area">' + bqmOps_(areas, V.id_area, '— Elegir —') + '</select>') +   // xss-ok: bqmOps_ escapa todo
    campo('Sector *', '<select id="bqm-sector"></select>') +
    '<div class="br-2col">' + campo('Comuna *', '<select id="bqm-comuna">' + bqmOps_(comunas, V.id_comuna, '— Elegir —') + '</select>') + campo('Fundo', texto('bqm-fundo', V.fundo, 'Código, ej.: 307')) + '</div>' +   // xss-ok: bqmOps_ escapa todo
    (b ? '<p class="br-nota">La administración y el acceso se editan en la 📄 Ficha del bosque.</p>' :
      '<div class="br-2col">' + campo('Quién administra', '<select id="bqm-adm">' + bqmOps_(Object.entries(BR_ADMIN).map(([k, a]) => [k, a.txt]), '', '— Sin dato —') + '</select>') +
        campo('Condición de acceso', '<select id="bqm-acc">' + bqmOps_(Object.entries(BR_ACCESO).map(([k, a]) => [k, a.txt]), '', '— Sin dato —') + '</select>') + '</div>');
  const o = brModal_('<div class="br-ficha-cab" style="--c:#15803D"><div><div class="id">Datos base del bosque</div><h3>' + escapeHtml_(tit) + '</h3></div><button class="br-x" data-br-cerrar title="Cerrar sin guardar">✕</button></div>' +
    '<div class="br-ficha-grid"><div>' + htmlDatos + '</div>' +   // xss-ok: htmlDatos armado arriba con escapeHtml_
      '<div><div class="br-sec">📍 Ubicación * <small>toca el mapa o arrastra el marcador</small></div><div id="bqm-mapa"></div>' +
        '<div class="br-2col" style="margin-top:8px;">' + campo('Latitud', texto('bqm-lat', V.lat == null ? '' : Number(V.lat).toFixed(6), '-37.951160')) + campo('Longitud', texto('bqm-lng', V.lng == null ? '' : Number(V.lng).toFixed(6), '-72.427458')) + '</div>' +
        '<div id="bqm-lugar" class="bqm-lugar" hidden></div></div></div>' +
    '<div class="bqm-pie"><div class="gr-aviso" id="bqm-err" hidden></div><button class="turnos-btn" data-br-cerrar>Cancelar</button><button class="turnos-btn br-guardar" id="bqm-guardar">' + (b ? '💾 Guardar cambios' : '➕ Agregar bosque') + '</button></div>', 940);
  o.addEventListener('click', e => { if (e.target === o) e.stopImmediatePropagation(); }, true);   // un clic fuera no bota lo escrito
  const $ = x => o.querySelector('#' + x);
  const tocado = new Set();   // lo que la persona eligió a mano no se pisa al marcar el punto
  ['area', 'sector', 'comuna', 'fundo'].forEach(k => $('bqm-' + k).addEventListener('input', () => { tocado.add(k); if (k === 'area') pintarSector(''); }));
  const pintarSector = v => {
    const a = $('bqm-area').value, l = S.sectores.filter(x => String(x.id_area) === a).map(x => [x.id_sector, x.id_sector + ' · ' + x.sector]);
    if (b && String(b.id_area) === a && b.id_sector != null && !l.some(x => x[0] === b.id_sector)) l.unshift([b.id_sector, b.id_sector + ' · ' + (b.sector || '')]);
    $('bqm-sector').innerHTML = bqmOps_(l, v, a ? '— Elegir —' : 'Primero elige el área');   // xss-ok: bqmOps_ escapa todo
  };
  pintarSector(V.id_sector);
  const notaMon = () => {   // vigente + con monitor (y no cerrado) = se ofrece al crear o editar un monitor y en el QR de registro
    const ok = $('bqm-vig').value === '1' && $('bqm-mon').value === '1' && $('bqm-estado').value !== 'CERRADO';
    $('bqm-mon-nota').textContent = ok ? '✅ Se podrá asignar a un monitor (también aparece en el QR de registro).' : '⛔ No se ofrece a los monitores. Quienes ya lo tienen asignado lo conservan hasta que se lo quites.';
  };
  ['bqm-vig', 'bqm-mon', 'bqm-estado'].forEach(x => $(x).addEventListener('change', notaMon)); notaMon();
  if (!b) supabaseClient.rpc('br_bosque_siguiente_id').then(({ data, error }) => { if (o.isConnected) $('bqm-id').textContent = data ? '🔒 ' + data : 'Se asigna al guardar'; if (error && o.isConnected) falla(bqmError_(error)); });
  const falla = t => { const e = $('bqm-err'); e.hidden = !t; e.textContent = t ? '⚠️ ' + t : ''; };

  // Mapa
  const num = x => { const v = parseFloat(String($(x).value).trim().replace(',', '.')); return Number.isFinite(v) ? v : null; };
  const enChile = (la, ln) => la != null && ln != null && la >= -56 && la <= -17 && ln >= -76 && ln <= -66;
  const mapa = L.map($('bqm-mapa'), { zoomControl: true }), bases = { '🛰️ Satélite': AGV_BASES.satelite(), '🗺️ Mapa': AGV_BASES.mapa() };
  mapa.setView(V.lat == null ? [-37.8, -72.6] : [V.lat, V.lng], V.lat == null ? 7 : 14);
  bases['🛰️ Satélite'].addTo(mapa); L.control.layers(bases, null, { position: 'topright' }).addTo(mapa);
  let marca = null, movido = false, turno = 0;
  const poner = (la, ln, centrar) => {
    if (!marca) { marca = L.marker([la, ln], { draggable: true }).addTo(mapa); marca.on('dragend', () => { const p = marca.getLatLng(); fijar(p.lat, p.lng); }); }
    else marca.setLatLng([la, ln]);
    if (centrar) mapa.setView([la, ln], Math.max(mapa.getZoom(), 14));
  };
  const fijar = (la, ln, centrar, escribir) => {
    movido = true; poner(la, ln, centrar);
    if (escribir !== false) { $('bqm-lat').value = la.toFixed(6); $('bqm-lng').value = ln.toFixed(6); }
    lugar(la, ln);
  };
  if (V.lat != null) poner(V.lat, V.lng);
  mapa.on('click', e => fijar(e.latlng.lat, e.latlng.lng));
  const escrito = () => {
    const par = String($('bqm-lat').value).match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);   // «lat, lng» pegado en un solo campo
    if (par && Number(par[2]) < -60) { $('bqm-lat').value = par[1]; $('bqm-lng').value = par[2]; }
    const la = num('bqm-lat'), ln = num('bqm-lng');
    if (enChile(la, ln)) fijar(la, ln, true, false);
  };
  ['bqm-lat', 'bqm-lng'].forEach(x => $(x).addEventListener('change', escrito));
  setTimeout(() => { if (o.isConnected) mapa.invalidateSize(); }, 60);

  // Dónde cae el punto
  const usar = (L_, todo) => {
    if (L_.id_area != null && (todo || (!tocado.has('area') && !tocado.has('sector'))) && areas.some(a => a[0] === L_.id_area)) { $('bqm-area').value = L_.id_area; pintarSector(L_.id_sector); }
    if (L_.id_comuna != null && (todo || !tocado.has('comuna'))) $('bqm-comuna').value = L_.id_comuna;
    if (L_.cod_fundo && (todo || !tocado.has('fundo'))) $('bqm-fundo').value = L_.cod_fundo;
  };
  const lugar = async (la, ln) => {
    const t = ++turno, caja = $('bqm-lugar');
    caja.hidden = false; caja.textContent = 'Buscando la comuna, el área y el fundo…';
    const { data, error } = await supabaseClient.rpc('br_bosque_lugar', { p_lat: la, p_lng: ln });
    if (t !== turno || !o.isConnected) return;
    if (error) { caja.textContent = '⚠️ ' + bqmError_(error); return; }
    const D = data || {}, fundo = [D.cod_fundo, D.fundo].filter(Boolean).join(' · ');
    if (!b) usar(D, false);
    const igual = (D.id_area == null || (String(D.id_area) === $('bqm-area').value && String(D.id_sector) === $('bqm-sector').value)) &&
      (D.id_comuna == null || String(D.id_comuna) === $('bqm-comuna').value) && (!D.cod_fundo || D.cod_fundo === $('bqm-fundo').value.trim());
    caja.innerHTML = '<b>El punto cae en:</b> ' + escapeHtml_([D.comuna || 'fuera de las comunas del mapa', D.area ? 'Área ' + aTitulo_(D.area) + ', sector ' + aTitulo_(D.sector) : 'fuera de los sectores CMPC', fundo ? 'Fundo ' + fundo : 'sin fundo CMPC'].join(' · ')) +
      (igual ? '' : ' <button class="br-mini" id="bqm-usar">📍 Usar estos datos</button>');
    const u = $('bqm-usar'); if (u) u.addEventListener('click', () => { usar(D, true); u.remove(); });
  };

  // Guardar
  $('bqm-guardar').addEventListener('click', async () => {
    const nombre = $('bqm-nombre').value.trim().replace(/\s+/g, ' '), la = num('bqm-lat'), ln = num('bqm-lng'), anio = $('bqm-anio').value.trim(), cambioPunto = movido || (b && b.lat == null);
    falla('');
    if (nombre.length < 3) return falla('Escribe el nombre del bosque.');
    if (anio && !(Number(anio) >= 1980 && Number(anio) <= new Date().getFullYear() + 2)) return falla('El año de implementación no es válido.');
    if (!$('bqm-area').value) return falla('Elige el Área de Relacionamiento.');
    if (!$('bqm-sector').value) return falla('Elige el sector.');
    if (!$('bqm-comuna').value) return falla('Elige la comuna.');
    const sinPunto = !$('bqm-lat').value.trim() && !$('bqm-lng').value.trim();
    if (!enChile(la, ln)) return falla(sinPunto ? 'Marca la ubicación del bosque en el mapa.' : 'La latitud y la longitud no son válidas (ej.: -37.951160 y -72.427458).');
    const com = Number($('bqm-comuna').value), clave = normalizarBusqueda_(nombre);
    const rep = state.br.datos.find(x => x.id_br !== id && Number(x.id_comuna) === com && normalizarBusqueda_(x.nombre) === clave);
    if (rep && !confirm('Ya existe «' + rep.nombre + '» (' + rep.id_br + ') en esa comuna.\n\n¿Guardar de todas formas?')) return;
    const p = { nombre, estado: $('bqm-estado').value, vigente: $('bqm-vig').value === '1', con_monitor: $('bqm-mon').value === '1', anio_implementacion: anio, id_area: $('bqm-area').value, id_sector: $('bqm-sector').value, id_comuna: String(com), fundo: $('bqm-fundo').value.trim() };
    if (b) p.id_br = b.id_br; else { p.administracion = $('bqm-adm').value; p.condicion_acceso = $('bqm-acc').value; }
    if (!b || cambioPunto || Math.abs(la - b.lat) > 1e-6 || Math.abs(ln - b.lng) > 1e-6) { p.lat = la; p.lng = ln; }
    const bt = $('bqm-guardar'); bt.disabled = true;
    const { data, error } = await supabaseClient.rpc('br_bosque_guardar', { p });
    bt.disabled = false;
    if (error) return falla(bqmError_(error));
    mostrarToast_(b ? '✅ ' + nombre + ' actualizado. Conserva el ID ' + b.id_br + '.' : '✅ ' + nombre + ' agregado con el ID ' + data.id_br + '.');
    cerrarBrModal_();
    await cargarBosques_(true);
    if (volverAFicha) abrirFichaBosque_(data.id_br);
  });
}
