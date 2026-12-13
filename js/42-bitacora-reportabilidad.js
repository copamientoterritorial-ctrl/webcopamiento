/* ============ 📋 BITÁCORA (REPORTABILIDAD) — menú propio (22-11-2026, SQL 183 / 187 / 188 / 192 / 193) ============
 * Reportabilidad de la App Bitácora (/app-bitacora/app.html) en 4 vistas, con filtros comunes (fechas, área, tipo de recurso, búsqueda):
 *   bitacora      📋 Aperturas    — tabla de aperturas con la brigada; ⬇️ Excel 2 hojas (Aperturas / Personal)
 *   bitacoraact   🧩 Actividades  — tabla de actividades (clasificación › grupo › actividad, horas, fundo, GMS, fotos); ⬇️ Excel
 *   bitacoramapa  🗺️ Mapa         — pinchos por clasificación, ubicación de las aperturas y ruta asignada del recurso elegido (SQL 192)
 *   bitacoraind   📊 Indicadores  — % del turno registrado, horas por clasificación, aperturas faltantes (de turno sin apertura), por área y por recurso; ⬇️ Excel
 * Ven: Administrador (todas las áreas), Jefe de Área / Subgerente / GRT (sus áreas) y el Supervisor de empresa (SQL 195: su empresa en sus
 * áreas); lo decide el RLS de bit_jornada / bit_registro_actividad. Mapa: 📡 ubicación en vivo y recorrido del día (bit_mapa_jornada, cada 20 s,
 * `btVivo_`) y ━ rutas asignadas de todos los recursos filtrados (`btRutasTodas_`).
 * Lee v_bit_jornadas, v_bit_actividades (clasificación del SQL 193; sin él se agrupa por grupo), bit_mis_recursos() (días de turno ±7/14)
 * y bit_ruta_recurso(). Panel único #bitacora-panel (`abrirBitacoraWeb_(vista)`, `cargarBitacoraWeb_`). */
state.bt = state.bt || { vista: 'bitacora', desde: '', hasta: '', area: '', tipo: '', estado: '', clasif: '', grupo: '', recurso: '', q: '',
  filas: [], acts: [], recursos: [], kls: [], grupos: [], abierta: '', cargado: false, sinClasif: false };
// 22-11-2026 (SQL 195): también el Supervisor de empresa (solo su empresa en sus áreas: lo decide el RLS con bit_puede_ver_recurso_)
/** Solo el Administrador ve todas las áreas en la Bitácora (13-12-2026). */
function btEsAdmin_() { return !!(state.perfil && state.perfil.perfil === 'Administrador'); }
function puedeBitacoraWeb_() { return esAdminOJefe_() || (typeof esSupervisor_ === 'function' && esSupervisor_()); }
const BT_VISTAS = [['bitacora', '📋', 'Aperturas'], ['bitacoraact', '🧩', 'Actividades'], ['bitacoramapa', '🗺️', 'Mapa'], ['bitacoraind', '📊', 'Indicadores']];

const BT_TIPOS = { BMP: '🚒 Brigada Multipropósito', BD: '🚓 Brigada Disuasiva', VC: '🛻 Vigía Camioneta', VM: '🏍️ Vigía Motorizado', VI: '🚶 Vigía Infantería', VMON: '🐎 Vigía Montado' };
const btTipoTxt_ = c => BT_TIPOS[c] ? BT_TIPOS[c].replace(/^\S+\s/, '') : (c || '');
function btDiaISO_(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function btFecha_(iso) { if (!iso) return ''; const p = String(iso).slice(0, 10).split('-'); return p[2] + '-' + p[1] + '-' + p[0]; }
function btHora_(ts) { return ts ? new Date(ts).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) : ''; }
function btDur_(min) { min = Math.max(0, Math.round(Number(min) || 0)); const h = Math.floor(min / 60), m = min % 60; return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min'; }
const btHoras_ = min => Math.round((Number(min) || 0) / 6) / 10;
/** Estado de la apertura para filtrar y pintar: abierta · cerrada · otro (día libre, licencia…). */
function btEstado_(j) { return !j.en_servicio ? 'otro' : (j.cerrada ? 'cerrada' : 'abierta'); }
const BT_ESTADOS = { abierta: { t: '🟢 Abierta', c: '#16A34A' }, cerrada: { t: '✅ Cerrada', c: '#2563EB' }, otro: { t: 'Sin servicio', c: '#7C3AED' } };
function btReemplazantes_(j) { return (j.dotacion || []).filter(p => p.es_reemplazo); }
function btJefe_(j) { return (j.dotacion || []).find(p => p.es_jefe) || null; }
/** Clasificación de una actividad (SQL 193); sin el 193, el grupo hace de clasificación. */
function btClasif_(a) {
  if (a.clasificacion_codigo) return { codigo: a.clasificacion_codigo, nombre: a.clasificacion || a.clasificacion_codigo, emoji: a.clasificacion_emoji || '', color: a.clasificacion_color || '#475569' };
  const i = state.bt.grupos.findIndex(g => g.codigo === a.grupo_codigo);
  const col = ['#2563EB', '#16A34A', '#D97706', '#7C3AED', '#DC2626', '#0891B2', '#65A30D', '#DB2777', '#B91C1C', '#475569'];
  return { codigo: a.grupo_codigo || 'OTRA', nombre: a.grupo || 'Otra', emoji: a.grupo_emoji || '', color: col[(i < 0 ? 9 : i) % col.length] };
}

// ── Panel y barra de filtros ────────────────────────────────────────────────────────────────────────────
async function abrirBitacoraWeb_(vista) {
  const s = state.bt;
  if (vista) s.vista = vista;
  // 13-12-2026 (pedido del usuario): 📋 Aperturas parte en el día de HOY (la situación del día); las demás vistas, en los últimos 7 días
  if (!s.desde) { s.desde = btDiaISO_(s.vista === 'bitacora' ? 0 : -6); s.hasta = btDiaISO_(0); }
  const p = document.getElementById('bitacora-panel'); if (!p) return;
  if (!p.dataset.montado) {
    p.dataset.montado = '1';
    p.innerHTML = '<div class="pat-toolbar"><div class="pat-toolbar-left"><strong>📋 Bitácora</strong>' +
        '<div class="sg-vistas" id="bt-vistas">' + BT_VISTAS.map(v => '<button data-bt-vista="' + v[0] + '">' + v[1] + ' ' + v[2] + '</button>').join('') + '</div>' +
        '<label class="bt-f">Desde <input type="date" id="bt-desde" class="admin-search"></label>' +
        '<label class="bt-f">Hasta <input type="date" id="bt-hasta" class="admin-search"></label>' +
        '<select id="bt-area" class="admin-search" title="Área"></select>' +
        '<select id="bt-tipo" class="admin-search" title="Tipo de recurso"></select>' +
        '<select id="bt-empresa" class="admin-search" title="Empresa"></select>' +
        '<select id="bt-estado" class="admin-search" title="Estado de la apertura"><option value="">Todos los estados</option>' + Object.keys(BT_ESTADOS).map(k => '<option value="' + k + '">' + BT_ESTADOS[k].t + '</option>').join('') + '</select>' +
        '<select id="bt-clasif" class="admin-search" title="Clasificación"></select>' +
        '<select id="bt-grupo" class="admin-search" title="Grupo de actividad"></select>' +
        '<select id="bt-recurso" class="admin-search" title="Recurso (muestra su ruta asignada)"></select>' +
        '<input type="search" id="bt-q" class="admin-search" placeholder="🔎 Recurso, empresa, jefe, fundo, actividad…" style="min-width:200px;"></div>' +
      '<div class="pat-toolbar-right" style="display:flex;gap:8px;align-items:center;"><span class="turnos-estado" id="bt-estado-txt">—</span>' +
        '<button class="turnos-btn" id="bt-recargar" title="Volver a leer">🔄</button><button class="turnos-btn" id="bt-excel" title="Descargar a Excel lo filtrado">⬇️ Excel</button></div></div>' +
      '<div id="bt-kpis" class="bt-kpis"></div><div class="gr-cuerpo" id="bt-cuerpo" style="overflow:auto;"><div class="tb-vacio">Cargando…</div></div>';
    const $b = id => document.getElementById(id);
    $b('bt-desde').value = s.desde; $b('bt-hasta').value = s.hasta;
    $b('bt-desde').onchange = e => { s.desde = e.target.value || btDiaISO_(-6); if (s.hasta < s.desde) { s.hasta = s.desde; $b('bt-hasta').value = s.hasta; } cargarBitacoraWeb_(); };
    $b('bt-hasta').onchange = e => { s.hasta = e.target.value || btDiaISO_(0); if (s.hasta < s.desde) { s.desde = s.hasta; $b('bt-desde').value = s.desde; } cargarBitacoraWeb_(); };
    [['bt-area', 'area'], ['bt-tipo', 'tipo'], ['bt-empresa', 'empresa'], ['bt-estado', 'estado'], ['bt-clasif', 'clasif'], ['bt-grupo', 'grupo'], ['bt-recurso', 'recurso']].forEach(([id, k]) => {
      $b(id).onchange = e => { s[k] = e.target.value; if (k === 'clasif') s.grupo = ''; renderBitacoraWeb_(); };
    });
    let esp = null;
    $b('bt-q').oninput = e => { clearTimeout(esp); esp = setTimeout(() => { s.q = e.target.value; renderBitacoraWeb_(); }, 250); };
    $b('bt-recargar').onclick = () => cargarBitacoraWeb_();
    $b('bt-excel').onclick = () => descargarBitacoraExcel_();
    $b('bt-vistas').onclick = e => { const b = e.target.closest('[data-bt-vista]'); if (b) mostrarVista_(b.dataset.btVista); };
    $b('bt-cuerpo').addEventListener('click', e => {
      const fi = e.target.closest('[data-bt-ficha]'); if (fi) { btFichaApertura_(fi.dataset.btFicha); return; }
      const f = e.target.closest('[data-bt-fila]'); if (!f || e.target.closest('a')) return;
      s.abierta = s.abierta === f.dataset.btFila ? '' : f.dataset.btFila; renderBitacoraWeb_();
    });
  }
  document.querySelectorAll('#bt-vistas [data-bt-vista]').forEach(b => b.classList.toggle('on', b.dataset.btVista === s.vista));
  if (!s.cargado) await cargarBitacoraWeb_(); else renderBitacoraWeb_();
}

async function btLeerTodo_(tabla, armar) {
  const out = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await armar(supabaseClient.from(tabla).select('*')).range(d, d + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
async function cargarBitacoraWeb_() {
  const s = state.bt, est = document.getElementById('bt-estado-txt'), cu = document.getElementById('bt-cuerpo');
  if (est) est.textContent = 'Cargando…';
  try {
    const [filas, acts, gr, kl, rec] = await Promise.all([
      btLeerTodo_('v_bit_jornadas', q => q.gte('fecha_operativa', s.desde).lte('fecha_operativa', s.hasta).order('fecha_operativa', { ascending: false }).order('area').order('clave_radial')),
      btLeerTodo_('v_bit_actividades', q => q.gte('fecha_operativa', s.desde).lte('fecha_operativa', s.hasta).order('inicio', { ascending: false })).catch(() => []),
      supabaseClient.from('bit_grupo_actividad').select('*').order('orden'),
      supabaseClient.from('bit_clasificacion').select('*').eq('activo', true).order('orden'),
      s.recursos.length ? Promise.resolve({ data: s.recursos }) : supabaseClient.rpc('bit_mis_recursos')]);
    s.filas = filas; s.acts = acts; s.grupos = gr.error ? [] : (gr.data || []);
    s.kls = kl.error ? [] : (kl.data || []); s.sinClasif = !!kl.error;
    s.recursos = rec.error ? [] : (rec.data || []);
    // Supervisor de empresa: solo sus recursos (el RLS ya lo hace; en «Ver como… › Modo Supervisor» la sesión es del Admin y lo hace esto)
    if (esSupervisor_()) {
      const rid = r => r.recurso_id != null ? r.recurso_id : (r.id != null ? r.id : r.recurso);
      s.filas = s.filas.filter(j => esRecursoSupervisado_(j.recurso_id)); s.acts = s.acts.filter(a => esRecursoSupervisado_(a.recurso_id));
      s.recursos = s.recursos.filter(r => esRecursoSupervisado_(rid(r)));
    } else if (!btEsAdmin_()) {
      // 13-12-2026 (pedido del usuario): Jefe de Área, Subgerente y GRT ven SOLO sus áreas (perfil_areas, por id o nombre: esMiArea_);
      // todas las áreas solo el Administrador. El RLS puede dejar leer más (comunas compartidas), por eso se filtra aquí también.
      s.recursos = s.recursos.filter(r => esMiArea_(r.area, r.id_area));
      const ids = new Set(s.recursos.map(r => r.id));
      s.filas = s.filas.filter(j => ids.has(j.recurso_id) || esMiArea_(j.area, j.id_area));
      const jor = new Set(s.filas.map(j => j.id));
      s.acts = s.acts.filter(a => jor.has(a.jornada_id) || ids.has(a.recurso_id));
    }
    s.cargado = true;
  } catch (e) {
    s.filas = []; s.acts = []; s.cargado = false;
    const m = (e && e.message) || String(e);
    if (cu) cu.innerHTML = '<div class="tb-vacio">' + escapeHtml_(/v_bit_jornadas|does not exist|schema cache/i.test(m) ? 'La base aún no tiene la Bitácora (SQL 183).' : 'No se pudieron leer los datos: ' + m) + '</div>';
    if (est) est.textContent = '⚠️ Error';
    return;
  }
  renderBitacoraWeb_();
}

function btOpciones_(sel, valores, todos, actual) {
  const el = document.getElementById(sel); if (!el) return;
  el.innerHTML = '<option value="">' + todos + '</option>' + valores.map(v => '<option value="' + escapeHtml_(v[0]) + '"' + (v[0] === actual ? ' selected' : '') + '>' + escapeHtml_(v[1]) + '</option>').join('');
}
const btEnArea_ = (s, area) => !s.area || areaClave_(area) === areaClave_(s.area);
// Filtro por empresa (01-12-2026), comparado sin tildes ni mayúsculas
const btEnEmpresa_ = (s, emp) => !s.empresa || normalizarBusqueda_(emp || '') === normalizarBusqueda_(s.empresa);
const btEmpresaRec_ = r => (r && r.empresa) || '';   // bit_mis_recursos trae la empresa del recurso
// op.todo: ignora los filtros que la vista no muestra (Indicadores: sin recurso, estado, clasificación ni grupo)
function btFiltradas_(op) {
  const s = state.bt, q = normalizarBusqueda_(s.q || ''), todo = !!(op && op.todo);
  return s.filas.filter(j => btEnArea_(s, j.area) && btEnEmpresa_(s, j.empresa) && (!s.tipo || j.tipo_codigo === s.tipo) && (todo || !s.recurso || j.recurso_id === s.recurso) &&
    (todo || !s.estado || btEstado_(j) === s.estado) &&
    (!q || normalizarBusqueda_([j.clave_radial, j.codigo_ref, j.empresa, j.area, j.jefe_nombre, j.fundo_nombre, j.cod_fundo, j.patente, j.observacion,
      (j.dotacion || []).map(p => p.nombre + ' ' + (p.rut || '')).join(' ')].join(' ')).includes(q)));
}
// Actividades filtradas (con los datos del recurso tomados de su apertura)
function btActsFiltradas_(op) {
  const s = state.bt, q = normalizarBusqueda_(s.q || ''), jor = new Map(s.filas.map(j => [j.id, j])), todo = !!(op && op.todo);
  return s.acts.map(a => Object.assign({}, a, { _j: jor.get(a.jornada_id) || {} })).filter(a => {
    const j = a._j;
    return btEnArea_(s, j.area) && btEnEmpresa_(s, j.empresa) && (!s.tipo || j.tipo_codigo === s.tipo) && (todo || !s.recurso || a.recurso_id === s.recurso) &&
      (todo || !s.clasif || btClasif_(a).codigo === s.clasif) && (todo || !s.grupo || a.grupo_codigo === s.grupo) &&
      (!q || normalizarBusqueda_([j.clave_radial, j.codigo_ref, j.empresa, j.area, a.actividad, a.grupo, a.clasificacion, a.fundo_nombre, a.cod_fundo, a.observacion].join(' ')).includes(q));
  });
}
const btKpi_ = (n, t, c) => '<div class="bt-kpi" style="--c:' + c + '"><b>' + n + '</b><span>' + t + '</span></div>';

function renderBitacoraWeb_() {
  const s = state.bt, cu = document.getElementById('bt-cuerpo'); if (!cu) return;
  const v = s.vista;
  // Filtros visibles por vista
  const ver = (id, on) => { const el = document.getElementById(id); if (el) el.style.display = on ? '' : 'none'; };
  ver('bt-estado', v === 'bitacora'); ver('bt-clasif', v === 'bitacoraact' || v === 'bitacoramapa'); ver('bt-grupo', v === 'bitacoraact' || v === 'bitacoramapa');
  ver('bt-recurso', v !== 'bitacoraind'); ver('bt-excel', v !== 'bitacoramapa');
  const areas = [...new Set(s.filas.map(j => j.area).concat(s.recursos.map(r => r.area)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  if (s.area && !areas.some(a => areaClave_(a) === areaClave_(s.area))) s.area = '';
  // Jefe / gestor con UNA sola área: queda fija en ella (sin «todas»); con varias: «Todas mis áreas». «Todas las áreas» = solo Administrador.
  if (!btEsAdmin_() && areas.length === 1) {
    s.area = areas[0];
    const el = document.getElementById('bt-area');
    if (el) el.innerHTML = '<option value="' + escapeHtml_(areas[0]) + '" selected>🧭 ' + escapeHtml_(areas[0]) + '</option>';   // xss-ok: escapeHtml_ en ambos valores
  } else btOpciones_('bt-area', areas.map(a => [a, a]), btEsAdmin_() ? 'Todas las áreas' : 'Todas mis áreas', s.area);
  const tipos = [...new Set(s.filas.map(j => j.tipo_codigo).concat(s.recursos.map(r => r.tipo_codigo)).filter(Boolean))];
  btOpciones_('bt-tipo', tipos.map(t => [t, BT_TIPOS[t] || t]), 'Todos los tipos', s.tipo);
  const empresas = [...new Set(s.filas.map(j => j.empresa).concat(s.recursos.map(btEmpresaRec_)).map(e => String(e || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  if (s.empresa && !empresas.some(e => btEnEmpresa_(s, e))) s.empresa = '';
  btOpciones_('bt-empresa', empresas.map(e => [e, e]), 'Todas las empresas', s.empresa);
  // Clasificación (SQL 193) y grupo; sin el 193 el primer filtro es el grupo y el segundo se oculta
  const clasifs = s.kls.length ? s.kls.map(k => [k.codigo, (k.emoji || '') + ' ' + k.nombre]) : s.grupos.map(g => [g.codigo, (g.emoji || '') + ' ' + g.nombre]);
  if (s.clasif && !clasifs.some(x => x[0] === s.clasif)) s.clasif = '';
  btOpciones_('bt-clasif', clasifs, s.kls.length ? 'Todas las clasificaciones' : 'Todos los grupos', s.clasif);
  const grupos = s.kls.length ? s.grupos.filter(g => !s.clasif || g.clasificacion_codigo === s.clasif) : [];
  if (s.grupo && !grupos.some(g => g.codigo === s.grupo)) s.grupo = '';
  btOpciones_('bt-grupo', grupos.map(g => [g.codigo, (g.emoji || '') + ' ' + g.nombre]), 'Todos los grupos', s.grupo);
  ver('bt-grupo', (v === 'bitacoraact' || v === 'bitacoramapa') && s.kls.length > 0);
  const recs = s.recursos.filter(r => btEnArea_(s, r.area) && (!s.tipo || r.tipo_codigo === s.tipo))
    .sort((a, b) => String(a.area).localeCompare(String(b.area), 'es') || String(a.clave_radial).localeCompare(String(b.clave_radial), 'es', { numeric: true }));
  if (s.recurso && !recs.some(r => r.id === s.recurso)) s.recurso = '';
  btOpciones_('bt-recurso', recs.map(r => [r.id, (r.clave_radial || r.codigo_ref) + ' · ' + (r.area || '')]), 'Todos los recursos', s.recurso);
  document.querySelectorAll('#bt-vistas [data-bt-vista]').forEach(b => b.classList.toggle('on', b.dataset.btVista === v));
  if (v === 'bitacoraact') return renderBtActividades_(cu);
  if (v === 'bitacoramapa') return renderBtMapa_(cu);
  if (v === 'bitacoraind') return renderBtIndicadores_(cu);
  return renderBtAperturas_(cu);
}

// ── 📋 Aperturas ────────────────────────────────────────────────────────────────────────────────────────
function renderBtAperturas_(cu) {
  const s = state.bt, l = btFiltradas_();
  const serv = l.filter(j => j.en_servicio), conAv = serv.filter(j => j.avance_pct != null);
  document.getElementById('bt-kpis').innerHTML =
    btKpi_(l.length, 'Aperturas', '#0F766E') + btKpi_(serv.length, 'En servicio', '#15803D') +
    btKpi_(serv.filter(j => !j.cerrada).length, 'Abiertas', '#16A34A') + btKpi_(serv.filter(j => j.cerrada).length, 'Cerradas', '#2563EB') +
    btKpi_(conAv.length ? Math.round(conAv.reduce((a, j) => a + j.avance_pct, 0) / conAv.length) + ' %' : '—', 'Avance promedio del turno', '#D97706') +
    btKpi_(serv.filter(j => j.avance_pct >= 100).length, 'Turnos al 100 %', '#16A34A') +
    btKpi_(serv.reduce((a, j) => a + (j.dotacion_n || 0), 0), 'Personas (fuerza)', '#7C3AED') +
    btKpi_(serv.reduce((a, j) => a + btReemplazantes_(j).length, 0), 'Reemplazantes', '#B45309');
  const est = document.getElementById('bt-estado-txt');
  if (est) est.textContent = l.length + ' de ' + s.filas.length + ' aperturas · ' + btFecha_(s.desde) + ' → ' + btFecha_(s.hasta);
  // 01-12-2026 · Tablero en COLUMNAS por estado (pedido del usuario): cada tarjeta muestra solo tipo, clave, empresa, estado y turno;
  // el resto va en la ficha (`btFichaApertura_`). Columnas: ⚠️ de turno sin apertura · 🟢 abierta · ✅ cerrada · una por cada estado
  // sin servicio (día libre, licencia…). El filtro «Estado» deja una sola columna; «Empresa» filtra todas.
  const qN = normalizarBusqueda_(s.q || '');
  const recOk = r => (!s.recurso || r.id === s.recurso) &&
    (!qN || normalizarBusqueda_([r.clave_radial, r.codigo_ref, btEmpresaRec_(r), r.area].join(' ')).includes(qN));
  // 13-12-2026 (pedido del usuario): «Sin apertura» = TODO recurso en operación sin apertura (de turno o no); los que aún no inician van
  // en su propia columna. Así Sin apertura + Abierta + Cerrada + Sin servicio + Sin iniciar = total de recursos del día.
  const faltan = (!s.estado ? btSinApertura_() : []).filter(x => recOk(x.r));
  const sinIni = (!s.estado ? btSinIniciar_() : []).filter(recOk);
  if (!l.length && !faltan.length && !sinIni.length) { cu.innerHTML = '<div class="tb-vacio">' + (s.filas.length ? 'Ninguna apertura coincide con los filtros.' : 'No hay aperturas registradas en estas fechas.') + '</div>'; return; }
  const varios = s.desde !== s.hasta;
  const orden = (a, b) => String(b.fecha_operativa).localeCompare(String(a.fecha_operativa)) || String(a.area || '').localeCompare(String(b.area || ''), 'es') ||
    String(a.clave_radial || '').localeCompare(String(b.clave_radial || ''), 'es', { numeric: true });
  const cols = [];
  // 13-12-2026 (pedido del usuario): el recurso sin apertura que NO está de turno ese día va a «🏠 Día libre»; en «Sin apertura» quedan
  // solo los que el calendario tenía de turno.
  const ordFalta = (a, b) => b.f.localeCompare(a.f) || String(a.r.area || '').localeCompare(String(b.r.area || ''), 'es') ||
    String(a.r.clave_radial || '').localeCompare(String(b.r.clave_radial || ''), 'es', { numeric: true });
  const deTurno = faltan.filter(x => x.deTurno), libres = faltan.filter(x => !x.deTurno);
  if (!s.estado) cols.push({ t: '⚠️ Sin apertura (de turno)', c: '#DC2626', items: deTurno.slice().sort(ordFalta) });
  [['abierta', l.filter(j => btEstado_(j) === 'abierta')], ['cerrada', l.filter(j => btEstado_(j) === 'cerrada')]].forEach(([k, g]) => {
    if (g.length || !s.estado || s.estado === k) cols.push({ t: BT_ESTADOS[k].t, c: BT_ESTADOS[k].c, items: g.sort(orden) });
  });
  const otros = new Map();
  l.filter(j => btEstado_(j) === 'otro').forEach(j => { const k = ((j.estado_emoji || '') + ' ' + (j.estado || 'Sin servicio')).trim(); if (!otros.has(k)) otros.set(k, []); otros.get(k).push(j); });
  // 🏠 Día libre: si ya hay una columna de aperturas con estado «Día libre», los sin turno se suman a ella; si no, columna propia
  const kLibre = [...otros.keys()].find(k => /d[ií]a libre/i.test(k));
  [...otros.keys()].sort((a, b) => a.localeCompare(b, 'es')).forEach(k => cols.push({ t: k, c: BT_ESTADOS.otro.c,
    items: otros.get(k).sort(orden).concat(k === kLibre ? libres.slice().sort(ordFalta) : []) }));
  if (libres.length && !kLibre) cols.push({ t: '🏠 Día libre', c: BT_ESTADOS.otro.c, items: libres.slice().sort(ordFalta) });
  if (sinIni.length) cols.push({ t: '⏳ Sin iniciar operación', c: '#64748B', sinIni: true, items: sinIni.slice().sort((a, b) =>
    btIniOp_(a).localeCompare(btIniOp_(b)) || String(a.clave_radial || '').localeCompare(String(b.clave_radial || ''), 'es', { numeric: true })) });
  const tarjeta = j => {
    const e = BT_ESTADOS[btEstado_(j)];
    return '<button class="bt-card" data-bt-ficha="' + escapeHtml_(j.id) + '" style="--c:' + e.c + '" title="Ver la ficha completa">' +
      '<div class="bt-card-top"><span class="bt-card-tipo">' + escapeHtml_(BT_TIPOS[j.tipo_codigo] || j.tipo_recurso || '') + '</span>' +
        (varios ? '<small>' + btFecha_(j.fecha_operativa).slice(0, 5) + '</small>' : '') + '</div>' +
      '<b class="bt-card-clave">' + escapeHtml_(j.clave_radial || j.codigo_ref || '') + '</b>' +
      '<div class="bt-card-emp">🏢 ' + escapeHtml_(j.empresa || '—') + '</div>' +
      '<div class="bt-card-pie"><span class="bt-chip" style="--c:' + e.c + '">' + escapeHtml_(j.en_servicio ? e.t : ((j.estado_emoji || '') + ' ' + (j.estado || '')).trim()) + '</span>' +
        (j.turno ? '<span class="bt-card-turno">' + escapeHtml_(j.turno) + '</span>' : '') + '</div></button>';
  };
  const tarjetaFalta = x => { const c = x.deTurno ? '#DC2626' : BT_ESTADOS.otro.c; return '<div class="bt-card falta" style="--c:' + c + '">' +   // xss-ok: color constante
    '<div class="bt-card-top"><span class="bt-card-tipo">' + escapeHtml_(BT_TIPOS[x.r.tipo_codigo] || x.r.tipo_recurso || '') + '</span>' +
      (varios ? '<small>' + btFecha_(x.f).slice(0, 5) + '</small>' : '') + '</div>' +
    '<b class="bt-card-clave">' + escapeHtml_(x.r.clave_radial || x.r.codigo_ref || '') + '</b>' +
    '<div class="bt-card-emp">🏢 ' + escapeHtml_(btEmpresaRec_(x.r) || '—') + '</div>' +
    '<div class="bt-card-pie"><span class="bt-chip" style="--c:' + c + '">' + (x.deTurno ? '⚠️ De turno' : '🏠 Sin turno') + '</span></div></div>'; };   // xss-ok: color y texto constantes
  // Cuadre del día (pedido del usuario): las columnas suman el total de recursos filtrados
  const nAb = l.filter(j => btEstado_(j) === 'abierta').length, nCe = l.filter(j => btEstado_(j) === 'cerrada').length, nOt = l.filter(j => btEstado_(j) === 'otro').length;
  const cuadre = s.estado ? '' : '<div class="muted" style="font-size:12.5px;margin:2px 2px 8px;"><b>' + (nAb + nCe + nOt + faltan.length + sinIni.length) + ' ' +   // xss-ok: solo números
    (varios ? 'recurso-días' : 'recursos') + '</b> = ' + deTurno.length + ' sin apertura (de turno) + ' + nAb + ' abiertas + ' + nCe + ' cerradas + ' +   // xss-ok: solo números
    (nOt ? nOt + ' sin servicio + ' : '') + libres.length + ' día libre (sin turno) + ' + sinIni.length + ' sin iniciar operación' +   // xss-ok: solo números
    (varios ? ' · elige un solo día para ver el total de recursos' : '') + '</div>';
  const tarjetaSinIni = r => '<div class="bt-card falta" style="--c:#64748B">' +
    '<div class="bt-card-top"><span class="bt-card-tipo">' + escapeHtml_(BT_TIPOS[r.tipo_codigo] || r.tipo_recurso || '') + '</span></div>' +
    '<b class="bt-card-clave">' + escapeHtml_(r.clave_radial || r.codigo_ref || '') + '</b>' +
    '<div class="bt-card-emp">🏢 ' + escapeHtml_(btEmpresaRec_(r) || '—') + '</div>' +
    '<div class="bt-card-pie"><span class="bt-chip" style="--c:#64748B">⏳ Inicia ' + escapeHtml_(btFecha_(btIniOp_(r))) + '</span></div></div>';
  cu.innerHTML = cuadre + '<div class="bt-kanban">' + cols.map(col =>
    '<section class="bt-col" style="--c:' + col.c + '"><header><span>' + escapeHtml_(col.t) + '</span><b>' + col.items.length + '</b></header>' +
    '<div class="bt-col-cuerpo">' + (col.items.length ? col.items.map(x => x.r ? tarjetaFalta(x) : col.sinIni ? tarjetaSinIni(x) : tarjeta(x)).join('') : '<div class="bt-col-vacia">—</div>') + '</div></section>').join('') + '</div>' +
    '<div class="muted" style="font-size:11.5px;margin:6px 2px;">Toca una tarjeta para ver la ficha completa (dotación, actividades, patente, fundo…). ' +
    '«Sin apertura» = recursos ya en operación, de turno según el calendario y sin apertura ese día. «🏠 Día libre» = sin turno ese día y sin apertura. ' +
    '«Sin iniciar operación» = recursos cuya fecha de inicio de operación aún no llega.</div>';
}

/** Ficha de una apertura (01-12-2026): todo lo que no va en la tarjeta, en una ventana. */
function btFichaApertura_(id) {
  const s = state.bt, j = s.filas.find(x => String(x.id) === String(id)); if (!j) return;
  const e = BT_ESTADOS[btEstado_(j)], jefe = btJefe_(j), ree = btReemplazantes_(j), av = j.avance_pct;
  const acts = s.acts.filter(a => a.jornada_id === j.id).sort((x, y) => String(x.inicio).localeCompare(String(y.inicio)));
  const dato = (t, v) => v == null || v === '' ? '' : '<div class="bt-ficha-dato"><span>' + t + '</span><b>' + v + '</b></div>';
  const avHtml = j.en_servicio && av != null ? '<div class="bt-av" style="width:120px;display:inline-block;vertical-align:middle;"><i style="width:' + av + '%;background:' +
    (av >= 100 ? '#16A34A' : av >= 50 ? '#D97706' : '#DC2626') + '"></i></div> ' + av + ' %' : '';
  const h = '<div class="bt-ficha-cab" style="--c:' + e.c + '"><div><small>' + escapeHtml_(BT_TIPOS[j.tipo_codigo] || j.tipo_recurso || '') + '</small>' +
      '<h3>' + escapeHtml_(j.clave_radial || '') + ' <small>' + escapeHtml_(j.codigo_ref || '') + '</small></h3>' +
      '<span class="bt-chip" style="--c:' + e.c + '">' + escapeHtml_(j.en_servicio ? e.t : ((j.estado_emoji || '') + ' ' + (j.estado || '')).trim()) + '</span></div>' +
      '<button class="bt-ficha-x" data-bt-cerrar title="Cerrar">✕</button></div>' +
    '<div class="bt-ficha-grid">' +
      dato('Fecha', btFecha_(j.fecha_operativa)) + dato('Área', escapeHtml_(j.area || '')) + dato('Empresa', escapeHtml_(j.empresa || '')) +
      dato('Turno', escapeHtml_(j.turno || '') + (j.tipo_jornada ? ' · ' + escapeHtml_(j.tipo_jornada) : '')) +
      dato('Actividad general', escapeHtml_(j.foco || '')) + dato('Avance del turno', avHtml) +
      dato('Actividades', j.en_servicio ? (j.actividades_n || 0) + ' · ' + btDur_(j.actividades_min) : '') +
      dato('Fuerza', j.en_servicio ? '👥 ' + (j.dotacion_n || 0) : '') +
      dato('Jefe', escapeHtml_(jefe ? jefe.nombre : (j.jefe_nombre || '')) + (j.jefe_telefono ? ' · ' + escapeHtml_(j.jefe_telefono) : '')) +
      dato('Reemplazantes', ree.length || '') +
      dato('Patente', escapeHtml_(j.patente || '') + (j.cambio_movil ? ' (cambio de móvil)' : '')) +
      dato('Km', j.km_inicio != null ? j.km_inicio + (j.km_fin != null ? ' → ' + j.km_fin : '') : '') +
      dato('Fundo', escapeHtml_(j.fundo_nombre || '') + (j.cod_fundo ? ' (' + escapeHtml_(j.cod_fundo) + ')' : '')) +
      dato('Coordenadas', j.lat != null ? escapeHtml_(coordGms_(j.lat, j.lng)) : '') +
      dato('Abrió', escapeHtml_(j.creado_por_nombre || '') + ' · ' + btHora_(j.creado_dispositivo_en || j.creado_en)) +
      dato('Cierre', j.cierre_en ? '🔒 ' + btHora_(j.cierre_en) + ' (manual)' : j.cerrada ? 'automático' : (j.en_servicio ? 'abierta' : '')) +
    '</div>' +
    '<h4>👥 Dotación (' + (j.dotacion || []).length + ')</h4>' +
    ((j.dotacion || []).length ? '<table class="bt-dot"><tr><th>Nombre</th><th>RUT</th><th>Teléfono</th><th>Cargo</th><th></th></tr>' +
      j.dotacion.map(p => '<tr><td>' + (p.es_jefe ? '⭐ ' : '') + escapeHtml_(p.nombre) + '</td><td>' + escapeHtml_(p.rut || '') + '</td><td>' + escapeHtml_(p.telefono || '') + '</td><td>' +
        escapeHtml_(p.cargo || '') + '</td><td>' + (p.es_reemplazo ? '<span class="bt-chip" style="--c:#B45309">Reemplazante</span>' : '') + '</td></tr>').join('') + '</table>'
      : '<div class="muted">Sin personas (no estaba en servicio).</div>') +
    (acts.length ? '<h4>🧩 Actividades (' + acts.length + ')</h4><table class="bt-dot"><tr><th>Horario</th><th>Actividad</th><th>Fundo</th><th>Fotos</th></tr>' +
      acts.map(a => { const k = btClasif_(a); return '<tr><td>' + btHora_(a.inicio) + '–' + btHora_(a.fin) + '</td><td><span class="bt-chip" style="--c:' + k.color + '">' + escapeHtml_(k.nombre) + '</span> ' +
        escapeHtml_((a.grupo || '') + ' › ' + (a.actividad || '')) + '</td><td>' + escapeHtml_(a.fundo_nombre || '') + '</td><td>' + ((a.fotos || []).length || '') + '</td></tr>'; }).join('') + '</table>' : '') +
    (j.observacion ? '<p><b>Observación:</b> ' + escapeHtml_(j.observacion) + '</p>' : '') +
    (j.cierre_observacion ? '<p><b>Observación de cierre:</b> ' + escapeHtml_(j.cierre_observacion) + '</p>' : '') +
    (btPuedeEliminar_(j, acts.length) ? '<div class="bt-ficha-pie"><button class="turnos-btn bt-btn-eliminar" data-bt-eliminar title="Eliminar esta apertura">🗑️ Eliminar apertura</button></div>' : '');
  document.getElementById('bt-ficha-modal')?.remove();
  const m = document.createElement('div');
  m.id = 'bt-ficha-modal'; m.className = 'bt-ficha-fondo';
  m.innerHTML = '<div class="bt-ficha" role="dialog" aria-modal="true">' + h + '</div>';
  const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); };
  const tecla = ev => { if (ev.key === 'Escape') cerrar(); };
  m.addEventListener('click', ev => {
    if (ev.target === m || ev.target.closest('[data-bt-cerrar]')) { cerrar(); return; }
    const be = ev.target.closest('[data-bt-eliminar]'); if (be) btEliminarApertura_(j, acts, be, cerrar);
  });
  document.addEventListener('keydown', tecla);
  document.body.appendChild(m);
}

/** 🗑️ Eliminar apertura (10-12-2026, SQL 219): el Administrador siempre (borra también actividades y fotos); el Jefe de Área /
 *  Subgerente / GRT solo si la apertura no tiene actividades. El Supervisor de empresa solo consulta. Lo valida bit_eliminar_jornada. */
function btPuedeEliminar_(j, nActs) {
  if (!j || (typeof esSupervisor_ === 'function' && esSupervisor_())) return false;
  if (typeof esAdminPerfil_ === 'function' && esAdminPerfil_()) return true;
  return esAdminOJefe_() && !(Number(j.actividades_n) || 0) && !nActs;
}
async function btEliminarApertura_(j, acts, btn, cerrar) {
  const n = Math.max(Number(j.actividades_n) || 0, acts.length);
  const txt = '¿Eliminar la apertura de ' + (j.clave_radial || j.codigo_ref || 'este recurso') + ' del ' + btFecha_(j.fecha_operativa) + '?' +
    (n ? '\n\nTambién se eliminarán sus ' + n + ' actividad(es) y sus fotos.' : '') + '\n\nQueda respaldada en la auditoría, pero desaparece de la Bitácora.';
  if (!confirm(txt)) return;
  btn.disabled = true;
  try {
    const { data, error } = await supabaseClient.rpc('bit_eliminar_jornada', { p_id: j.id });
    if (error) throw error;
    const fotos = (data && Array.isArray(data.fotos)) ? data.fotos : [];
    if (fotos.length) { try { await supabaseClient.storage.from('bit-fotos').remove(fotos); } catch (e) { /* el archivo queda en el bucket */ } }
    const s = state.bt;
    s.filas = s.filas.filter(x => x.id !== j.id); s.acts = s.acts.filter(a => a.jornada_id !== j.id);
    cerrar(); renderBitacoraWeb_();
    if (typeof mostrarToast_ === 'function') mostrarToast_('🗑️ Apertura eliminada');
  } catch (e) {
    btn.disabled = false;
    alert('No se pudo eliminar: ' + ((e && e.message) || e));
  }
}

// ── 🧩 Actividades ──────────────────────────────────────────────────────────────────────────────────────
function renderBtActividades_(cu) {
  const s = state.bt, l = btActsFiltradas_();
  const min = l.reduce((a, x) => a + (x.minutos || 0), 0);
  const porK = new Map(); l.forEach(a => { const k = btClasif_(a); const x = porK.get(k.codigo) || { k, min: 0, n: 0 }; x.min += a.minutos || 0; x.n++; porK.set(k.codigo, x); });
  document.getElementById('bt-kpis').innerHTML = btKpi_(l.length, 'Actividades', '#0F766E') + btKpi_(btDur_(min), 'Tiempo registrado', '#15803D') +
    btKpi_(new Set(l.map(a => a.recurso_id)).size, 'Recursos', '#2563EB') + btKpi_(l.filter(a => (a.fotos || []).length).length, 'Con fotos', '#7C3AED') +
    [...porK.values()].sort((a, b) => b.min - a.min).map(x => btKpi_(btDur_(x.min), (x.k.emoji || '') + ' ' + x.k.nombre + ' · ' + x.n, x.k.color)).join('');
  const est = document.getElementById('bt-estado-txt');
  if (est) est.textContent = l.length + ' de ' + s.acts.length + ' actividades · ' + btFecha_(s.desde) + ' → ' + btFecha_(s.hasta);
  if (!l.length) { cu.innerHTML = '<div class="tb-vacio">' + (s.acts.length ? 'Ninguna actividad coincide con los filtros.' : 'No hay actividades registradas en estas fechas.') + '</div>'; return; }
  const th = ['Fecha', 'Horario', 'Duración', 'Área', 'Recurso', 'Clasificación', 'Grupo', 'Actividad', 'Cant.', 'Fundo', 'Coordenadas', 'Fotos', 'Registró', 'Observación'];
  const filas = l.map(a => {
    const j = a._j, k = btClasif_(a), nf = (a.fotos || []).length;
    let h = '<tr data-bt-fila="' + escapeHtml_(a.id) + '" class="bt-fila' + (s.abierta === a.id ? ' on' : '') + '">' +
      '<td class="gr-fijo gr-ro"><b>' + btFecha_(a.fecha_operativa) + '</b></td><td class="gr-ro">' + btHora_(a.inicio) + '–' + btHora_(a.fin) + '</td><td class="gr-ro">' + btDur_(a.minutos) + '</td>' +
      '<td class="gr-ro">' + escapeHtml_(j.area || '') + '</td><td class="gr-ro"><b>' + escapeHtml_(j.clave_radial || '') + '</b><br><small>' + escapeHtml_(j.codigo_ref || '') + '</small></td>' +
      '<td class="gr-ro"><span class="bt-chip" style="--c:' + k.color + '">' + escapeHtml_((k.emoji || '') + ' ' + k.nombre) + '</span></td>' +
      '<td class="gr-ro">' + escapeHtml_((a.grupo_emoji || '') + ' ' + (a.grupo || '')) + '</td><td class="gr-ro"><b>' + escapeHtml_(a.actividad || '') + '</b></td>' +
      '<td class="gr-ro" style="text-align:center;">' + (a.cantidad > 1 ? a.cantidad : '') + '</td>' +
      '<td class="gr-ro">' + escapeHtml_(a.fundo_nombre || '') + (a.cod_fundo ? ' <small>(' + escapeHtml_(a.cod_fundo) + ')</small>' : '') + '</td>' +
      '<td class="gr-ro"><small>' + (a.lat != null ? escapeHtml_(coordGms_(a.lat, a.lng)) : '') + '</small></td>' +
      '<td class="gr-ro" style="text-align:center;">' + (nf ? '📷 ' + nf : '') + '</td>' +
      '<td class="gr-ro">' + escapeHtml_(a.creado_por_nombre || '') + '</td><td class="gr-ro" style="white-space:normal;min-width:160px;">' + escapeHtml_(a.observacion || '') + '</td></tr>';
    if (s.abierta === a.id && nf) h += '<tr class="bt-det"><td colspan="' + th.length + '"><div class="bt-det-in"><div class="bt-fotos" id="bt-fotos-' + escapeHtml_(a.id) + '">Cargando fotos…</div></div></td></tr>';
    return h;
  }).join('');
  cu.innerHTML = '<div class="gr-tabla-wrap"><table class="gr-tabla bt-tabla"><thead><tr>' + th.map((t, i) => '<th' + (i === 0 ? ' class="gr-fijo"' : '') + '>' + t + '</th>').join('') + '</tr></thead><tbody>' + filas + '</tbody></table></div>' +
    '<div class="muted" style="font-size:11.5px;margin:6px 2px;">Toca una actividad con 📷 para ver sus fotos.</div>';
  const ab = l.find(a => a.id === s.abierta && (a.fotos || []).length);
  if (ab) btCargarFotos_(ab);
}
// Fotos del bucket privado bit-fotos con URL firmada (1 h)
async function btCargarFotos_(a) {
  const c = document.getElementById('bt-fotos-' + a.id); if (!c) return;
  try {
    const { data, error } = await supabaseClient.storage.from('bit-fotos').createSignedUrls(a.fotos.map(f => f.storage_path), 3600);
    if (error) throw error;
    c.innerHTML = (data || []).filter(d => d.signedUrl).map(d => '<a href="' + escapeHtml_(d.signedUrl) + '" target="_blank" rel="noopener"><img src="' + escapeHtml_(d.signedUrl) + '" alt="Foto de la actividad"></a>').join('') || 'Sin fotos disponibles.';
  } catch (e) { c.textContent = 'No se pudieron cargar las fotos: ' + ((e && e.message) || e); }
}

// ── 🗺️ Mapa ────────────────────────────────────────────────────────────────────────────────────────────
function renderBtMapa_(cu) {
  const s = state.bt, l = btActsFiltradas_().filter(a => a.lat != null && a.lng != null);
  const ap = btFiltradas_().filter(j => j.lat != null && j.lng != null);
  const porK = new Map(); l.forEach(a => { const k = btClasif_(a); porK.set(k.codigo, Object.assign({ n: (porK.get(k.codigo) || { n: 0 }).n + 1 }, k)); });
  document.getElementById('bt-kpis').innerHTML = btKpi_(l.length, 'Actividades con ubicación', '#0F766E') + btKpi_(ap.length, 'Aperturas con ubicación', '#2563EB') +
    [...porK.values()].map(k => btKpi_(k.n, (k.emoji || '') + ' ' + k.nombre, k.color)).join('');
  const est = document.getElementById('bt-estado-txt');
  if (est) est.textContent = btFecha_(s.desde) + ' → ' + btFecha_(s.hasta) + (s.recurso ? ' · ruta asignada del recurso' : ' · elige un recurso para ver su ruta');
  if (s.verVivo === undefined) { s.verVivo = true; s.verRutas = false; }
  if (s.verGuiados === undefined) s.verGuiados = true;
  cu.innerHTML = '<div class="bt-mapa-ops"><label><input type="checkbox" id="bt-vivo"' + (s.verVivo ? ' checked' : '') + '> 📡 Ubicación en vivo de hoy (se actualiza cada 20 s)</label>' +
      '<label><input type="checkbox" id="bt-rutas"' + (s.verRutas ? ' checked' : '') + '> ━ Rutas asignadas de todos los recursos filtrados</label>' +
      '<label><input type="checkbox" id="bt-guiados"' + (s.verGuiados ? ' checked' : '') + '> 🧭 Patrullajes guiados (% de la ruta)</label><span id="bt-vivo-txt" class="muted"></span><span id="bt-guiados-txt" class="muted"></span></div>' +
    '<div id="bt-mapa" style="flex:1;min-height:420px;border-radius:12px;border:1px solid var(--border);"></div>' +
    '<div class="muted" style="font-size:11.5px;margin:6px 2px;">● Actividad (color por clasificación) · ◆ Apertura · ━ Ruta asignada (escenario Normal del copamiento) · ' +
      '<span class="bt-vivo-ley"></span> Recurso en movimiento (última ubicación; gris si lleva más de 15 min sin enviar) · ┅ Recorrido del día.</div>';
  document.getElementById('bt-vivo').onchange = e => { s.verVivo = e.target.checked; renderBitacoraWeb_(); };
  document.getElementById('bt-rutas').onchange = e => { s.verRutas = e.target.checked; renderBitacoraWeb_(); };
  document.getElementById('bt-guiados').onchange = e => { s.verGuiados = e.target.checked; renderBitacoraWeb_(); };
  if (typeof L === 'undefined') { document.getElementById('bt-mapa').innerHTML = '<div class="tb-vacio">El mapa no está disponible.</div>'; return; }
  if (s.mapa) { try { s.mapa.remove(); } catch (e) {} }
  const map = s.mapa = L.map('bt-mapa', { attributionControl: false }).setView([-37.8, -72.7], 8);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 18 }).addTo(map);
  map.invalidateSize();
  const lim = [];
  ap.forEach(j => {
    L.marker([j.lat, j.lng], { icon: L.divIcon({ className: '', html: '<div class="bt-rombo"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }) }).addTo(map)
      .bindPopup('<b>◆ Apertura ' + escapeHtml_(j.clave_radial || '') + '</b><br>' + btFecha_(j.fecha_operativa) + ' · ' + escapeHtml_(j.turno || '') + '<br>' + escapeHtml_(j.area || '') +
        (j.fundo_nombre ? '<br>🌲 ' + escapeHtml_(j.fundo_nombre) : '') + '<br>' + escapeHtml_(coordGms_(j.lat, j.lng)));
    lim.push([j.lat, j.lng]);
  });
  l.forEach(a => {
    const k = btClasif_(a), j = a._j;
    L.circleMarker([a.lat, a.lng], { radius: 7, color: '#fff', weight: 2, fillColor: k.color, fillOpacity: .95 }).addTo(map)
      .bindPopup('<b>' + escapeHtml_((k.emoji || '') + ' ' + k.nombre + ' › ' + (a.grupo || '')) + '</b><br>' + escapeHtml_(a.actividad || '') + '<br>' +
        escapeHtml_((j.clave_radial || '') + ' · ' + btFecha_(a.fecha_operativa) + ' ' + btHora_(a.inicio) + '–' + btHora_(a.fin)) +
        (a.fundo_nombre ? '<br>🌲 ' + escapeHtml_(a.fundo_nombre) : '') + '<br>' + escapeHtml_(coordGms_(a.lat, a.lng)));
    lim.push([a.lat, a.lng]);
  });
  const ajustar = () => { if (lim.length) map.fitBounds(lim, { padding: [30, 30], maxZoom: 15, animate: false }); };
  ajustar();
  if (s.verVivo) btVivo_(map);
  if (s.verRutas && !s.recurso) btRutasTodas_(map, lim, ajustar);
  if (s.verGuiados) btGuiados_(map);
  if (s.recurso) {
    supabaseClient.rpc('bit_ruta_recurso', { p_recurso: s.recurso }).then(({ data, error }) => {
      if (error || !data || s.mapa !== map) return;
      const rf = (data.rutas && data.rutas.features) || [];
      if (!rf.length) { if (est) est.textContent += ' · sin ruta asignada'; return; }
      const capa = L.geoJSON(data.rutas, { style: { color: '#1D4ED8', weight: 5, opacity: .85 } }).addTo(map)
        .bindTooltip('Ruta asignada' + ((data.fundos || []).length ? ' · fundos: ' + data.fundos.map(f => (f.nombre || '') + ' (' + (f.cod_fundo || '') + ')').join(', ') : ''), { sticky: true });
      try { const b = capa.getBounds(); lim.push(b.getSouthWest(), b.getNorthEast()); ajustar(); } catch (e) {}
    });
  }
}

// 📡 Ubicación en vivo (SQL 195, bit_mapa_jornada): última posición y recorrido del día de cada recurso que se ve.
// Se repite cada 20 s mientras el mapa siga abierto (si se cambia de vista o se repinta el mapa, la vuelta anterior se corta sola).
function btHace_(ts) { const m = Math.round((Date.now() - new Date(ts).getTime()) / 60000); return m < 1 ? 'recién' : m < 60 ? 'hace ' + m + ' min' : 'hace ' + btDur_(m); }
async function btVivo_(map) {
  const s = state.bt, txt = document.getElementById('bt-vivo-txt');
  let capa = null;
  const vuelta = async () => {
    if (s.mapa !== map || !s.verVivo || state.vistaActual !== 'bitacoramapa') return;
    const { data, error } = await supabaseClient.rpc('bit_mapa_jornada', { p_fecha: btDiaISO_(0) });
    if (s.mapa !== map) return;
    if (error) { if (txt) txt.textContent = /bit_mapa_jornada|schema cache|does not exist/i.test(error.message) ? '· falta el SQL 195' : '· ' + error.message; return; }
    if (capa) map.removeLayer(capa);
    capa = L.layerGroup().addTo(map);
    const recs = (data.recursos || []).filter(r => esRecursoSupervisado_(r.id) && btEnArea_(s, r.area) && (!s.tipo || r.tipo_codigo === s.tipo) && (!s.recurso || r.id === s.recurso));
    let enVivo = 0;
    recs.forEach(r => {
      const ras = (r.rastro || []).map(p => [p[0], p[1]]);
      if (ras.length > 1) L.polyline(ras, { color: '#F97316', weight: 3, opacity: .85, dashArray: '6 6' }).addTo(capa);
      const u = r.ultima; if (!u) return;
      const viejo = Date.now() - new Date(u.fecha).getTime() > 15 * 60000;
      if (!viejo) enVivo++;
      L.marker([u.lat, u.lng], { zIndexOffset: 1000, icon: L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13],
        html: '<div class="bt-vivo' + (viejo ? ' viejo' : '') + '"><span>' + (BT_TIPOS[r.tipo_codigo] || '📍').split(' ')[0] + '</span></div>' }) }).addTo(capa)
        .bindTooltip(escapeHtml_((r.clave || r.codigo || '') + ' · ' + btHace_(u.fecha)), { direction: 'top', offset: [0, -12] })
        .bindPopup('<b>📡 ' + escapeHtml_(r.clave || r.codigo || '') + '</b><br>' + escapeHtml_([btTipoTxt_(r.tipo_codigo), r.empresa, r.area].filter(Boolean).join(' · ')) +
          '<br>Última ubicación: ' + btHora_(u.fecha) + ' (' + btHace_(u.fecha) + ')' + (u.velocidad != null ? ' · ' + Math.round(u.velocidad * 3.6) + ' km/h' : '') +
          (r.jornada ? '<br>' + escapeHtml_((r.jornada.estado_emoji || '') + ' ' + (r.jornada.estado || '') + (r.jornada.turno ? ' · ' + r.jornada.turno : '')) : '') +
          (r.jornada && r.jornada.jefe ? '<br>⭐ ' + escapeHtml_(r.jornada.jefe) + (r.jornada.jefe_telefono ? ' · 📞 ' + escapeHtml_(r.jornada.jefe_telefono) : '') : '') +
          '<br>' + escapeHtml_(coordGms_(u.lat, u.lng)));
    });
    if (txt) txt.textContent = '· ' + enVivo + ' en movimiento · ' + recs.filter(r => r.ultima).length + ' con ubicación hoy · ' + new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
    setTimeout(vuelta, 20000);
  };
  vuelta();
}
// 🧭 Patrullajes guiados de la App Bitácora (SQL 200, bit_patrullaje): recorrido del GPS en verde y el % de la ruta asignada que cubrió
async function btGuiados_(map) {
  const s = state.bt, txt = document.getElementById('bt-guiados-txt');
  let q = supabaseClient.from('bit_patrullaje').select('id, recurso_id, fecha_operativa, inicio, fin, km_ruta, km_recorrido, pct_ruta, fuera_ruta_n, rastro')
    .gte('fecha_operativa', s.desde).lte('fecha_operativa', s.hasta).order('inicio').limit(500);
  if (s.recurso) q = q.eq('recurso_id', s.recurso);
  const { data, error } = await q;
  if (s.mapa !== map) return;
  if (error) { if (txt) txt.textContent = /bit_patrullaje|schema cache|does not exist/i.test(error.message) ? ' · 🧭 falta el SQL 200' : ' · 🧭 ' + error.message; return; }
  const porId = new Map(s.recursos.map(r => [r.id, r]));
  const l = (data || []).filter(p => { const r = porId.get(p.recurso_id); return !r || (btEnArea_(s, r.area) && (!s.tipo || r.tipo_codigo === s.tipo)); });
  const capa = L.layerGroup().addTo(map);
  l.forEach(p => {
    const r = porId.get(p.recurso_id) || {}, pct = Number(p.pct_ruta) || 0;
    const col = pct >= 80 ? '#16A34A' : pct >= 50 ? '#D97706' : '#DC2626';
    const pop = '<b>🧭 Patrullaje guiado · ' + escapeHtml_(r.clave_radial || r.codigo_ref || '') + '</b><br>' + btFecha_(p.fecha_operativa) + ' · ' + btHora_(p.inicio) + '–' + btHora_(p.fin) +
      '<br><b style="color:' + col + '">' + String(Math.round(pct * 10) / 10).replace('.', ',') + ' % de la ruta recorrida</b>' +
      (p.km_ruta != null ? '<br>Ruta ' + String(p.km_ruta).replace('.', ',') + ' km · andados ' + String(p.km_recorrido || 0).replace('.', ',') + ' km' : '') +
      (p.fuera_ruta_n ? '<br>⚠️ Se salió de la ruta ' + p.fuera_ruta_n + ' vez' + (p.fuera_ruta_n > 1 ? 'es' : '') : '');
    if (p.rastro && p.rastro.type) L.geoJSON(p.rastro, { style: { color: col, weight: 4, opacity: .9 } }).addTo(capa).bindPopup(pop).bindTooltip('🧭 ' + escapeHtml_(r.clave_radial || '') + ' · ' + Math.round(pct) + ' %', { sticky: true });
  });
  if (txt) txt.textContent = ' · 🧭 ' + l.length + ' patrullaje' + (l.length === 1 ? '' : 's') + ' guiado' + (l.length === 1 ? '' : 's') +
    (l.length ? ' · promedio ' + Math.round(l.reduce((a, p) => a + (Number(p.pct_ruta) || 0), 0) / l.length) + ' % de la ruta' : '');
}
// ━ Rutas asignadas de los recursos filtrados (sin elegir uno): de a 6 consultas a la vez, como máximo 60 recursos
async function btRutasTodas_(map, lim, ajustar) {
  const s = state.bt, txt = document.getElementById('bt-vivo-txt');
  const ids = [...new Set(btFiltradas_().map(j => j.recurso_id))];
  const lista = (ids.length ? ids : s.recursos.filter(r => btEnArea_(s, r.area) && (!s.tipo || r.tipo_codigo === s.tipo)).map(r => r.id)).slice(0, 60);
  let n = 0;
  for (let i = 0; i < lista.length; i += 6) {
    const res = await Promise.all(lista.slice(i, i + 6).map(id => supabaseClient.rpc('bit_ruta_recurso', { p_recurso: id }).then(r => ({ id, r }), () => ({ id, r: {} }))));
    if (s.mapa !== map) return;
    res.forEach(({ id, r }) => {
      const d = r && r.data, rf = d && d.rutas && d.rutas.features;
      if (!rf || !rf.length) return;
      n++;
      const rec = s.recursos.find(x => x.id === id) || {};
      L.geoJSON(d.rutas, { style: { color: '#1D4ED8', weight: 4, opacity: .7 } }).addTo(map)
        .bindTooltip('━ ' + escapeHtml_(rec.clave_radial || rec.codigo_ref || 'Recurso') + ((d.fundos || []).length ? ' · fundos: ' + escapeHtml_(d.fundos.map(f => (f.nombre || '') + ' (' + (f.cod_fundo || '') + ')').join(', ')) : ''), { sticky: true });
    });
  }
  if (s.mapa === map && txt && !s.verVivo) txt.textContent = '· ' + n + ' rutas asignadas' + (lista.length >= 60 ? ' (primeros 60 recursos)' : '');
}

// ── 📊 Indicadores ──────────────────────────────────────────────────────────────────────────────────────
// Días de turno sin apertura: según el calendario del copamiento que entrega bit_mis_recursos (ventana hoy −7 … hoy + 14)
// 13-12-2026: cada recurso y día del rango (hasta hoy) SIN apertura, ya en operación (desde su fecha de inicio). deTurno = el calendario
// del copamiento lo tiene de turno ese día (bit_mis_recursos trae los turnos de hoy −7 … hoy + 14; antes de eso queda como sin turno).
// Con Abiertas + Cerradas + Sin servicio + Sin iniciar suma el total de recursos de cada día (pedido del usuario).
function btSumarDia_(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function btSinApertura_() {
  const s = state.bt, hoy = btDiaISO_(0), conAp = new Set(s.filas.map(j => j.recurso_id + '|' + j.fecha_operativa)), out = [], dias = [];
  for (let f = s.desde; f && f <= s.hasta && f <= hoy && dias.length < 400; f = btSumarDia_(f, 1)) dias.push(f);
  s.recursos.filter(r => btEnArea_(s, r.area) && btEnEmpresa_(s, btEmpresaRec_(r)) && (!s.tipo || r.tipo_codigo === s.tipo)).forEach(r => {
    const ini = btIniOp_(r), turnos = new Set((r.dias_de_turno || []).map(d => String(d).slice(0, 10)));
    dias.forEach(f => { if ((!ini || f >= ini) && !conAp.has(r.id + '|' + f)) out.push({ r, f, deTurno: turnos.has(f) }); });
  });
  return out;
}
// Días de turno sin apertura (Indicadores): los de btSinApertura_ que el calendario tenía de turno
function btFaltantes_() { return btSinApertura_().filter(x => x.deTurno); }
// Fecha de inicio de operación del recurso ('YYYY-MM-DD' o '' si no tiene: se considera en operación)
function btIniOp_(r) {
  const f = String((r && r.fecha_inicio_operacion) || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : '';
}
// Recursos que aún no inician operación al último día del rango (o a hoy, si el rango llega más allá) y sin apertura en el rango
function btSinIniciar_() {
  const s = state.bt, hoy = btDiaISO_(0), ref = s.hasta < hoy ? s.hasta : hoy, conAp = new Set(s.filas.map(j => j.recurso_id));
  return s.recursos.filter(r => btEnArea_(s, r.area) && btEnEmpresa_(s, btEmpresaRec_(r)) && (!s.tipo || r.tipo_codigo === s.tipo) &&
    btIniOp_(r) > ref && !conAp.has(r.id));
}
function btIndicadores_() {
  const s = state.bt, ap = btFiltradas_({ todo: true }), acts = btActsFiltradas_({ todo: true }), falt = btFaltantes_();
  const kls = s.kls.length ? s.kls.map(k => ({ codigo: k.codigo, nombre: k.nombre, emoji: k.emoji, color: k.color })) : [];
  const fila = () => ({ ap: 0, serv: 0, av: [], al100: 0, min: 0, n: 0, falt: 0, porK: {}, dias: new Set(), ult: '' });
  const porArea = new Map(), porRec = new Map();
  const de = (m, k, extra) => { if (!m.has(k)) m.set(k, Object.assign(fila(), extra)); return m.get(k); };
  ap.forEach(j => {
    [de(porArea, j.area || 'Sin área', { nombre: j.area || 'Sin área' }), de(porRec, j.recurso_id, { nombre: j.clave_radial || j.codigo_ref, area: j.area, tipo: j.tipo_codigo })].forEach(x => {
      x.ap++; if (j.en_servicio) { x.serv++; if (j.avance_pct != null) x.av.push(j.avance_pct); if (j.avance_pct >= 100) x.al100++; }
      x.dias.add(j.fecha_operativa); if (j.fecha_operativa > x.ult) x.ult = j.fecha_operativa;
    });
  });
  acts.forEach(a => {
    const j = a._j, k = btClasif_(a);
    [de(porArea, j.area || 'Sin área', { nombre: j.area || 'Sin área' }), de(porRec, a.recurso_id, { nombre: j.clave_radial || j.codigo_ref, area: j.area, tipo: j.tipo_codigo })].forEach(x => {
      x.min += a.minutos || 0; x.n++; x.porK[k.codigo] = (x.porK[k.codigo] || 0) + (a.minutos || 0);
      if (!kls.some(z => z.codigo === k.codigo)) kls.push(k);
    });
  });
  falt.forEach(({ r }) => {
    de(porArea, r.area || 'Sin área', { nombre: r.area || 'Sin área' }).falt++;
    de(porRec, r.id, { nombre: r.clave_radial || r.codigo_ref, area: r.area, tipo: r.tipo_codigo }).falt++;
  });
  return { ap, acts, falt, kls, porArea, porRec };
}
const btProm_ = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
function btBarraK_(x, kls) {
  if (!x.min) return '<small class="muted">—</small>';
  return '<div class="bt-barra" title="' + escapeHtml_(kls.filter(k => x.porK[k.codigo]).map(k => k.nombre + ': ' + btDur_(x.porK[k.codigo])).join(' · ')) + '">' +
    kls.filter(k => x.porK[k.codigo]).map(k => '<i style="width:' + (100 * x.porK[k.codigo] / x.min) + '%;background:' + k.color + '"></i>').join('') + '</div>';
}
function renderBtIndicadores_(cu) {
  const s = state.bt, I = btIndicadores_();
  const serv = I.ap.filter(j => j.en_servicio), av = btProm_(serv.filter(j => j.avance_pct != null).map(j => j.avance_pct));
  const minTot = I.acts.reduce((a, x) => a + (x.minutos || 0), 0);
  document.getElementById('bt-kpis').innerHTML = btKpi_(I.ap.length, 'Aperturas', '#0F766E') + btKpi_(I.falt.length, 'De turno sin apertura', '#DC2626') +
    btKpi_(av != null ? av + ' %' : '—', 'Avance promedio del turno', '#D97706') + btKpi_(serv.filter(j => j.avance_pct >= 100).length + ' de ' + serv.length, 'Turnos al 100 %', '#16A34A') +
    btKpi_(btDur_(minTot), 'Horas registradas', '#2563EB') + btKpi_(I.acts.length, 'Actividades', '#7C3AED');
  const est = document.getElementById('bt-estado-txt');
  if (est) est.textContent = btFecha_(s.desde) + ' → ' + btFecha_(s.hasta) + ' · «sin apertura» según el calendario de turnos (hasta 7 días atrás)';
  const minK = {}; I.acts.forEach(a => { const k = btClasif_(a); minK[k.codigo] = (minK[k.codigo] || 0) + (a.minutos || 0); });
  const maxK = Math.max(1, ...Object.values(minK));
  let h = '<div class="bt-ind"><div class="bt-ind-caja"><h4>⏱️ Horas por clasificación</h4>' + (I.kls.filter(k => minK[k.codigo]).map(k =>
      '<div class="bt-hbar"><span>' + escapeHtml_((k.emoji || '') + ' ' + k.nombre) + '</span><div><i style="width:' + (100 * minK[k.codigo] / maxK) + '%;background:' + k.color + '"></i></div><b>' + btDur_(minK[k.codigo]) +
      '</b><small>' + Math.round(100 * minK[k.codigo] / (minTot || 1)) + ' %</small></div>').join('') || '<div class="muted">Sin actividades en el período.</div>') + '</div>';
  // Por área
  const areas = [...I.porArea.values()].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  h += '<div class="bt-ind-caja"><h4>🧭 Por área</h4><table class="bt-dot bt-ind-t"><tr><th>Área</th><th>Aperturas</th><th>En servicio</th><th>Sin apertura</th><th>Avance prom.</th><th>Al 100 %</th><th>Horas</th><th>Actividades</th><th>Horas por clasificación</th></tr>' +
    areas.map(x => { const p = btProm_(x.av); return '<tr><td><b>' + escapeHtml_(x.nombre) + '</b></td><td>' + x.ap + '</td><td>' + x.serv + '</td><td>' + (x.falt ? '<span class="bt-chip" style="--c:#DC2626">' + x.falt + '</span>' : '0') + '</td>' +
      '<td>' + (p != null ? btBarraAv_(p) : '—') + '</td><td>' + x.al100 + '</td><td>' + btHoras_(x.min) + '</td><td>' + x.n + '</td><td style="min-width:160px;">' + btBarraK_(x, I.kls) + '</td></tr>'; }).join('') + '</table></div>';
  // Por recurso (los de menor avance primero)
  const recs = [...I.porRec.values()].sort((a, b) => (btProm_(a.av) ?? -1) - (btProm_(b.av) ?? -1) || b.falt - a.falt || String(a.nombre).localeCompare(String(b.nombre), 'es', { numeric: true }));
  h += '<div class="bt-ind-caja"><h4>🚒 Por recurso <small class="muted">(menor avance primero)</small></h4><table class="bt-dot bt-ind-t"><tr><th>Recurso</th><th>Área</th><th>Tipo</th><th>Días con apertura</th><th>Días sin apertura</th><th>Avance prom.</th><th>Al 100 %</th><th>Horas</th><th>Actividades</th><th>Última apertura</th><th>Horas por clasificación</th></tr>' +
    recs.map(x => { const p = btProm_(x.av); return '<tr><td><b>' + escapeHtml_(x.nombre || '') + '</b></td><td>' + escapeHtml_(x.area || '') + '</td><td>' + escapeHtml_(btTipoTxt_(x.tipo)) + '</td><td>' + x.dias.size + '</td>' +
      '<td>' + (x.falt ? '<span class="bt-chip" style="--c:#DC2626">' + x.falt + '</span>' : '0') + '</td><td>' + (p != null ? btBarraAv_(p) : '—') + '</td><td>' + x.al100 + '</td><td>' + btHoras_(x.min) + '</td><td>' + x.n + '</td>' +
      '<td>' + btFecha_(x.ult) + '</td><td style="min-width:160px;">' + btBarraK_(x, I.kls) + '</td></tr>'; }).join('') + '</table></div>';
  // Faltantes
  if (I.falt.length) h += '<div class="bt-ind-caja"><h4>⚠️ De turno sin apertura (' + I.falt.length + ')</h4><table class="bt-dot bt-ind-t"><tr><th>Fecha</th><th>Recurso</th><th>Área</th><th>Tipo</th><th>Horario</th></tr>' +
    I.falt.sort((a, b) => b.f.localeCompare(a.f) || String(a.r.area).localeCompare(String(b.r.area), 'es')).map(({ r, f }) => '<tr><td>' + btFecha_(f) + '</td><td><b>' + escapeHtml_(r.clave_radial || r.codigo_ref || '') + '</b></td><td>' +
      escapeHtml_(r.area || '') + '</td><td>' + escapeHtml_(btTipoTxt_(r.tipo_codigo)) + '</td><td>' + escapeHtml_(r.horario || '') + '</td></tr>').join('') + '</table></div>';
  h += '<div class="bt-ind-caja"><small class="muted">Leyenda: ' + I.kls.map(k => '<span style="color:' + k.color + '">■</span> ' + escapeHtml_(k.nombre)).join(' · ') + '</small></div></div>';
  cu.innerHTML = h;
}
function btBarraAv_(p) { return '<div class="bt-av" style="width:90px;display:inline-block;vertical-align:middle;"><i style="width:' + p + '%;background:' + (p >= 100 ? '#16A34A' : p >= 50 ? '#D97706' : '#DC2626') + '"></i></div> <small>' + p + ' %</small>'; }

// ── ⬇️ Excel ────────────────────────────────────────────────────────────────────────────────────────────
async function descargarBitacoraExcel_() {
  const s = state.bt, v = s.vista;
  let XLSX; try { XLSX = await tbCargarSheetJs_(); } catch (e) { return mostrarToast_(e.message); }
  const wb = XLSX.utils.book_new();
  const hoja = (filas, nombre, vacio) => {
    const h = XLSX.utils.json_to_sheet(filas.length ? filas : [{ '': vacio }]);
    if (filas.length) h['!cols'] = Object.keys(filas[0]).map(k => ({ wch: Math.min(40, Math.max(10, k.length + 2)) }));
    XLSX.utils.book_append_sheet(wb, h, nombre);
  };
  const sufijo = s.desde + '_a_' + s.hasta + '.xlsx';
  if (v === 'bitacoraact') {
    const l = btActsFiltradas_();
    if (!l.length) return mostrarToast_('No hay actividades para descargar con estos filtros.');
    hoja(l.map(a => { const j = a._j, k = btClasif_(a); return {
      'Fecha': btFecha_(a.fecha_operativa), 'Inicio': btHora_(a.inicio), 'Término': btHora_(a.fin), 'Minutos': a.minutos || 0,
      'Subgerencia': j.subgerencia || '', 'Área': j.area || '', 'Clave radial': j.clave_radial || '', 'Código': j.codigo_ref || '', 'Tipo': btTipoTxt_(j.tipo_codigo), 'Empresa': j.empresa || '',
      'Clasificación': k.nombre, 'Grupo': a.grupo || '', 'Código actividad': a.actividad_codigo || '', 'Actividad': a.actividad || '', 'Cantidad': a.cantidad || 1,
      'Fundo': a.fundo_nombre || '', 'Código fundo': a.cod_fundo || '', 'Latitud': a.lat != null ? Number(a.lat.toFixed(6)) : '', 'Longitud': a.lng != null ? Number(a.lng.toFixed(6)) : '',
      'Coordenadas (GMS)': a.lat != null ? coordGms_(a.lat, a.lng) : '', 'Fotos': (a.fotos || []).length, 'Registró': a.creado_por_nombre || '', 'Observación': a.observacion || '' }; }), 'Actividades', '');
    const porRec = new Map();
    l.forEach(a => { const j = a._j, x = porRec.get(a.recurso_id) || { 'Clave radial': j.clave_radial || '', 'Área': j.area || '', 'Tipo': btTipoTxt_(j.tipo_codigo), 'Actividades': 0, 'Horas': 0 }; x['Actividades']++; x['Horas'] = Math.round((x['Horas'] + (a.minutos || 0) / 60) * 10) / 10; const k = btClasif_(a); x['Horas ' + k.nombre] = Math.round(((x['Horas ' + k.nombre] || 0) + (a.minutos || 0) / 60) * 10) / 10; porRec.set(a.recurso_id, x); });
    hoja([...porRec.values()], 'Resumen por recurso', '');
    XLSX.writeFile(wb, 'bitacora_actividades_' + sufijo);
    return;
  }
  if (v === 'bitacoraind') {
    const I = btIndicadores_();
    const filaInd = x => { const p = btProm_(x.av), o = { 'Aperturas': x.ap, 'En servicio': x.serv, 'De turno sin apertura': x.falt, 'Avance promedio (%)': p != null ? p : '', 'Turnos al 100 %': x.al100, 'Horas registradas': btHoras_(x.min), 'Actividades': x.n };
      I.kls.forEach(k => { o['Horas ' + k.nombre] = btHoras_(x.porK[k.codigo] || 0); }); return o; };
    hoja([...I.porArea.values()].map(x => Object.assign({ 'Área': x.nombre }, filaInd(x))), 'Por área', '');
    hoja([...I.porRec.values()].map(x => Object.assign({ 'Recurso': x.nombre, 'Área': x.area || '', 'Tipo': btTipoTxt_(x.tipo), 'Días con apertura': x.dias.size, 'Última apertura': btFecha_(x.ult) }, filaInd(x))), 'Por recurso', '');
    hoja(I.falt.map(({ r, f }) => ({ 'Fecha': btFecha_(f), 'Recurso': r.clave_radial || r.codigo_ref || '', 'Código': r.codigo_ref || '', 'Área': r.area || '', 'Tipo': btTipoTxt_(r.tipo_codigo), 'Horario': r.horario || '' })), 'Sin apertura', 'Todos los recursos de turno abrieron su jornada');
    XLSX.writeFile(wb, 'bitacora_indicadores_' + sufijo);
    return;
  }
  const l = btFiltradas_();
  if (!l.length) return mostrarToast_('No hay aperturas para descargar con estos filtros.');
  hoja(l.map(j => {
    const jefe = btJefe_(j);
    return {
      'Fecha': btFecha_(j.fecha_operativa), 'Subgerencia': j.subgerencia || '', 'Área': j.area || '',
      'Clave radial': j.clave_radial || '', 'Código': j.codigo_ref || '', 'Tipo': btTipoTxt_(j.tipo_codigo) || j.tipo_recurso || '',
      'Empresa': j.empresa || '', 'Estado del día': j.estado || '', 'Situación': j.en_servicio ? (j.cerrada ? 'Cerrada' : 'Abierta') : '',
      'Turno': j.turno_codigo ? j.turno_codigo + ' · ' + (j.turno || '') : '', 'Jornada': j.tipo_jornada || '', 'Actividad general': j.foco || '',
      'Avance del turno (%)': j.en_servicio && j.avance_pct != null ? j.avance_pct : '', 'N° actividades': j.en_servicio ? (j.actividades_n || 0) : '',
      'Horas registradas': j.en_servicio ? btHoras_(j.actividades_min) : '', 'Registrado hasta': j.actividades_hasta ? btHora_(j.actividades_hasta) : '',
      'Fuerza (personas)': j.dotacion_n || 0, 'Jefe': jefe ? jefe.nombre : (j.jefe_nombre || ''), 'Teléfono jefe': j.jefe_telefono || (jefe && jefe.telefono) || '',
      'Reemplazantes': btReemplazantes_(j).map(p => p.nombre).join(', '),
      'Patente': j.patente || '', 'Cambio de móvil': j.cambio_movil ? 'Sí' : '', 'Km inicial': j.km_inicio != null ? j.km_inicio : '', 'Km final': j.km_fin != null ? j.km_fin : '',
      'Fundo': j.fundo_nombre || '', 'Código fundo': j.cod_fundo || '',
      'Latitud': j.lat != null ? Number(j.lat.toFixed(6)) : '', 'Longitud': j.lng != null ? Number(j.lng.toFixed(6)) : '',
      'Coordenadas (GMS)': j.lat != null ? coordGms_(j.lat, j.lng) : '',
      'Inicio turno': j.inicio_programado ? btHora_(j.inicio_programado) : '', 'Fin turno': j.fin_programado ? btHora_(j.fin_programado) : '',
      'Abrió': j.creado_por_nombre || '', 'Hora apertura': btHora_(j.creado_dispositivo_en || j.creado_en),
      'Cierre': j.cierre_en ? 'Manual ' + btHora_(j.cierre_en) : (j.cerrada ? 'Automático' : ''), 'Cerró': j.cierre_por_nombre || '',
      'Observación': j.observacion || '', 'Observación de cierre': j.cierre_observacion || '', 'Origen': j.origen || ''
    };
  }), 'Aperturas', '');
  const personal = [];
  l.forEach(j => (j.dotacion || []).forEach(p => personal.push({
    'Fecha': btFecha_(j.fecha_operativa), 'Área': j.area || '', 'Clave radial': j.clave_radial || '', 'Código': j.codigo_ref || '',
    'Tipo': btTipoTxt_(j.tipo_codigo) || j.tipo_recurso || '', 'Empresa': j.empresa || '',
    'Nombre': p.nombre || '', 'RUT': p.rut || '', 'Teléfono': p.telefono || '', 'Cargo': p.cargo || '',
    'Jefe': p.es_jefe ? 'Sí' : '', 'Reemplazante': p.es_reemplazo ? 'Sí' : '', 'Turno': j.turno || '', 'Fundo': j.fundo_nombre || ''
  })));
  hoja(personal, 'Personal', 'Sin personal en las aperturas filtradas');
  XLSX.writeFile(wb, 'bitacora_aperturas_' + sufijo);
}
