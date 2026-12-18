/* ==================== 👥 TURNOS DE GESTORES DE RELACIONAMIENTO (Planificador CMPC ▾, 20-10-2026, SQL 134 · 21-11-2026, SQL 185) ====================
 * Cada área de relacionamiento programa a sus gestores (gestores_relacionamiento.area, puede traer varias « / »).
 * 21-11-2026 (SQL 185):
 *   · Se ve la TEMPORADA completa (Noviembre → Marzo desde el 28-11-2026; antes Dic → Mar) y solo los días que se programan: SÁBADOS,
 *     DOMINGOS y FERIADOS (tabla feriados). Pinceles: solo «Turno» y «Borrar» (TG_PINCELES).
 *   · Días anteriores a hoy: bloqueados 🔒 (solo el Administrador los cambia).
 *   · Programan: Administrador, el JEFE DE ÁREA del área (no Subgerentes ni GRT) y el DELEGADO DE PREVENCIÓN del área
 *     (Administración › 🦺 Delegados de prevención). A quien no puede editar se le indica a qué delegado informar.
 *   La base valida lo mismo (gestor_turno_editable_). Pincel: clic o arrastre; doble clic = horario y observación; se guarda solo. */
const TG_ESTADOS = {
  turno: { t: 'Turno', l: 'T', bg: '#16A34A', fg: '#fff' },
  libre: { t: 'Libre', l: 'L', bg: '#E2E8F0', fg: '#475569' },
  vacaciones: { t: 'Vacaciones', l: 'V', bg: '#2563EB', fg: '#fff' },
  licencia: { t: 'Licencia', l: 'LM', bg: '#DC2626', fg: '#fff' },
  capacitacion: { t: 'Capacitación', l: 'C', bg: '#7C3AED', fg: '#fff' },
};
// 28-11-2026 (pedido del usuario): solo se programan TURNOS (pincel «Turno» + «Borrar»). Los demás estados se dejan aquí únicamente para MOSTRAR
// los días que ya se guardaron con ellos (no hay pincel para crearlos).
const TG_PINCELES = ['turno'];
// [año +, mes]: Nov y Dic del año T, Ene–Mar del año T+1 (28-11-2026: se sumó noviembre)
const TG_MESES_TEMPORADA = [[0, 10], [0, 11], [1, 0], [1, 1], [1, 2]];
const TG_MES_NOMBRE = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
state.tg = { temporada: null, area: '', pincel: 'turno', turnos: {}, feriados: {}, listeners: false, sinSql: false, pendientes: new Map(), timer: null, pintando: false };
/** Temporada vigente = año de su Diciembre (Abr–Dic → este año; Ene–Mar → el anterior). */
function tgTemporadaActual_() { const h = new Date(); return h.getMonth() >= 3 ? h.getFullYear() : h.getFullYear() - 1; }
function puedeTurnosGestores_() { return esAdminOJefe_() || !!state.esDelegadoPrev; }
function tgAreasDe_(g) { return String((g && g.area) || '').split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean); }
function tgEsAdmin_() { return !!(state.perfil && state.perfil.perfil === 'Administrador'); }
/** Delegado de prevención de alguna de las áreas del gestor (o null). */
function tgDelegadoDe_(g) {
  const claves = tgAreasDe_(g).map(SG_KEY);
  return (state.tgDelegados || []).find(d => claves.includes(SG_KEY(d.area))) || null;
}
function tgMisAreasDelegado_() { return (state.tgDelegados || []).filter(d => state.user && d.perfil_id === state.user.id).map(d => d.area); }
/** Áreas que ve quien no es Administrador (12-12-2026): las de su perfil (id o nombre, turnosMisAreas_) + las que tiene como delegado. */
function tgMisAreasVista_() { return turnosMisAreas_().concat(tgMisAreasDelegado_()); }
/** ¿Programa este gestor? Administrador · delegado de prevención de su área · Jefe de Área de su área (no Subgerente ni GRT). */
function tgPuedeEditar_(g) {
  if (tgEsAdmin_()) return true;
  const claves = tgAreasDe_(g).map(SG_KEY);
  if (tgMisAreasDelegado_().some(a => claves.includes(SG_KEY(a)))) return true;
  if (!(state.perfil && esJefeAreaPerfil_(state.perfil.perfil)) || esSubgerente_() || state.esGRT) return false;
  return tgAreasDe_(g).some(a => turnosMisAreas_().some(m => SG_KEY(m) === SG_KEY(a)));
}
/** ¿Esa celda se puede cambiar? (los días pasados solo el Administrador) */
function tgCeldaEditable_(g, f) { return tgPuedeEditar_(g) && (tgEsAdmin_() || f >= tbHoyISO_()); }
/** Mensaje para quien toca una celda que no puede cambiar. */
function tgAvisoNoEditable_(g, f) {
  if (tgPuedeEditar_(g) && f < tbHoyISO_()) return '🔒 Turno de un día pasado: solo el Administrador puede cambiarlo.';
  const d = tgDelegadoDe_(g);
  return d ? '✋ Para modificar este turno, el delegado de prevención ' + (d.nombre || 'del área') + ' (' + aTitulo_(d.area) + ')' +
      (d.telefono ? ' · ' + d.telefono : '') + ' debe informarlo o cambiarlo.'
    : '✋ Para modificar este turno, informa al Jefe de Área (el área aún no tiene delegado de prevención asignado).';
}
/** Días de la temporada que se programan: sábados, domingos y feriados. */
function tgDiasTemporada_() {
  const T = state.tg.temporada, dias = [];
  TG_MESES_TEMPORADA.forEach(([da, m]) => {
    const y = T + da, n = new Date(y, m + 1, 0).getDate();
    for (let d = 1; d <= n; d++) {
      const dow = new Date(y, m, d).getDay(), f = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      const fer = state.tg.feriados[f];
      if (dow === 0 || dow === 6 || fer) dias.push({ f, d, dow, m, y, fer: fer || '' });
    }
  });
  return dias;
}
function tgRango_() { const T = state.tg.temporada; return [T + '-11-01', (T + 1) + '-03-31']; }
/** Teléfono y correo de un gestor (14-12-2026): los de su ficha (gestores_relacionamiento) o, si faltan, los de su usuario — teléfono de
 *  `perfiles` (admin-usuarios no lo trae) y correo de la lista de admin-usuarios (solo la puede leer el Administrador). Misma regla que el SQL 205. */
function tgContacto_(g) {
  const u = g && g.perfil_id ? (state.usuarios || []).find(x => String(x.id) === String(g.perfil_id)) : null;
  const telP = g && g.perfil_id ? (state.tg.telPerfil || {})[String(g.perfil_id)] : '';
  return {
    tel: String((g && g.telefono) || '').trim() || String(telP || '').trim() || String((u && u.telefono) || '').trim(),
    correo: (String((g && g.correo) || '').trim() || String((u && u.email) || '').trim()).toLowerCase(),
  };
}
/** Completa en segundo plano el contacto de respaldo (usuarios + teléfonos de perfiles). Devuelve true si algo cambió. */
async function tgCargarContactos_() {
  const S = state.tg; let cambio = false;
  const gest = (state.gest.lista || []).filter(g => g.perfil_id);
  if (tgEsAdmin_() && (!state.usuarios || !state.usuarios.length) && gest.some(g => !String(g.correo || '').trim())) {
    try {
      const { data, error } = await supabaseClient.functions.invoke('admin-usuarios', { body: { action: 'listar' } });
      if (!error && data && data.ok) { state.usuarios = data.usuarios || []; cambio = true; }
    } catch (e) { /* sin lista: queda el correo de la ficha */ }
  }
  S.telPerfil = S.telPerfil || {};
  const ids = [...new Set(gest.filter(g => !String(g.telefono || '').trim() && !(String(g.perfil_id) in S.telPerfil)).map(g => String(g.perfil_id)))];
  for (let i = 0; i < ids.length; i += 200) {
    try {
      const { data, error } = await supabaseClient.from('perfiles').select('id, telefono').in('id', ids.slice(i, i + 200));
      if (error) break;
      ids.slice(i, i + 200).forEach(id => { S.telPerfil[id] = ''; });
      (data || []).forEach(p => { S.telPerfil[String(p.id)] = p.telefono || ''; if (p.telefono) cambio = true; });
    } catch (e) { break; }
  }
  return cambio;
}

async function abrirTurnosGestores_() {
  const S = state.tg;
  if (S.temporada == null) S.temporada = tgTemporadaActual_();
  if (!S.listeners) {
    S.listeners = true;
    document.getElementById('tg-prev').addEventListener('click', () => { S.temporada--; cargarTurnosGestores_(); });
    document.getElementById('tg-next').addEventListener('click', () => { S.temporada++; cargarTurnosGestores_(); });
    document.getElementById('tg-hoy').addEventListener('click', () => { S.temporada = tgTemporadaActual_(); cargarTurnosGestores_(); });
    document.getElementById('tg-area').addEventListener('change', e => { S.area = e.target.value; renderTurnosGestores_(); });
    document.getElementById('tg-excel').addEventListener('click', descargarTurnosGestores_);
    document.getElementById('tg-reporte').addEventListener('click', abrirReporteTurnosCorreo_);
    document.getElementById('tg-pinceles').addEventListener('click', e => {
      const b = e.target.closest('[data-tg-pincel]'); if (!b) return;
      S.pincel = b.dataset.tgPincel; pintarPincelesTg_();
    });
    const cuerpo = document.getElementById('tg-cuerpo');
    const gestorDe = c => { const [gid] = c.dataset.tg.split('|'); return (state.gest.lista || []).find(x => String(x.id) === gid); };
    cuerpo.addEventListener('mousedown', e => {
      const c = e.target.closest('[data-tg]'); if (!c || e.button !== 0) return;
      if (c.classList.contains('ro')) { const g = gestorDe(c); if (g) mostrarToast_(tgAvisoNoEditable_(g, c.dataset.tg.split('|')[1])); return; }
      e.preventDefault(); S.pintando = true; aplicarPincelTg_(c);
    });
    cuerpo.addEventListener('mouseover', e => { if (!S.pintando) return; const c = e.target.closest('[data-tg]'); if (c && !c.classList.contains('ro')) aplicarPincelTg_(c); });
    document.addEventListener('mouseup', () => { if (S.pintando) { S.pintando = false; renderTotalesTg_(); } });
    cuerpo.addEventListener('dblclick', e => { const c = e.target.closest('[data-tg]'); if (c && !c.classList.contains('ro')) editarDetalleTg_(c.dataset.tg); });
  }
  pintarPincelesTg_();
  document.getElementById('tg-reporte').style.display = tgEsAdmin_() ? '' : 'none';   // ✉️ solo el Administrador
  await cargarTurnosGestores_();
}
function pintarPincelesTg_() {
  const S = state.tg, cont = document.getElementById('tg-pinceles');
  if (!TG_PINCELES.includes(S.pincel) && S.pincel !== 'borrar') S.pincel = 'turno';
  cont.innerHTML = TG_PINCELES.map(k => '<button data-tg-pincel="' + k + '"' + (S.pincel === k ? ' class="on"' : '') + ' title="Pintar «' + TG_ESTADOS[k].t + '»"><i style="background:' + TG_ESTADOS[k].bg + '"></i>' + TG_ESTADOS[k].t + '</button>').join('') +
    '<button data-tg-pincel="borrar"' + (S.pincel === 'borrar' ? ' class="on"' : '') + ' title="Borrar el día"><i style="background:#fff;border:1px dashed #94A3B8;"></i>Borrar</button>';
}

async function cargarTurnosGestores_() {
  const S = state.tg, est = document.getElementById('tg-estado'), cuerpo = document.getElementById('tg-cuerpo');
  est.textContent = 'Cargando…';
  document.getElementById('tg-mes').textContent = 'Temporada Nov ' + S.temporada + ' – Mar ' + (S.temporada + 1);
  await cargarGestoresRutas_(true);
  if (state.gest.sinSql) { cuerpo.innerHTML = '<div class="gr-aviso">⚠️ Falta ejecutar en Supabase el SQL 128 (catálogo de gestores).</div>'; est.textContent = 'Error'; return; }
  const [ini, fin] = tgRango_();
  // Feriados (SQL 185) y delegados de prevención al día
  S.feriados = {}; S.sinSql185 = false;
  try {
    const { data: fe, error: eF } = await supabaseClient.from('feriados').select('fecha, nombre').gte('fecha', ini).lte('fecha', fin);
    if (eF) S.sinSql185 = true; else (fe || []).forEach(x => { S.feriados[String(x.fecha).slice(0, 10)] = x.nombre; });
    const { data: dp, error: eD } = await supabaseClient.rpc('delegados_prevencion');
    if (!eD) state.tgDelegados = dp || [];
  } catch (e) { S.sinSql185 = true; }
  // Turnos de la temporada (paginado: muchos gestores × días)
  const filas = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await supabaseClient.from('gestor_turnos').select('*').gte('fecha', ini).lte('fecha', fin).order('fecha').range(d, d + 999);
    if (error) {
      S.sinSql = /gestor_turnos/.test(error.message);
      cuerpo.innerHTML = '<div class="gr-aviso">⚠️ ' + (S.sinSql ? 'Falta ejecutar en Supabase el SQL 134 (turnos de gestores).' : escapeHtml_(error.message)) + '</div>';
      est.textContent = 'Error'; return;
    }
    filas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  S.turnos = {}; filas.forEach(t => { S.turnos[t.gestor_id + '|' + String(t.fecha).slice(0, 10)] = t; });
  // Áreas: el Administrador ve todas las de los gestores; los demás (Jefe / GRT / Subgerente) SOLO las suyas (perfil_areas por id o nombre,
  // turnosMisAreas_, 12-12-2026) y las que tienen como delegado de prevención
  await turnosCargarAreaHom_();
  const areas = new Map();
  if (tgEsAdmin_()) (state.gest.lista || []).forEach(g => tgAreasDe_(g).forEach(a => { if (!areas.has(SG_KEY(a))) areas.set(SG_KEY(a), a); }));
  else tgMisAreasVista_().forEach(a => { if (!areas.has(SG_KEY(a))) areas.set(SG_KEY(a), a); });
  const sel = document.getElementById('tg-area');
  const opciones = [...areas.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  sel.innerHTML = (opciones.length > 1 ? '<option value="">Todas mis áreas</option>' : '') + opciones.map(([k, n]) => '<option value="' + escapeHtml_(k) + '">' + escapeHtml_(aTitulo_(n)) + '</option>').join('');
  if (S.area && opciones.some(([k]) => k === S.area)) sel.value = S.area; else { S.area = opciones.length === 1 ? opciones[0][0] : ''; sel.value = S.area; }
  est.textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  renderTurnosGestores_();
}

function tgGestoresVisibles_() {
  const S = state.tg, misClaves = new Set(tgMisAreasVista_().map(SG_KEY));
  return (state.gest.lista || []).filter(g => g.activo !== false && tgAreasDe_(g).some(a => S.area ? SG_KEY(a) === S.area : (tgEsAdmin_() || misClaves.has(SG_KEY(a)))))
    // Jefes de Área primero, luego los GRT / gestores (SQL 157: rol desde los usuarios)
    .sort((a, b) => (a.rol === 'Jefe de Área' ? 0 : 1) - (b.rol === 'Jefe de Área' ? 0 : 1) || String(a.codigo).localeCompare(String(b.codigo)));
}
function tgCeldaHtml_(g, f) {
  const editable = tgCeldaEditable_(g, f), pasado = f < tbHoyISO_();
  const t = state.tg.turnos[g.id + '|' + f], e = t && TG_ESTADOS[t.estado];
  const tit = (e ? e.t : 'Sin programar') + (t && t.horario ? ' · ' + t.horario : '') + (t && t.observacion ? ' · ' + t.observacion : '') +
    (editable ? ' · doble clic: horario / nota' : pasado && tgPuedeEditar_(g) ? ' · 🔒 día pasado (solo el Administrador)' : ' · solo lectura');
  return '<div class="tg-c' + (editable ? '' : ' ro') + (pasado ? ' pasado' : '') + '" data-tg="' + g.id + '|' + f + '" title="' + escapeHtml_(tit) + '"' +
    (e ? ' style="background:' + e.bg + ';color:' + e.fg + ';"' : '') + '>' + (e ? e.l + (t.horario || t.observacion ? '•' : '') : (pasado && !editable ? '·' : '')) + '</div>';
}
function renderTurnosGestores_() {
  const S = state.tg, cuerpo = document.getElementById('tg-cuerpo');
  const gestores = tgGestoresVisibles_(), dias = tgDiasTemporada_(), hoy = tbHoyISO_();
  if (!gestores.length) {
    cuerpo.innerHTML = '<div class="tb-vacio">No hay gestores de relacionamiento ' + (S.area ? 'en esta área' : 'en tus áreas') + '. Aparecen solos los usuarios GRT y Jefes de Área con su área asignada (Administración › Usuarios; SQL 157).</div>';
    return;
  }
  const algunoEditable = gestores.some(tgPuedeEditar_);
  // Quién programa en el área elegida (o en las visibles)
  const areasVis = [...new Set(gestores.flatMap(tgAreasDe_).map(SG_KEY))];
  const quien = areasVis.map(k => {
    const d = (state.tgDelegados || []).find(x => SG_KEY(x.area) === k);
    const nom = (gestores.flatMap(tgAreasDe_).find(a => SG_KEY(a) === k)) || k;
    return '<span class="tg-del"><b>' + escapeHtml_(aTitulo_(nom)) + '</b>: 🦺 ' + (d ? escapeHtml_(d.nombre || '—') + (d.telefono ? ' · ' + escapeHtml_(d.telefono) : '') : '<i>sin delegado de prevención</i>') + '</span>';
  }).join('');
  // Cabecera: meses (colspan) y días
  const meses = []; dias.forEach(x => { const u = meses[meses.length - 1]; if (u && u.m === x.m) u.n++; else meses.push({ m: x.m, y: x.y, n: 1 }); });
  cuerpo.innerHTML =
    (S.sinSql185 ? '<div class="gr-aviso">⚠️ Falta ejecutar en Supabase el SQL 185 (feriados y delegados de prevención): por ahora se muestran solo los fines de semana.</div>' : '') +
    '<div class="tg-quien">✏️ Programan el <b>Jefe de Área</b> y el <b>delegado de prevención</b> del área (y el Administrador). ' + quien + '</div>' +
    '<div style="overflow:auto;"><table class="tg-tabla"><thead>' +
      '<tr><th class="tg-nom" rowspan="2">Gestor</th>' + meses.map(x => '<th colspan="' + x.n + '" class="tg-mes-cab">' + TG_MES_NOMBRE[x.m] + ' ' + x.y + '</th>').join('') + '<th rowspan="2">Turnos</th></tr><tr>' +
      // 14-12-2026 (pedido del usuario): el título de cada columna lleva el nombre del día («Sáb 20», «Dom 21», «Vie 25 🎉»)
      dias.map(x => '<th class="' + (x.fer ? 'feriado ' : 'finde ') + (x.f === hoy ? 'hoy ' : '') + (x.f < hoy ? 'pasado' : '') + '" title="' +
        escapeHtml_(tgrFechaLarga_(x.f) + (x.fer ? ' · Feriado: ' + x.fer : '')) + '">' +
        escapeHtml_(TGR_DIA_C[x.dow]) + '<br>' + Number(x.d) + (x.fer ? ' 🎉' : '') + '</th>').join('') + '</tr></thead><tbody>' +
      gestores.map(g => {
        // 14-12-2026 v2 (pedido del usuario): la fila solo lleva nombre, rol y área (sin teléfono ni correo: se veía sobrecargada); el contacto va en
        // el ⬇️ Excel y en el ✉️ Reporte para correo
        const ed = tgPuedeEditar_(g);
        return '<tr><td class="tg-nom"><b>' + escapeHtml_(g.codigo + ' · ' + g.nombre) + '</b><small>' +
          (g.rol === 'Jefe de Área' ? '⭐ Jefe de Área · ' : g.rol === 'GRT' ? 'GRT · ' : '') + escapeHtml_(tgAreasDe_(g).map(aTitulo_).join(' / ') || 'Sin área') + (ed ? '' : ' · 👁️ solo lectura') + '</small></td>' +
          dias.map(x => '<td class="' + (x.fer ? 'feriado' : 'finde') + '">' + tgCeldaHtml_(g, x.f) + '</td>').join('') +
          '<td class="tg-tot" data-tg-tot="' + g.id + '"></td></tr>';
      }).join('') +
      '</tbody><tfoot><tr><td class="tg-nom">Gestores de turno</td>' + dias.map(x => '<td data-tg-cob="' + x.f + '"></td>').join('') + '<td></td></tr></tfoot></table></div>' +
    // Leyenda: Turno + los estados antiguos que aún aparezcan en los días visibles
    '<div class="tg-ley">' + Object.keys(TG_ESTADOS).filter(k => TG_PINCELES.includes(k) || Object.values(S.turnos).some(t => t.estado === k)).map(k => '<span><i style="background:' + TG_ESTADOS[k].bg + '"></i>' + TG_ESTADOS[k].l + ' = ' + TG_ESTADOS[k].t + '</span>').join('') +
      '<span>🎉 = feriado</span><span>🔒 días pasados: solo el Administrador</span><span>• = con horario o nota</span>' +
      (algunoEditable ? '<span>✏️ Elige el pincel arriba y haz clic o arrastra sobre los días · doble clic = horario / nota · se guarda solo</span>' : '<span>👁️ Solo lectura: para cambiar un turno, informa al delegado de prevención de tu área</span>') + '</div>';
  renderTotalesTg_();
}
function renderTotalesTg_() {
  const S = state.tg, gestores = tgGestoresVisibles_();
  gestores.forEach(g => {
    const el = document.querySelector('[data-tg-tot="' + g.id + '"]'); if (!el) return;
    el.textContent = Object.keys(S.turnos).filter(k => k.startsWith(g.id + '|') && S.turnos[k].estado === 'turno').length;
  });
  document.querySelectorAll('[data-tg-cob]').forEach(el => {
    const f = el.dataset.tgCob, n = gestores.filter(g => S.turnos[g.id + '|' + f] && S.turnos[g.id + '|' + f].estado === 'turno').length;
    el.textContent = n; el.classList.toggle('tg-cob0', n === 0);
    el.title = n === 0 ? 'Sin gestores de turno este día' : n + ' gestor(es) de turno';
  });
}
function aplicarPincelTg_(celda) {
  const S = state.tg, clave = celda.dataset.tg, [gid, f] = clave.split('|');
  const g = (state.gest.lista || []).find(x => String(x.id) === gid);
  if (!g || !tgCeldaEditable_(g, f)) return;
  const actual = S.turnos[clave];
  if (S.pincel === 'borrar') { if (!actual) return; delete S.turnos[clave]; S.pendientes.set(clave, null); }
  else {
    if (actual && actual.estado === S.pincel) return;
    S.turnos[clave] = Object.assign({}, actual || {}, { gestor_id: Number(gid), fecha: f, estado: S.pincel });
    S.pendientes.set(clave, S.turnos[clave]);
  }
  celda.outerHTML = tgCeldaHtml_(g, f);
  clearTimeout(S.timer); S.timer = setTimeout(guardarTurnosGestores_, 700);
}
async function editarDetalleTg_(clave) {
  const S = state.tg, [gid, f] = clave.split('|'), g = (state.gest.lista || []).find(x => String(x.id) === gid);
  if (!g || !tgCeldaEditable_(g, f)) return;
  const t = S.turnos[clave] || { gestor_id: Number(gid), fecha: f, estado: 'turno' };
  const horario = prompt(g.nombre + ' · ' + new Date(f + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }) +
    '\n\nHorario (ej. 08:00-17:00; vacío = sin horario):', t.horario || '');
  if (horario === null) return;
  const obs = prompt('Observación (opcional):', t.observacion || '');
  if (obs === null) return;
  S.turnos[clave] = Object.assign({}, t, { horario: horario.trim() || null, observacion: obs.trim() || null });
  S.pendientes.set(clave, S.turnos[clave]);
  const c = document.querySelector('[data-tg="' + clave + '"]'); if (c) c.outerHTML = tgCeldaHtml_(g, f);
  await guardarTurnosGestores_();
}
async function guardarTurnosGestores_() {
  const S = state.tg; if (!S.pendientes.size) return;
  const lote = [...S.pendientes.entries()]; S.pendientes.clear();
  const est = document.getElementById('tg-estado'); est.textContent = 'Guardando…';
  const upserts = lote.filter(([, v]) => v).map(([, v]) => ({ gestor_id: v.gestor_id, fecha: v.fecha, estado: v.estado, horario: v.horario || null, observacion: v.observacion || null }));
  const borrar = lote.filter(([, v]) => !v).map(([k]) => k.split('|'));
  const errores = [];
  if (upserts.length) { const { error } = await supabaseClient.from('gestor_turnos').upsert(upserts, { onConflict: 'gestor_id,fecha' }); if (error) errores.push(error.message); }
  for (const [gid, f] of borrar) { const { error } = await supabaseClient.from('gestor_turnos').delete().eq('gestor_id', Number(gid)).eq('fecha', f); if (error) errores.push(error.message); }
  if (errores.length) {
    est.textContent = 'Error al guardar';
    mostrarToast_('⚠️ No se pudieron guardar algunos turnos: ' + errores[0] +
      (/row-level|policy/i.test(errores[0]) ? ' (programan el Jefe del área y el delegado de prevención, solo fines de semana y feriados desde hoy)' : ''));
    await cargarTurnosGestores_();   // vuelve a lo que realmente quedó guardado
    return;
  }
  est.textContent = '✅ Guardado ' + new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
}
/* ── ⬇️ Excel por PERIODO (14-12-2026, pedido del usuario, sin SQL) ──
 * Ventana con Desde / Hasta (atajos Temporada, Lo que va, Este mes, Mes anterior) y Área; vista previa del resumen y descarga de:
 *   · «Base»: una fila por persona DE TURNO y día (solo estado 'turno'; sin libres / vacaciones / licencias ni gestores sin turno): fecha, día,
 *     tipo de día (Sábado / Domingo / Feriado / Otro día), feriado, año, mes, temporada, subgerencia, área, código, gestor, rol, teléfono, correo,
 *     horario, observación. Sirve para ir juntando periodos en una base de datos.
 *   · «Resumen»: por persona Suma sábados · Suma domingos · Suma feriados (feriado que no cae en fin de semana) · Efectivo (= total de días de
 *     turno del periodo; un feriado en sábado cuenta como sábado, así las sumas cuadran) y, si el periodo llega al futuro, ya realizados / por realizar.
 *   · «Período»: los filtros usados.
 * Lee gestor_turnos del rango directo de la base (puede cruzar temporadas). Gestor con varias áreas = una fila por día (áreas unidas « / »). */
const TGX_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
state.tgx = { desde: '', hasta: '', area: null, cache: {} };
function tgxTipoDia_(f, feriados) { const dow = tgrDow_(f); return dow === 6 ? 'Sábado' : dow === 0 ? 'Domingo' : feriados[f] ? 'Feriado' : 'Otro día'; }
/** Gestores del área elegida ('' = todas las que ve el usuario), incluidos los inactivos (pueden tener turnos pasados). */
function tgxGestoresArea_(areaKey) {
  const mis = new Set(tgMisAreasVista_().map(SG_KEY));
  return (state.gest.lista || []).filter(g => tgAreasDe_(g).some(a => areaKey ? SG_KEY(a) === areaKey : (tgEsAdmin_() || mis.has(SG_KEY(a)))));
}
function tgxSubg_(g) {
  for (const a of tgAreasDe_(g)) {
    const h = (state.tg.areasHom || []).find(x => areaClave_(x.area) === areaClave_(a));
    if (h && h.subgerencia) return aTitulo_(h.subgerencia);
  }
  return '';
}
async function tgxCargar_(desde, hasta) {
  const C = state.tgx.cache, clave = desde + '|' + hasta;
  if (C[clave]) return C[clave];
  const filas = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await supabaseClient.from('gestor_turnos').select('gestor_id, fecha, horario, observacion')
      .eq('estado', 'turno').gte('fecha', desde).lte('fecha', hasta).order('fecha').range(d, d + 999);
    if (error) throw new Error(/gestor_turnos/.test(error.message) ? 'Falta ejecutar el SQL 134 (turnos de gestores).' : error.message);
    filas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const feriados = {};
  const { data: fe, error: eF } = await supabaseClient.from('feriados').select('fecha, nombre').gte('fecha', desde).lte('fecha', hasta);
  if (!eF) (fe || []).forEach(x => { feriados[String(x.fecha).slice(0, 10)] = x.nombre; });
  if (!state.tg.areasHom) {
    const { data: ah, error: eA } = await supabaseClient.from('area_homologacion').select('area, subgerencia');
    state.tg.areasHom = eA ? [] : (ah || []);
  }
  return (C[clave] = { turnos: filas.map(t => Object.assign({}, t, { fecha: String(t.fecha).slice(0, 10) })), feriados });
}
/** Base (una fila por persona de turno y día) + resumen por persona. */
function tgxArmar_(datos, areaKey) {
  const gPorId = new Map(tgxGestoresArea_(areaKey).map(g => [String(g.id), g])), hoy = tbHoyISO_();
  const base = [], porG = new Map(), vistos = new Set();
  datos.turnos.forEach(t => {
    const g = gPorId.get(String(t.gestor_id)); if (!g) return;
    const k = g.id + '|' + t.fecha; if (vistos.has(k)) return; vistos.add(k);
    const tipo = tgxTipoDia_(t.fecha, datos.feriados), ct = tgContacto_(g), subg = tgxSubg_(g), area = tgAreasDe_(g).map(aTitulo_).join(' / ');
    const T = tgrTemporadaDe_(t.fecha);
    base.push({ 'Fecha': t.fecha, 'Día': TGX_DIA[tgrDow_(t.fecha)], 'Tipo de día': tipo, 'Feriado': datos.feriados[t.fecha] || '',
      'Año': Number(t.fecha.slice(0, 4)), 'Mes': TG_MES_NOMBRE[Number(t.fecha.slice(5, 7)) - 1], 'Temporada': T + '-' + (T + 1),
      'Subgerencia': subg, 'Área': area, 'Código': g.codigo || '', 'Gestor': g.nombre || '', 'Rol': g.rol || '',
      'Teléfono': ct.tel, 'Correo': ct.correo, 'Horario': t.horario || '', 'Observación': t.observacion || '' });
    let r = porG.get(g.id);
    if (!r) porG.set(g.id, r = { g, ct, subg, area, 'Sábado': 0, 'Domingo': 0, 'Feriado': 0, 'Otro día': 0, total: 0, hechos: 0, fechas: [] });
    r[tipo]++; r.total++; if (t.fecha <= hoy) r.hechos++;
    r.fechas.push(t.fecha);   // 14-12-2026 v2: los días de turno junto al resumen
  });
  const orden = (a, b) => a.subg.localeCompare(b.subg, 'es') || a.area.localeCompare(b.area, 'es') ||
    (a.g.rol === 'Jefe de Área' ? 0 : 1) - (b.g.rol === 'Jefe de Área' ? 0 : 1) || String(a.g.nombre).localeCompare(String(b.g.nombre), 'es');
  const resumen = [...porG.values()].sort(orden);
  resumen.forEach(r => r.fechas.sort());
  base.sort((a, b) => a['Fecha'].localeCompare(b['Fecha']) || a['Subgerencia'].localeCompare(b['Subgerencia'], 'es') ||
    a['Área'].localeCompare(b['Área'], 'es') || a['Gestor'].localeCompare(b['Gestor'], 'es'));
  const tot = { 'Sábado': 0, 'Domingo': 0, 'Feriado': 0, 'Otro día': 0, total: 0, hechos: 0 };
  resumen.forEach(r => Object.keys(tot).forEach(k => { tot[k] += r[k]; }));
  return { base, resumen, tot };
}
function tgxRangoTemporada_() { const T = state.tg.temporada != null ? state.tg.temporada : tgTemporadaActual_(); return [T + '-11-01', (T + 1) + '-03-31']; }
function descargarTurnosGestores_() {
  const X = state.tgx, S = state.tg;
  X.cache = {};   // siempre lo último guardado
  if (!X.desde || !X.hasta) [X.desde, X.hasta] = tgxRangoTemporada_();
  if (X.area == null) X.area = S.area || '';
  const opciones = [...document.getElementById('tg-area').options].map(op => ({ v: op.value, t: op.textContent }));
  if (!opciones.some(o => o.v === X.area)) X.area = S.area || (opciones[0] ? opciones[0].v : '');
  document.querySelectorAll('.tgx-modal').forEach(o => o.remove());
  const o = document.createElement('div'); o.className = 'br-modal-overlay tgx-modal';
  o.innerHTML = '<div class="br-modal" style="width:min(980px,96vw);padding:18px 20px;">' +
    '<h3 style="margin:0 0 4px;">⬇️ Turnos de gestores · Excel por periodo</h3>' +
    '<p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 12px;">Solo las <b>personas de turno</b>. La hoja <b>Base</b> trae una fila por persona y día ' +
      '(para ir juntando periodos en una base de datos) y la hoja <b>Resumen</b> suma por persona los <b>sábados</b>, <b>domingos</b>, <b>feriados</b> y el ' +
      '<b>efectivo</b> (total de días de turno del periodo).</p>' +
    '<div class="tgx-filtros">' +
      '<label>Desde <input type="date" class="admin-search" data-tgx="desde"></label>' +
      '<label>Hasta <input type="date" class="admin-search" data-tgx="hasta"></label>' +
      '<label>Área <select class="admin-search" data-tgx="area">' + opciones.map(({ v, t }) => '<option value="' + escapeHtml_(v) + '">' + escapeHtml_(t) + '</option>').join('') + '</select></label>' +
      '<span class="tgx-atajos">' +
        '<button class="turnos-btn" data-tgx-r="temporada" title="Noviembre a marzo de la temporada que se ve en el calendario">Temporada</button>' +
        '<button class="turnos-btn" data-tgx-r="va" title="Desde el inicio de la temporada hasta hoy">Lo que va</button>' +
        '<button class="turnos-btn" data-tgx-r="mes">Este mes</button>' +
        '<button class="turnos-btn" data-tgx-r="mesant">Mes anterior</button></span></div>' +
    '<div data-tgx="kpi" class="tgx-kpi"></div>' +
    '<div data-tgx="vista" class="tgx-vista">Cargando…</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">' +
      '<button class="btn-primary" data-tgx="bajar" style="flex:none;padding:9px 14px;">⬇️ Descargar Excel</button>' +
      '<button class="btn-secondary" data-tgx="cerrar" style="flex:none;padding:9px 14px;margin-left:auto;">Cerrar</button></div></div>';
  document.body.appendChild(o);
  const q = k => o.querySelector('[data-tgx="' + k + '"]');
  q('desde').value = X.desde; q('hasta').value = X.hasta; q('area').value = X.area;
  const cerrar = () => { o.remove(); document.removeEventListener('keydown', esc); };
  const esc = e => { if (e.key === 'Escape') cerrar(); };
  document.addEventListener('keydown', esc);
  o.addEventListener('click', e => { if (e.target === o) cerrar(); });
  q('cerrar').addEventListener('click', cerrar);
  let armado = null, timer = null, turno = 0;
  const pintar = async () => {
    const mio = ++turno;
    armado = null; q('bajar').disabled = true;
    if (!X.desde || !X.hasta || X.desde > X.hasta) { q('kpi').textContent = ''; q('vista').innerHTML = '<div class="gr-aviso">⚠️ Elige un periodo válido (Desde ≤ Hasta).</div>'; return; }
    q('vista').textContent = 'Cargando…';
    try {
      if (!X.contactos) { X.contactos = true; try { await tgCargarContactos_(); } catch (e) { /* queda el contacto de la ficha */ } }
      const datos = await tgxCargar_(X.desde, X.hasta);
      if (mio !== turno) return;
      armado = tgxArmar_(datos, X.area);
      const A = armado, futuro = X.hasta > tbHoyISO_(), otros = A.tot['Otro día'] > 0;
      q('kpi').innerHTML = '<b>' + escapeHtml_(String(A.resumen.length)) + '</b> personas de turno · <b>' + escapeHtml_(String(A.tot.total)) + '</b> días de turno · ' +
        escapeHtml_(String(A.tot['Sábado'])) + ' sábados · ' + escapeHtml_(String(A.tot['Domingo'])) + ' domingos · ' + escapeHtml_(String(A.tot['Feriado'])) + ' feriados' +
        (otros ? ' · ' + escapeHtml_(String(A.tot['Otro día'])) + ' otros días' : '') +
        ' <span style="color:var(--text-tertiary);">(' + escapeHtml_(tgrFechaCorta_(X.desde) + ' al ' + tgrFechaCorta_(X.hasta)) + ')</span>';
      if (!A.resumen.length) { q('vista').innerHTML = '<div class="tb-vacio">Nadie de turno en este periodo' + (X.area ? ' y área' : '') + '.</div>'; return; }
      const hoyV = tbHoyISO_();   // días de turno «Sáb 5 dic» (gris cursiva = por realizar, ámbar = feriado)
      q('vista').innerHTML = '<table class="tgx-tabla"><thead><tr><th>Subgerencia</th><th>Área</th><th>Gestor</th>' +
        '<th>Sábados</th><th>Domingos</th><th>Feriados</th>' + (otros ? '<th>Otros días</th>' : '') + '<th>Efectivo</th>' +
        (futuro ? '<th title="Días de turno hasta hoy">Realizados</th><th>Por realizar</th>' : '') + '<th class="tgx-dias">Días de turno</th></tr></thead><tbody>' +
        A.resumen.map(r => '<tr><td>' + escapeHtml_(r.subg || '—') + '</td><td>' + escapeHtml_(r.area || '—') + '</td><td><b>' + escapeHtml_(r.g.nombre || '—') + '</b>' +
          (r.g.rol === 'Jefe de Área' ? ' <small>⭐ Jefe</small>' : '') + '</td>' +
          '<td>' + Number(r['Sábado']) + '</td><td>' + Number(r['Domingo']) + '</td><td>' + Number(r['Feriado']) + '</td>' + (otros ? '<td>' + Number(r['Otro día']) + '</td>' : '') +
          '<td class="tgx-ef">' + Number(r.total) + '</td>' + (futuro ? '<td>' + Number(r.hechos) + '</td><td>' + Number(r.total - r.hechos) + '</td>' : '') +
          '<td class="tgx-dias">' + r.fechas.map(f => '<span class="' + escapeHtml_('tgx-dia' + (f > hoyV ? ' fut' : '') + (datos.feriados[f] ? ' fer' : '')) + '" title="' +   // xss-ok: f es una fecha ISO usada solo en condiciones; clase, título y texto van con escapeHtml_
            escapeHtml_(tgrFechaLarga_(f) + (datos.feriados[f] ? ' · ' + datos.feriados[f] : '') + (f > hoyV ? ' · por realizar' : '')) + '">' + escapeHtml_(tgrDiaCorto_(f, true)) + '</span>').join('') + '</td></tr>').join('') +
        '</tbody><tfoot><tr><td colspan="3">Total</td><td>' + Number(A.tot['Sábado']) + '</td><td>' + Number(A.tot['Domingo']) + '</td><td>' + Number(A.tot['Feriado']) + '</td>' +
          (otros ? '<td>' + Number(A.tot['Otro día']) + '</td>' : '') + '<td class="tgx-ef">' + Number(A.tot.total) + '</td>' +
          (futuro ? '<td>' + Number(A.tot.hechos) + '</td><td>' + Number(A.tot.total - A.tot.hechos) + '</td>' : '') + '<td></td></tr></tfoot></table>';
      q('bajar').disabled = false;
    } catch (e) {
      const msg = String(e.message || e);
      if (mio === turno) q('vista').innerHTML = '<div class="gr-aviso">⚠️ ' + escapeHtml_(msg) + '</div>';
    }
  };
  const pedir = () => { clearTimeout(timer); timer = setTimeout(pintar, 250); };
  q('desde').addEventListener('change', e => { X.desde = e.target.value; pedir(); });
  q('hasta').addEventListener('change', e => { X.hasta = e.target.value; pedir(); });
  q('area').addEventListener('change', e => { X.area = e.target.value; pedir(); });
  o.querySelector('.tgx-atajos').addEventListener('click', e => {
    const b = e.target.closest('[data-tgx-r]'); if (!b) return;
    const hoy = tbHoyISO_(), y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7)) - 1;
    const finMes = (yy, mm) => fechaISO_(new Date(yy, mm + 1, 0, 12));
    const r = b.dataset.tgxR;
    if (r === 'temporada') [X.desde, X.hasta] = tgxRangoTemporada_();
    else if (r === 'va') { X.desde = tgxRangoTemporada_()[0]; X.hasta = hoy < X.desde ? X.desde : hoy; }
    else if (r === 'mes') { X.desde = hoy.slice(0, 8) + '01'; X.hasta = finMes(y, m); }
    else { const d = new Date(y, m - 1, 1, 12); X.desde = fechaISO_(d); X.hasta = finMes(d.getFullYear(), d.getMonth()); }
    q('desde').value = X.desde; q('hasta').value = X.hasta; pintar();
  });
  q('bajar').addEventListener('click', async () => {
    if (!armado || !armado.resumen.length) { mostrarToast_('No hay personas de turno en el periodo.'); return; }
    try {
      const XLSX = await tbCargarSheetJs_(), A = armado, futuro = X.hasta > tbHoyISO_(), otros = A.tot['Otro día'] > 0;
      const fila = r => {
        const f = { 'Subgerencia': r.subg, 'Área': r.area, 'Código': r.g.codigo || '', 'Gestor': r.g.nombre || '', 'Rol': r.g.rol || '', 'Teléfono': r.ct.tel, 'Correo': r.ct.correo,
          'Suma sábados': r['Sábado'], 'Suma domingos': r['Domingo'], 'Suma feriados': r['Feriado'] };
        if (otros) f['Otros días'] = r['Otro día'];
        f['Efectivo (días de turno)'] = r.total;
        if (futuro) { f['Realizados (hasta hoy)'] = r.hechos; f['Por realizar'] = r.total - r.hechos; }
        f['Días de turno'] = (r.fechas || []).map(x => TGR_DIA_C[tgrDow_(x)] + ' ' + tgrFechaCorta_(x)).join(', ');
        return f;
      };
      const resumen = A.resumen.map(fila);
      resumen.push(fila({ subg: '', area: '', g: { nombre: 'TOTAL' }, ct: { tel: '', correo: '' }, 'Sábado': A.tot['Sábado'], 'Domingo': A.tot['Domingo'],
        'Feriado': A.tot['Feriado'], 'Otro día': A.tot['Otro día'], total: A.tot.total, hechos: A.tot.hechos }));
      const areaTxt = (opciones.find(op => op.v === X.area) || { t: 'Todas' }).t;
      const periodo = [
        { 'Dato': 'Desde', 'Valor': X.desde }, { 'Dato': 'Hasta', 'Valor': X.hasta }, { 'Dato': 'Área', 'Valor': areaTxt },
        { 'Dato': 'Personas de turno', 'Valor': A.resumen.length }, { 'Dato': 'Días de turno (efectivo)', 'Valor': A.tot.total },
        { 'Dato': 'Incluye', 'Valor': 'Solo días con estado «Turno» (sin libres, vacaciones ni licencias)' },
        { 'Dato': 'Feriado', 'Valor': 'Feriado en sábado o domingo se cuenta como sábado / domingo' },
        { 'Dato': 'Generado', 'Valor': new Date().toLocaleString('es-CL') },
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'Resumen');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(A.base), 'Base');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(periodo), 'Período');
      XLSX.writeFile(wb, 'turnos_gestores_' + X.desde + '_a_' + X.hasta + '.xlsx');
    } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
  });
  pintar();
}

/* ── ✉️ Reporte de turnos para correo (12-12-2026, solo Administrador, sin SQL) ──
 * Pedido del usuario: un reporte para copiar y pegar en un correo con los turnos de las Áreas de Relacionamiento: Área · Colega de turno ·
 * Teléfono · Correo, en el orden fijo TGR_ORDEN (Norte y Sur). Dos modos (state.tgr.modo):
 *   · 'finde' (por defecto, 12-12-2026 v2: «un solo correo para el fin de semana»): el bloque de días seguidos de sábado / domingo / feriado que
 *     contiene la fecha (tgrBloque_: 12 y 13; con un feriado pegado = fin de semana largo, p. ej. vie 25 + sáb 26 + dom 27). Una sola tabla con la
 *     columna «Día»; los días seguidos con la misma persona (y horario) se juntan en una fila («Sáb 12 y Dom 13»).
 *   · 'dia': un solo día (sin columna «Día»).
 * Área sin ningún turno cargado en la temporada = «No ha iniciado turno» (una fila para todo el bloque); con turnos en la temporada pero nadie un día
 * = «Sin colega de turno» en ese día. Datos: gestores_relacionamiento + gestor_turnos (estado 'turno') + feriados; teléfono / correo = los del gestor
 * o, si faltan, los de su usuario (Edge Function admin-usuarios › listar, la misma regla que la RPC turnos_gestores_tabla del SQL 205). Copia en HTML
 * (tabla con estilos en línea, para Outlook / Gmail) + texto plano (ClipboardItem); si el navegador no deja, copia la vista seleccionada. Áreas fuera
 * de la lista solo aparecen si alguien de ellas está de turno en los días mostrados. */
const TGR_ORDEN = [
  { subg: 'Norte', areas: ['Los Ángeles', 'Concepción', 'Santa Bárbara', 'Nacimiento', 'Mulchén', 'Cañete'] },
  { subg: 'Sur', areas: ['Angol', 'Collipulli', 'Victoria', 'Lumaco', 'Costa Araucanía', 'Los Ríos - Los Lagos'] },
];
const TGR_SIN_PLAN = 'No ha iniciado turno';
const TGR_SIN_DIA = 'Sin colega de turno';
const TGR_DIA_C = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
// Estilos en línea del correo (constantes del código, sin datos)
const TGR_ST = {
  caja: 'font-family:Calibri,Arial,sans-serif;font-size:14px;color:#1F2937;',
  tabla: 'border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:13px;min-width:560px;',
  th: 'background:#0F5132;color:#FFFFFF;text-align:left;padding:7px 10px;border:1px solid #0F5132;',
  subg: 'background:#DCFCE7;color:#14532D;font-weight:bold;padding:6px 10px;border:1px solid #CBD5E1;',
  area: 'font-weight:bold;padding:6px 10px;border:1px solid #CBD5E1;vertical-align:top;',
  dia: 'padding:6px 10px;border:1px solid #CBD5E1;vertical-align:top;white-space:nowrap;font-weight:bold;color:#0F5132;background:#F8FAFC;',
  td: 'padding:6px 10px;border:1px solid #CBD5E1;vertical-align:top;',
  sin: 'padding:6px 10px;border:1px solid #CBD5E1;color:#B91C1C;font-style:italic;background:#FEF2F2;',
  sub: 'color:#64748B;font-size:12px;',
  pie: 'margin:12px 0 0;color:#64748B;font-size:11px;',
};
state.tgr = { fecha: '', modo: 'finde', turnos: {}, feriados: null, areas: null, avisoUsuarios: '' };
function tgrTemporadaDe_(f) { const y = Number(f.slice(0, 4)), m = Number(f.slice(5, 7)); return m >= 4 ? y : y - 1; }
function tgrSumarDias_(f, n) { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return fechaISO_(d); }
function tgrDow_(f) { return new Date(f + 'T12:00:00').getDay(); }
function tgrFechaLarga_(f) { return new Date(f + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', ''); }
function tgrFechaCorta_(f) { return f.slice(8, 10) + '-' + f.slice(5, 7) + '-' + f.slice(0, 4); }
/** Sábado, domingo o feriado (los días que se programan). */
function tgrEsFinde_(f) { const dow = tgrDow_(f); return dow === 0 || dow === 6 || !!(state.tgr.feriados || {})[f]; }
/** Día al que saltan ◀ ▶: sábado, domingo, feriado o un día que ya tiene turnos. */
function tgrProgramable_(f, conTurno) { return tgrEsFinde_(f) || !!(conTurno && conTurno.has(f)); }
/** Días seguidos de sábado / domingo / feriado que contienen f (máx. 6). Un día hábil = solo ese día. */
function tgrBloque_(f) {
  if (!tgrEsFinde_(f)) return [f];
  let a = f;
  for (let i = 0; i < 5 && tgrEsFinde_(tgrSumarDias_(a, -1)); i++) a = tgrSumarDias_(a, -1);
  const dias = [a];
  while (dias.length < 6 && tgrEsFinde_(tgrSumarDias_(dias[dias.length - 1], 1))) dias.push(tgrSumarDias_(dias[dias.length - 1], 1));
  return dias;
}
function tgrDias_() { return state.tgr.modo === 'finde' ? tgrBloque_(state.tgr.fecha) : [state.tgr.fecha]; }
/** «Sáb 12» (con el mes si los días mostrados son de dos meses). */
function tgrDiaCorto_(f, conMes) {
  return TGR_DIA_C[tgrDow_(f)] + ' ' + Number(f.slice(8, 10)) + (conMes ? ' ' + TG_MES_NOMBRE[Number(f.slice(5, 7)) - 1].slice(0, 3).toLowerCase() : '');
}
function tgrUnir_(l) { return l.length < 2 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1]; }
/** «sábado 12 y domingo 13 de diciembre de 2026» · «sábado 31 de enero y domingo 1 de febrero de 2027». */
function tgrRangoTxt_(dias) {
  if (dias.length === 1) return tgrFechaLarga_(dias[0]);
  const partes = dias.map((f, i) => {
    const sig = dias[i + 1], mes = f.slice(5, 7), y = f.slice(0, 4);
    let s = new Date(f + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long' }) + ' ' + Number(f.slice(8, 10));
    if (!sig || sig.slice(5, 7) !== mes) s += ' de ' + TG_MES_NOMBRE[Number(mes) - 1].toLowerCase();
    if (!sig || sig.slice(0, 4) !== y) s += ' de ' + y;
    return s;
  });
  return tgrUnir_(partes);
}
function tgrTitulo_(dias) {
  if (dias.length === 1) return tgrFechaLarga_(dias[0]);
  const fer = dias.some(f => (state.tgr.feriados || {})[f]);
  return (fer ? 'fin de semana largo ' : 'fin de semana ') + tgrRangoTxt_(dias);
}
function tgrFeriadosTxt_(dias) {
  const F = state.tgr.feriados || {};
  return dias.filter(f => F[f]).map(f => F[f] + (dias.length > 1 ? ', ' + tgrDiaCorto_(f).toLowerCase() : '')).join(' · ');
}
/** Turnos de la temporada (abril → marzo, para cubrir cualquier día), en caché por temporada. */
async function tgrCargarTemporada_(T) {
  const S = state.tgr;
  if (S.turnos[T]) return S.turnos[T];
  const ini = T + '-04-01', fin = (T + 1) + '-03-31', filas = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await supabaseClient.from('gestor_turnos').select('gestor_id, fecha, horario')
      .eq('estado', 'turno').gte('fecha', ini).lte('fecha', fin).order('fecha').range(d, d + 999);
    if (error) throw new Error(/gestor_turnos/.test(error.message) ? 'Falta ejecutar el SQL 134 (turnos de gestores).' : error.message);
    filas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return (S.turnos[T] = filas.map(t => Object.assign({}, t, { fecha: String(t.fecha).slice(0, 10) })));
}
/** Turnos de las temporadas que tocan los días (un fin de semana puede cruzar el 31-03 / 01-04). */
async function tgrTurnosDe_(dias) {
  const Ts = [...new Set(dias.map(tgrTemporadaDe_))], out = [];
  for (const T of Ts) out.push(...await tgrCargarTemporada_(T));
  return out;
}
/** Catálogo de gestores, feriados, áreas y el contacto de los usuarios (correo / teléfono de respaldo). */
async function tgrCargarBase_() {
  const S = state.tgr;
  await cargarGestoresRutas_(true);
  if (state.gest.sinSql) throw new Error('Falta ejecutar el SQL 128 (catálogo de gestores).');
  const [fe, ah] = await Promise.all([
    S.feriados ? null : supabaseClient.from('feriados').select('fecha, nombre'),
    S.areas ? null : supabaseClient.from('area_homologacion').select('area, subgerencia, vigente'),
  ]);
  if (fe) { S.feriados = {}; if (!fe.error) (fe.data || []).forEach(x => { S.feriados[String(x.fecha).slice(0, 10)] = x.nombre; }); }
  if (ah) S.areas = ah.error ? [] : (ah.data || []);
  S.avisoUsuarios = '';
  if (!state.usuarios || !state.usuarios.length) {
    try {
      const { data, error } = await supabaseClient.functions.invoke('admin-usuarios', { body: { action: 'listar' } });
      if (error || !data || !data.ok) throw new Error('sin lista');
      state.usuarios = data.usuarios || [];
    } catch (e) { S.avisoUsuarios = 'No se pudo leer la lista de usuarios: el teléfono y el correo salen solo de la ficha del gestor.'; }
  }
  try { await tgCargarContactos_(); } catch (e) { /* teléfonos de perfiles: opcional */ }
}
/** Bloques por subgerencia → áreas → grupos de días seguidos con las mismas personas de turno. */
function tgrDatos_(dias, turnos) {
  const gPorId = new Map((state.gest.lista || []).filter(g => g.activo !== false).map(g => [String(g.id), g]));
  const enDias = new Set(dias), conPlan = new Set(), porArea = new Map();
  turnos.forEach(t => {
    const g = gPorId.get(String(t.gestor_id)); if (!g) return;
    tgAreasDe_(g).forEach(a => {
      const k = areaClave_(a); conPlan.add(k);
      if (!enDias.has(t.fecha)) return;
      if (!porArea.has(k)) porArea.set(k, { nombre: a, porDia: {} });
      const lista = porArea.get(k).porDia[t.fecha] || (porArea.get(k).porDia[t.fecha] = []);
      if (lista.some(p => p.id === g.id)) return;
      const ct = tgContacto_(g);   // ficha del gestor o, si falta, su usuario (14-12-2026: misma regla que el calendario)
      lista.push({ id: g.id, nombre: g.nombre || '—', jefe: g.rol === 'Jefe de Área', horario: (t.horario || '').trim(), tel: ct.tel, correo: ct.correo });
    });
  });
  const ordenar = l => l.sort((a, b) => (a.jefe ? 0 : 1) - (b.jefe ? 0 : 1) || a.nombre.localeCompare(b.nombre, 'es'));
  // Días seguidos con las mismas personas (y horario) = un grupo
  const grupos = v => {
    const out = [];
    dias.forEach(f => {
      const pers = ordenar(((v && v.porDia[f]) || []).slice()), firma = pers.map(p => p.id + '|' + p.horario).join(';');
      const u = out[out.length - 1];
      if (u && u.firma === firma) u.dias.push(f); else out.push({ dias: [f], personas: pers, firma });
    });
    return out;
  };
  const area = (nombre, v, plan) => { const gs = grupos(v); return { nombre, plan, grupos: gs, conTurno: gs.filter(g => g.personas.length).length, total: gs.length }; };
  const listadas = new Set();
  const bloques = TGR_ORDEN.map(b => ({ subg: b.subg, areas: b.areas.map(nom => {
    const k = areaClave_(nom); listadas.add(k);
    return area(nom, porArea.get(k), conPlan.has(k));
  }) }));
  // Áreas que no están en la lista: solo si alguien de ellas está de turno en los días mostrados (no se pierde información)
  porArea.forEach((v, k) => {
    if (listadas.has(k)) return;
    const h = (state.tgr.areas || []).find(x => areaClave_(x.area) === k);
    const sg = areaClave_(h && h.subgerencia);
    let b = bloques.find(x => sg && sg.includes(areaClave_(x.subg)));
    if (!b) { b = bloques.find(x => x.subg === 'Otras áreas'); if (!b) { b = { subg: 'Otras áreas', areas: [] }; bloques.push(b); } }
    b.areas.push(area(aTitulo_(h ? h.area : v.nombre), v, true));
  });
  return bloques;
}
function tgrAsunto_(dias) { return 'Turnos Áreas de Relacionamiento · ' + tgrTitulo_(dias); }
/** HTML del correo (estilos en línea) y texto plano equivalente. */
function tgrArmar_(dias, bloques) {
  const ST = TGR_ST, conDia = dias.length > 1, conMes = new Set(dias.map(f => f.slice(0, 7))).size > 1;
  const ncol = String(conDia ? 5 : 4), nsin = String(conDia ? 4 : 3), fer = tgrFeriadosTxt_(dias);
  const diasTxt = l => tgrUnir_(l.map(f => tgrDiaCorto_(f, conMes)));
  const n0 = new Date(), ahora = tgrFechaCorta_(fechaISO_(n0)) + ' a las ' + String(n0.getHours()).padStart(2, '0') + ':' + String(n0.getMinutes()).padStart(2, '0');
  let h = '<div style="' + ST.caja + '">' +
    '<p style="margin:0 0 10px;">Estimados:</p>' +
    '<p style="margin:0 0 12px;">Junto con saludar, se informan los turnos de las Áreas de Relacionamiento para el <b>' + escapeHtml_(tgrTitulo_(dias)) + '</b>' +
      (fer ? ' (feriado: ' + escapeHtml_(fer) + ')' : '') + '.</p>' +
    '<table cellpadding="0" cellspacing="0" style="' + ST.tabla + '"><thead><tr>' +
      '<th style="' + ST.th + '">Área de Relacionamiento</th>' + (conDia ? '<th style="' + ST.th + '">Día</th>' : '') + '<th style="' + ST.th + '">Colega de turno</th>' +
      '<th style="' + ST.th + '">Teléfono</th><th style="' + ST.th + '">Correo</th></tr></thead><tbody>';
  const persTxt = p => p.nombre + (p.horario ? ' (' + p.horario + ')' : '') + ' · Tel. ' + (p.tel || '—') + ' · ' + (p.correo || '—');
  let t = tgrAsunto_(dias) + (fer ? ' (feriado: ' + fer + ')' : '') + '\n';   // xss-ok: texto plano (no es HTML)
  bloques.forEach(b => {
    h += '<tr><td colspan="' + escapeHtml_(ncol) + '" style="' + ST.subg + '">Subgerencia ' + escapeHtml_(b.subg) + '</td></tr>';
    t += '\nSUBGERENCIA ' + b.subg.toUpperCase() + '\n';   // xss-ok: texto plano (no es HTML)
    b.areas.forEach(a => {
      if (!a.conTurno && !a.plan) {
        h += '<tr><td style="' + ST.area + '">' + escapeHtml_(a.nombre) + '</td><td colspan="' + escapeHtml_(nsin) + '" style="' + ST.sin + '">' + escapeHtml_(TGR_SIN_PLAN) + '</td></tr>';
        t += '• ' + a.nombre + ': ' + TGR_SIN_PLAN + '\n';   // xss-ok: texto plano (no es HTML)
        return;
      }
      const filas = String(a.grupos.reduce((s, g) => s + Math.max(1, g.personas.length), 0));
      let primera = true;
      const celdaArea = () => { if (!primera) return ''; primera = false; return '<td rowspan="' + escapeHtml_(filas) + '" style="' + ST.area + '">' + escapeHtml_(a.nombre) + '</td>'; };
      if (conDia) t += '• ' + a.nombre + ':\n';   // xss-ok: texto plano (no es HTML)
      a.grupos.forEach(g => {
        const nd = String(Math.max(1, g.personas.length)), etiqueta = diasTxt(g.dias);
        const celdaDia = () => conDia ? '<td rowspan="' + escapeHtml_(nd) + '" style="' + ST.dia + '">' + escapeHtml_(etiqueta) + '</td>' : '';
        if (!g.personas.length) {
          const txt = conDia ? TGR_SIN_DIA : TGR_SIN_DIA + ' este día';
          h += '<tr>' + celdaArea() + celdaDia() + '<td colspan="3" style="' + ST.sin + '">' + escapeHtml_(txt) + '</td></tr>';
          t += (conDia ? '   - ' + etiqueta + ': ' : '• ' + a.nombre + ': ') + txt + '\n';   // xss-ok: texto plano (no es HTML)
          return;
        }
        g.personas.forEach((p, i) => {
          h += '<tr>' + celdaArea() + (i ? '' : celdaDia()) +
            '<td style="' + ST.td + '">' + escapeHtml_(p.nombre) + (p.horario ? '<br><span style="' + ST.sub + '">' + escapeHtml_(p.horario) + '</span>' : '') + '</td>' +
            '<td style="' + ST.td + '">' + escapeHtml_(p.tel || '—') + '</td><td style="' + ST.td + '">' + escapeHtml_(p.correo || '—') + '</td></tr>';
        });
        t += (conDia ? '   - ' + etiqueta + ': ' : '• ' + a.nombre + ': ') + g.personas.map(persTxt).join(' / ') + '\n';   // xss-ok: texto plano (no es HTML)
      });
    });
  });
  h += '</tbody></table>' +
    '<p style="' + ST.pie + '">Fuente: Copamiento Territorial · 👥 Turnos de Gestores · generado el ' + escapeHtml_(ahora) + '.</p></div>';
  t += '\nFuente: Copamiento Territorial · Turnos de Gestores · generado el ' + ahora + '.\n';   // xss-ok: texto plano (no es HTML)
  return { html: h, texto: t };   // xss-ok: texto plano (no es HTML)
}
async function tgrCopiarHtml_(html, texto, vista) {
  try {
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]);
      return true;
    }
  } catch (e) { /* se intenta seleccionando la vista */ }
  try {
    const r = document.createRange(), s = window.getSelection();
    r.selectNodeContents(vista); s.removeAllRanges(); s.addRange(r);
    const ok = document.execCommand('copy'); s.removeAllRanges(); return ok;
  } catch (e) { return false; }
}
async function tgrCopiarTexto_(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch (e) { return false; }
}
async function abrirReporteTurnosCorreo_() {
  if (!tgEsAdmin_()) { mostrarToast_('El reporte para correo es solo para el Administrador.'); return; }
  const S = state.tgr;
  document.querySelectorAll('.tgr-modal').forEach(o => o.remove());
  const o = document.createElement('div'); o.className = 'br-modal-overlay tgr-modal';
  o.innerHTML = '<div class="br-modal" style="width:min(940px,96vw);padding:18px 20px;">' +
    '<h3 style="margin:0 0 4px;">✉️ Reporte de turnos para correo</h3>' +
    '<p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 12px;">Turnos de las Áreas de Relacionamiento según 👥 Turnos de Gestores: el <b>fin de semana</b> completo en un solo correo ' +
      '(sábado y domingo, y el feriado pegado si lo hay) o <b>un día</b>. <b>📋 Copiar reporte</b> y pegar en el cuerpo del correo (Outlook / Gmail) mantiene la tabla; ' +
      '<b>📝 Copiar como texto</b> sirve para WhatsApp o correos sin formato.</p>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">' +
      '<button class="turnos-btn" data-tgr="m-finde" title="Sábado, domingo y feriados seguidos en una sola tabla">📅 Fin de semana</button>' +
      '<button class="turnos-btn" data-tgr="m-dia" title="Un solo día">Un día</button>' +
      '<span style="width:8px;"></span>' +
      '<button class="turnos-btn" data-tgr="prev" title="Anterior (fin de semana / día de turno)">◀</button>' +
      '<input type="date" class="admin-search" data-tgr="fecha" style="max-width:170px;" title="Elige un día: en modo fin de semana se muestra el fin de semana que lo contiene">' +
      '<button class="turnos-btn" data-tgr="next" title="Siguiente (fin de semana / día de turno)">▶</button>' +
      '<button class="turnos-btn" data-tgr="hoy">Hoy</button></div>' +
    '<div data-tgr="dia" style="font-size:13.5px;font-weight:600;margin:0 0 10px;"></div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">' +
      '<label style="font-size:12.5px;color:var(--text-secondary);">Asunto</label>' +
      '<input class="admin-search" data-tgr="asunto" readonly style="flex:1;min-width:260px;">' +
      '<button class="btn-secondary" data-tgr="c-asunto" style="flex:none;padding:8px 12px;">📋 Copiar asunto</button></div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">' +
      '<button class="btn-primary" data-tgr="c-html" style="flex:none;padding:9px 14px;">📋 Copiar reporte</button>' +
      '<button class="btn-secondary" data-tgr="c-texto" style="flex:none;padding:9px 14px;">📝 Copiar como texto</button>' +
      '<span data-tgr="resumen" style="font-size:12.5px;color:var(--text-secondary);align-self:center;"></span>' +
      '<button class="btn-secondary" data-tgr="cerrar" style="flex:none;padding:9px 14px;margin-left:auto;">Cerrar</button></div>' +
    '<div data-tgr="aviso"></div>' +
    '<div data-tgr="vista" style="background:#FFFFFF;color:#1F2937;border:1px solid #E2E8F0;border-radius:10px;padding:16px;overflow:auto;max-height:56vh;">Cargando…</div></div>';
  document.body.appendChild(o);
  const q = k => o.querySelector('[data-tgr="' + k + '"]');
  const cerrar = () => { o.remove(); document.removeEventListener('keydown', esc); };
  const esc = e => { if (e.key === 'Escape') cerrar(); };
  document.addEventListener('keydown', esc);
  o.addEventListener('click', e => { if (e.target === o) cerrar(); });
  q('cerrar').addEventListener('click', cerrar);
  let armado = null;
  const pintar = async () => {
    const dias = tgrDias_(), clave = S.modo + '|' + S.fecha;
    q('m-finde').classList.toggle('active', S.modo === 'finde');
    q('m-dia').classList.toggle('active', S.modo !== 'finde');
    q('fecha').value = S.fecha;
    q('vista').textContent = 'Cargando…'; armado = null;
    let turnos;
    try { turnos = await tgrTurnosDe_(dias); } catch (e) { q('vista').textContent = '⚠️ ' + (e.message || String(e)); return; }
    if (S.modo + '|' + S.fecha !== clave || !o.isConnected) return;
    const bloques = tgrDatos_(dias, turnos);
    armado = tgrArmar_(dias, bloques);
    q('vista').innerHTML = armado.html;   // xss-ok: armado.html se arma con escapeHtml_ en tgrArmar_
    q('asunto').value = tgrAsunto_(dias);
    const fer = tgrFeriadosTxt_(dias), titulo = tgrTitulo_(dias);
    q('dia').textContent = (dias.length > 1 ? '📅 Se muestra el ' + titulo : '📅 ' + titulo.charAt(0).toUpperCase() + titulo.slice(1)) +
      (fer ? ' · 🎉 ' + fer : '') + (dias.length === 1 && !tgrEsFinde_(dias[0]) ? ' · ⚠️ día hábil: normalmente no hay turnos de gestores' : '');
    const areas = bloques.flatMap(b => b.areas);
    const completas = areas.filter(a => a.conTurno === a.total).length, sinIni = areas.filter(a => !a.conTurno && !a.plan).length;
    q('resumen').textContent = completas + ' de ' + areas.length + ' áreas con colega de turno' + (dias.length > 1 ? ' todos los días' : '') +
      ' · ' + (areas.length - completas - sinIni) + ' con ' + (dias.length > 1 ? 'días' : 'el día') + ' sin turno · ' + sinIni + ' sin iniciar turno';
  };
  const mover = async d => {
    const dias = tgrDias_();
    let f = d > 0 ? dias[dias.length - 1] : dias[0];
    const conTurno = new Set((S.turnos[tgrTemporadaDe_(f)] || []).map(t => t.fecha));
    for (let i = 0; i < 400; i++) { f = tgrSumarDias_(f, d); if (tgrProgramable_(f, conTurno)) break; }
    S.fecha = f; await pintar();
  };
  q('m-finde').addEventListener('click', () => { S.modo = 'finde'; pintar(); });
  q('m-dia').addEventListener('click', () => { S.modo = 'dia'; pintar(); });
  q('prev').addEventListener('click', () => mover(-1));
  q('next').addEventListener('click', () => mover(1));
  q('hoy').addEventListener('click', () => { S.fecha = tbHoyISO_(); pintar(); });
  q('fecha').addEventListener('change', e => { if (e.target.value) { S.fecha = e.target.value; pintar(); } });
  q('c-asunto').addEventListener('click', async () => mostrarToast_(await tgrCopiarTexto_(q('asunto').value) ? '📋 Asunto copiado' : '⚠️ No se pudo copiar: selecciona el asunto y usa Ctrl+C'));
  q('c-html').addEventListener('click', async () => {
    if (!armado) return;
    mostrarToast_(await tgrCopiarHtml_(armado.html, armado.texto, q('vista')) ? '📋 Reporte copiado: pégalo en el cuerpo del correo (Ctrl+V)' : '⚠️ No se pudo copiar: selecciona la tabla y usa Ctrl+C');
  });
  q('c-texto').addEventListener('click', async () => {
    if (!armado) return;
    mostrarToast_(await tgrCopiarTexto_(armado.texto) ? '📝 Reporte copiado como texto' : '⚠️ No se pudo copiar el texto');
  });
  try { await tgrCargarBase_(); } catch (e) { q('vista').textContent = '⚠️ ' + (e.message || String(e)); return; }
  const aviso = S.avisoUsuarios ? '<div class="gr-aviso">⚠️ ' + escapeHtml_(S.avisoUsuarios) + '</div>' : '';
  q('aviso').innerHTML = aviso;
  // Día inicial: hoy si se programa (o ya tiene turnos); si no, el próximo sábado / domingo / feriado (en modo fin de semana = ese fin de semana)
  const hoy = tbHoyISO_();
  if (!S.fecha) {
    let turnosHoy = [];
    try { turnosHoy = await tgrCargarTemporada_(tgrTemporadaDe_(hoy)); } catch (e) { /* se muestra al pintar */ }
    const conTurno = new Set(turnosHoy.map(t => t.fecha));
    let f = hoy;
    for (let i = 0; i < 14 && !tgrProgramable_(f, conTurno); i++) f = tgrSumarDias_(f, 1);
    S.fecha = f;
  }
  await pintar();
}

/* ── ⚙️ Administración › 🦺 Delegados de prevención y feriados (21-11-2026, SQL 185) ──
 * Un delegado por área (cualquier usuario; primero se ofrecen los del área). Programa 👥 Turnos de Gestores de su área junto al Jefe.
 * Feriados: los días (además de sábados y domingos) en que se programan turnos de gestores. */
async function adminSeccionDelegados_(c) {
  c.innerHTML = adminHead_('🦺 Delegados de prevención', 'Cargando…');
  let areas = [], delegados = [], perfiles = [], pAreas = [], feriados = [], errSql = '';
  try {
    const [a, d, p, pa, f] = await Promise.all([
      supabaseClient.from('area_homologacion').select('*').order('area'),
      supabaseClient.rpc('delegados_prevencion'),
      supabaseClient.from('perfiles').select('id, nombre_completo, perfil').order('nombre_completo'),
      supabaseClient.from('perfil_areas').select('perfil_id, area'),
      supabaseClient.from('feriados').select('fecha, nombre').order('fecha'),
    ]);
    if (d.error || f.error) errSql = (d.error || f.error).message;
    areas = (a.data || []).filter(x => x.vigente !== false);
    delegados = d.data || []; perfiles = p.data || []; pAreas = pa.data || []; feriados = f.data || [];
  } catch (e) { errSql = e.message || String(e); }
  if (errSql) { c.innerHTML = adminHead_('🦺 Delegados de prevención', '') + '<div class="gr-aviso">⚠️ ' + escapeHtml_(/delegados_prevencion|feriados|function|relation/i.test(errSql) ? 'Falta ejecutar en Supabase el SQL 185.' : errSql) + '</div>'; return; }
  const porArea = {}; delegados.forEach(x => { porArea[x.id_area] = x; });
  const delArea = id => { const k = SG_KEY((areas.find(a => a.id_area === id) || {}).area); return new Set(pAreas.filter(x => SG_KEY(x.area) === k).map(x => x.perfil_id)); };
  const opcion = (p, sel) => '<option value="' + p.id + '"' + (sel ? ' selected' : '') + '>' + escapeHtml_(p.nombre_completo || '—') + ' · ' + escapeHtml_(p.perfil || '') + '</option>';
  const filas = areas.map(a => {
    const act = porArea[a.id_area], suyos = delArea(a.id_area);
    const del = perfiles.filter(p => suyos.has(p.id)), otros = perfiles.filter(p => !suyos.has(p.id));
    return '<tr><td><b>' + escapeHtml_(aTitulo_(a.area)) + '</b><small style="display:block;color:var(--text-tertiary);">' + escapeHtml_(aTitulo_(a.subgerencia || '')) + '</small></td>' +
      '<td>' + (act ? '🦺 <b>' + escapeHtml_(act.nombre || '—') + '</b>' + (act.telefono ? '<small style="display:block;color:var(--text-tertiary);">' + escapeHtml_(act.telefono) + '</small>' : '') : '<span style="color:var(--text-tertiary);">Sin delegado</span>') + '</td>' +
      '<td><select class="admin-search" data-del-sel="' + a.id_area + '" style="min-width:240px;max-width:340px;"><option value="">— Sin delegado —</option>' +
        (del.length ? '<optgroup label="Usuarios del área">' + del.map(p => opcion(p, act && act.perfil_id === p.id)).join('') + '</optgroup>' : '') +
        '<optgroup label="Otros usuarios">' + otros.map(p => opcion(p, act && act.perfil_id === p.id)).join('') + '</optgroup></select></td>' +
      '<td><button class="btn-primary" data-del-guardar="' + a.id_area + '" style="padding:7px 12px;">Guardar</button></td></tr>';
  }).join('');
  const hoy = tbHoyISO_();
  const listaFer = feriados.map(f => '<tr' + (String(f.fecha) < hoy ? ' style="opacity:.55;"' : '') + '><td>' + escapeHtml_(new Date(String(f.fecha).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })) + '</td>' +
    '<td>' + escapeHtml_(f.nombre) + '</td><td><button class="popup-btn" data-fer-borrar="' + escapeHtml_(String(f.fecha).slice(0, 10)) + '" title="Quitar el feriado">🗑️</button></td></tr>').join('');
  c.innerHTML = adminHead_('🦺 Delegados de prevención', 'Un delegado por área de relacionamiento. Junto al Jefe de Área programa 👥 Turnos de Gestores (sábados, domingos y feriados, desde hoy). Los demás usuarios del área ven a quién informar.') +
    '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Área</th><th>Delegado actual</th><th>Asignar</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
    '<h3 style="margin:20px 0 6px;font-size:15px;">🎉 Feriados (se programan turnos de gestores, además de sábados y domingos)</h3>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px;"><input type="date" id="fer-fecha" class="admin-search" style="max-width:170px;">' +
      '<input id="fer-nombre" class="admin-search" placeholder="Nombre del feriado" style="max-width:260px;"><button class="btn-primary" id="fer-agregar" style="padding:8px 12px;">➕ Agregar feriado</button></div>' +
    '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Fecha</th><th>Feriado</th><th></th></tr></thead><tbody>' + (listaFer || '<tr><td colspan="3">Sin feriados</td></tr>') + '</tbody></table></div>';
  c.querySelectorAll('[data-del-guardar]').forEach(b => b.addEventListener('click', async () => {
    const id = Number(b.dataset.delGuardar), v = c.querySelector('[data-del-sel="' + id + '"]').value || null;
    b.disabled = true; b.textContent = 'Guardando…';
    const { error } = await supabaseClient.rpc('asignar_delegado_prevencion', { p_id_area: id, p_perfil: v });
    if (error) { mostrarToast_('⚠️ No se pudo guardar: ' + error.message); b.disabled = false; b.textContent = 'Guardar'; return; }
    mostrarToast_(v ? '✅ Delegado de prevención asignado' : 'Delegado quitado');
    adminSeccionDelegados_(c);
  }));
  document.getElementById('fer-agregar').addEventListener('click', async () => {
    const fecha = document.getElementById('fer-fecha').value, nombre = document.getElementById('fer-nombre').value.trim();
    if (!fecha || !nombre) { mostrarToast_('Indica la fecha y el nombre del feriado.'); return; }
    const { error } = await supabaseClient.from('feriados').upsert({ fecha, nombre }, { onConflict: 'fecha' });
    if (error) { mostrarToast_('⚠️ No se pudo guardar el feriado: ' + error.message); return; }
    mostrarToast_('✅ Feriado guardado'); adminSeccionDelegados_(c);
  });
  c.querySelectorAll('[data-fer-borrar]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('¿Quitar el feriado del ' + b.dataset.ferBorrar + '? Los turnos ya guardados ese día se conservan.')) return;
    const { error } = await supabaseClient.from('feriados').delete().eq('fecha', b.dataset.ferBorrar);
    if (error) { mostrarToast_('⚠️ No se pudo quitar: ' + error.message); return; }
    adminSeccionDelegados_(c);
  }));
}


/* ============ NAVEGACIÓN DE VISTAS: Dashboard | Mapa ============ */
state.vistaActual = 'dashboard';
// ════════════════════════════════════════════════════════════════
// CALENDARIO DE TURNOS POR RECURSO — v2
// Fuente de recursos: recursos_disponibles_area_geojson (la MISMA que usa
// la capa "Recursos Disponibles" del mapa), así los IDs de recurso_turnos
// coinciden con los markers y el filtro "Solo recursos en turno hoy" funciona.
// Regla de negocio: no se puede asignar turno antes de fecha_inicio_operacion
// (validado en UI y en BD con trigger trg_validar_turno_inicio).
// ════════════════════════════════════════════════════════════════
state.turnosVista = state.turnosVista || 'mes';   // por defecto el mes completo (14-10-2026)
state.turnosFechaBase = state.turnosFechaBase || new Date();
state.turnosArea = state.turnosArea || null;
state.turnosRecursos = state.turnosRecursos || [];
state.turnosData = state.turnosData || {};   // { 'recursoId|YYYY-MM-DD': true }
state.turnosFiltroTipo = state.turnosFiltroTipo || '';
state.turnosBusqueda = state.turnosBusqueda || '';
state.turnosFiltroSector = state.turnosFiltroSector || '';   // 🧩 sector del área (12-12-2026)
state.turnosFiltroSubg = state.turnosFiltroSubg || '';         // 🏛️ subgerencia (17-12-2026)
state.turnosFiltroEmpresa = state.turnosFiltroEmpresa || '';   // 🏢 empresa (17-12-2026): clave turnosEmpresaClave_
state.turnosTodos = state.turnosTodos || [];                   // recursos de TODAS las áreas del usuario (de aquí salen las opciones y el alcance)

/* ── 🧩 FILTRO POR SECTOR (12-12-2026, pedido del usuario) ──
 * El sector del recurso viene en recursos_disponibles_area_geojson (id_sector + sector de referencia_recursos; desde los SQL 158 / 179 el texto y el
 * número calzan con sector_homologacion). Clave = nombre normalizado (areaClave_) o, sin nombre, «N» + id_sector; sin nada = 'SIN'.
 * Solo se ofrece con UN área elegida (los números de sector se repiten entre áreas). Lo usan Calendario, Seguimiento y Semana por tipo. */
function turnosSectorClave_(r) {
  const s = String((r && r.sector) || '').trim();
  if (s) return areaClave_(s);
  return r && r.id_sector != null && String(r.id_sector).trim() !== '' ? 'N' + String(r.id_sector).trim() : 'SIN';
}
function turnosSectorEtq_(r) {
  const s = String((r && r.sector) || '').trim(), n = r && r.id_sector != null ? String(r.id_sector).trim() : '';
  if (!s && !n) return 'Sin sector';
  return (n ? n + ' · ' : '') + (s ? aTitulo_(s) : 'Sector ' + n);
}
/** Llena un <select> de sectores con los de `recs` (con su cantidad). `activo` = false lo deja deshabilitado con `aviso`. Devuelve el valor vigente. */
function turnosPoblarSector_(selId, recs, valor, activo, aviso) {
  const sel = document.getElementById(selId);
  if (!sel) return '';
  if (!activo) {
    sel.innerHTML = '<option value="">🧩 ' + escapeHtml_(aviso || 'Sector: elige un área') + '</option>';
    sel.disabled = true; sel.value = '';
    return '';
  }
  const m = new Map();
  (recs || []).forEach(r => {
    const k = turnosSectorClave_(r);
    if (!m.has(k)) m.set(k, { k, etq: turnosSectorEtq_(r), n: 0, num: parseFloat(r.id_sector) });
    m.get(k).n++;
  });
  m.forEach(o => { o.txt = o.etq + ' (' + o.n + ')'; });   // texto de la opción (se escapa al armar el HTML)
  const ops = [...m.values()].sort((a, b) => (a.k === 'SIN') - (b.k === 'SIN') ||
    (isNaN(a.num) ? 1e9 : a.num) - (isNaN(b.num) ? 1e9 : b.num) || a.etq.localeCompare(b.etq, 'es'));
  const v = ops.some(o => o.k === valor) ? valor : '';
  sel.disabled = false;
  sel.innerHTML = '<option value="">🧩 Todos los sectores (' + ops.length + ')</option>' +
    ops.map(o => '<option value="' + escapeHtml_(o.k) + '"' + (o.k === v ? ' selected' : '') + '>' + escapeHtml_(o.txt) + '</option>').join('');   // xss-ok: valores con escapeHtml_; « selected» es constante
  sel.value = v;
  return v;
}
/** Etiqueta del sector elegido (para títulos de PDF / Excel), o ''. */
function turnosSectorTxt_(recs, clave) {
  if (!clave) return '';
  const r = (recs || []).find(x => turnosSectorClave_(x) === clave);
  return r ? turnosSectorEtq_(r) : '';
}

/* ── 🏢 EMPRESA y 🏛️ SUBGERENCIA (17-12-2026, pedido del usuario) ──
 * Definen el ALCANCE del calendario junto con el área: con una subgerencia o una empresa elegida ya no hace falta elegir área (se ven todas
 * las del usuario que calzan, separadas por área). La empresa también filtra 📊 Seguimiento y 🗓️ Semana por tipo (la subgerencia ya estaba). */
function turnosEmpresaClave_(r) { return areaClave_(r && r.empresa) || 'SIN'; }
function turnosEmpresaEtq_(r) { return String((r && r.empresa) || '').trim() || 'Sin empresa'; }
/** Llena un <select> de empresas con las de `recs` (con su cantidad). Devuelve el valor vigente ('' si la elegida no está en `recs`). */
function turnosPoblarEmpresa_(selId, recs, valor) {
  const sel = document.getElementById(selId);
  if (!sel) return '';
  const m = new Map();
  (recs || []).forEach(r => {
    const k = turnosEmpresaClave_(r);
    if (!m.has(k)) m.set(k, { k, etq: turnosEmpresaEtq_(r), n: 0 });
    m.get(k).n++;
  });
  m.forEach(o => { o.txt = o.etq + ' (' + o.n + ')'; });
  const ops = [...m.values()].sort((a, b) => (a.k === 'SIN') - (b.k === 'SIN') || a.etq.localeCompare(b.etq, 'es'));
  const v = ops.some(o => o.k === valor) ? valor : '';
  const nEmp = ops.filter(o => o.k !== 'SIN').length;
  sel.innerHTML = '<option value="">🏢 Todas las empresas (' + Number(nEmp) + ')</option>' +
    ops.map(({ k, txt }) => '<option value="' + escapeHtml_(k) + '">' + escapeHtml_(txt) + '</option>').join('');
  sel.value = v;
  sel.style.display = esSupervisor_() ? 'none' : '';   // el Supervisor EESS solo ve los de su empresa
  return v;
}
function turnosEmpresaTxt_(recs, clave) {
  const r = clave && (recs || []).find(x => turnosEmpresaClave_(x) === clave);
  return r ? turnosEmpresaEtq_(r) : '';
}
/** Selectores Subgerencia / Área / Empresa del Calendario según lo elegido; descarta lo que ya no calza (manda el área sobre la subgerencia). */
function turnosPoblarAlcance_() {
  const todos = state.turnosTodos, k = areaClave_(state.turnosArea);
  const subgs = [...new Set(todos.map(r => r.subgerencia).filter(Boolean))].sort();
  const enSubg = s => new Set(todos.filter(r => r.subgerencia === s).map(r => areaClave_(r.area)));
  if (!subgs.includes(state.turnosFiltroSubg) || (k && !enSubg(state.turnosFiltroSubg).has(k))) state.turnosFiltroSubg = '';
  const s = state.turnosFiltroSubg;
  const selS = document.getElementById('turnos-subg-select');
  selS.innerHTML = '<option value="">🏛️ Todas las subgerencias</option>' + subgs.map(x => [x, aTitulo_(x)]).map(([v, txt]) => '<option value="' + escapeHtml_(v) + '">Subgerencia ' + escapeHtml_(txt) + '</option>').join('');
  selS.value = s;
  selS.style.display = subgs.length > 1 ? '' : 'none';   // con una sola subgerencia no hay qué elegir
  const enS = state.turnosTodos.filter(r => (!s || r.subgerencia === s) && (!k || areaClave_(r.area) === k));
  state.turnosFiltroEmpresa = turnosPoblarEmpresa_('turnos-empresa-select', enS, state.turnosFiltroEmpresa);
  const claves = s ? enSubg(s) : null;
  const areas = turnosMisAreas_().filter(a => !claves || claves.has(areaClave_(a))).sort((a, b) => String(a).localeCompare(String(b), 'es'));
  const selA = document.getElementById('turnos-area-select');
  const sinArea = s || state.turnosFiltroEmpresa ? '🧭 Todas las áreas' : '— Selecciona un área —';
  selA.innerHTML = '<option value="">' + escapeHtml_(sinArea) + '</option>' + areas.map(x => [x]).map(([v]) => '<option value="' + escapeHtml_(v) + '">' + escapeHtml_(v) + '</option>').join('');
  selA.value = state.turnosArea || '';
}
/** Recursos del alcance elegido ([] si no se eligió área, subgerencia ni empresa). */
function turnosRecursosAlcance_() {
  const k = areaClave_(state.turnosArea), s = state.turnosFiltroSubg, e = state.turnosFiltroEmpresa;
  if (!k && !s && !e) return [];
  return state.turnosTodos.filter(r => (!k || areaClave_(r.area) === k) && (!s || r.subgerencia === s) && (!e || turnosEmpresaClave_(r) === e));
}
/** Texto del alcance para los PDF: área, o subgerencia / todas, + sector y empresa. */
function turnosAlcanceTxt_() {
  const sec = turnosSectorTxt_(state.turnosRecursos, state.turnosFiltroSector), emp = turnosEmpresaTxt_(state.turnosTodos, state.turnosFiltroEmpresa);
  return (state.turnosArea ? 'Área ' + state.turnosArea : state.turnosFiltroSubg ? 'Subgerencia ' + state.turnosFiltroSubg : tgEsAdmin_() ? 'Todas las áreas' : 'Mis áreas') +
    (sec ? ' · Sector ' + sec : '') + (emp ? ' · Empresa ' + emp : '');
}
/** Parte del nombre de archivo de los PDF según el alcance. */
function turnosAlcanceArchivo_() {
  const emp = turnosEmpresaTxt_(state.turnosTodos, state.turnosFiltroEmpresa);
  return normalizarTextoTurnos_((state.turnosArea || state.turnosFiltroSubg || 'areas') + (emp ? ' ' + emp : '')).toUpperCase().replace(/[^\w.-]+/g, '_');
}

/* ── 🧭 ÁREAS QUE VE CADA PERFIL en 📅 Turnos y 👥 Turnos de Gestores (12-12-2026, pedido del usuario) ──
 * Administrador: todas. Jefe de Área, GRT, Subgerente (las de su subgerencia) y Supervisor EESS: SOLO las de su perfil (perfil_areas),
 * comparando por id O nombre (perfil_areas.id_area → area_homologacion, SQL 156 / 198). Es un filtro de VISTA: la lectura de la base
 * (RLS de recurso_turnos / gestor_turnos, SQL 185) es más amplia. El delegado de prevención suma en Gestores el área que tiene delegada. */
state.turnosAreaHom = state.turnosAreaHom || null;   // [{ id_area, area }] de area_homologacion (para los ids de perfil_areas)
async function turnosCargarAreaHom_() {
  if (state.turnosAreaHom || tgEsAdmin_() || !(state.misAreaNums || []).length) return;
  try {
    const { data, error } = await supabaseClient.from('area_homologacion').select('id_area, area');
    state.turnosAreaHom = error ? [] : (data || []);
  } catch (e) { state.turnosAreaHom = []; }
}
function turnosMisAreas_() {
  if (tgEsAdmin_()) return (state.areasCatalogo || []).slice();
  const m = new Map();
  (state.misAreasIds || []).forEach(a => { const k = areaClave_(a); if (k && !m.has(k)) m.set(k, a); });
  (state.misAreaNums || []).forEach(n => {
    const h = (state.turnosAreaHom || []).find(x => Number(x.id_area) === Number(n));
    const k = h && areaClave_(h.area);
    if (k && !m.has(k)) m.set(k, h.area);
  });
  return [...m.values()];
}

const TURNOS_MESES_CORTOS = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const TURNOS_MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const TURNOS_DIAS = ['D','L','M','M','J','V','S'];
const turnosPendientes_ = [];
let turnosGuardando_ = null;
let turnosArrastre_ = null;          // { valor, vistos:Set } mientras se arrastra
let turnosInicioEditando_ = null;    // recurso que se edita en el modal de fecha de inicio

function fechaISO_(d) {
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function parseISOLocal_(iso) {
  if (!iso) return null;
  const partes = String(iso).slice(0, 10).split('-').map(Number);
  if (partes.length !== 3 || !partes[0]) return null;
  return new Date(partes[0], partes[1] - 1, partes[2]);
}
function formatoFechaCorta_(iso) {
  const d = parseISOLocal_(iso);
  if (!d) return '—';
  return String(d.getDate()).padStart(2,'0') + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + d.getFullYear();
}
function inicioRecursoISO_(r) {
  return (r && r.fecha_inicio_operacion) ? String(r.fecha_inicio_operacion).slice(0, 10) : null;
}
/** true si el recurso puede tener turno ese día (no hay fecha de inicio, o el día es >= inicio). */
function turnoPermitido_(r, iso) {
  const ini = inicioRecursoISO_(r);
  return !ini || iso >= ini;
}
/** 🔒 Días pasados (13-12-2026, pedido del usuario): solo el Administrador los cambia. La base aplica lo mismo (SQL 228). */
function turnoPasadoBloqueado_(iso) {
  return iso < fechaISO_(new Date()) && !(state.perfil && state.perfil.perfil === 'Administrador');
}
function recursoTurnoPorId_(id) {
  return state.turnosRecursos.find(r => String(r.id) === String(id)) || null;
}

function fechasDelPeriodo_() {
  const base = new Date(state.turnosFechaBase);
  const fechas = [];
  if (state.turnosVista === 'semana') {
    const dia = base.getDay(); const offset = dia === 0 ? -6 : 1 - dia;
    const lunes = new Date(base); lunes.setDate(base.getDate() + offset);
    for (let i = 0; i < 7; i++) { const d = new Date(lunes); d.setDate(lunes.getDate() + i); fechas.push(d); }
  } else {
    const y = base.getFullYear(), m = base.getMonth();
    const dias = new Date(y, m + 1, 0).getDate();
    for (let i = 1; i <= dias; i++) fechas.push(new Date(y, m, i));
  }
  return fechas;
}
function etiquetaPeriodo_() {
  const fechas = fechasDelPeriodo_();
  if (state.turnosVista === 'semana') {
    const a = fechas[0], b = fechas[6];
    return a.getDate() + ' ' + TURNOS_MESES_CORTOS[a.getMonth()] + ' – ' + b.getDate() + ' ' + TURNOS_MESES_CORTOS[b.getMonth()] + ' ' + b.getFullYear();
  }
  return TURNOS_MESES[fechas[0].getMonth()] + ' ' + fechas[0].getFullYear();
}

function setEstadoTurnos_(tipo, texto) {
  const el = document.getElementById('turnos-estado');
  if (!el) return;
  el.className = 'turnos-estado' + (tipo ? ' ' + tipo : '');
  el.textContent = texto;
}

// 🟢 Operativo en el periodo visible (13-12-2026, pedido del usuario): ya inició o inicia en CUALQUIER día del mes (o de la semana);
// sin fecha de inicio cuenta como operativo (igual que turnoPermitido_). Si tiene fecha de término anterior al periodo, no.
function turnosOperativoEnPeriodo_(r) {
  const fechas = fechasDelPeriodo_(), desde = fechaISO_(fechas[0]), hasta = fechaISO_(fechas[fechas.length - 1]);
  const ini = inicioRecursoISO_(r), fin = r && r.fecha_termino_operacion ? String(r.fecha_termino_operacion).slice(0, 10) : '';
  return (!ini || ini <= hasta) && (!fin || fin >= desde);
}
function recursosTurnosVisibles_() {
  const tiposSel = valoresSel_('turnos-tipo-select');   // ☑️ varios tipos a la vez (22-10-2026)
  const recSel = state.turnosFiltroRecurso, sec = state.turnosFiltroSector;
  const q = normalizarTextoTurnos_(state.turnosBusqueda);
  return state.turnosRecursos.filter(r => {
    if (recSel && String(r.id) !== String(recSel)) return false;   // un recurso por su clave radial
    if (sec && turnosSectorClave_(r) !== sec) return false;          // 🧩 sector del área (12-12-2026)
    if (state.turnosSoloOperativos && !turnosOperativoEnPeriodo_(r)) return false;   // 🟢 operativos en el mes (13-12-2026)
    if (tiposSel.length && !tiposSel.includes(r.tipo_recurso || 'Sin tipo')) return false;
    if (!q) return true;
    const inst = (r.instituciones && r.instituciones.nombre) || '';
    const texto = normalizarTextoTurnos_([claveRecurso_(r), r.codigo_ref, r.tipo_recurso, r.nombre_recurso, r.sector, inst, r.descripcion_funcion].join(' '));
    return texto.includes(q);
  });
}
function normalizarTextoTurnos_(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

async function abrirCalendarioTurnos_() {
  const sel = document.getElementById('turnos-area-select');
  // Administrador: todas las áreas. Jefe de Área / GRT / Subgerente / Supervisor: SOLO las suyas (turnosMisAreas_: perfil_areas por id o
  // nombre), viendo todos los recursos de cada una.
  const esAdmin = state.perfil && state.perfil.perfil === 'Administrador';
  await turnosCargarAreaHom_();
  const areas = turnosMisAreas_().sort((a, b) => String(a).localeCompare(String(b), 'es'));
  // Si el área guardada ya no está permitida para este usuario, se descarta
  if (state.turnosArea && !areas.includes(state.turnosArea)) state.turnosArea = null;
  // Jefe de Área con una sola área: se selecciona sola (no se oculta el selector por si tuviera más)
  if (!state.turnosArea && !esAdmin && areas.length === 1) state.turnosArea = areas[0];
  sel.innerHTML = '<option value="">— Selecciona un área —</option>' +
    areas.map(a => '<option value="' + escapeHtml_(a) + '">' + escapeHtml_(a) + '</option>').join('');
  if (state.turnosArea) sel.value = state.turnosArea;
  document.getElementById('turnos-busqueda').value = state.turnosBusqueda || '';

  if (!state._turnosInit) {
    state._turnosInit = true;
    iniciarListenersTurnos_();
  }
  actualizarControlesTurnos_();
  if (areas.length) await cargarRecursosTurnos_();   // también sin área: llena Subgerencia y Empresa
  else {
    turnosPoblarSector_('turnos-sector-select', [], '', false);
    document.getElementById('turnos-grid').innerHTML = '<div class="turnos-vacio">Tu perfil no tiene áreas de relacionamiento asignadas. Pide al Administrador que te asigne tu área (Administración › Usuarios).</div>';
    renderKpisTurnos_();
  }
}

function iniciarListenersTurnos_() {
  selMultiple_('turnos-tipo-select', 'tipos');
  const sel = document.getElementById('turnos-area-select');
  sel.addEventListener('change', () => {
    state.turnosArea = sel.value || null;
    state.turnosFiltroTipo = ''; state.turnosFiltroRecurso = ''; state.turnosFiltroSector = ''; document.getElementById('turnos-tipo-select').value = '';
    turnosPoblarAlcance_();
    cargarRecursosTurnos_();
  });
  // 🏛️ Subgerencia y 🏢 Empresa (17-12-2026): cambian el alcance, así que vuelven a leer los turnos
  document.getElementById('turnos-subg-select').addEventListener('change', (e) => {
    const s = state.turnosFiltroSubg = e.target.value, k = areaClave_(state.turnosArea);
    if (s && k && !state.turnosTodos.some(r => r.subgerencia === s && areaClave_(r.area) === k)) { state.turnosArea = null; state.turnosFiltroSector = ''; }   // el área elegida es de la otra subgerencia
    turnosPoblarAlcance_();
    cargarRecursosTurnos_();
  });
  document.getElementById('turnos-empresa-select').addEventListener('change', (e) => {
    state.turnosFiltroEmpresa = e.target.value;
    turnosPoblarAlcance_();
    cargarRecursosTurnos_();
  });
  document.getElementById('turnos-tipo-select').addEventListener('change', (e) => {
    state.turnosFiltroTipo = e.target.value;
    poblarClavesTurnos_();   // el filtro de claves deja solo las del tipo elegido
    renderGridTurnos_();
  });
  // 🧩 Sector del área (12-12-2026): filtra la grilla, los KPI, las claves, los PDF y los clics de día
  document.getElementById('turnos-sector-select').addEventListener('change', (e) => {
    state.turnosFiltroSector = e.target.value;
    poblarClavesTurnos_();
    renderGridTurnos_();
  });
  document.getElementById('turnos-recurso-select').addEventListener('change', (e) => {
    state.turnosFiltroRecurso = e.target.value; renderGridTurnos_();
  });
  // 🟢 Operativos en el mes (13-12-2026): se conserva al cambiar de área o de mes
  document.getElementById('turnos-operativos-select').addEventListener('change', (e) => {
    state.turnosSoloOperativos = e.target.value === 'op';
    poblarClavesTurnos_();
    renderGridTurnos_();
  });
  document.getElementById('turnos-pdf').addEventListener('click', generarPdfTurnosMensual_);
  const menuPano = document.getElementById('turnos-pano-menu');
  document.getElementById('turnos-pdf-pano').addEventListener('click', (e) => { e.stopPropagation(); menuPano.classList.toggle('show'); });
  menuPano.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pano]');
    if (b) { menuPano.classList.remove('show'); generarPdfPanoramaTurnos_(b.dataset.pano === 'todas'); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.turnos-pano-wrap')) menuPano.classList.remove('show'); });
  // Calendario / Seguimiento
  document.getElementById('turnos-modo-cal').addEventListener('click', () => cambiarModoTurnos_('cal'));
  document.getElementById('turnos-modo-seg').addEventListener('click', () => cambiarModoTurnos_('seg'));
  document.getElementById('turnos-modo-sem').addEventListener('click', () => cambiarModoTurnos_('sem'));
  iniciarListenersSeguimiento_();
  iniciarListenersSemanaTipo_();
  let tBusq = null;
  document.getElementById('turnos-busqueda').addEventListener('input', (e) => {
    clearTimeout(tBusq);
    tBusq = setTimeout(() => { state.turnosBusqueda = e.target.value; renderGridTurnos_(); }, 180);
  });
  document.getElementById('turnos-vista-semana').addEventListener('click', () => cambiarVistaTurnos_('semana'));
  document.getElementById('turnos-vista-mes').addEventListener('click', () => cambiarVistaTurnos_('mes'));
  document.getElementById('turnos-prev').addEventListener('click', () => navegarTurnos_(-1));
  document.getElementById('turnos-next').addEventListener('click', () => navegarTurnos_(1));
  document.getElementById('turnos-hoy').addEventListener('click', () => {
    state.turnosFechaBase = new Date(); actualizarControlesTurnos_(); cargarRecursosTurnos_();
  });
  document.getElementById('turnos-repetir-semana').addEventListener('click', repetirSemanaAnteriorTurnos_);

  // Grilla: delegación de eventos (se registra UNA sola vez; soporta mouse, lápiz y touch)
  const grid = document.getElementById('turnos-grid');
  grid.addEventListener('pointerdown', (e) => {
    const celda = e.target.closest('.turno-celda');
    if (!celda || e.button > 0) return;
    e.preventDefault();
    if (celda.classList.contains('cerrado')) { mostrarToast_('🔒 Día pasado: solo el Administrador puede cambiar los turnos anteriores a hoy.'); return; }
    if (celda.classList.contains('bloqueado')) {
      const r = recursoTurnoPorId_(celda.dataset.rec);
      mostrarToast_('🔒 ' + ((r && r.tipo_recurso) || 'El recurso') + ' inicia operación el ' + formatoFechaCorta_(inicioRecursoISO_(r)) + '. No se puede asignar turno antes.');
      return;
    }
    const clave = celda.dataset.rec + '|' + celda.dataset.fecha;
    turnosArrastre_ = { valor: !state.turnosData[clave], vistos: new Set([clave]) };
    aplicarTurnoCelda_(celda, turnosArrastre_.valor);
  });
  window.addEventListener('pointermove', (e) => {
    if (!turnosArrastre_) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const celda = el && el.closest ? el.closest('.turno-celda') : null;
    if (!celda || celda.classList.contains('bloqueado') || celda.classList.contains('cerrado')) return;
    const clave = celda.dataset.rec + '|' + celda.dataset.fecha;
    if (turnosArrastre_.vistos.has(clave)) return;
    turnosArrastre_.vistos.add(clave);
    aplicarTurnoCelda_(celda, turnosArrastre_.valor);
  });
  const terminarArrastre = () => {
    if (!turnosArrastre_) return;
    turnosArrastre_ = null;
    actualizarTotalesTurnos_();
    guardarTurnosPendientes_();
  };
  window.addEventListener('pointerup', terminarArrastre);
  window.addEventListener('pointercancel', terminarArrastre);

  grid.addEventListener('click', (e) => {
    const th = e.target.closest('.turnos-dia-th');
    if (th) { alternarDiaCompletoTurnos_(th.dataset.fecha); return; }
    const btn = e.target.closest('[data-turno-accion]');
    if (!btn) return;
    const rec = btn.dataset.rec;
    const accion = btn.dataset.turnoAccion;
    if (accion === 'inicio') abrirModalInicioTurnos_(rec);
    else if (accion === 'fila-todo') aplicarFilaTurnos_(rec, 'todo');
    else if (accion === 'fila-habiles') aplicarFilaTurnos_(rec, 'habiles');
    else if (accion === 'fila-limpiar') aplicarFilaTurnos_(rec, 'limpiar');
  });

  // Modal fecha de inicio
  document.getElementById('turnos-inicio-cancelar').addEventListener('click', cerrarModalInicioTurnos_);
  document.getElementById('turnos-inicio-guardar').addEventListener('click', () => guardarInicioTurnos_(false));
  document.getElementById('turnos-inicio-quitar').addEventListener('click', () => guardarInicioTurnos_(true));
  document.getElementById('turnos-inicio-fecha').addEventListener('change', actualizarAvisoInicioTurnos_);
  document.getElementById('turnos-inicio-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'turnos-inicio-overlay') cerrarModalInicioTurnos_();
  });

  // Aviso si hay cambios sin guardar al cerrar la pestaña
  window.addEventListener('beforeunload', (e) => {
    if (turnosPendientes_.length || turnosGuardando_) { e.preventDefault(); e.returnValue = ''; }
  });
}

function actualizarControlesTurnos_() {
  const vista = state.turnosVista;
  document.getElementById('turnos-vista-semana').classList.toggle('active', vista === 'semana');
  document.getElementById('turnos-vista-mes').classList.toggle('active', vista === 'mes');
  document.getElementById('turnos-periodo-label').textContent = etiquetaPeriodo_();
  const rep = document.getElementById('turnos-repetir-semana');
  rep.style.display = vista === 'semana' ? '' : 'none';
  rep.disabled = !state.turnosRecursos.length;
}

function cambiarVistaTurnos_(vista) {
  state.turnosVista = vista;
  actualizarControlesTurnos_();
  cargarRecursosTurnos_();
}
function navegarTurnos_(dir) {
  const base = new Date(state.turnosFechaBase);
  if (state.turnosVista === 'semana') base.setDate(base.getDate() + dir * 7);
  else { base.setDate(1); base.setMonth(base.getMonth() + dir); }
  state.turnosFechaBase = base;
  actualizarControlesTurnos_();
  cargarRecursosTurnos_();
}

/** Desplegable de claves radiales: solo las del tipo elegido (si la clave elegida no es de ese tipo, se limpia). */
function poblarClavesTurnos_() {
  const tiposSel = valoresSel_('turnos-tipo-select'), tipo = tiposSel.length === 1 ? tiposSel[0] : '';
  const sec = state.turnosFiltroSector;
  const lista = state.turnosRecursos.filter(r => (!tiposSel.length || tiposSel.includes(r.tipo_recurso || 'Sin tipo')) && (!sec || turnosSectorClave_(r) === sec) &&
    (!state.turnosSoloOperativos || turnosOperativoEnPeriodo_(r)));
  if (state.turnosFiltroRecurso && !lista.some(r => String(r.id) === String(state.turnosFiltroRecurso))) state.turnosFiltroRecurso = '';
  document.getElementById('turnos-recurso-select').innerHTML =
    '<option value="">📻 ' + (tipo ? 'Todas las claves de ' + escapeHtml_(aTitulo_(tipo)) : tiposSel.length > 1 ? 'Todas las claves de ' + tiposSel.length + ' tipos' : 'Todas las claves') + ' (' + lista.length + ')</option>' +
    lista.map(r => '<option value="' + escapeHtml_(String(r.id)) + '"' + (String(r.id) === String(state.turnosFiltroRecurso) ? ' selected' : '') + '>' +
      escapeHtml_((claveIdRecurso_(r) || 'Sin clave') + (tipo ? '' : ' · ' + aTitulo_(r.tipo_recurso || ''))) + '</option>').join('');
}

let turnosCarga_ = 0;   // n.º de la última carga: si se cambian varios filtros seguidos, solo dibuja la más nueva
async function cargarRecursosTurnos_() {
  const grid = document.getElementById('turnos-grid');
  const nCarga = ++turnosCarga_;
  // Guardar cualquier cambio pendiente antes de recargar
  await guardarTurnosPendientes_();
  if (nCarga !== turnosCarga_) return;
  grid.innerHTML = '<div class="turnos-vacio">Cargando recursos…</div>';

  // Recursos de todas las áreas del usuario (recursosDeAreas_ compara las áreas sin tildes); el alcance se filtra aquí
  const { data: recursos, error } = await recursosDeAreas_(turnosMisAreas_(), 'tipo_recurso');
  if (nCarga !== turnosCarga_) return;
  if (error) {
    grid.innerHTML = '<div class="turnos-vacio">No se pudieron cargar los recursos: ' + escapeHtml_(error.message) + '</div>';
    return;
  }
  // Supervisor de empresa (SQL 195): solo los recursos de su empresa
  state.turnosTodos = (recursos || []).filter(r => esRecursoSupervisado_(r.id));
  turnosPoblarAlcance_();
  // Orden: área (si hay varias), tipo de recurso (orden del sistema) y, dentro, clave radial (FRA6.1, FRA6.2 … orden natural)
  state.turnosRecursos = turnosRecursosAlcance_().sort((a, b) =>
    (state.turnosArea ? 0 : String(a.area || '').localeCompare(String(b.area || ''), 'es')) ||
    compararTipoRecurso_(a.tipo_recurso, b.tipo_recurso) ||
    String(claveRecurso_(a) || '~').localeCompare(String(claveRecurso_(b) || '~'), 'es', { numeric: true }));

  // Tipos para el filtro
  const tipos = [...new Set(state.turnosRecursos.map(r => r.tipo_recurso || 'Sin tipo'))].sort(compararTipoRecurso_);
  if (state.turnosFiltroTipo && !tipos.includes(state.turnosFiltroTipo)) state.turnosFiltroTipo = '';
  document.getElementById('turnos-tipo-select').innerHTML = '<option value="">Todos los tipos (' + state.turnosRecursos.length + ')</option>' +
    tipos.map(t => '<option value="' + escapeHtml_(t) + '"' + (t === state.turnosFiltroTipo ? ' selected' : '') + '>' + escapeHtml_(t) + '</option>').join('');
  actualizarSel_('turnos-tipo-select');   // descarta ya los tipos elegidos que no existen en este alcance
  // 🧩 Sectores del área elegida (12-12-2026)
  state.turnosFiltroSector = turnosPoblarSector_('turnos-sector-select', state.turnosRecursos, state.turnosFiltroSector, !!state.turnosArea);
  // Filtro rápido por clave radial (un recurso), limitado al tipo y al sector elegidos
  poblarClavesTurnos_();

  // Turnos del periodo visible + hoy (para el KPI "en turno hoy" aunque hoy no esté en la vista)
  const fechas = fechasDelPeriodo_();
  const desde = fechaISO_(fechas[0]), hasta = fechaISO_(fechas[fechas.length - 1]);
  const ids = state.turnosRecursos.map(r => r.id);
  state.turnosData = {};
  state.turnosHoy = new Set();
  if (ids.length) {
    const hoyISO = fechaISO_(new Date());
    // Paginado: con varias áreas el mes pasa de las 1.000 filas que entrega cada consulta
    let turnos = [], turnosHoy = [], e1 = null;
    try {
      [turnos, turnosHoy] = await Promise.all([turnosDeRecursosRango_(ids, desde, hasta), turnosDeRecursosRango_(ids, hoyISO, hoyISO)]);
    } catch (e) { e1 = e; }
    if (nCarga !== turnosCarga_) return;
    if (e1) {
      grid.innerHTML = '<div class="turnos-vacio">No se pudieron cargar los turnos: ' + escapeHtml_(e1.message || String(e1)) + '<br><small>¿Ejecutaste 51_calendario_turnos_v2.sql en Supabase?</small></div>';
      return;
    }
    turnos.forEach(t => { if (t.activo) state.turnosData[t.recurso_id + '|' + String(t.fecha).slice(0, 10)] = true; });
    turnosHoy.forEach(t => { if (t.activo) state.turnosHoy.add(String(t.recurso_id)); });
  }
  actualizarControlesTurnos_();
  renderGridTurnos_();
}

function renderKpisTurnos_() {
  const cont = document.getElementById('turnos-kpis');
  if (!cont) return;
  const recs = recursosTurnosVisibles_();
  const fechas = fechasDelPeriodo_();
  const desde = fechaISO_(fechas[0]), hasta = fechaISO_(fechas[fechas.length - 1]);
  const hoy = state.turnosHoy || new Set();
  const enTurnoHoy = recs.filter(r => hoy.has(String(r.id))).length;
  const sinInicio = recs.filter(r => !inicioRecursoISO_(r)).length;
  const inicianPeriodo = recs.filter(r => { const i = inicioRecursoISO_(r); return i && i >= desde && i <= hasta; }).length;
  const porIniciar = recs.filter(r => { const i = inicioRecursoISO_(r); return i && i > hasta; }).length;
  let diasTurno = 0;
  recs.forEach(r => fechas.forEach(d => { if (state.turnosData[r.id + '|' + fechaISO_(d)]) diasTurno++; }));
  const kpi = (v, l, cls) => '<div class="turnos-kpi ' + (cls || '') + '"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>';
  cont.innerHTML =
    kpi(recs.length, 'Recursos visibles') +
    kpi(enTurnoHoy, 'En turno hoy', 'verde') +
    kpi(diasTurno, 'Días-turno en el periodo', 'azul') +
    kpi(inicianPeriodo, 'Inician operación en el periodo', 'azul') +
    kpi(porIniciar, 'Aún no inician (después del periodo)') +
    kpi(sinInicio, 'Sin fecha de inicio', sinInicio ? 'ambar' : '');
}

function renderGridTurnos_() {
  const grid = document.getElementById('turnos-grid');
  const fechas = fechasDelPeriodo_();
  const isos = fechas.map(fechaISO_);
  const hoyISO = fechaISO_(new Date());
  const recs = recursosTurnosVisibles_();
  renderKpisTurnos_();

  if (!state.turnosArea && !state.turnosFiltroSubg && !state.turnosFiltroEmpresa) {
    grid.innerHTML = '<div class="turnos-vacio">' + (esSupervisor_() ? 'Selecciona un área para ver y planificar sus recursos.'
      : 'Selecciona un área, una subgerencia o una empresa para ver y planificar sus recursos.') + '</div>';
    return;
  }
  if (!state.turnosRecursos.length) {
    grid.innerHTML = '<div class="turnos-vacio">' + (esSupervisor_() ? 'Tu empresa (' + escapeHtml_(state.supervisor.empresa) + ') no tiene recursos en esta área.'
      : 'Esta área no tiene recursos asignados. Asígnalos desde Administración → Recursos por Área.') + '</div>';
    return;
  }
  if (!recs.length) {
    grid.innerHTML = '<div class="turnos-vacio">Ningún recurso coincide con el filtro.</div>';
    return;
  }

  let html = '<table class="turnos-tabla"><thead><tr><th class="col-rec">Recurso</th>';
  fechas.forEach((d, i) => {
    const iso = isos[i];
    const cls = ['turnos-dia-th'];
    if (iso === hoyISO) cls.push('hoy');
    if (d.getDay() === 0 || d.getDay() === 6) cls.push('finde');
    html += '<th class="' + cls.join(' ') + '" data-fecha="' + iso + '" title="' + formatoFechaCorta_(iso) +
      (turnoPasadoBloqueado_(iso) ? ' — 🔒 día pasado: solo el Administrador lo cambia' : ' — clic para marcar/desmarcar en todos los recursos visibles') + '">' +
      '<div class="ds">' + TURNOS_DIAS[d.getDay()] + '</div><div class="dn">' + d.getDate() + '</div></th>';
  });
  html += '<th class="col-total" title="Días trabajados (en turno) / días que opera el recurso en el periodo, y % completado">Avance</th></tr></thead><tbody>';

  let areaFila = null;   // sin un área elegida: una fila de título por cada área
  const porArea = {};
  if (!state.turnosArea) recs.forEach(r => { porArea[r.area || ''] = (porArea[r.area || ''] || 0) + 1; });
  recs.forEach(r => {
    if (!state.turnosArea && (r.area || '') !== areaFila) {
      areaFila = r.area || '';
      html += '<tr class="turnos-fila-area"><td class="col-rec">🧭 ' + escapeHtml_(areaFila || 'Sin área') + ' <small>' + Number(porArea[areaFila]) + '</small></td><td colspan="' + (isos.length + 1) + '"></td></tr>';
    }
    const rid = escapeHtml_(String(r.id));
    const inst = r.instituciones || { nombre: '', color_hex: '#64748B' };
    const ini = inicioRecursoISO_(r);
    let chipCls = '', chipTxt;
    if (!ini) { chipCls = 'sin'; chipTxt = '⚠ Sin fecha de inicio'; }
    else if (ini > hoyISO) { chipCls = 'futura'; chipTxt = '▶ Inicia ' + formatoFechaCorta_(ini); }
    else chipTxt = '✓ Desde ' + formatoFechaCorta_(ini);
    // Fila compacta (14-10-2026): CLAVE RADIAL + tipo · sector; acciones a la derecha.
    // La ruta y la fecha de inicio salen de la vista (la fecha queda en el botón 📅 y en el título).
    const claveR = claveRecurso_(r);
    html += '<tr><td class="col-rec"><div class="turnos-rec-compacta"><div class="turnos-rec-txt">' +
      '<div class="turnos-rec-clave" title="' + escapeHtml_((claveR || '') + (r.codigo_ref ? ' · ID ' + r.codigo_ref : '') + (inst.nombre ? ' · ' + inst.nombre : '') + (r.empresa ? ' · 🏢 ' + r.empresa : '') + ' · ' + chipTxt.replace(/^\S+\s/, '')) + '">' +
        '<span class="turnos-swatch" style="background:' + escapeHtml_(inst.color_hex || plColorTipo_(r.tipo_recurso)) + ';"></span>📻 ' + escapeHtml_(claveR || 'Sin clave') +
        (r.codigo_ref && r.codigo_ref !== claveR ? ' <small>' + escapeHtml_(r.codigo_ref) + '</small>' : '') + '</div>' +
      '<div class="turnos-rec-sub" title="' + escapeHtml_(r.tipo_recurso || '') + '">' + escapeHtml_(aTitulo_(r.tipo_recurso || '—')) + (r.sector ? ' · ' + escapeHtml_(r.sector) : '') + '</div></div>' +
      '<span class="turnos-fila-acc">' +
        '<button class="' + (chipCls === 'sin' ? 'aviso' : '') + '" data-turno-accion="inicio" data-rec="' + rid + '" title="Fecha de inicio: ' + escapeHtml_(chipTxt.replace(/^\S+\s/, '')) + ' — clic para editar">' + (chipCls === 'sin' ? '⚠' : '📅') + '</button>' +
        '<button data-turno-accion="fila-todo" data-rec="' + rid + '" title="Activar todos los días permitidos del periodo">✓</button>' +
        '<button data-turno-accion="fila-habiles" data-rec="' + rid + '" title="Activar solo lunes a viernes (permitidos)">L–V</button>' +
        '<button data-turno-accion="fila-limpiar" data-rec="' + rid + '" title="Quitar todos los turnos del periodo">✕</button>' +
      '</span></div></td>';
    let total = 0;
    fechas.forEach((d, i) => {
      const iso = isos[i];
      const activo = !!state.turnosData[r.id + '|' + iso];
      if (activo) total++;
      const cls = ['turno-celda'];
      const permitido = turnoPermitido_(r, iso);
      if (activo) cls.push('activo');
      else if (permitido) cls.push('libre');   // por defecto: día libre (amarillo, "L")
      if (!permitido) cls.push('bloqueado');
      if (ini && iso === ini) cls.push('inicio');
      if (iso === hoyISO) cls.push('hoy');
      if (iso < hoyISO) cls.push('pasado');
      const cerrado = turnoPasadoBloqueado_(iso);   // 🔒 día pasado: solo el Administrador lo cambia
      if (cerrado) cls.push('cerrado');
      if (d.getDay() === 0 || d.getDay() === 6) cls.push('finde');
      const titulo = !turnoPermitido_(r, iso) ? 'Bloqueado: inicia operación el ' + formatoFechaCorta_(ini)
        : (ini && iso === ini ? 'Día de inicio de operación · ' : '') + formatoFechaCorta_(iso) + (activo ? ' · en turno' : ' · libre') +
          (cerrado ? ' · 🔒 día pasado (solo el Administrador lo cambia)' : '');
      html += '<td class="' + cls.join(' ') + '" data-rec="' + rid + '" data-fecha="' + iso + '" title="' + titulo + '"><div class="tc">' + (activo ? '✓' : permitido ? 'L' : '') + '</div></td>';
    });
    html += '<td class="col-total" data-total-rec="' + rid + '">' + celdaAvanceTurnos_(r, isos) + '</td></tr>';
  });
  html += '</tbody><tfoot><tr><td class="col-rec">En turno</td>';
  isos.forEach(iso => {
    const n = recs.filter(r => state.turnosData[r.id + '|' + iso]).length;
    html += '<td data-total-fecha="' + iso + '">' + n + '</td>';
  });
  const suma = recs.reduce((acc, r) => acc + isos.filter(iso => state.turnosData[r.id + '|' + iso]).length, 0);
  html += '<td class="col-total" id="turnos-total-general">' + suma + '</td></tr></tfoot></table>';
  grid.innerHTML = html;
}

/** Turnos activos de varios recursos en un rango (en tandas de 100 ids y paginado por 1.000 filas). */
async function turnosDeRecursosRango_(ids, desde, hasta, columnas) {
  const filas = [];
  for (let i = 0; i < ids.length; i += 100) {
    const tanda = ids.slice(i, i + 100);
    for (let d = 0; ; d += 1000) {
      const { data, error } = await supabaseClient.from('recurso_turnos').select(columnas || 'recurso_id, fecha, activo')
        .in('recurso_id', tanda).gte('fecha', desde).lte('fecha', hasta).order('fecha').order('recurso_id').range(d, d + 999);
      if (error) throw error;
      filas.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
  }
  return filas;
}

/* ── PDF mensual: una hoja por recurso visible con su calendario del mes (turno / libre) ── */
/* ── PDF panorama (13-10-2026): todos los recursos del mes en una grilla compacta
 *    (T turno · L libre · gris = aún no opera) + hoja final con los recursos disponibles
 *    por día (n.º y % sobre los que ya operan) y por tipo. Área actual (con filtros) o todas. */
async function generarPdfPanoramaTurnos_(todas) {
  const { jsPDF } = window.jspdf || {};
  if (!jsPDF) { mostrarToast_('No se pudo cargar la librería de PDF.'); return; }
  const base = new Date(state.turnosFechaBase);
  const y = base.getFullYear(), m = base.getMonth();
  const nDias = new Date(y, m + 1, 0).getDate();
  const desde = fechaISO_(new Date(y, m, 1)), hasta = fechaISO_(new Date(y, m, nDias));
  setEstadoTurnos_('guardando', 'Generando PDF…');
  await guardarTurnosPendientes_();
  let recs, alcance;
  try {
    if (todas) {
      const esAdmin = state.perfil && state.perfil.perfil === 'Administrador';
      const areas = turnosMisAreas_();
      const { data, error } = await recursosDeAreas_(areas, 'id');
      if (error) throw error;
      recs = (data || []).filter(r => esRecursoSupervisado_(r.id));   // Supervisor (SQL 195): su empresa
      alcance = esAdmin ? 'Todas las áreas' : 'Mis áreas (' + areas.length + ')';
    } else {
      recs = recursosTurnosVisibles_();
      alcance = turnosAlcanceTxt_();
    }
  } catch (e) { setEstadoTurnos_('error', 'Error'); mostrarToast_('No se pudieron leer los recursos: ' + (e.message || e)); return; }
  if (!recs.length) { setEstadoTurnos_('', ''); mostrarToast_('No hay recursos para el PDF.'); return; }
  let turnos;
  try { turnos = await turnosDeRecursosRango_(recs.map(r => r.id), desde, hasta); }
  catch (e) { setEstadoTurnos_('error', 'Error'); mostrarToast_('No se pudieron leer los turnos: ' + e.message); return; }
  const activos = new Set(turnos.filter(t => t.activo).map(t => t.recurso_id + '|' + String(t.fecha).slice(0, 10)));
  const multiArea = new Set(recs.map(r => r.area || '')).size > 1;
  recs = recs.slice().sort((a, b) => String(a.area || '').localeCompare(String(b.area || ''), 'es') ||
    compararTipoRecurso_(a.tipo_recurso, b.tipo_recurso) ||
    String(claveRecurso_(a) || '').localeCompare(String(claveRecurso_(b) || ''), 'es', { numeric: true }));

  // Estado de cada recurso por día: 'T' turno, 'L' libre, '' no opera
  const dias = Array.from({ length: nDias }, (_, i) => { const d = new Date(y, m, i + 1); return { n: i + 1, iso: fechaISO_(d), dow: d.getDay() }; });
  const est = (r, dd) => !turnoPermitido_(r, dd.iso) ? '' : activos.has(r.id + '|' + dd.iso) ? 'T' : 'L';
  const mesTxt = TURNOS_MESES[m] + ' ' + y;
  const hoyIso = fechaISO_(new Date());

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = 297, H = 210, M = 8;
  const cClave = 22, cTipo = 30, cArea = multiArea ? 24 : 0, cTot = 9;
  const x0 = M + cClave + cTipo + cArea;
  const cDia = (W - M - cTot - x0) / nDias;
  const filaH = 4.1;
  const VERDE = [34, 197, 94], AMAR = [253, 230, 138], GRIS = [226, 232, 240];
  const corta = (t, ancho) => { t = String(t == null ? '' : t); if (doc.getTextWidth(t) <= ancho) return t;
    while (t.length > 1 && doc.getTextWidth(t + '…') > ancho) t = t.slice(0, -1); return t + '…'; };
  const cabecera = (sub) => {
    doc.setFillColor(15, 23, 42); doc.rect(0, 0, W, 15, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5);
    doc.text('Panorama de turnos · ' + mesTxt, M, 7.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    doc.text(alcance + ' · ' + recs.length + ' recursos' + (sub ? ' · ' + sub : ''), M, 12);
    doc.text('Emitido ' + formatoFechaCorta_(hoyIso), W - M, 7.5, { align: 'right' });
    // Leyenda
    let lx = W - M - 92;
    [[VERDE, 'T', 'Turno'], [AMAR, 'L', 'Libre'], [GRIS, '', 'Aún no opera']].forEach(([c, l, t]) => {
      doc.setFillColor(...c); doc.rect(lx, 9.3, 4, 3.4, 'F');
      doc.setTextColor(255, 255, 255); doc.setFontSize(7.5); doc.text(t, lx + 5.2, 12); lx += 30;
    });
    doc.setTextColor(30, 41, 59);
  };
  const cabColumnas = (yy, resumen) => {
    doc.setFillColor(241, 245, 249); doc.rect(M, yy, W - 2 * M, 7, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(71, 85, 105);
    if (resumen) doc.text('Día del mes', M + 1, yy + 4.6);
    else {
      doc.text('Clave radial', M + 1, yy + 4.6); doc.text('Tipo', M + cClave + 1, yy + 4.6);
      if (multiArea) doc.text('Área', M + cClave + cTipo + 1, yy + 4.6);
    }
    dias.forEach((dd, i) => {
      const x = x0 + i * cDia;
      if (dd.dow === 0 || dd.dow === 6) { doc.setFillColor(226, 232, 240); doc.rect(x, yy, cDia, 7, 'F'); }
      doc.setFontSize(6.3); doc.text(String(dd.n), x + cDia / 2, yy + 3.2, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(5.2); doc.text(TURNOS_DIAS[dd.dow], x + cDia / 2, yy + 6.1, { align: 'center' });
      doc.setFont('helvetica', 'bold');
    });
    doc.setFontSize(6.3); doc.text(resumen ? 'Total' : 'Días T', W - M - cTot / 2, yy + 4.6, { align: 'center' });
    doc.setTextColor(30, 41, 59);
    return yy + 7;
  };

  // 1) Grilla de recursos
  cabecera('');
  let yy = cabColumnas(18);
  let areaPrev = null;
  recs.forEach((r, i) => {
    const nuevaArea = multiArea && r.area !== areaPrev;
    if (yy + filaH * (nuevaArea ? 2 : 1) > H - 9) { doc.addPage(); cabecera('(continuación)'); yy = cabColumnas(18); areaPrev = null; }
    if (multiArea && r.area !== areaPrev) {
      const n = recs.filter(x => x.area === r.area).length;
      doc.setFillColor(219, 234, 254); doc.rect(M, yy, W - 2 * M, filaH, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6.8); doc.setTextColor(30, 64, 175);
      doc.text((r.area || 'Sin área') + '  ·  ' + n + ' recursos', M + 1, yy + 2.95);
      doc.setTextColor(30, 41, 59);
      yy += filaH; areaPrev = r.area;
    }
    if (i % 2) { doc.setFillColor(248, 250, 252); doc.rect(M, yy, x0 - M, filaH, 'F'); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.6);
    doc.text(corta(claveRecurso_(r) || r.codigo_ref || '—', cClave - 2), M + 1, yy + 2.95);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6);
    doc.text(corta(aTitulo_(r.tipo_recurso || ''), cTipo - 2), M + cClave + 1, yy + 2.95);
    if (multiArea) doc.text(corta(r.area || '', cArea - 2), M + cClave + cTipo + 1, yy + 2.95);
    let nT = 0;
    dias.forEach((dd, k) => {
      const e = est(r, dd), x = x0 + k * cDia;
      doc.setFillColor(...(e === 'T' ? VERDE : e === 'L' ? AMAR : GRIS));
      doc.rect(x + 0.25, yy + 0.25, cDia - 0.5, filaH - 0.5, 'F');
      if (e) {
        doc.setFontSize(5.4); doc.setFont('helvetica', 'bold');
        doc.setTextColor(...(e === 'T' ? [255, 255, 255] : [146, 64, 14]));
        doc.text(e, x + cDia / 2, yy + 2.9, { align: 'center' });
        doc.setTextColor(30, 41, 59);
      }
      if (e === 'T') nT++;
    });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.6);
    doc.text(String(nT), W - M - cTot / 2, yy + 2.95, { align: 'center' });
    yy += filaH;
  });

  // 2) Resumen: recursos disponibles (en turno) por día
  const porDia = dias.map(dd => {
    let operan = 0, turno = 0;
    recs.forEach(r => { const e = est(r, dd); if (e) { operan++; if (e === 'T') turno++; } });
    return { operan, turno, libre: operan - turno, pct: operan ? Math.round(turno / operan * 100) : 0 };
  });
  doc.addPage();
  cabecera('Resumen por día');
  // KPIs del mes
  const conOp = porDia.filter(d => d.operan);
  const prom = conOp.length ? conOp.reduce((s, d) => s + d.turno, 0) / conOp.length : 0;
  const promPct = conOp.length ? Math.round(conOp.reduce((s, d) => s + d.pct, 0) / conOp.length) : 0;
  const minD = conOp.length ? conOp.reduce((a, d) => (d.turno < a.turno ? d : a), conOp[0]) : null;
  const maxD = conOp.length ? conOp.reduce((a, d) => (d.turno > a.turno ? d : a), conOp[0]) : null;
  // Tarjetas explicadas (14-10-2026): valor + qué es + cómo se lee
  const promOp = conOp.length ? conOp.reduce((s, d) => s + d.operan, 0) / conOp.length : 0;
  const DSEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const fechaDe = d => { const k = porDia.indexOf(d); return DSEM[dias[k].dow] + ' ' + dias[k].n + ' ' + TURNOS_MESES[m].slice(0, 3).toLowerCase(); };
  const num1 = v => (Math.round(v * 10) / 10).toLocaleString('es-CL');
  const kpis = [
    ['Recursos en el calendario', String(recs.length), 'Total de recursos incluidos en este PDF.', [37, 99, 235]],
    ['Disponibles por día (promedio)', num1(prom) + ' de ' + num1(promOp), 'En turno cada día, en promedio, de los recursos que operan ese día.', [22, 163, 74]],
    ['Disponibilidad promedio', promPct + ' %', 'En turno ÷ que operan, promediado entre los días del mes.', [22, 163, 74]],
    ['Día con MENOS disponibles', minD ? fechaDe(minD) : '—', minD ? minD.turno + ' de ' + minD.operan + ' recursos en turno ese día (' + minD.pct + ' %).' : 'Sin días con recursos operando.', [220, 38, 38]],
    ['Día con MÁS disponibles', maxD ? fechaDe(maxD) : '—', maxD ? maxD.turno + ' de ' + maxD.operan + ' recursos en turno ese día (' + maxD.pct + ' %).' : 'Sin días con recursos operando.', [124, 58, 237]],
  ];
  const kw = (W - 2 * M - 4 * 3) / 5, kh = 21;
  kpis.forEach(([t, v, nota, c], i) => {
    const x = M + i * (kw + 3);
    doc.setDrawColor(226, 232, 240); doc.setFillColor(255, 255, 255); doc.roundedRect(x, 18, kw, kh, 1.5, 1.5, 'FD');
    doc.setFillColor(...c); doc.rect(x, 18, 1.2, kh, 'F');
    doc.setTextColor(...c); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(v, x + 4, 24.5);
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.text(t, x + 4, 29);
    doc.setTextColor(100, 116, 139); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.3);
    doc.text(doc.splitTextToSize(nota, kw - 6).slice(0, 2), x + 4, 32.4);
  });
  // Cómo se leen los términos
  doc.setFontSize(6.6); doc.setTextColor(71, 85, 105);
  doc.text('Cómo leer:  OPERAN = recursos vigentes ese día (dentro de su fecha de inicio y término de operación)  ·  ' +
    'EN TURNO (T, verde) = disponibles ese día  ·  LIBRE (L, amarillo) = operan pero ese día no tienen turno  ·  % = en turno ÷ operan.', M, 43.5);
  // Gráfico de barras: disponibles (verde) sobre los que operan (amarillo = libres), con % arriba
  const gx = x0, gy = 47, gh = 66;
  const maxOp = Math.max(1, ...porDia.map(d => d.operan));
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(30, 41, 59);
  doc.text('Recursos disponibles por día', M, gy + 3);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(100, 116, 139);
  doc.text('Barra = recursos que operan', M, gy + 8); doc.text('Verde = en turno (disponibles)', M, gy + 12); doc.text('Amarillo = libres', M, gy + 16);
  doc.text('% = disponibles / operan', M, gy + 20);
  doc.setDrawColor(203, 213, 225); doc.line(gx, gy + gh, W - M - cTot, gy + gh);
  porDia.forEach((d, i) => {
    const x = gx + i * cDia + cDia * 0.15, w = cDia * 0.7;
    const hOp = d.operan / maxOp * (gh - 10), hT = d.turno / maxOp * (gh - 10);
    if (d.operan) {
      doc.setFillColor(...AMAR); doc.rect(x, gy + gh - hOp, w, hOp, 'F');
      doc.setFillColor(...VERDE); doc.rect(x, gy + gh - hT, w, hT, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(5.6);
      doc.setTextColor(...(d.pct >= 50 ? [21, 128, 61] : [185, 28, 28]));
      doc.text(d.pct + '%', x + w / 2, gy + gh - hOp - 1.2, { align: 'center' });
    }
    doc.setTextColor(71, 85, 105); doc.setFont('helvetica', 'normal'); doc.setFontSize(5.8);
    doc.text(String(i + 1), x + w / 2, gy + gh + 3, { align: 'center' });
  });
  // Tabla por día (mismas columnas que la grilla)
  let ty = gy + gh + 7;
  ty = cabColumnas(ty, true);
  const filaRes = (etq, vals, opts) => {
    opts = opts || {};
    if (opts.fondo) { doc.setFillColor(...opts.fondo); doc.rect(M, ty, W - 2 * M, 4.6, 'F'); }
    doc.setFont('helvetica', opts.neg ? 'bold' : 'normal'); doc.setFontSize(6.6); doc.setTextColor(...(opts.color || [30, 41, 59]));
    doc.text(corta(etq, x0 - M - 2), M + 1, ty + 3.2);
    vals.forEach((v, i) => doc.text(String(v), x0 + i * cDia + cDia / 2, ty + 3.2, { align: 'center' }));
    if (opts.total != null) doc.text(String(opts.total), W - M - cTot / 2, ty + 3.2, { align: 'center' });
    doc.setDrawColor(226, 232, 240); doc.line(M, ty + 4.6, W - M, ty + 4.6);
    ty += 4.6;
  };
  filaRes('Recursos que operan', porDia.map(d => d.operan));
  filaRes('Disponibles (en turno)', porDia.map(d => d.turno), { neg: true, color: [21, 128, 61], fondo: [220, 252, 231], total: porDia.reduce((s, d) => s + d.turno, 0) });
  filaRes('Libres', porDia.map(d => d.libre), { color: [146, 64, 14] });
  filaRes('% disponible', porDia.map(d => d.operan ? d.pct : '—'), { neg: true, fondo: [241, 245, 249] });
  // Disponibles por tipo y día
  const tipos = [...new Set(recs.map(r => aTitulo_(r.tipo_recurso || 'Sin tipo')))].sort(compararTipoRecurso_);
  ty += 2;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(71, 85, 105);
  doc.text('DISPONIBLES POR TIPO', M + 1, ty + 3); ty += 4.5;
  tipos.forEach(t => {
    if (ty + 4.6 > H - 9) { doc.addPage(); cabecera('Resumen por día (continuación)'); ty = cabColumnas(18, true); }
    const rs = recs.filter(r => aTitulo_(r.tipo_recurso || 'Sin tipo') === t);
    const vals = dias.map(dd => rs.filter(r => est(r, dd) === 'T').length);
    filaRes(t + ' (' + rs.length + ')', vals, { total: vals.reduce((s, v) => s + v, 0) });
  });

  // Pie
  const nPag = doc.getNumberOfPages();
  for (let i = 1; i <= nPag; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(148, 163, 184);
    doc.text('Copamiento Territorial · Calendario de Turnos · «Días T» = días de turno del recurso en el mes', M, H - 4);
    doc.text('Hoja ' + i + ' de ' + nPag, W - M, H - 4, { align: 'right' });
  }
  const etq = todas ? 'todas' : turnosAlcanceArchivo_();
  doc.save('panorama_turnos_' + etq + '_' + y + '-' + String(m + 1).padStart(2, '0') + '.pdf');
  setEstadoTurnos_('ok', 'PDF listo');
  mostrarToast_('✅ Panorama descargado: ' + recs.length + ' recursos, ' + nPag + ' hoja(s).');
}

async function generarPdfTurnosMensual_() {
  const { jsPDF } = window.jspdf || {};
  if (!jsPDF) { mostrarToast_('No se pudo cargar la librería de PDF.'); return; }
  const recs = recursosTurnosVisibles_();
  if (!recs.length) { mostrarToast_('No hay recursos visibles para el PDF.'); return; }
  const base = new Date(state.turnosFechaBase);
  const y = base.getFullYear(), m = base.getMonth();
  const nDias = new Date(y, m + 1, 0).getDate();
  const desde = fechaISO_(new Date(y, m, 1)), hasta = fechaISO_(new Date(y, m, nDias));
  setEstadoTurnos_('guardando', 'Generando PDF…');
  await guardarTurnosPendientes_();
  let turnos;
  try { turnos = await turnosDeRecursosRango_(recs.map(r => r.id), desde, hasta); }
  catch (e) { setEstadoTurnos_('error', 'Error'); mostrarToast_('No se pudieron leer los turnos: ' + e.message); return; }
  const activos = new Set(turnos.filter(t => t.activo).map(t => t.recurso_id + '|' + String(t.fecha).slice(0, 10)));
  const mesTxt = TURNOS_MESES[m] + ' ' + y;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210, M = 14, colW = (W - 2 * M) / 7, filaH = 24;
  const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  recs.forEach((r, idx) => {
    if (idx) doc.addPage();
    const clave = claveRecurso_(r) || 'Sin clave', ini = inicioRecursoISO_(r);
    // Encabezado
    doc.setFillColor(15, 23, 42); doc.rect(0, 0, W, 30, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.text('CALENDARIO DE TURNOS · ' + mesTxt.toUpperCase(), M, 10);
    doc.setFontSize(22); doc.text(clave, M, 22);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    doc.text(aTitulo_(r.tipo_recurso || '') + (r.codigo_ref ? '  ·  ID ' + r.codigo_ref : ''), W - M, 15, { align: 'right' });
    doc.text((r.area || '') + (r.sector ? '  ·  ' + r.sector : '') + (r.empresa ? '  ·  ' + r.empresa : ''), W - M, 21, { align: 'right' });
    doc.setTextColor(15, 23, 42);
    // Resumen
    let nT = 0, nL = 0, nB = 0;
    for (let d = 1; d <= nDias; d++) {
      const iso = fechaISO_(new Date(y, m, d));
      if (!turnoPermitido_(r, iso)) nB++; else if (activos.has(r.id + '|' + iso)) nT++; else nL++;
    }
    doc.setFontSize(10);
    doc.text('Inicio de operación: ' + (ini ? formatoFechaCorta_(ini) : 'sin fecha'), M, 39);
    const chip = (x, rgb, txt) => { doc.setFillColor(...rgb); doc.roundedRect(x, 34.5, 42, 7, 2, 2, 'F'); doc.setFont('helvetica', 'bold'); doc.text(txt, x + 21, 39.3, { align: 'center' }); doc.setFont('helvetica', 'normal'); };
    chip(W - M - 3 * 44, [134, 239, 172], 'T  Turno: ' + nT + ' días');
    chip(W - M - 2 * 44, [253, 230, 138], 'L  Libre: ' + nL + ' días');
    if (nB) chip(W - M - 44, [226, 232, 240], 'No opera: ' + nB + ' días');
    // Grilla del mes (lunes a domingo)
    const top = 48;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    DIAS.forEach((dd, i) => { doc.setFillColor(241, 245, 249); doc.rect(M + i * colW, top, colW, 7, 'F'); doc.text(dd, M + i * colW + colW / 2, top + 4.8, { align: 'center' }); });
    const offset = (new Date(y, m, 1).getDay() + 6) % 7;
    for (let d = 1; d <= nDias; d++) {
      const pos = offset + d - 1, fila = Math.floor(pos / 7), col = pos % 7;
      const x = M + col * colW, yy = top + 7 + fila * filaH;
      const iso = fechaISO_(new Date(y, m, d));
      const permitido = turnoPermitido_(r, iso), turno = activos.has(r.id + '|' + iso);
      const rgb = !permitido ? [241, 245, 249] : turno ? [134, 239, 172] : [253, 230, 138];
      doc.setFillColor(...rgb); doc.setDrawColor(203, 213, 225); doc.rect(x, yy, colW, filaH, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(51, 65, 85);
      doc.text(String(d), x + 2.5, yy + 5.5);
      doc.setFontSize(17); doc.setTextColor(...(!permitido ? [148, 163, 184] : turno ? [21, 128, 61] : [146, 64, 14]));
      doc.text(!permitido ? '—' : turno ? 'T' : 'L', x + colW / 2, yy + 16, { align: 'center' });
      doc.setFontSize(7); doc.setFont('helvetica', 'normal');
      doc.text(!permitido ? 'No opera' : turno ? 'TURNO' : 'LIBRE', x + colW / 2, yy + 21, { align: 'center' });
      if (iso === ini) { doc.setDrawColor(37, 99, 235); doc.setLineWidth(0.8); doc.line(x + 0.4, yy, x + 0.4, yy + filaH); doc.setLineWidth(0.2); }
      doc.setTextColor(15, 23, 42);
    }
    // Pie
    doc.setFontSize(8); doc.setTextColor(100, 116, 139);
    doc.text('T = en turno · L = libre · — = antes de la fecha de inicio de operación. Generado el ' + formatoFechaCorta_(fechaISO_(new Date())) + ' · Copamiento Territorial.', M, 287);
    doc.text('Hoja ' + (idx + 1) + ' de ' + recs.length, W - M, 287, { align: 'right' });
    doc.setTextColor(15, 23, 42);
  });
  const nombre = 'turnos_' + (recs.length === 1 ? normalizarTextoTurnos_(claveRecurso_(recs[0]) || 'recurso').toUpperCase().replace(/[^\w.-]+/g, '_') : turnosAlcanceArchivo_()) +
    '_' + y + '-' + String(m + 1).padStart(2, '0') + '.pdf';
  doc.save(nombre);
  setEstadoTurnos_('ok', 'PDF generado');
  mostrarToast_('📄 PDF de ' + mesTxt + ': ' + recs.length + ' recurso(s), una hoja por recurso.');
}

/* ── Calendario / Seguimiento ── */
function cambiarModoTurnos_(modo) {
  state.turnosModo = modo;
  document.getElementById('turnos-modo-cal').classList.toggle('active', modo === 'cal');
  document.getElementById('turnos-modo-seg').classList.toggle('active', modo === 'seg');
  document.getElementById('turnos-vista-cal').style.display = modo === 'cal' ? '' : 'none';
  document.getElementById('turnos-vista-seg').style.display = modo === 'seg' ? '' : 'none';
  document.getElementById('turnos-modo-sem').classList.toggle('active', modo === 'sem');
  document.getElementById('turnos-vista-sem').style.display = modo === 'sem' ? '' : 'none';
  if (modo === 'seg') cargarSeguimientoTurnos_();
  else if (modo === 'sem') cargarSemanaTipo_();
  else cargarRecursosTurnos_();
}

/* ── Seguimiento: qué recursos falta actualizar en el calendario de turnos (13-10-2026) ──
 * Para el mes elegido, cada recurso queda:
 *   🟢 Al día          : opera en el mes y tiene al menos un día de turno cargado
 *   🔴 Falta actualizar : opera en el mes (inicio ≤ fin de mes) y NO tiene turnos cargados
 *   ⏳ Aún no inicia    : su fecha de inicio es posterior al mes
 *   ⚪ Sin fecha de inicio
 * Responsables: Jefes de Área asignados al área (perfil_areas). */
state.seg = { mes: null, recursos: [], turnos: {}, ultima: {}, responsables: {}, areaSel: '' };
function iniciarListenersSeguimiento_() {
  const re = () => renderSeguimientoTurnos_();
  document.getElementById('seg-subg').addEventListener('change', () => { state.seg.areaSel = ''; poblarFiltrosSeguimiento_(); re(); });
  document.getElementById('seg-area').addEventListener('change', () => { poblarSectorSeguimiento_(); re(); });
  document.getElementById('seg-sector').addEventListener('change', re);
  document.getElementById('seg-empresa').addEventListener('change', re);
  document.getElementById('seg-estado').addEventListener('change', re);
  const mover = (n) => { const b = state.seg.mes; state.seg.mes = new Date(b.getFullYear(), b.getMonth() + n, 1); cargarSeguimientoTurnos_(); };
  document.getElementById('seg-prev').addEventListener('click', () => mover(-1));
  document.getElementById('seg-next').addEventListener('click', () => mover(1));
  document.getElementById('seg-hoy').addEventListener('click', () => { state.seg.mes = null; cargarSeguimientoTurnos_(); });
  document.getElementById('seg-recargar').addEventListener('click', () => { state.seg.recursos = []; cargarSeguimientoTurnos_(); });
  document.getElementById('turnos-seguimiento').addEventListener('click', (e) => {
    const ir = e.target.closest('[data-seg-ir]');
    if (ir) { irAlCalendarioDesdeSeguimiento_(ir.dataset.segArea, ir.dataset.segIr); return; }
    const fila = e.target.closest('[data-seg-area-fila]');
    if (fila) { const a = fila.dataset.segAreaFila; document.getElementById('seg-area').value = document.getElementById('seg-area').value === a ? '' : a; poblarSectorSeguimiento_(); re(); }
  });
}
function irAlCalendarioDesdeSeguimiento_(area, idRec) {
  // Abre el calendario en el área, el mes evaluado y el recurso (filtro por clave radial)
  const areas = turnosMisAreas_();
  state.turnosArea = areas.find(a => areaClave_(a) === areaClave_(area)) || area;
  state.turnosFiltroTipo = ''; state.turnosFiltroRecurso = idRec || ''; state.turnosFiltroSector = ''; state.turnosFiltroSubg = ''; state.turnosFiltroEmpresa = ''; document.getElementById('turnos-tipo-select').value = '';
  state.turnosSoloOperativos = false; document.getElementById('turnos-operativos-select').value = '';   // que el recurso pedido se vea siempre
  state.turnosVista = 'mes'; state.turnosFechaBase = new Date(state.seg.mes);
  document.getElementById('turnos-area-select').value = state.turnosArea;
  cambiarModoTurnos_('cal');
}
async function cargarSeguimientoTurnos_() {
  const cont = document.getElementById('turnos-seguimiento');
  if (!state.seg.mes) { const h = new Date(); state.seg.mes = new Date(h.getFullYear(), h.getMonth(), 1); }
  const mes = state.seg.mes;
  document.getElementById('seg-mes-label').textContent = TURNOS_MESES[mes.getMonth()] + ' ' + mes.getFullYear();
  cont.innerHTML = '<div class="turnos-vacio">Cargando recursos y turnos…</div>';
  try {
    await turnosCargarAreaHom_();
    const areas = turnosMisAreas_();   // 12-12-2026: Jefe / GRT solo sus áreas (id o nombre); Admin todas
    if (!state.seg.recursos.length) {
      const { data, error } = await recursosDeAreas_(areas, 'id');
      if (error) throw error;
      state.seg.recursos = (data || []).filter(r => esRecursoSupervisado_(r.id));   // Supervisor (SQL 195): su empresa
      // Responsables (Jefes de Área) por área; si la BD no lo permite, se omite
      try {
        const { data: pa } = await supabaseClient.from('perfil_areas').select('perfil_id, area');
        const ids = [...new Set((pa || []).map(x => x.perfil_id))];
        const { data: pf } = ids.length ? await supabaseClient.from('perfiles').select('id, nombre_completo, perfil').in('id', ids) : { data: [] };
        const nom = {}; (pf || []).forEach(p => { if (esJefeAreaPerfil_(p.perfil)) nom[p.id] = p.nombre_completo || 'Jefe de Área'; });
        state.seg.responsables = {};
        (pa || []).forEach(x => { if (!nom[x.perfil_id]) return; const k = areaClave_(x.area); (state.seg.responsables[k] = state.seg.responsables[k] || new Set()).add(nom[x.perfil_id]); });
      } catch (e) { state.seg.responsables = {}; }
    }
    const desde = fechaISO_(mes), hasta = fechaISO_(new Date(mes.getFullYear(), mes.getMonth() + 1, 0));
    const filas = await turnosDeRecursosRango_(state.seg.recursos.map(r => r.id), desde, hasta, 'recurso_id, fecha, activo, creado_en, actualizado_en');
    state.seg.turnos = {}; state.seg.ultima = {};
    const vistos = new Set();
    filas.forEach(t => {
      const k = String(t.recurso_id);
      if (t.activo && !vistos.has(k + '|' + t.fecha)) { vistos.add(k + '|' + t.fecha); state.seg.turnos[k] = (state.seg.turnos[k] || 0) + 1; }
      const f = t.actualizado_en || t.creado_en;
      if (f && (!state.seg.ultima[k] || f > state.seg.ultima[k])) state.seg.ultima[k] = f;
    });
    state.seg.desde = desde; state.seg.hasta = hasta;
  } catch (e) {
    cont.innerHTML = '<div class="turnos-vacio">No se pudo cargar el seguimiento: ' + escapeHtml_(e.message || String(e)) + '</div>';
    return;
  }
  poblarFiltrosSeguimiento_();
  renderSeguimientoTurnos_();
}
function poblarFiltrosSeguimiento_() {
  const rs = state.seg.recursos;
  const sS = document.getElementById('seg-subg'), sA = document.getElementById('seg-area');
  const subgs = [...new Set(rs.map(r => r.subgerencia).filter(Boolean))].sort();
  const vS = sS.value;
  sS.innerHTML = '<option value="">Todas las subgerencias</option>' + subgs.map(s => '<option value="' + escapeHtml_(s) + '">Subgerencia ' + escapeHtml_(s) + '</option>').join('');
  sS.value = subgs.includes(vS) ? vS : '';
  const areas = [...new Set(rs.filter(r => !sS.value || r.subgerencia === sS.value).map(r => r.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const vA = sA.value;
  sA.innerHTML = '<option value="">Todas las áreas</option>' + areas.map(a => '<option value="' + escapeHtml_(a) + '">' + escapeHtml_(a) + '</option>').join('');
  sA.value = areas.includes(vA) ? vA : '';
  poblarSectorSeguimiento_();
}
/** 🧩 Sectores del área elegida en el Seguimiento (sin área: deshabilitado) y 🏢 empresas de la subgerencia / área. */
function poblarSectorSeguimiento_() {
  const fA = document.getElementById('seg-area').value, sec = document.getElementById('seg-sector');
  turnosPoblarSector_('seg-sector', state.seg.recursos.filter(r => r.area === fA), sec ? sec.value : '', !!fA);
  const fS = document.getElementById('seg-subg').value;
  turnosPoblarEmpresa_('seg-empresa', state.seg.recursos.filter(r => (!fS || r.subgerencia === fS) && (!fA || r.area === fA)), document.getElementById('seg-empresa').value);
}
function estadoSeguimiento_(r) {
  const ini = inicioRecursoISO_(r);
  if (!ini) return 'sin_inicio';
  if (ini > state.seg.hasta) return 'no_inicia';
  return (state.seg.turnos[String(r.id)] || 0) > 0 ? 'al_dia' : 'pendiente';
}
function renderSeguimientoTurnos_() {
  const cont = document.getElementById('turnos-seguimiento');
  const fS = document.getElementById('seg-subg').value, fA = document.getElementById('seg-area').value, fE = document.getElementById('seg-estado').value;
  const fSec = fA ? document.getElementById('seg-sector').value : '';
  const fEmp = document.getElementById('seg-empresa').value;
  const base = state.seg.recursos.filter(r => (!fS || r.subgerencia === fS) && (!fEmp || turnosEmpresaClave_(r) === fEmp));
  const enArea = base.filter(r => (!fA || r.area === fA) && (!fSec || turnosSectorClave_(r) === fSec));
  const lista = enArea.filter(r => !fE || estadoSeguimiento_(r) === fE);
  const ETQ = { pendiente: '🔴 Falta actualizar', al_dia: '🟢 Al día', no_inicia: '⏳ Aún no inicia', sin_inicio: '⚪ Sin fecha de inicio' };
  const cuenta = rs => { const c = { pendiente: 0, al_dia: 0, no_inicia: 0, sin_inicio: 0 }; rs.forEach(r => c[estadoSeguimiento_(r)]++); return c; };
  const c = cuenta(enArea), operan = c.pendiente + c.al_dia;
  const pct = n => operan ? Math.round(100 * n / operan) : 0;
  const k = (v, l, cls) => '<div class="turnos-kpi ' + (cls || '') + '"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>';
  const fecha = f => f ? formatoFechaCorta_(String(f).slice(0, 10)) : '—';
  let html = '<div class="seg-kpis">' +
    k(operan, 'Recursos que operan en ' + TURNOS_MESES[state.seg.mes.getMonth()].toLowerCase(), 'azul') +
    k(c.al_dia + ' <small style="font-size:12px;">(' + pct(c.al_dia) + '%)</small>', 'Al día (con turnos cargados)', 'verde') +
    k(c.pendiente, 'Falta actualizar', c.pendiente ? 'ambar' : 'verde') +
    k(c.no_inicia, 'Aún no inician este mes') +
    k(c.sin_inicio, 'Sin fecha de inicio', c.sin_inicio ? 'ambar' : '') + '</div>';
  // Por área (con responsables): clic = filtrar
  const areas = [...new Set(base.map(r => r.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  html += '<div class="seg-card"><h3>📋 Avance por área · ' + TURNOS_MESES[state.seg.mes.getMonth()] + ' ' + state.seg.mes.getFullYear() + '</h3><div class="seg-scroll"><table class="seg-tabla"><thead><tr>' +
    '<th>Área</th><th>Responsable (Jefe de Área)</th><th>Operan</th><th>Al día</th><th>Falta actualizar</th><th>Avance</th><th>Última actualización</th></tr></thead><tbody>' +
    areas.map(a => {
      const rs = base.filter(r => r.area === a), ca = cuenta(rs), op = ca.pendiente + ca.al_dia;
      const ult = rs.map(r => state.seg.ultima[String(r.id)]).filter(Boolean).sort().pop();
      const p = op ? Math.round(100 * ca.al_dia / op) : 0;
      const resp = [...(state.seg.responsables[areaClave_(a)] || [])].join(', ');
      return '<tr class="clic' + (fA === a ? ' sel' : '') + '" data-seg-area-fila="' + escapeHtml_(a) + '"><td><b>' + escapeHtml_(a) + '</b></td><td>' + escapeHtml_(resp || '—') + '</td>' +
        '<td class="num">' + op + '</td><td class="num" style="color:#16A34A;">' + ca.al_dia + '</td><td class="num" style="color:' + (ca.pendiente ? '#DC2626' : 'inherit') + ';">' + ca.pendiente + '</td>' +
        '<td><span class="seg-barra"><i style="width:' + p + '%"></i></span>' + (op ? p + '%' : '—') + '</td><td>' + fecha(ult) + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
  // Detalle de recursos (por defecto, primero los que falta actualizar)
  const orden = { pendiente: 0, sin_inicio: 1, al_dia: 2, no_inicia: 3 };
  const det = lista.slice().sort((a, b) => orden[estadoSeguimiento_(a)] - orden[estadoSeguimiento_(b)] || String(a.area).localeCompare(String(b.area), 'es') ||
    String(claveRecurso_(a)).localeCompare(String(claveRecurso_(b)), 'es', { numeric: true }));
  const secTxt = turnosSectorTxt_(state.seg.recursos.filter(r => r.area === fA), fSec), empTxt = turnosEmpresaTxt_(state.seg.recursos, fEmp);
  html += '<div class="seg-card"><h3>📻 Recursos' + (fA ? ' de ' + escapeHtml_(fA) : '') + (secTxt ? ' · 🧩 Sector ' + escapeHtml_(secTxt) : '') + (empTxt ? ' · 🏢 ' + escapeHtml_(empTxt) : '') + ' <small style="font-weight:600;color:var(--text-tertiary);">' + det.length + '</small></h3><div class="seg-scroll"><table class="seg-tabla"><thead><tr>' +
    '<th>Clave radial</th><th>Tipo</th><th>Área</th><th>Sector</th><th>Empresa</th><th>Inicio</th><th>Días de turno en el mes</th><th>Última actualización</th><th>Estado</th><th></th></tr></thead><tbody>' +
    det.map(r => { const e = estadoSeguimiento_(r);
      return '<tr><td><b>📻 ' + escapeHtml_(claveRecurso_(r) || 'Sin clave') + '</b> <small style="color:var(--text-tertiary);">' + escapeHtml_(r.codigo_ref || '') + '</small></td>' +
        '<td>' + escapeHtml_(aTitulo_(r.tipo_recurso || '—')) + '</td><td>' + escapeHtml_(r.area || '—') + '</td><td>' + escapeHtml_(r.sector || '—') + '</td><td>' + escapeHtml_(r.empresa || '—') + '</td>' +
        '<td>' + fecha(inicioRecursoISO_(r)) + '</td><td class="num">' + (state.seg.turnos[String(r.id)] || 0) + '</td><td>' + fecha(state.seg.ultima[String(r.id)]) + '</td>' +
        '<td><span class="seg-est ' + e + '">' + ETQ[e] + '</span></td>' +
        '<td><button class="turnos-btn" data-seg-ir="' + escapeHtml_(String(r.id)) + '" data-seg-area="' + escapeHtml_(r.area || '') + '" title="Abrir su calendario del mes">📅 Abrir</button></td></tr>'; }).join('') +
    '</tbody></table></div></div>';
  cont.innerHTML = html;
}

/* ── 🗓️ Semana por tipo (01-12-2026): por cada tipo de recurso y cada día de la semana (lunes a domingo):
 *   Total     : recursos del tipo (áreas visibles del usuario, filtros subgerencia / área)
 *   Activos   : ya operan ese día (fecha de inicio ≤ día) o tienen turno ese día
 *   Con turno : turno activo ese día en recurso_turnos
 *   Libre     : activo, sin turno ese día, pero con turnos cargados en la semana (descanso planificado)
 *   Sin turno : activo y SIN ningún turno cargado en toda la semana (calendario sin completar)
 *   Activos = Con turno + Libre + Sin turno. Clic en un tipo = detalle por recurso. */
state.sem = { lunes: null, recursos: null, turnos: {}, conTurno: new Set(), tipoSel: '' };
const SEM_DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const SEM_COLS = [['act', 'Act.', 'Activos (ya operan)'], ['tur', '✓', 'Con turno'], ['lib', 'L', 'Libre (con turnos en la semana)'], ['sin', 'S', 'Sin turno en toda la semana']];
const SEM_ETQ = { tur: 'Con turno', lib: 'Libre', sin: 'Sin turno', na: 'No opera' };

function semLunes_(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const w = x.getDay(); x.setDate(x.getDate() + (w === 0 ? -6 : 1 - w));
  return x;
}
function semIsos_() {
  return [0, 1, 2, 3, 4, 5, 6].map(i => { const d = new Date(state.sem.lunes); d.setDate(d.getDate() + i); return fechaISO_(d); });
}
function semDiaTxt_(iso) { const d = parseISOLocal_(iso); return SEM_DIAS[d.getDay()] + ' ' + String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
/** Estado de un recurso un día: 'tur' | 'lib' | 'sin' | 'na' (aún no opera). */
function semEstado_(r, iso) {
  const turno = !!state.sem.turnos[r.id + '|' + iso];
  if (turno) return 'tur';
  const ini = inicioRecursoISO_(r);
  if (!ini || ini > iso) return 'na';
  return state.sem.conTurno.has(String(r.id)) ? 'lib' : 'sin';
}
function semCuenta_(rs, iso) {
  const c = { total: rs.length, act: 0, tur: 0, lib: 0, sin: 0 };
  rs.forEach(r => { const e = semEstado_(r, iso); if (e !== 'na') { c.act++; c[e]++; } });
  return c;
}
function semRecursosFiltrados_() {
  const fS = document.getElementById('sem-subg').value, fA = document.getElementById('sem-area').value;
  const fSec = fA ? document.getElementById('sem-sector').value : '', fEmp = document.getElementById('sem-empresa').value;
  return (state.sem.recursos || []).filter(r => (!fS || r.subgerencia === fS) && (!fA || r.area === fA) && (!fSec || turnosSectorClave_(r) === fSec) && (!fEmp || turnosEmpresaClave_(r) === fEmp));
}
/** 🧩 Sectores del área elegida en Semana por tipo (sin área: deshabilitado) y 🏢 empresas de la subgerencia / área. */
function poblarSectorSemana_() {
  const fA = document.getElementById('sem-area').value, sec = document.getElementById('sem-sector');
  turnosPoblarSector_('sem-sector', (state.sem.recursos || []).filter(r => r.area === fA), sec ? sec.value : '', !!fA);
  const fS = document.getElementById('sem-subg').value;
  turnosPoblarEmpresa_('sem-empresa', (state.sem.recursos || []).filter(r => (!fS || r.subgerencia === fS) && (!fA || r.area === fA)), document.getElementById('sem-empresa').value);
}

function iniciarListenersSemanaTipo_() {
  const re = () => renderSemanaTipo_();
  document.getElementById('sem-subg').addEventListener('change', () => { poblarFiltrosSemana_(); re(); });
  document.getElementById('sem-area').addEventListener('change', () => { poblarSectorSemana_(); re(); });
  document.getElementById('sem-sector').addEventListener('change', re);
  document.getElementById('sem-empresa').addEventListener('change', re);
  const mover = (n) => { const d = new Date(state.sem.lunes); d.setDate(d.getDate() + 7 * n); state.sem.lunes = d; cargarSemanaTipo_(); };
  document.getElementById('sem-prev').addEventListener('click', () => mover(-1));
  document.getElementById('sem-next').addEventListener('click', () => mover(1));
  document.getElementById('sem-hoy').addEventListener('click', () => { state.sem.lunes = null; cargarSemanaTipo_(); });
  document.getElementById('sem-recargar').addEventListener('click', () => { state.sem.recursos = null; cargarSemanaTipo_(); });
  document.getElementById('sem-excel').addEventListener('click', descargarSemanaTipo_);
  document.getElementById('turnos-semana').addEventListener('click', (e) => {
    // 📊 Cuadro de estado: botones que mueven los mismos filtros de arriba (subgerencia / área) y el tipo del cuadro
    const cS = e.target.closest('[data-semc-subg]'), cA = e.target.closest('[data-semc-area]'), cT = e.target.closest('[data-semc-tipo]');
    if (cS) { document.getElementById('sem-subg').value = cS.dataset.semcSubg; document.getElementById('sem-area').value = ''; poblarFiltrosSemana_(); re(); return; }
    if (cA) { document.getElementById('sem-area').value = cA.dataset.semcArea; poblarSectorSemana_(); re(); return; }
    if (cT) { state.sem.tipoCuadro = cT.dataset.semcTipo; re(); return; }
    const fila = e.target.closest('[data-sem-tipo]');
    if (!fila) return;
    state.sem.tipoSel = state.sem.tipoSel === fila.dataset.semTipo ? '' : fila.dataset.semTipo;
    re();
    if (state.sem.tipoSel) { const d = document.getElementById('sem-detalle'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
}

async function cargarSemanaTipo_() {
  const cont = document.getElementById('turnos-semana');
  if (!state.sem.lunes) state.sem.lunes = semLunes_(new Date());
  const isos = semIsos_();
  const a = parseISOLocal_(isos[0]), b = parseISOLocal_(isos[6]);
  document.getElementById('sem-label').textContent = a.getDate() + ' ' + TURNOS_MESES_CORTOS[a.getMonth()] + ' – ' + b.getDate() + ' ' + TURNOS_MESES_CORTOS[b.getMonth()] + ' ' + b.getFullYear();
  cont.innerHTML = '<div class="turnos-vacio">Cargando recursos y turnos de la semana…</div>';
  try {
    if (!state.sem.recursos) {
      await turnosCargarAreaHom_();
      const areas = turnosMisAreas_();   // 12-12-2026: Jefe / GRT solo sus áreas (id o nombre); Admin todas
      const { data, error } = await recursosDeAreas_(areas, 'id');
      if (error) throw error;
      state.sem.recursos = (data || []).filter(r => esRecursoSupervisado_(r.id));   // Supervisor (SQL 195): su empresa
    }
    const filas = await turnosDeRecursosRango_(state.sem.recursos.map(r => r.id), isos[0], isos[6]);
    state.sem.turnos = {}; state.sem.conTurno = new Set();
    filas.forEach(t => {
      if (!t.activo) return;
      state.sem.turnos[t.recurso_id + '|' + String(t.fecha).slice(0, 10)] = true;
      state.sem.conTurno.add(String(t.recurso_id));
    });
  } catch (e) {
    cont.innerHTML = '<div class="turnos-vacio">No se pudo cargar la semana: ' + escapeHtml_(e.message || String(e)) + '</div>';
    return;
  }
  poblarFiltrosSemana_();
  renderSemanaTipo_();
}

function poblarFiltrosSemana_() {
  const rs = state.sem.recursos || [];
  const sS = document.getElementById('sem-subg'), sA = document.getElementById('sem-area');
  const subgs = [...new Set(rs.map(r => r.subgerencia).filter(Boolean))].sort();
  const vS = sS.value;
  sS.innerHTML = '<option value="">Todas las subgerencias</option>' + subgs.map(s => '<option value="' + escapeHtml_(s) + '">Subgerencia ' + escapeHtml_(s) + '</option>').join('');
  sS.value = subgs.includes(vS) ? vS : '';
  const areas = [...new Set(rs.filter(r => !sS.value || r.subgerencia === sS.value).map(r => r.area).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'es'));
  const vA = sA.value;
  sA.innerHTML = '<option value="">Todas las áreas</option>' + areas.map(x => '<option value="' + escapeHtml_(x) + '">' + escapeHtml_(x) + '</option>').join('');
  sA.value = areas.includes(vA) ? vA : '';
  poblarSectorSemana_();
}

function renderSemanaTipo_() {
  const cont = document.getElementById('turnos-semana');
  const recs = semRecursosFiltrados_();
  const isos = semIsos_();
  const hoyISO = fechaISO_(new Date());
  if (!recs.length) { cont.innerHTML = '<div class="turnos-vacio">No hay recursos con estos filtros.</div>'; return; }
  const tipos = [...new Set(recs.map(r => r.tipo_recurso || 'Sin tipo'))].sort(compararTipoRecurso_);
  const deTipo = t => recs.filter(r => (r.tipo_recurso || 'Sin tipo') === t);
  if (state.sem.tipoSel && !tipos.includes(state.sem.tipoSel)) state.sem.tipoSel = '';

  // KPI del día de referencia: hoy si cae en la semana; si no, el lunes
  const ref = isos.includes(hoyISO) ? hoyISO : isos[0];
  const c = semCuenta_(recs, ref);
  const k = (v, l, cls) => '<div class="turnos-kpi ' + (cls || '') + '"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>';
  const cuando = ref === hoyISO ? 'hoy' : semDiaTxt_(ref).toLowerCase();
  let html = '<div class="seg-kpis">' +
    k(c.total + ' <small style="font-size:12px;">/ ' + c.act + ' activos</small>', 'Recursos · activos ' + cuando, 'azul') +
    k(c.tur, 'Con turno ' + cuando, 'verde') +
    k(c.lib, 'Libres ' + cuando, c.lib ? 'ambar' : '') +
    k(c.sin, 'Sin turno en la semana', c.sin ? 'ambar' : 'verde') +
    k(recs.filter(r => !inicioRecursoISO_(r)).length, 'Sin fecha de inicio') + '</div>';

  const celda = (v, cls, i) => '<td class="' + (v ? cls : 'cero') + (i === 0 ? ' d0' : '') + '">' + (v || '·') + '</td>';
  const diaCls = iso => { const d = parseISOLocal_(iso).getDay(); return (iso === hoyISO ? ' hoy' : '') + (d === 0 || d === 6 ? ' finde' : ''); };
  html += semCuadroEstado_(recs, tipos, isos, hoyISO);
  html += '<div class="seg-card"><h3>🗓️ Turnos de la semana por tipo de recurso</h3><div class="seg-scroll" style="max-height:none;"><table class="seg-tabla sem-tabla"><thead><tr>' +
    '<th class="tipo" rowspan="2">Tipo de recurso</th><th rowspan="2" title="Recursos del tipo">Total</th>' +
    isos.map(iso => '<th class="dia' + diaCls(iso) + '" colspan="4">' + semDiaTxt_(iso) + '</th>').join('') + '</tr><tr>' +
    isos.map(() => SEM_COLS.map(([, l, t], i) => '<th' + (i === 0 ? ' class="d0"' : '') + ' title="' + t + '">' + l + '</th>').join('')).join('') +
    '</tr></thead><tbody>';
  const filaHtml = (rs, etiqueta, attr) => '<tr' + attr + '><td class="tipo"><b>' + etiqueta + '</b></td><td class="num">' + rs.length + '</td>' +
    isos.map(iso => { const x = semCuenta_(rs, iso); return SEM_COLS.map(([key], i) => celda(x[key], key, i)).join(''); }).join('') + '</tr>';
  tipos.forEach(t => {
    html += filaHtml(deTipo(t), escapeHtml_(aTitulo_(t)) + (state.sem.tipoSel === t ? ' ▾' : ''),
      ' class="clic' + (state.sem.tipoSel === t ? ' sel' : '') + '" data-sem-tipo="' + escapeHtml_(t) + '" title="Ver el detalle por recurso"');
  });
  html += '</tbody><tfoot>' + filaHtml(recs, 'TOTAL', '') +'</tfoot></table></div>' +
    '<p class="sem-nota"><b>Act.</b> = ya operan ese día (fecha de inicio cumplida) · <b>✓</b> con turno · <b>L</b> libre (tiene turnos en la semana, ese día descansa) · ' +
    '<b>S</b> sin turno (no tiene ningún turno cargado en la semana: falta completar el calendario). Act. = ✓ + L + S. ' +
    'Los recursos sin fecha de inicio solo cuentan como activos los días con turno. Clic en un tipo para ver sus recursos.</p></div>';

  // Detalle del tipo elegido
  if (state.sem.tipoSel) {
    const rs = deTipo(state.sem.tipoSel).slice().sort((x, y) => String(x.area || '').localeCompare(String(y.area || ''), 'es') ||
      String(claveRecurso_(x) || '~').localeCompare(String(claveRecurso_(y) || '~'), 'es', { numeric: true }));
    const ico = { tur: '✓', lib: 'L', sin: 'S', na: '—' };
    html += '<div class="seg-card" id="sem-detalle"><h3>📻 ' + escapeHtml_(aTitulo_(state.sem.tipoSel)) + ' <small style="font-weight:600;color:var(--text-tertiary);">' + rs.length + ' recursos</small></h3>' +
      '<div class="seg-scroll"><table class="seg-tabla sem-tabla"><thead><tr><th class="tipo">Clave radial</th><th>Área</th><th>Inicio</th>' +
      isos.map(iso => '<th class="dia' + diaCls(iso) + '">' + semDiaTxt_(iso) + '</th>').join('') + '<th>Días turno</th></tr></thead><tbody>' +
      rs.map(r => {
        const est = isos.map(iso => semEstado_(r, iso));
        return '<tr><td class="tipo"><b>📻 ' + escapeHtml_(claveRecurso_(r) || 'Sin clave') + '</b> <small style="color:var(--text-tertiary);">' + escapeHtml_(r.codigo_ref || '') + '</small></td>' +
          '<td style="text-align:left;">' + escapeHtml_(r.area || '—') + '</td><td>' + (inicioRecursoISO_(r) ? formatoFechaCorta_(inicioRecursoISO_(r)) : '⚠ Sin fecha') + '</td>' +
          est.map((e, i) => '<td class="' + diaCls(isos[i]).trim() + '"><span class="sem-est ' + e + '" title="' + SEM_ETQ[e] + '">' + ico[e] + '</span></td>').join('') +
          '<td class="num">' + est.filter(e => e === 'tur').length + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  cont.innerHTML = html;
}

/** 📊 ESTADO DE RECURSOS de la semana (02-12-2026, como el cuadro «Prevención Activa · Estado de recursos Gerencia Relacionamiento»):
 *  botones de Subgerencia / Área (los mismos filtros de arriba) y de Tipo de recurso (`state.sem.tipoCuadro`), y por cada día:
 *    Recursos activos = con turno · Con descanso = libres (tienen turnos en la semana) · Total operativos = activos + descanso ·
 *    No calendarizados = ya operan pero sin ningún turno en la semana · Totales = operativos + no calendarizados · % operativos. */
const SEM_CUADRO_FILAS = [
  ['tur', 'Recursos activos', 'con turno ese día', '#86EFAC'],
  ['lib', 'Recursos con descanso', 'libres: tienen turnos en la semana', '#67E8F9'],
  ['ope', 'Total recursos operativos', 'activos + con descanso', '#D9F99D'],
  ['sin', 'Recursos no calendarizados', 'ya operan, sin turnos en la semana', '#FECACA'],
  ['act', 'Recursos totales', 'operativos + no calendarizados', '#E2E8F0'],
  ['pct', '% recursos operativos', 'operativos ÷ totales', '#FDE68A']];
function semCuadroEstado_(recs, tipos, isos, hoyISO) {
  const S = state.sem;
  if (S.tipoCuadro && !tipos.includes(S.tipoCuadro)) S.tipoCuadro = '';
  const rs = S.tipoCuadro ? recs.filter(r => (r.tipo_recurso || 'Sin tipo') === S.tipoCuadro) : recs;
  const todos = state.sem.recursos || [];
  const fS = (document.getElementById('sem-subg') || {}).value || '', fA = (document.getElementById('sem-area') || {}).value || '';
  const subgs = [...new Set(todos.map(r => r.subgerencia).filter(Boolean))].sort();
  const areas = [...new Set(todos.filter(r => !fS || r.subgerencia === fS).map(r => r.area).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'es'));
  const chip = (attr, v, txt, on) => '<button class="semc-chip' + (on ? ' on' : '') + '" ' + attr + '="' + escapeHtml_(v) + '">' + escapeHtml_(txt) + '</button>';
  const grupo = (titulo, html) => '<div class="semc-grupo"><div class="semc-grupo-t">' + titulo + '</div><div class="semc-chips">' + html + '</div></div>';
  let h = '<div class="seg-card semc"><h3>📊 Estado de recursos de la semana</h3><div class="semc-filtros">' +
    grupo('Subgerencia', chip('data-semc-subg', '', 'Todas', !fS) + subgs.map(s => chip('data-semc-subg', s, 'SG. ' + s, fS === s)).join('')) +
    grupo('Área de relacionamiento', chip('data-semc-area', '', 'Todas', !fA) + areas.map(a => chip('data-semc-area', a, aTitulo_(a), fA === a)).join('')) +
    grupo('Tipo de recurso', chip('data-semc-tipo', '', 'Todos', !S.tipoCuadro) + tipos.map(t => chip('data-semc-tipo', t, aTitulo_(t), S.tipoCuadro === t)).join('')) +
    '</div>';
  const cuentas = isos.map(iso => { const c = semCuenta_(rs, iso); c.ope = c.tur + c.lib; c.pct = c.act ? Math.round(100 * c.ope / c.act) : null; return c; });
  h += '<div class="seg-scroll" style="max-height:none;"><table class="semc-tabla"><thead><tr><th></th>' +
    isos.map((iso, i) => { const d = parseISOLocal_(iso);
      return '<th class="' + (iso === hoyISO ? 'hoy' : '') + '"><span>DÍA ' + (i + 1) + ' · ' + SEM_DIAS[d.getDay()].toUpperCase() + '</span><small>' +
        d.getDate() + ' de ' + TURNOS_MESES_CORTOS[d.getMonth()] + ' ' + d.getFullYear() + '</small></th>'; }).join('') + '</tr></thead><tbody>' +
    SEM_CUADRO_FILAS.map(([k, t, ayuda, col]) => '<tr style="--c:' + col + '"><th title="' + escapeHtml_(ayuda) + '">' + t + '<small>' + ayuda + '</small></th>' +
      cuentas.map(c => '<td>' + (k === 'pct' ? (c.pct == null ? '—' : c.pct + ' %') : c[k]) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div><p class="sem-nota">' + rs.length + ' recurso(s) con los filtros' + (S.tipoCuadro ? ' · ' + escapeHtml_(aTitulo_(S.tipoCuadro)) : '') +
    '. Los que aún no inician operación ese día no se cuentan.</p></div>';
  return h;
}

async function descargarSemanaTipo_() {
  let XLSX;
  try { XLSX = await tbCargarSheetJs_(); } catch (e) { mostrarToast_('No se pudo cargar la librería de Excel.'); return; }
  const recs = semRecursosFiltrados_();
  if (!recs.length) { mostrarToast_('No hay recursos para descargar.'); return; }
  const isos = semIsos_();
  const tipos = [...new Set(recs.map(r => r.tipo_recurso || 'Sin tipo'))].sort(compararTipoRecurso_);
  const cab = ['Tipo de recurso', 'Total'];
  isos.forEach(iso => SEM_COLS.forEach(([, , t]) => cab.push(semDiaTxt_(iso) + ' · ' + t)));
  const fila = (rs, nombre) => { const f = [nombre, rs.length]; isos.forEach(iso => { const x = semCuenta_(rs, iso); SEM_COLS.forEach(([key]) => f.push(x[key])); }); return f; };
  const resumen = [cab].concat(tipos.map(t => fila(recs.filter(r => (r.tipo_recurso || 'Sin tipo') === t), aTitulo_(t))), [fila(recs, 'TOTAL')]);
  // Formato largo: una fila por tipo y día (cómodo para tablas dinámicas)
  const largo = [['Tipo de recurso', 'Fecha', 'Día', 'Total', 'Activos', 'Con turno', 'Libre', 'Sin turno']];
  tipos.forEach(t => { const rs = recs.filter(r => (r.tipo_recurso || 'Sin tipo') === t);
    isos.forEach(iso => { const x = semCuenta_(rs, iso); largo.push([aTitulo_(t), formatoFechaCorta_(iso), SEM_DIAS[parseISOLocal_(iso).getDay()], x.total, x.act, x.tur, x.lib, x.sin]); }); });
  const detalle = [['Subgerencia', 'Área', 'Sector', 'Empresa', 'Tipo de recurso', 'Clave radial', 'ID', 'Inicio de operación'].concat(isos.map(semDiaTxt_), ['Días con turno'])];
  recs.slice().sort((x, y) => compararTipoRecurso_(x.tipo_recurso, y.tipo_recurso) || String(x.area || '').localeCompare(String(y.area || ''), 'es') ||
    String(claveRecurso_(x) || '~').localeCompare(String(claveRecurso_(y) || '~'), 'es', { numeric: true })).forEach(r => {
    const est = isos.map(iso => semEstado_(r, iso));
    detalle.push([r.subgerencia || '', r.area || '', turnosSectorEtq_(r), r.empresa || '', aTitulo_(r.tipo_recurso || 'Sin tipo'), claveRecurso_(r) || '', r.codigo_ref || '',
      inicioRecursoISO_(r) ? formatoFechaCorta_(inicioRecursoISO_(r)) : 'Sin fecha'].concat(est.map(e => SEM_ETQ[e]), [est.filter(e => e === 'tur').length]));
  });
  const wb = XLSX.utils.book_new();
  const h1 = XLSX.utils.aoa_to_sheet(resumen); h1['!cols'] = [{ wch: 28 }, { wch: 7 }].concat(isos.flatMap(() => SEM_COLS.map(() => ({ wch: 11 }))));
  XLSX.utils.book_append_sheet(wb, h1, 'Resumen por tipo');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(largo), 'Tipo y día');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(detalle), 'Detalle por recurso');
  const fA = document.getElementById('sem-area').value, fS = document.getElementById('sem-subg').value;
  const fSec = fA ? document.getElementById('sem-sector').value : '';
  const secTxt = turnosSectorTxt_((state.sem.recursos || []).filter(r => r.area === fA), fSec);
  const empTxt = turnosEmpresaTxt_(state.sem.recursos, document.getElementById('sem-empresa').value);
  const sufijo = (fA ? '_' + normalizarBusqueda_(fA).toUpperCase().replace(/[^\w.-]+/g, '_') : fS ? '_' + fS : '') +
    (secTxt ? '_SECTOR_' + normalizarBusqueda_(secTxt).toUpperCase().replace(/[^\w.-]+/g, '_') : '') +
    (empTxt ? '_' + normalizarBusqueda_(empTxt).toUpperCase().replace(/[^\w.-]+/g, '_') : '');
  XLSX.writeFile(wb, 'turnos_semana_' + isos[0] + sufijo + '.xlsx');
}

/** Avance del recurso en el periodo visible: días trabajados (en turno) vs. días libres.
 *  % completado = trabajados / días que opera (desde su inicio). 100 % = sin días libres. */
function celdaAvanceTurnos_(r, isos) {
  const opera = isos.filter(iso => turnoPermitido_(r, iso));
  const t = opera.filter(iso => state.turnosData[r.id + '|' + iso]).length;
  const libres = opera.length - t;
  if (!opera.length) return '<span class="tt-na" title="Aún no opera en este periodo">—</span>';
  const pct = Math.round(t / opera.length * 100);
  const col = pct >= 100 ? '#16A34A' : pct >= 50 ? '#2563EB' : pct > 0 ? '#F59E0B' : '#94A3B8';
  return '<div class="tt-avance" title="' + t + ' día(s) trabajado(s) · ' + libres + ' libre(s) de ' + opera.length + ' que opera · ' + pct + '% completado">' +
    '<div class="tt-num"><b>' + t + '</b><small>/' + opera.length + '</small><span style="color:' + col + ';">' + pct + '%</span></div>' +
    '<div class="tt-bar"><i style="width:' + pct + '%;background:' + col + ';"></i></div></div>';
}

/** Recalcula totales por fila, por día y KPIs sin re-dibujar la grilla (usado durante el arrastre). */
function actualizarTotalesTurnos_() {
  const grid = document.getElementById('turnos-grid');
  if (!grid) return;
  const recs = recursosTurnosVisibles_();
  const isos = fechasDelPeriodo_().map(fechaISO_);
  let suma = 0;
  recs.forEach(r => {
    const n = isos.filter(iso => state.turnosData[r.id + '|' + iso]).length;
    suma += n;
    const celda = grid.querySelector('[data-total-rec="' + CSS.escape(String(r.id)) + '"]');
    if (celda) celda.innerHTML = celdaAvanceTurnos_(r, isos);
  });
  isos.forEach(iso => {
    const celda = grid.querySelector('[data-total-fecha="' + iso + '"]');
    if (celda) celda.textContent = recs.filter(r => state.turnosData[r.id + '|' + iso]).length;
  });
  const tg = document.getElementById('turnos-total-general');
  if (tg) tg.textContent = suma;
  renderKpisTurnos_();
}

// Cuenta los días pasados que se saltaron en una acción (para avisar una sola vez)
let turnosPasadosOmitidos_ = 0;
function avisarPasadosTurnos_() {
  if (turnosPasadosOmitidos_) mostrarToast_('🔒 ' + turnosPasadosOmitidos_ + ' día(s) pasados no se cambiaron: solo el Administrador puede modificar días anteriores a hoy.');
  turnosPasadosOmitidos_ = 0;
}
/** Cambia el estado local de un turno y lo encola para guardar. No toca el DOM. */
function cambiarTurnoLocal_(rec, fecha, activo) {
  if (!puedeEditarModulo_('turnos')) {
    mostrarToast_('👁️ Tu usuario puede ver los turnos, pero no modificarlos.');
    return false;
  }
  const r = recursoTurnoPorId_(rec);
  if (activo && r && !turnoPermitido_(r, fecha)) return false;
  const clave = rec + '|' + fecha;
  const actual = !!state.turnosData[clave];
  if (actual === activo) return false;
  if (turnoPasadoBloqueado_(fecha)) { turnosPasadosOmitidos_++; return false; }   // 🔒 solo cuenta lo que SÍ habría cambiado
  if (activo) state.turnosData[clave] = true; else delete state.turnosData[clave];
  if (fecha === fechaISO_(new Date())) {
    state.turnosHoy = state.turnosHoy || new Set();
    if (activo) state.turnosHoy.add(String(rec)); else state.turnosHoy.delete(String(rec));
  }
  const idx = turnosPendientes_.findIndex(p => p.recurso_id === String(rec) && p.fecha === fecha);
  if (idx >= 0) turnosPendientes_[idx].activo = activo;
  else turnosPendientes_.push({ recurso_id: String(rec), fecha, activo });
  setEstadoTurnos_('guardando', 'Cambios sin guardar…');
  return true;
}

function aplicarTurnoCelda_(celda, activo) {
  turnosPasadosOmitidos_ = 0;
  const ok = cambiarTurnoLocal_(celda.dataset.rec, celda.dataset.fecha, activo);
  if (turnosPasadosOmitidos_) { turnosPasadosOmitidos_ = 0; mostrarToast_('🔒 Día pasado: solo el Administrador puede cambiar los turnos anteriores a hoy.'); }
  if (!ok) return;
  celda.classList.toggle('activo', activo);
  celda.classList.toggle('libre', !activo);
  const div = celda.querySelector('.tc');
  if (div) div.textContent = activo ? '✓' : 'L';
}

function alternarDiaCompletoTurnos_(iso) {
  if (turnoPasadoBloqueado_(iso)) { mostrarToast_('🔒 Día pasado: solo el Administrador puede cambiar los turnos anteriores a hoy.'); return; }
  const recs = recursosTurnosVisibles_().filter(r => turnoPermitido_(r, iso));
  if (!recs.length) { mostrarToast_('Ningún recurso visible opera el ' + formatoFechaCorta_(iso) + '.'); return; }
  const todosActivos = recs.every(r => state.turnosData[r.id + '|' + iso]);
  // Con varias áreas a la vista un clic cambia muchos recursos: se confirma
  if (!state.turnosArea && recs.length > 1 && !confirm((todosActivos ? 'Se quitará' : 'Se marcará') + ' el turno del ' + formatoFechaCorta_(iso) + ' en los ' + recs.length +
    ' recursos visibles de varias áreas. ¿Continuar?')) return;
  let n = 0;
  recs.forEach(r => { if (cambiarTurnoLocal_(String(r.id), iso, !todosActivos)) n++; });
  renderGridTurnos_();
  if (n) guardarTurnosPendientes_();
  const bloqueados = recursosTurnosVisibles_().length - recs.length;
  if (bloqueados > 0 && !todosActivos) mostrarToast_(bloqueados + ' recurso(s) no se marcaron porque aún no inician operación ese día.');
}

function aplicarFilaTurnos_(rec, modo) {
  const r = recursoTurnoPorId_(rec);
  if (!r) return;
  const fechas = fechasDelPeriodo_();
  let n = 0;
  turnosPasadosOmitidos_ = 0;
  fechas.forEach(d => {
    const iso = fechaISO_(d);
    let valor;
    if (modo === 'limpiar') valor = false;
    else if (modo === 'habiles') valor = d.getDay() >= 1 && d.getDay() <= 5;
    else valor = true;
    if (valor && !turnoPermitido_(r, iso)) return;
    if (cambiarTurnoLocal_(String(r.id), iso, valor)) n++;
  });
  renderGridTurnos_();
  if (n) guardarTurnosPendientes_();
  if (turnosPasadosOmitidos_) avisarPasadosTurnos_();
  else if (!n) mostrarToast_('Sin cambios para este recurso en el periodo visible.');
}

async function repetirSemanaAnteriorTurnos_() {
  if (state.turnosVista !== 'semana') return;
  const recs = recursosTurnosVisibles_();
  if (!recs.length) return;
  const fechas = fechasDelPeriodo_();
  const prev = fechas.map(d => { const x = new Date(d); x.setDate(x.getDate() - 7); return fechaISO_(x); });
  if (!confirm('Se reemplazarán los turnos de esta semana (' + etiquetaPeriodo_() + ') para ' + recs.length +
    ' recurso(s) visibles con el patrón de la semana anterior. Los días antes de la fecha de inicio de cada recurso se respetan. ¿Continuar?')) return;
  await guardarTurnosPendientes_();
  let data;
  try { data = await turnosDeRecursosRango_(recs.map(r => r.id), prev[0], prev[6]); }
  catch (e) { mostrarToast_('No se pudo leer la semana anterior: ' + (e.message || e)); return; }
  const previo = new Set(data.filter(t => t.activo).map(t => t.recurso_id + '|' + String(t.fecha).slice(0, 10)));
  if (!previo.size) { mostrarToast_('La semana anterior no tiene turnos para estos recursos.'); return; }
  let n = 0, omitidos = 0;
  turnosPasadosOmitidos_ = 0;
  recs.forEach(r => {
    fechas.forEach((d, i) => {
      const iso = fechaISO_(d);
      const valor = previo.has(r.id + '|' + prev[i]);
      if (valor && !turnoPermitido_(r, iso)) { omitidos++; return; }
      if (cambiarTurnoLocal_(String(r.id), iso, valor)) n++;
    });
  });
  const pasados = turnosPasadosOmitidos_; turnosPasadosOmitidos_ = 0;
  renderGridTurnos_();
  if (n) await guardarTurnosPendientes_();
  mostrarToast_('Semana replicada: ' + n + ' cambio(s)' + (omitidos ? ', ' + omitidos + ' día(s) omitidos por fecha de inicio' : '') +
    (pasados ? ', 🔒 ' + pasados + ' día(s) pasados sin cambiar (solo el Administrador)' : '') + '.');
}

async function guardarTurnosPendientes_() {
  if (turnosGuardando_) { await turnosGuardando_; }
  if (!turnosPendientes_.length) return;
  const pend = turnosPendientes_.splice(0);
  turnosGuardando_ = (async () => {
    setEstadoTurnos_('guardando', 'Guardando ' + pend.length + ' cambio(s)…');
    const altas = pend.filter(p => p.activo).map(p => ({ recurso_id: p.recurso_id, fecha: p.fecha, activo: true }));
    const bajasPorRec = {};
    pend.filter(p => !p.activo).forEach(p => { (bajasPorRec[p.recurso_id] = bajasPorRec[p.recurso_id] || []).push(p.fecha); });
    const fallidos = [];
    let ultimoError = '';
    if (altas.length) {
      const { error } = await supabaseClient.from('recurso_turnos').upsert(altas, { onConflict: 'recurso_id,fecha' });
      if (error) { ultimoError = error.message; fallidos.push(...altas); }
    }
    for (const rec of Object.keys(bajasPorRec)) {
      const { error } = await supabaseClient.from('recurso_turnos').delete().eq('recurso_id', rec).in('fecha', bajasPorRec[rec]);
      if (error) { ultimoError = error.message; bajasPorRec[rec].forEach(f => fallidos.push({ recurso_id: rec, fecha: f, activo: false })); }
    }
    if (fallidos.length) {
      // Revertir en pantalla lo que no se pudo guardar
      fallidos.forEach(p => {
        const clave = p.recurso_id + '|' + p.fecha;
        if (p.activo) delete state.turnosData[clave]; else state.turnosData[clave] = true;
      });
      renderGridTurnos_();
      setEstadoTurnos_('error', 'Error al guardar (' + fallidos.length + ')');
      mostrarToast_('⚠️ No se guardaron ' + fallidos.length + ' cambio(s): ' + ultimoError);
    } else {
      const ahora = new Date();
      setEstadoTurnos_('ok', '✓ Guardado ' + String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0'));
    }
    // Reflejar en el mapa si está activo el filtro "Solo recursos en turno hoy"
    if (state.soloTurnoHoy && typeof cargarRecursosActivosHoy_ === 'function') {
      try {
        await cargarRecursosActivosHoy_();
        if (typeof recursosDisponiblesAreaLayer !== 'undefined') aplicarVisibilidadTiposRecurso_(recursosDisponiblesAreaLayer);
      } catch (e) { /* no bloquear el calendario */ }
    }
  })();
  try { await turnosGuardando_; } finally { turnosGuardando_ = null; }
  if (turnosPendientes_.length) await guardarTurnosPendientes_();
}

/* ── Modal: fecha de inicio de operación ── */
async function abrirModalInicioTurnos_(rec) {
  const r = recursoTurnoPorId_(rec);
  if (!r) return;
  if (!puedeEditarModulo_('turnos')) { mostrarToast_('👁️ Fecha de inicio de operación: ' + (inicioRecursoISO_(r) ? formatoFechaCorta_(inicioRecursoISO_(r)) : 'sin fecha') + ' (solo consulta).'); return; }
  turnosInicioEditando_ = r;
  const inst = r.instituciones || {};
  document.getElementById('turnos-inicio-sub').textContent =
    (r.tipo_recurso || 'Recurso') + (r.nombre_recurso ? ' · ' + r.nombre_recurso : '') + (inst.nombre ? ' · ' + inst.nombre : '');
  document.getElementById('turnos-inicio-fecha').value = inicioRecursoISO_(r) || '';
  document.getElementById('turnos-inicio-limpiar').checked = true;
  document.getElementById('turnos-inicio-error').classList.remove('show');
  document.getElementById('turnos-inicio-quitar').style.display = inicioRecursoISO_(r) ? '' : 'none';
  document.getElementById('turnos-inicio-overlay').classList.add('show');
  actualizarAvisoInicioTurnos_();
}
function cerrarModalInicioTurnos_() {
  document.getElementById('turnos-inicio-overlay').classList.remove('show');
  turnosInicioEditando_ = null;
}
async function actualizarAvisoInicioTurnos_() {
  const r = turnosInicioEditando_;
  const lbl = document.getElementById('turnos-inicio-limpiar-lbl');
  const nueva = document.getElementById('turnos-inicio-fecha').value;
  if (!r || !nueva) { lbl.textContent = 'Eliminar los turnos registrados antes de la nueva fecha'; return; }
  const { count, error } = await supabaseClient.from('recurso_turnos')
    .select('id', { count: 'exact', head: true })
    .eq('recurso_id', r.id).lt('fecha', nueva);
  if (turnosInicioEditando_ !== r) return;
  if (error || !count) lbl.textContent = 'Eliminar los turnos registrados antes de la nueva fecha (no hay ninguno)';
  else lbl.textContent = 'Eliminar los ' + count + ' turno(s) registrados antes del ' + formatoFechaCorta_(nueva) + ' (obligatorio para guardar)';
}
async function guardarInicioTurnos_(quitar) {
  const r = turnosInicioEditando_;
  if (!r) return;
  const errEl = document.getElementById('turnos-inicio-error');
  errEl.classList.remove('show');
  const nueva = quitar ? null : (document.getElementById('turnos-inicio-fecha').value || null);
  if (!quitar && !nueva) { errEl.textContent = 'Elige una fecha, o usa "Quitar fecha".'; errEl.classList.add('show'); return; }
  const limpiar = document.getElementById('turnos-inicio-limpiar').checked;
  await guardarTurnosPendientes_();
  const btn = document.getElementById('turnos-inicio-guardar');
  btn.disabled = true; btn.textContent = 'Guardando…';
  const { data: borrados, error } = await supabaseClient.rpc('actualizar_inicio_recurso', {
    p_recurso_id: String(r.id), p_fecha: nueva, p_borrar_previos: limpiar,
  });
  btn.disabled = false; btn.textContent = 'Guardar';
  if (error) {
    errEl.textContent = 'No se pudo guardar: ' + error.message;
    errEl.classList.add('show');
    return;
  }
  // Actualizar estado local
  r.fecha_inicio_operacion = nueva;
  if (nueva) {
    Object.keys(state.turnosData).forEach(k => {
      const [rid, f] = k.split('|');
      if (rid === String(r.id) && f < nueva) delete state.turnosData[k];
    });
    if (fechaISO_(new Date()) < nueva && state.turnosHoy) state.turnosHoy.delete(String(r.id));
  }
  cerrarModalInicioTurnos_();
  renderGridTurnos_();
  mostrarToast_(nueva
    ? '✅ Inicio de operación: ' + formatoFechaCorta_(nueva) + (borrados ? ' · ' + borrados + ' turno(s) anteriores eliminados' : '')
    : '✅ Fecha de inicio quitada.');
  // Refrescar la capa del mapa en segundo plano (el popup muestra la fecha de inicio)
  if (typeof loadRecursosDisponiblesAreaLayer_ === 'function') {
    loadRecursosDisponiblesAreaLayer_().catch(() => {});
  }
}

