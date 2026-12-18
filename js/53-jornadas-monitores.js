/* ==================== 📅 JORNADAS DE LOS MONITORES DE BOSQUE (18-12-2026, SQL 244) ====================
 * Dos piezas que usa js/50 (👷 Monitores y Administración › 🌳 Monitores de bosque):
 *  1) mbjCalendario_(m, alGuardar): genera el CALENDARIO DE TURNO del monitor y lo guarda en recurso_turnos (RPC br_monitor_calendario), o sea en el
 *     mismo 📅 Calendario de Turnos y en el Tablero de Recursos. Días de la semana + feriados (tabla feriados) en un rango, tope = jornadas asignadas
 *     del monitor, y vista previa por mes donde se marca o desmarca cada día. Reemplaza o suma a los días que ya tenía en ese rango.
 *  2) renderMbJornadas_(lista, cuerpo): sub-vista «✅ Jornadas y pago» de la pestaña 👷 Monitores. Por monitor y día cruza la JORNADA (día de turno del
 *     calendario), los REGISTROS de la app (grupos, avisos, revisiones) y la PRESENCIA (ubicación del teléfono a ≤ 500 m del bosque, br_radio_presencia_)
 *     → estado automático (MBJ_EST) + validación ✅ / ✖ (br_jornada_validar: Administrador o Jefe del área). Monto = jornadas validadas × valor de la jornada.
 * Si cambian las reglas de presencia, cambiarlas en br_jornadas_control (SQL 244) y en mbjEstado_. */
const MBJ_DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];   // índice = (getDay() + 6) % 7
const MBJ_MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MBJ_EST = {
  presente: { t: '✅ Presente', c: '#16A34A', d: 'De turno, registró y su ubicación cae en el bosque' },
  sin_gps: { t: '🟡 Registró sin GPS', c: '#D97706', d: 'De turno y registró, pero el teléfono no mandó la ubicación' },
  lejos: { t: '⚠️ Registró lejos', c: '#EA580C', d: 'De turno y registró, pero lejos del bosque' },
  sin_registro: { t: '❌ Sin registro', c: '#DC2626', d: 'De turno y no registró nada en la app' },
  fuera_turno: { t: '➕ Fuera de turno', c: '#7C3AED', d: 'Registró un día que no estaba en su calendario' },
  programado: { t: '📅 Programado', c: '#64748B', d: 'Día de turno que aún no llega' },
};
state.mbj = { desde: '', hasta: '', datos: null, clave: '', cargando: false, error: '', abiertos: new Set(), q: '' };

const mbjSumar_ = (iso, n) => { const d = parseISOLocal_(iso); d.setDate(d.getDate() + n); return fechaISO_(d); };
const mbjDiaSem_ = iso => (parseISOLocal_(iso).getDay() + 6) % 7;
const mbjPeso_ = n => '$' + brNum_(Math.round(Number(n) || 0));
/** Temporada de verano (diciembre a marzo) que contiene a hoy; con siguiente = true, la próxima si la actual ya terminó. */
function mbjTemporada_(siguiente) {
  const hoy = tbHoyISO_(), d = parseISOLocal_(hoy);
  let y = d.getFullYear() - (d.getMonth() < 11 ? 1 : 0);
  if (siguiente && hoy > (y + 1) + '-03-31') y += 1;
  return { desde: y + '-12-01', hasta: (y + 1) + '-03-31' };
}
/** Estado automático de un día (sin la validación). */
function mbjEstado_(d, hoy) {
  if (d.turno && d.fecha > hoy) return 'programado';
  if (!d.registros) return d.turno ? 'sin_registro' : null;
  if (!d.turno) return 'fuera_turno';
  if (d.cerca > 0) return 'presente';
  return d.gps ? 'lejos' : 'sin_gps';
}
function mbjResumen_(m, hoy) {
  const dias = (m.dias || []).map(d => Object.assign({}, d, { est: mbjEstado_(d, hoy) }));
  const n = f => dias.filter(f).length;
  const val = n(d => d.validacion === 'validada');
  return {
    dias, val, turnos: n(d => d.turno), pasados: n(d => d.turno && d.fecha <= hoy), presente: n(d => d.est === 'presente'),
    dudosos: n(d => d.est === 'sin_gps' || d.est === 'lejos'), sinReg: n(d => d.est === 'sin_registro'), fuera: n(d => d.est === 'fuera_turno'),
    rech: n(d => d.validacion === 'rechazada'), porValidar: n(d => !d.validacion && d.fecha <= hoy && (d.turno || d.registros)),
    presSinVal: dias.filter(d => d.est === 'presente' && !d.validacion).map(d => d.fecha), monto: val * (Number(m.valor_jornada) || 0),
  };
}

/* ── 1) Calendario de turno del monitor ── */
async function mbjCalendario_(m, alGuardar) {
  if (!m || !m.recurso_id) { mostrarToast_('Primero complétale el área y el sector (✏️ Editar): así queda como recurso del área.'); return; }
  const admin = brEsAdmin_(), hoy = tbHoyISO_(), ini = m.fecha_inicio || m.inicio || '', fin = m.fecha_termino || m.termino || '', asig = m.jornadas_asignadas == null ? null : Number(m.jornadas_asignadas);
  const [tu, fe] = await Promise.all([
    supabaseClient.from('recurso_turnos').select('fecha').eq('recurso_id', m.recurso_id).eq('activo', true).order('fecha').limit(2000),
    supabaseClient.from('feriados').select('fecha, nombre').order('fecha'),
  ]);
  if (tu.error) { mostrarToast_('No se pudieron leer sus turnos: ' + tu.error.message); return; }
  const ya = new Set((tu.data || []).map(t => t.fecha)), feriados = new Map((fe.data || []).map(f => [f.fecha, f.nombre]));
  const T = mbjTemporada_(true);
  const C = { desde: [hoy, T.desde, ini].filter(Boolean).sort().pop(), hasta: fin && fin < T.hasta ? fin : T.hasta, sem: new Set([5, 6]), fer: true, tope: asig != null, modo: 'reemplazar', mas: new Set(), menos: new Set() };
  const caja = (t, c) => '<label class="br-campo"><span>' + escapeHtml_(t) + '</span>' + c + '</label>';   // xss-ok: c se arma aquí con valores fijos o escapados
  const o = brModal_('<div class="br-ficha-cab" style="--c:#0E7490"><div><div class="id">📅 Calendario de turno</div><h3>' + escapeHtml_(m.nombre) + '</h3><div class="sub">' +
      escapeHtml_([m.codigo, asig != null ? asig + ' jornadas asignadas' : 'Sin jornadas asignadas', ya.size + ' día(s) de turno cargados'].filter(Boolean).join(' · ')) + '</div></div><button class="br-x" data-br-cerrar>✕</button></div>' +
    '<div class="mbj-cal">' +
      '<div class="mbj-cal-form"><div class="br-2col">' + caja('Desde', '<input type="date" id="mbj-d" value="' + escapeHtml_(C.desde) + '">') + caja('Hasta', '<input type="date" id="mbj-h" value="' + escapeHtml_(C.hasta) + '">') + '</div>' +
        '<div class="br-campo"><span>Días de la semana</span><div class="mbj-sem">' + MBJ_DIAS.map((t, i) => '<label><input type="checkbox" data-mbj-sem="' + i + '"' + (C.sem.has(i) ? ' checked' : '') + '>' + t + '</label>').join('') + '</div></div>' +   // xss-ok: MBJ_DIAS es fijo
        '<label class="mbj-op"><input type="checkbox" id="mbj-fer" checked> 🎉 Sumar los feriados (' + Number(feriados.size) + ' cargados en Administración)</label>' +
        (asig != null ? '<label class="mbj-op"><input type="checkbox" id="mbj-tope" checked> No pasar de las <b>' + Number(asig) + '</b> jornadas asignadas</label>' : '<p class="br-nota">Sin «Jornadas asignadas»: no hay tope. Se cargan en ✏️ Editar del monitor.</p>') +
        '<div class="mbj-op"><label><input type="radio" name="mbj-modo" value="reemplazar" checked> Reemplazar los días de turno de ese rango</label><label><input type="radio" name="mbj-modo" value="sumar"> Sumar a los que ya tiene</label></div>' +
        '<p class="br-nota">Toca un día del calendario para marcarlo o quitarlo. ' + (admin ? '' : 'Los días pasados solo los cambia el Administrador. ') + (ini || fin ? 'Opera ' + escapeHtml_([ini && 'desde el ' + brFechaTxt_(ini), fin && 'hasta el ' + brFechaTxt_(fin)].filter(Boolean).join(' ')) + '.' : '') + '</p>' +   // xss-ok: textos fijos; las fechas van con escapeHtml_
      '</div><div><div class="mbj-res" id="mbj-res"></div><div class="mbj-meses" id="mbj-meses"></div></div></div>' +
    '<div class="bqm-pie"><div class="gr-aviso" id="mbj-err" hidden></div><button class="turnos-btn" data-br-cerrar>Cancelar</button><button class="turnos-btn br-guardar" id="mbj-ok">💾 Guardar calendario</button></div>', 980);
  const $ = x => o.querySelector('#' + x);
  const editable = f => (admin || f >= hoy) && (!ini || f >= ini) && (!fin || f <= fin);
  let final = new Set(), recortados = 0;
  const calcular = () => {
    const base = new Set();
    if (C.desde && C.hasta && C.desde <= C.hasta) for (let f = C.desde; f <= C.hasta; f = mbjSumar_(f, 1)) {
      if (!editable(f)) continue;
      if (C.sem.has(mbjDiaSem_(f)) || (C.fer && feriados.has(f))) base.add(f);
    }
    C.mas.forEach(f => base.add(f)); C.menos.forEach(f => base.delete(f));
    const enRango = f => f >= C.desde && f <= C.hasta && editable(f);
    // Lo que queda en el calendario: fuera del rango no cambia; dentro, según el modo
    const quedan = new Set([...ya].filter(f => !enRango(f) || C.modo === 'sumar'));
    let nuevos = [...base].filter(f => !quedan.has(f)).sort();
    recortados = 0;
    if (C.tope && asig != null && quedan.size + nuevos.length > asig) { const cabe = Math.max(0, asig - quedan.size); recortados = nuevos.length - cabe; nuevos = nuevos.slice(0, cabe); }
    final = new Set([...quedan, ...nuevos]);
    return { nuevos: nuevos.length, quitados: [...ya].filter(f => !final.has(f)).length, enRango: [...final].filter(enRango).length };
  };
  const pintar = () => {
    const r = calcular();
    $('mbj-res').innerHTML = '<b>' + Number(final.size) + '</b> día(s) de turno en total' + (asig != null ? ' de <b>' + Number(asig) + '</b> asignadas' : '') + ' · <span class="mbj-k nuevo">+' + Number(r.nuevos) + ' nuevos</span> <span class="mbj-k quita">−' + Number(r.quitados) + ' quitados</span>' +
      (recortados ? '<br><small>⚠️ ' + Number(recortados) + ' día(s) del final no caben en las jornadas asignadas.</small>' : '') + (asig != null && final.size < asig ? '<br><small>Faltan ' + Number(asig - final.size) + ' jornada(s) por programar.</small>' : '');
    let html = '';
    if (C.desde && C.hasta && C.desde <= C.hasta) {
      const d0 = parseISOLocal_(C.desde), d1 = parseISOLocal_(C.hasta);
      for (let y = d0.getFullYear(), mm = d0.getMonth(); y < d1.getFullYear() || (y === d1.getFullYear() && mm <= d1.getMonth()); mm === 11 ? (y++, mm = 0) : mm++) {
        const pri = fechaISO_(new Date(y, mm, 1)), nd = new Date(y, mm + 1, 0).getDate();
        let celdas = '<i></i>'.repeat(mbjDiaSem_(pri)), n = 0;   // xss-ok: repeat de un texto fijo
        for (let k = 1; k <= nd; k++) {
          const f = fechaISO_(new Date(y, mm, k)), on = final.has(f), era = ya.has(f), cls = on ? (era ? 'ya' : 'nuevo') : era ? 'quita' : '';
          if (on) n++;
          celdas += '<button data-mbj-f="' + f + '" class="' + cls + (editable(f) && f >= C.desde && f <= C.hasta ? '' : ' bloq') + (feriados.has(f) ? ' fer' : '') + (f === hoy ? ' hoy' : '') + '" title="' + escapeHtml_(brFechaTxt_(f) + (feriados.has(f) ? ' · ' + feriados.get(f) : '')) + '">' + k + '</button>';   // xss-ok: f es una fecha ISO armada aquí; el título va con escapeHtml_
        }
        html += '<div class="mbj-mes"><div class="t">' + MBJ_MESES[mm] + ' ' + y + ' <small>' + n + ' día(s)</small></div><div class="g">' + MBJ_DIAS.map(t => '<b>' + t + '</b>').join('') + celdas + '</div></div>';   // xss-ok: textos fijos, números y celdas armadas arriba
      }
    }
    $('mbj-meses').innerHTML = html || '<div class="tb-vacio">Elige un rango de fechas.</div>';   // xss-ok: html armado arriba
  };
  $('mbj-meses').addEventListener('click', e => {
    const b = e.target.closest('[data-mbj-f]'); if (!b || b.classList.contains('bloq')) return;
    const f = b.dataset.mbjF;
    if (final.has(f)) { C.menos.add(f); C.mas.delete(f); } else { C.mas.add(f); C.menos.delete(f); }
    pintar();
  });
  const leer = () => {
    C.desde = $('mbj-d').value; C.hasta = $('mbj-h').value; C.fer = $('mbj-fer').checked; C.tope = !!($('mbj-tope') && $('mbj-tope').checked);
    C.modo = o.querySelector('[name="mbj-modo"]:checked').value;
    C.sem = new Set([...o.querySelectorAll('[data-mbj-sem]:checked')].map(x => Number(x.dataset.mbjSem)));
    pintar();
  };
  o.querySelectorAll('.mbj-cal-form input').forEach(x => x.addEventListener('change', leer));
  pintar();
  $('mbj-ok').addEventListener('click', async () => {
    const err = $('mbj-err'), falla = t => { err.hidden = !t; err.textContent = t ? '⚠️ ' + t : ''; };
    if (!C.desde || !C.hasta || C.desde > C.hasta) return falla('Revisa el rango de fechas.');
    const r = calcular();
    if (!r.nuevos && !r.quitados) return falla('No hay cambios que guardar.');
    if (r.quitados && !confirm('Se quitarán ' + r.quitados + ' día(s) de turno que ya tenía. ¿Seguir?')) return;
    const bt = $('mbj-ok'); bt.disabled = true; falla('');
    const enRango = [...final].filter(f => f >= C.desde && f <= C.hasta).sort();
    const { data, error } = await supabaseClient.rpc('br_monitor_calendario', { p_monitor: m.id, p_fechas: enRango, p_desde: C.desde, p_hasta: C.hasta, p_reemplazar: C.modo === 'reemplazar' });
    bt.disabled = false;
    if (error) return falla(/br_monitor_calendario|schema cache/i.test(error.message) ? 'Falta ejecutar en Supabase el SQL 244.' : error.message);
    cerrarBrModal_();
    mostrarToast_('📅 Calendario guardado: +' + data.agregados + ' / −' + data.quitados + (data.omitidos ? ' (' + data.omitidos + ' fuera de su operación)' : '') + '. Ya se ve en 📅 Turnos y en el Tablero.');
    if (alGuardar) alGuardar(data);
  });
}

/* ── 2) Sub-vista «✅ Jornadas y pago» de 👷 Monitores ── */
/** Botones para cambiar entre «📋 Actividad» (js/50) y «✅ Jornadas y pago». */
function mbjHtmlVistas_() {
  const v = state.mb.vista || 'actividad', b = (k, t) => '<button class="br-chip' + (v === k ? ' on' : '') + '" data-mb-vista="' + k + '" style="--c:#0E7490">' + t + '</button>';   // xss-ok: k y t son textos fijos
  return '<div class="br-chips mbj-vistas">' + b('actividad', '📋 Actividad del día') + b('jornadas', '✅ Jornadas, presencia y pago') + '</div>';
}
function mbjEnlazarVistas_(cuerpo) {
  cuerpo.querySelectorAll('[data-mb-vista]').forEach(x => x.addEventListener('click', () => { state.mb.vista = x.dataset.mbVista; renderBosques_(); }));
}

async function mbjCargar_(forzar) {
  const S = state.mbj, clave = S.desde + '|' + S.hasta;
  if (S.cargando || (!forzar && S.datos && S.clave === clave)) return;
  S.cargando = true;
  const { data, error } = await supabaseClient.rpc('br_jornadas_control', { p_desde: S.desde, p_hasta: S.hasta });
  S.cargando = false;
  if (error) { S.datos = null; S.clave = ''; S.error = /br_jornadas_control|schema cache|does not exist/i.test(error.message) ? 'Falta ejecutar en Supabase el SQL 244 (jornadas, presencia y validación de los monitores).' : error.message; return; }
  S.datos = data || { monitores: [] }; S.clave = clave; S.error = '';
}

async function renderMbJornadas_(lista, cuerpo) {
  const S = state.mbj, hoy = tbHoyISO_();
  if (!S.desde) { const T = mbjTemporada_(); S.desde = T.desde > hoy ? mbjSumar_(hoy, -29) : T.desde; S.hasta = T.hasta < hoy ? T.hasta : hoy; }
  if (!S.datos || S.clave !== S.desde + '|' + S.hasta) {
    if (!cuerpo.querySelector('.mbj-barra')) cuerpo.innerHTML = mbjHtmlVistas_() + '<div class="tb-vacio">Cargando…</div>';   // xss-ok: botones fijos
    await mbjCargar_();
    if (state.br.tab !== 'monitores' || state.mb.vista !== 'jornadas') return;
  }
  const ids = new Set(lista.map(b => b.id_br)), q = normalizarBusqueda_(S.q || ''), B = new Map(state.br.datos.map(b => [b.id_br, b]));
  const mons = ((S.datos && S.datos.monitores) || []).filter(m => {
    const bos = (m.bosques || []).concat(...(m.dias || []).map(d => d.bosques || []));
    return (!bos.length || bos.some(id => ids.has(id))) && (!q || normalizarBusqueda_([m.nombre, m.codigo, m.area, m.empresa, m.sector].join(' ')).includes(q));
  }).map(m => Object.assign({ R: mbjResumen_(m, hoy) }, m));
  const tot = k => mons.reduce((s, m) => s + (Number(typeof k === 'function' ? k(m) : m[k]) || 0), 0);
  const kpi = (v, l, c, sub) => '<div class="br-kpi" style="--c:' + c + '"><b>' + escapeHtml_(v) + '</b><span>' + escapeHtml_(l) + '</span><small>' + escapeHtml_(sub) + '</small></div>';   // xss-ok: v, l y sub con escapeHtml_; c es un color fijo
  const chip = (k, extra) => { const e = MBJ_EST[k]; return e ? '<span class="br-badge suave" style="--c:' + e.c + '" title="' + escapeHtml_(e.d) + '">' + e.t + (extra ? ' ' + escapeHtml_(extra) : '') + '</span>' : ''; };   // xss-ok: e.c, e.t son fijos de MBJ_EST
  const chipVal = d => d.validacion === 'validada' ? '<span class="br-badge" style="--c:#15803D" title="' + escapeHtml_([d.validado_por, mbDia_(d.validado_en)].filter(Boolean).join(' · ')) + '">✅ Validada</span>'
    : d.validacion === 'rechazada' ? '<span class="br-badge" style="--c:#DC2626" title="' + escapeHtml_(d.observacion || '') + '">✖ Rechazada</span>' : '';
  const dist = v => (v == null ? '' : v < 1000 ? Math.round(v) + ' m' : (v / 1000).toFixed(1).replace('.', ',') + ' km');
  const per = (k, t) => '<button class="br-chip" data-mbj-per="' + k + '" style="--c:#15803D">' + t + '</button>';   // xss-ok: k y t son textos fijos

  const barra = mbjHtmlVistas_() + '<div class="br-chips mbj-barra"><span class="tit">Período</span><input type="date" class="admin-search" id="mbj-desde" value="' + escapeHtml_(S.desde) + '"> a <input type="date" class="admin-search" id="mbj-hasta" value="' + escapeHtml_(S.hasta) + '">' +
    per('temp', 'Temporada') + per('mes', 'Este mes') + per('ant', 'Mes anterior') + per('sem', '7 días') +
    '<input class="admin-search" id="mbj-q" placeholder="Buscar monitor, empresa…" value="' + escapeHtml_(S.q || '') + '" style="max-width:200px;"><span style="flex:1"></span>' +
    '<button class="br-mini" data-mbj-excel>⬇️ Excel de jornadas</button></div>';
  if (!S.datos) { cuerpo.innerHTML = barra + '<div class="tb-vacio">' + escapeHtml_(S.error || 'Sin datos') + '</div>'; mbjEnlazar_(cuerpo, mons, lista); return; }   // xss-ok: barra armada arriba con escapeHtml_

  const filas = mons.map(m => {
    const R = m.R, abierto = S.abiertos.has(m.id), asig = m.jornadas_asignadas;
    const cal = asig != null ? Number(m.turnos_total) + ' / ' + Number(asig) : String(Number(m.turnos_total));
    const alerta = asig != null && Number(m.turnos_total) < asig ? ' <small style="color:#D97706;" title="Faltan días en el calendario">faltan ' + Number(asig - m.turnos_total) + '</small>' : asig != null && Number(m.turnos_total) > asig ? ' <small style="color:#DC2626;">pasa ' + Number(m.turnos_total - asig) + '</small>' : '';
    let html = '<tr class="mbj-fila' + (abierto ? ' on' : '') + '"><td><button class="mbj-tg" data-mbj-tg="' + escapeHtml_(m.id) + '" title="Ver día por día">' + (abierto ? '▾' : '▸') + '</button> <b>' + escapeHtml_(m.nombre) + '</b>' + (m.codigo ? ' <span class="br-id">' + escapeHtml_(m.codigo) + '</span>' : '') + (m.activo ? '' : ' <span class="br-badge suave" style="--c:#6B7280">Inactivo</span>') + '<br><small>' + escapeHtml_([aTitulo_(m.area || ''), m.empresa].filter(Boolean).join(' · ')) + '</small></td>' +
      '<td style="text-align:center">' + cal + alerta + '</td>' +   // xss-ok: cal y alerta solo llevan números
      '<td style="text-align:center">' + Number(R.pasados) + (R.turnos > R.pasados ? '<br><small>+' + Number(R.turnos - R.pasados) + ' por venir</small>' : '') + '</td>' +
      '<td style="text-align:center"><b style="color:#16A34A">' + Number(R.presente) + '</b></td>' +
      '<td style="text-align:center">' + (R.dudosos ? '<b style="color:#D97706">' + Number(R.dudosos) + '</b>' : '—') + '</td>' +
      '<td style="text-align:center">' + (R.sinReg ? '<b style="color:#DC2626">' + Number(R.sinReg) + '</b>' : '—') + '</td>' +
      '<td style="text-align:center">' + (R.fuera ? Number(R.fuera) : '—') + '</td>' +
      '<td style="text-align:center"><b>' + Number(R.val) + '</b>' + (R.rech ? '<br><small style="color:#DC2626">' + Number(R.rech) + ' rechazada(s)</small>' : '') + (R.porValidar ? '<br><small>' + Number(R.porValidar) + ' por validar</small>' : '') + '</td>' +
      '<td style="text-align:right">' + (m.valor_jornada != null ? mbjPeso_(m.valor_jornada) : '<small>Sin valor</small>') + '</td>' +   // xss-ok: mbjPeso_ devuelve solo $ y dígitos
      '<td style="text-align:right"><b>' + mbjPeso_(R.monto) + '</b>' + (Number(m.validadas_total) !== R.val ? '<br><small title="Validadas en toda la temporada">' + Number(m.validadas_total) + ' en total</small>' : '') + '</td>' +   // xss-ok: mbjPeso_ devuelve solo $ y dígitos; el resto son números
      '<td style="white-space:nowrap;">' + (m.puede && R.presSinVal.length ? '<button class="br-mini br-guardar" data-mbj-vpres="' + escapeHtml_(m.id) + '" title="Valida los días con «Presente» que aún no se validan">✅ Validar presentes (' + Number(R.presSinVal.length) + ')</button> ' : '') +
        (m.puede && m.recurso_id ? '<button class="br-mini" data-mbj-cal="' + escapeHtml_(m.id) + '">📅 Calendario</button>' : '') + '</td></tr>';
    if (abierto) {
      const dias = R.dias.slice().sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
      html += '<tr class="mbj-det"><td colspan="11">' + (dias.length ? '<table class="admin-table mbj-dias"><thead><tr><th>Día</th><th>Jornada</th><th>Registros</th><th>Ubicación</th><th>Estado</th><th>Validación</th><th></th></tr></thead><tbody>' + dias.map(d => {   // xss-ok: filas de días armadas abajo con escapeHtml_
        const reg = d.registros ? [d.grupos ? d.grupos + ' grupo(s) · ' + brNum_(d.personas) + ' pers.' : d.sin_gente ? '🍃 no llegó nadie' : '', d.avisos ? d.avisos + ' aviso(s)' : '', d.revisiones ? d.revisiones + ' revisión(es)' : ''].filter(Boolean).join(' · ') : '—';
        const ubi = !d.registros ? '—' : d.gps ? (d.cerca ? '📍 ' + d.cerca + ' de ' + d.gps + ' en el bosque' : '📍 a ' + dist(d.dist_min) + ' del bosque') : 'Sin ubicación';
        const hora = d.primera ? mbHora_(d.primera) + (d.ultima && d.ultima !== d.primera ? ' a ' + mbHora_(d.ultima) : '') : '';
        const pasado = d.fecha <= hoy, acc = !m.puede || !pasado ? '' : d.validacion ? '<button class="br-mini" data-mbj-quitar="' + escapeHtml_(d.fecha) + '" data-m="' + escapeHtml_(m.id) + '">↶ Quitar</button>'
          : '<button class="br-mini br-guardar" data-mbj-val="' + escapeHtml_(d.fecha) + '" data-m="' + escapeHtml_(m.id) + '">✅ Validar</button> <button class="br-mini" data-mbj-rech="' + escapeHtml_(d.fecha) + '" data-m="' + escapeHtml_(m.id) + '">✖ Rechazar</button>';
        return '<tr><td style="white-space:nowrap;">' + escapeHtml_(MBJ_DIAS[mbjDiaSem_(d.fecha)] + ' ' + brFechaTxt_(d.fecha)) + '</td><td>' + (d.turno ? '📅 De turno' : '<small>Sin turno</small>') + '</td>' +
          '<td>' + escapeHtml_(reg) + (hora ? '<br><small>' + escapeHtml_(hora) + ' · ' + escapeHtml_((d.bosques || []).map(id => (B.get(id) || {}).nombre || id).join(', ')) + '</small>' : '') + '</td>' +
          '<td>' + escapeHtml_(ubi) + '</td><td>' + chip(d.est) + '</td><td>' + chipVal(d) + (d.observacion ? '<br><small>' + escapeHtml_(d.observacion) + '</small>' : '') + '</td><td style="white-space:nowrap;">' + acc + '</td></tr>';   // xss-ok: chip y chipVal escapan; acc se arma arriba con escapeHtml_
      }).join('') + '</tbody></table>' : '<div class="tb-vacio">Sin días de turno ni registros en el período.</div>') + '</td></tr>';
    }
    return html;
  }).join('');

  const presentes = tot(m => m.R.presente), porVal = tot(m => m.R.porValidar), val = tot(m => m.R.val), monto = tot(m => m.R.monto), asig = tot('jornadas_asignadas'), enCal = tot('turnos_total');
  cuerpo.innerHTML = barra +   // xss-ok: barra armada arriba con escapeHtml_
    '<div class="br-kpis">' +
      kpi(brNum_(asig), 'jornadas asignadas', '#0E7490', brNum_(enCal) + ' en el calendario de turno' + (asig && enCal < asig ? ' · faltan ' + brNum_(asig - enCal) : '')) +
      kpi(brNum_(presentes), 'días presentes', '#16A34A', 'de ' + brNum_(tot(m => m.R.pasados)) + ' días de turno ya cumplidos') +
      kpi(brNum_(tot(m => m.R.sinReg)), 'días de turno sin registro', '#DC2626', brNum_(tot(m => m.R.dudosos)) + ' con registro sin GPS o lejos') +
      kpi(brNum_(val), 'jornadas validadas', '#15803D', porVal ? brNum_(porVal) + ' por validar' : 'nada por validar') +
      kpi(mbjPeso_(monto), 'monto a pagar', '#7C3AED', 'jornadas validadas × valor de la jornada') +
    '</div>' +
    '<div class="br-card"><div class="br-sec">✅ Jornadas, presencia y pago <small>' + escapeHtml_(brFechaTxt_(S.desde) + ' al ' + brFechaTxt_(S.hasta)) + ' · presente = de turno, registró en la app y su ubicación cae a ≤ ' + Number((S.datos && S.datos.radio_m) || 500) + ' m del bosque</small></div>' +
      '<div class="mbj-leyenda">' + Object.keys(MBJ_EST).map(k => chip(k)).join(' ') + '</div>' +   // xss-ok: chip() con textos fijos
      (filas ? '<div class="br-tabla-wrap"><table class="admin-table br-tabla mbj-tabla"><thead><tr><th>Monitor</th><th style="text-align:center" title="Días de turno cargados / jornadas asignadas">Calendario</th><th style="text-align:center">Días de turno</th><th style="text-align:center">Presente</th><th style="text-align:center">Sin GPS o lejos</th><th style="text-align:center">Sin registro</th><th style="text-align:center">Fuera de turno</th><th style="text-align:center">Validadas</th><th style="text-align:right">Valor jornada</th><th style="text-align:right">Monto</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>'   // xss-ok: filas armadas arriba con escapeHtml_
        : '<div class="tb-vacio">No hay monitores en estos bosques.</div>') + '</div>';
  mbjEnlazar_(cuerpo, mons, lista);
}

function mbjEnlazar_(cuerpo, mons, lista) {
  const S = state.mbj, de = id => mons.find(m => m.id === id), recargar = async () => { await mbjCargar_(true); renderBosques_(); };
  mbjEnlazarVistas_(cuerpo);
  const fijar = (d, h) => { S.desde = d; S.hasta = h; renderBosques_(); };
  cuerpo.querySelectorAll('#mbj-desde, #mbj-hasta').forEach(x => x.addEventListener('change', () => { const d = cuerpo.querySelector('#mbj-desde').value, h = cuerpo.querySelector('#mbj-hasta').value; if (d && h) fijar(d <= h ? d : h, d <= h ? h : d); }));
  cuerpo.querySelectorAll('[data-mbj-per]').forEach(b => b.addEventListener('click', () => {
    const hoy = tbHoyISO_(), d = parseISOLocal_(hoy), k = b.dataset.mbjPer;
    if (k === 'temp') { const T = mbjTemporada_(); fijar(T.desde, T.hasta < hoy ? T.hasta : hoy); }
    else if (k === 'mes') fijar(fechaISO_(new Date(d.getFullYear(), d.getMonth(), 1)), hoy);
    else if (k === 'ant') fijar(fechaISO_(new Date(d.getFullYear(), d.getMonth() - 1, 1)), fechaISO_(new Date(d.getFullYear(), d.getMonth(), 0)));
    else fijar(mbjSumar_(hoy, -6), hoy);
  }));
  const iq = cuerpo.querySelector('#mbj-q');
  if (iq) iq.addEventListener('input', () => { clearTimeout(S.tq); S.tq = setTimeout(() => { S.q = iq.value; renderBosques_(); const n = document.getElementById('mbj-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 300); });
  const x = cuerpo.querySelector('[data-mbj-excel]'); if (x) x.addEventListener('click', () => mbjExcel_(mons));
  cuerpo.querySelectorAll('[data-mbj-tg]').forEach(b => b.addEventListener('click', () => { const id = b.dataset.mbjTg; if (S.abiertos.has(id)) S.abiertos.delete(id); else S.abiertos.add(id); renderBosques_(); }));
  cuerpo.querySelectorAll('[data-mbj-cal]').forEach(b => b.addEventListener('click', () => mbjCalendario_(de(b.dataset.mbjCal), recargar)));
  const validar = async (b, mid, fechas, estado, obs) => {
    b.disabled = true;
    const { error } = await supabaseClient.rpc('br_jornada_validar', { p_monitor: mid, p_fechas: fechas, p_estado: estado, p_observacion: obs || null });
    if (error) { b.disabled = false; mostrarToast_('⚠️ ' + error.message); return; }
    mostrarToast_(estado === 'validada' ? '✅ ' + fechas.length + ' jornada(s) validada(s)' : estado ? 'Jornada rechazada' : 'Validación quitada');
    recargar();
  };
  cuerpo.querySelectorAll('[data-mbj-val]').forEach(b => b.addEventListener('click', () => validar(b, b.dataset.m, [b.dataset.mbjVal], 'validada')));
  cuerpo.querySelectorAll('[data-mbj-quitar]').forEach(b => b.addEventListener('click', () => validar(b, b.dataset.m, [b.dataset.mbjQuitar], null)));
  cuerpo.querySelectorAll('[data-mbj-vpres]').forEach(b => b.addEventListener('click', () => {
    const m = de(b.dataset.mbjVpres), f = m ? m.R.presSinVal : [];
    if (f.length && confirm('¿Validar ' + f.length + ' jornada(s) de ' + m.nombre + ' con estado «Presente»?')) validar(b, m.id, f, 'validada');
  }));
  cuerpo.querySelectorAll('[data-mbj-rech]').forEach(b => b.addEventListener('click', () => {
    const m = de(b.dataset.m), f = b.dataset.mbjRech;
    const o = brModal_('<div class="br-ficha-cab" style="--c:#DC2626"><div><div class="id">Rechazar jornada</div><h3>' + escapeHtml_(m ? m.nombre : '') + '</h3><div class="sub">' + escapeHtml_(brFechaTxt_(f)) + '</div></div><button class="br-x" data-br-cerrar>✕</button></div>' +
      '<div style="padding:14px 20px 18px;"><label class="br-campo"><span>¿Por qué no se valida?</span><textarea id="mbj-obs" rows="3" maxlength="500" placeholder="Ejemplo: no estuvo en el bosque, registró desde su casa."></textarea></label>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;"><button class="br-mini" data-br-cerrar>Cancelar</button><button class="br-mini" id="mbj-rok" style="--c:#DC2626">✖ Rechazar</button></div></div>', 480);
    o.querySelector('#mbj-rok').addEventListener('click', e => {
      const t = o.querySelector('#mbj-obs').value.trim();
      if (!t) { mostrarToast_('Escribe por qué se rechaza.'); return; }
      cerrarBrModal_(); validar(e.target, m.id, [f], 'rechazada', t);
    });
  }));
}

async function mbjExcel_(mons) {
  try {
    const XLSX = await tbCargarSheetJs_(), S = state.mbj, wb = XLSX.utils.book_new(), B = new Map(state.br.datos.map(b => [b.id_br, b]));
    const hoja = (n, filas) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.length ? filas : [{ 'Sin datos': '' }]), n);
    const base = m => ({ 'ID recurso': m.codigo || '', 'Monitor': m.nombre, 'Área': aTitulo_(m.area || ''), 'Empresa': m.empresa || '', 'Sector': m.sector || '' });
    hoja('Resumen por monitor', mons.map(m => Object.assign(base(m), {
      'Jornadas asignadas': m.jornadas_asignadas == null ? '' : m.jornadas_asignadas, 'Días en el calendario (total)': m.turnos_total, 'Días de turno en el período': m.R.turnos,
      'Ya cumplidos': m.R.pasados, 'Presente': m.R.presente, 'Sin GPS o lejos': m.R.dudosos, 'Sin registro': m.R.sinReg, 'Fuera de turno': m.R.fuera,
      'Validadas': m.R.val, 'Rechazadas': m.R.rech, 'Por validar': m.R.porValidar, 'Valor jornada': m.valor_jornada == null ? '' : m.valor_jornada, 'Monto (validadas × valor)': m.R.monto,
      'Validadas en total': m.validadas_total })));
    hoja('Detalle por día', mons.flatMap(m => m.R.dias.slice().sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).map(d => Object.assign(base(m), {
      'Fecha': d.fecha, 'De turno': d.turno ? 'Sí' : 'No', 'Registros': d.registros, 'Grupos': d.grupos, 'Personas': d.personas, 'Avisos': d.avisos, 'Revisiones': d.revisiones,
      'Con GPS': d.gps, 'En el bosque': d.cerca, 'Distancia mínima (m)': d.dist_min == null ? '' : Math.round(d.dist_min), 'Bosques': (d.bosques || []).map(id => (B.get(id) || {}).nombre || id).join(', '),
      'Primera hora': d.primera ? mbHora_(d.primera) : '', 'Última hora': d.ultima ? mbHora_(d.ultima) : '', 'Estado': d.est ? MBJ_EST[d.est].t.replace(/^\S+\s/, '') : '',
      'Validación': d.validacion === 'validada' ? 'Validada' : d.validacion === 'rechazada' ? 'Rechazada' : '', 'Observación': d.observacion || '', 'Validó': d.validado_por || '',
      'Valor': d.validacion === 'validada' ? Number(m.valor_jornada) || 0 : 0 }))));
    XLSX.writeFile(wb, 'jornadas_monitores_' + S.desde + '_al_' + S.hasta + '.xlsx');
    mostrarToast_('✅ Excel descargado.');
  } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
}
