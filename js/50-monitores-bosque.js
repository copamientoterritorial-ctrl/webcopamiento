/* ==================== 👷 MONITORES DE BOSQUE RECREATIVO (15-12-2026, SQL 236) ====================
 * App de terreno: /app-bosques/app.html (tema app-bosques/CLAUDE.md). Este módulo tiene las DOS partes web:
 *  1) Pestaña «👷 Monitores» de 🌳 Gestión Bosque Recreativo (js/08 llama a renderBrMonitores_): quién registra y quién no, visitas por grupo y
 *     hora, avisos de problemas con fotos (✅ Atender: la respuesta la ve el monitor en su app) y revisiones. Cada uno ve SUS bosques
 *     (RLS br_bosques_visibles_ + los filtros del módulo). Lee br_visitas_grupos, br_novedades, br_revisiones, br_fotos, recurso_turnos
 *     y las RPC br_monitores_visibles / br_novedad_atender. Se actualiza sola cada minuto mientras está a la vista.
 *     SIN TURNO EN LA APP (15-12-2026, SQL 239): los días de trabajo salen del 📅 Calendario de Turnos del recurso del monitor. «Sin registro» =
 *     de turno ese día y sin ninguna visita, aviso ni revisión. br_jornadas ya no se lee (quedó de la primera versión de la app).
 *  2) Administración › Usuarios › 🌳 Monitores de bosque (solo Admin): cuentas con usuario y clave (Edge Function admin-cuentas-monitores),
 *     la talla de polera (SQL 237), los bosques y el RECURSO del área (tipo MONITOR DE BOSQUE RECREATIVO en referencia_recursos: área, sector,
 *     empresa; SQL 239) (br_monitores_cuentas, br_monitor_guardar). Una sola conexión por cuenta: «📱 En uso» y 🔓 Liberar. No entran a la web.
 *     REGISTRO POR QR (17-12-2026, SQL 242): 🔳 QR de registro → el monitor crea su cuenta en la app (app.html?registro=1) y queda en «Solicitudes por
 *     aprobar»: ✅ Aprobar, ✏️ Revisar y modificar (misma ventana de crear / editar) o ✖ Rechazar. La clave la elige él y nadie la ve. Nombre en 3 campos.
 * La suma del día de los grupos la deja un trigger en br_visitas: por eso el 📊 Resumen no cambia de fuente. */
const MB_APP_URL = 'https://www.copamientoterritorial.cl/app-bosques/app.html';
const MB_REG_URL = MB_APP_URL + '?registro=1';   // lo abre el QR de registro (SQL 242)
const MB_TIPOS = {   // = tipos de la app y del SQL 236
  fuego: { e: '🔥', t: 'Fuego o fogón mal apagado' }, basura: { e: '🗑️', t: 'Basura' }, danos: { e: '🔨', t: 'Algo roto o dañado' },
  conflicto: { e: '🗣️', t: 'Problema con personas' }, accidente: { e: '🤕', t: 'Accidente o herido' }, otro: { e: '❓', t: 'Otra cosa' },
};
const MB_REFRESCO_MS = 60000;
state.mb = { per: 'dia', fecha: '', datos: null, clave: '', cargando: false, urls: {}, timer: null, verAtendidas: false };
state.mbc = { sols: [], filas: [], bosques: [], areas: [], sectores: [], q: '', estado: '' };

const mbHora_ = f => { const d = new Date(f); return !f || isNaN(d) ? '' : d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' }); };
const mbDia_ = f => (f ? brFechaTxt_(new Date(f).toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' })) : '');   // día de Chile de una fecha con hora (brFechaTxt_ solo mira el día UTC)
const mbTipo_ = k => MB_TIPOS[k] || MB_TIPOS.otro;
const mbFalta236_ = e => /br_novedades|br_monitores|br_visitas_grupos|br_fotos|monitor_id|schema cache|does not exist/i.test((e && e.message) || '');

/** Rango del período elegido → { desde, hasta, txt }. */
function mbRango_() {
  const S = state.mb, hoy = tbHoyISO_(), menos = n => { const d = parseISOLocal_(hoy); d.setDate(d.getDate() - n); return fechaISO_(d); };
  if (S.per === '7') return { desde: menos(6), hasta: hoy, txt: 'últimos 7 días' };
  if (S.per === '30') return { desde: menos(29), hasta: hoy, txt: 'últimos 30 días' };
  if (S.per === 'temp') { const d = parseISOLocal_(hoy), y = d.getFullYear() - (d.getMonth() < 11 ? 1 : 0); return { desde: y + '-12-01', hasta: hoy, txt: 'temporada ' + y + '-' + (y + 1) }; }
  const f = S.fecha || hoy;
  return { desde: f, hasta: f, txt: f === hoy ? 'hoy' : brFechaTxt_(f) };
}

async function mbLeer_(armar, orden) {
  const filas = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await (orden || ['id']).reduce((q, k) => q.order(k), armar()).range(d, d + 999);
    if (error) throw error;
    filas.push(...(data || []));
    if (!data || data.length < 1000) return filas;
  }
}

async function mbCargar_(forzar) {
  const S = state.mb, R = mbRango_(), clave = R.desde + '|' + R.hasta;
  if (S.cargando || (!forzar && S.datos && S.clave === clave)) return;
  S.cargando = true;
  try {
    const tabla = t => supabaseClient.from(t), enRango = q => q.gte('fecha', R.desde).lte('fecha', R.hasta);
    const [visitas, delPeriodo, abiertas, revisiones, fotosVis, mon] = await Promise.all([
      mbLeer_(() => enRango(tabla('br_visitas_grupos').select('*'))),
      mbLeer_(() => enRango(tabla('br_novedades').select('*'))),
      mbLeer_(() => tabla('br_novedades').select('*').eq('estado', 'abierta')),   // las sin atender se ven siempre, sean del día que sean
      mbLeer_(() => enRango(tabla('br_revisiones').select('*').not('monitor_id', 'is', null))),
      mbLeer_(() => tabla('br_fotos').select('*').eq('tipo', 'visita').gte('creado_en', R.desde)),   // fotos de las visitas (SQL 238): por fecha, no por id (pueden ser miles de grupos)
      supabaseClient.rpc('br_monitores_visibles'),
    ]);
    if (mon.error) throw mon.error;
    const novedades = [...new Map(delPeriodo.concat(abiertas).map(n => [n.id, n])).values()];
    const ids = novedades.map(n => n.id).concat(revisiones.map(r => r.id)), deVis = new Set(visitas.map(v => v.id)), fotos = fotosVis.filter(f => deVis.has(f.registro_id));
    for (let i = 0; i < ids.length; i += 100) fotos.push(...await mbLeer_(() => tabla('br_fotos').select('*').in('registro_id', ids.slice(i, i + 100))));
    const recs = (mon.data || []).map(m => m.recurso_id).filter(Boolean);   // días de trabajo = 📅 Calendario de Turnos del recurso
    const turnos = recs.length ? await mbLeer_(() => enRango(tabla('recurso_turnos').select('recurso_id, fecha').in('recurso_id', recs).eq('activo', true)), ['fecha', 'recurso_id']) : [];
    S.datos = { turnos, visitas, novedades, revisiones, fotos, monitores: mon.data || [], rango: R, leido: new Date() };
    S.clave = clave; S.error = '';
  } catch (e) {
    S.datos = null; S.clave = '';
    S.error = mbFalta236_(e) ? 'Falta ejecutar en Supabase el SQL 236 (monitores de bosque recreativo).' : 'No se pudieron leer los datos de los monitores: ' + (e.message || e);
  } finally { S.cargando = false; }
}

/** Avisos sin atender en la pestaña (🔴 n), para que se vean sin entrar. Sin el SQL 236 no muestra nada. */
async function mbAvisoPestana_() {
  const b = document.querySelector('#br-tabs [data-br-tab="monitores"]'); if (!b) return;
  const { data, error } = await supabaseClient.from('br_novedades').select('id, id_br').eq('estado', 'abierta').limit(1000);
  const mios = new Set(state.br.datos.filter(brEnAlcance_).map(x => x.id_br));
  const n = error ? 0 : (data || []).filter(x => mios.has(x.id_br)).length;
  b.textContent = '👷 Monitores' + (n ? ' 🔴 ' + n : '');
  b.title = n ? n + ' aviso(s) de los monitores sin atender' : 'Visitas, avisos y revisiones que registran los monitores desde su app';
}

/** Enlaces temporales (1 h) de las fotos del bucket privado. */
async function mbFirmar_(paths) {
  const S = state.mb, ahora = Date.now(), faltan = [...new Set(paths)].filter(p => !S.urls[p] || S.urls[p].vence < ahora);
  for (let i = 0; i < faltan.length; i += 100) {
    const { data } = await supabaseClient.storage.from('bosques-fotos').createSignedUrls(faltan.slice(i, i + 100), 3600);
    (data || []).forEach(x => { if (x.signedUrl) S.urls[x.path] = { url: x.signedUrl, vence: ahora + 50 * 60000 }; });
  }
}
function mbPintarFotos_(cont) {
  const imgs = [...cont.querySelectorAll('img[data-mb-path]')];
  if (!imgs.length) return;
  mbFirmar_(imgs.map(i => i.dataset.mbPath)).then(() => imgs.forEach(i => { const u = state.mb.urls[i.dataset.mbPath]; if (u) i.src = u.url; }));
}
const mbHtmlFotos_ = fotos => fotos.length ? '<div class="mb-fotos">' + fotos.map(f => '<img data-mb-path="' + escapeHtml_(f.path) + '" data-mb-foto="' + escapeHtml_(f.registro_id) + '" alt="Foto del monitor" title="Ver en grande">').join('') + '</div>' : '';   // xss-ok: path y registro_id con escapeHtml_; el resto es fijo

/* ── Pestaña 👷 Monitores ── */
async function renderBrMonitores_(lista, cuerpo) {
  if (state.mb.vista === 'jornadas') { clearInterval(state.mb.timer); state.mb.timer = null; await renderMbJornadas_(bosquesFiltrados_(), cuerpo); return; }   // js/53 (SQL 244)
  const S = state.mb, clave = (R => R.desde + '|' + R.hasta)(mbRango_());
  if (!S.datos || S.clave !== clave) {
    if (!cuerpo.querySelector('.mb-barra')) cuerpo.innerHTML = '<div class="tb-vacio">Cargando…</div>';
    await mbCargar_();
    if (state.br.tab !== 'monitores') return;
  }
  mbPintar_(bosquesFiltrados_(), cuerpo);
  if (!S.timer) S.timer = setInterval(async () => {
    const P = document.getElementById('bosques-panel');
    if (state.br.tab !== 'monitores' || state.mb.vista === 'jornadas' || !P || !P.classList.contains('show')) { clearInterval(S.timer); S.timer = null; return; }
    if (document.hidden || document.getElementById('br-modal')) return;   // no interrumpe una ventana abierta
    const antes = S.datos; await mbCargar_(true);
    if (!S.datos && antes) { S.datos = antes; S.clave = clave; return; }   // falla pasajera: se mantiene lo que había
    if (state.br.tab === 'monitores') mbPintar_(bosquesFiltrados_(), document.getElementById('br-cuerpo'));
  }, MB_REFRESCO_MS);
}

function mbPintar_(lista, cuerpo) {
  const S = state.mb, R = mbRango_(), hoy = tbHoyISO_();
  const per = (k, t) => '<button class="br-chip' + (S.per === k && !(k === 'dia' && S.fecha && S.fecha !== hoy) ? ' on' : '') + '" data-mb-per="' + k + '" style="--c:#15803D">' + t + '</button>';   // xss-ok: k y t son textos fijos de este archivo
  const barra = mbjHtmlVistas_() + '<div class="br-chips mb-barra"><span class="tit">Período</span>' + per('dia', 'Hoy') + per('7', '7 días') + per('30', '30 días') + per('temp', 'Temporada') +
    '<input type="date" class="admin-search" id="mb-fecha" title="Ver un día" max="' + hoy + '" value="' + escapeHtml_(S.per === 'dia' ? (S.fecha || hoy) : '') + '">' +   // xss-ok: hoy es la fecha ISO del equipo; el valor va con escapeHtml_
    '<span style="flex:1"></span>' + (S.datos ? '<small class="br-id">Actualizado ' + mbHora_(S.datos.leido) + ' · se actualiza solo</small>' : '') +   // xss-ok: mbHora_ devuelve solo una hora HH:MM
    '<button class="br-mini" data-mb-excel>⬇️ Excel de monitores</button></div>';
  const enlazar = () => {
    mbjEnlazarVistas_(cuerpo);
    cuerpo.querySelectorAll('[data-mb-per]').forEach(b => b.addEventListener('click', () => { S.per = b.dataset.mbPer; S.fecha = ''; renderBosques_(); }));
    const f = cuerpo.querySelector('#mb-fecha');
    if (f) f.addEventListener('change', () => { if (f.value) { S.per = 'dia'; S.fecha = f.value; renderBosques_(); } });
    const x = cuerpo.querySelector('[data-mb-excel]'); if (x) x.addEventListener('click', () => mbExcel_(lista));
  };
  if (!S.datos) { cuerpo.innerHTML = barra + '<div class="tb-vacio">' + escapeHtml_(S.error || 'Sin datos') + '</div>'; enlazar(); return; }   // xss-ok: k y t son textos fijos de este archivo; barra se arma aquí

  const D = mbFiltrar_(lista), B = new Map(lista.map(b => [b.id_br, b])), M = new Map(D.monitores.map(m => [m.id, m]));
  const nomB = id => (B.get(id) || {}).nombre || id, nomM = id => (M.get(id) || {}).nombre || 'Monitor';
  const act = mbActividad_(D, R), conReg = act.filter(a => a.dias.size), faltan = act.filter(a => a.sin.length), sinAtender = D.novedades.filter(n => n.estado === 'abierta'), urg = sinAtender.filter(n => n.urgente).length;
  const gente = D.visitas.filter(v => v.personas > 0);   // personas 0 = «Hoy no llegó nadie»: cuenta como registro, no como grupo
  const total = D.visitas.reduce((s, v) => s + v.personas, 0), ninos = D.visitas.reduce((s, v) => s + (v.ninos || 0), 0), autos = D.visitas.reduce((s, v) => s + (v.vehiculos || 0), 0);
  const activos = D.monitores.filter(m => m.activo), conMon = new Set(activos.flatMap(m => m.bosques || []).filter(id => B.has(id)));
  const llevan = lista.filter(b => b.vigente !== false && b.con_monitor !== false && b.estado !== 'CERRADO'), sinMon = llevan.filter(b => !conMon.has(b.id_br)).length;   // «con monitor» y vigente (SQL 244)
  const kpi = (v, l, c, sub) => '<div class="br-kpi" style="--c:' + c + '"><b>' + escapeHtml_(v) + '</b><span>' + escapeHtml_(l) + '</span><small>' + escapeHtml_(sub) + '</small></div>';   // xss-ok: v, l y sub van con escapeHtml_; c es un color fijo

  // Personas por hora de llegada (Chile)
  const horas = {}; gente.forEach(v => { const h = Number(mbHora_(v.hora).slice(0, 2)); horas[h] = (horas[h] || 0) + v.personas; });
  const hs = Object.keys(horas).map(Number), hIni = Math.min(8, ...hs), hFin = Math.max(20, ...hs), maxH = Math.max(1, ...Object.values(horas));
  const peak = hs.length ? hs.reduce((a, b) => (horas[b] > horas[a] ? b : a)) : null;
  let barras = '';
  for (let h = hIni; h <= hFin; h++) {
    const n = horas[h] || 0;
    barras += '<div class="mb-hora' + (h === peak ? ' peak' : '') + '" title="' + h + ':00 a ' + h + ':59 · ' + brNum_(n) + ' personas"><b>' + (n ? brNum_(n) : '') + '</b><i style="height:' + Math.round(100 * n / maxH) + '%"></i><span>' + h + '</span></div>';   // xss-ok: solo números
  }
  const ranking = [...gente.reduce((m, v) => m.set(v.id_br, (m.get(v.id_br) || 0) + v.personas), new Map())].sort((a, b) => b[1] - a[1]);

  const novs = D.novedades.filter(n => n.estado === 'abierta' || S.verAtendidas).sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'abierta' ? -1 : 1) || (b.urgente - a.urgente) || (a.hora < b.hora ? 1 : -1));
  const nAtend = D.novedades.length - sinAtender.length;
  const htmlNov = novs.map(n => {
    const t = mbTipo_(n.tipo), ab = n.estado === 'abierta', mon = M.get(n.monitor_id) || {};
    return '<div class="mb-nov' + (ab ? (n.urgente ? ' urgente' : '') : ' lista') + '"><div class="e">' + t.e + '</div><div class="c">' +   // xss-ok: t.e es un emoji fijo de MB_TIPOS
      '<div class="t">' + escapeHtml_(t.t) + (n.urgente ? ' <span class="br-badge" style="--c:#DC2626">Urgente</span>' : '') + (ab ? '' : ' <span class="br-badge suave" style="--c:#15803D">✅ Atendido</span>') + '</div>' +
      '<div class="s"><a href="#" data-mb-bosque="' + escapeHtml_(n.id_br) + '"><b>' + escapeHtml_(nomB(n.id_br)) + '</b></a> · ' + escapeHtml_(brFechaTxt_(n.fecha)) + ' ' + mbHora_(n.hora) + ' · ' + escapeHtml_(nomM(n.monitor_id)) +   // xss-ok: mbHora_ devuelve solo una hora HH:MM
        (mon.telefono ? ' · <a href="tel:' + escapeHtml_(String(mon.telefono).replace(/[^\d+]/g, '')) + '">📞 ' + escapeHtml_(mon.telefono) + '</a>' : '') +
        (n.lat != null ? ' · <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=' + Number(n.lat) + ',' + Number(n.lng) + '">📍 Ver lugar</a>' : '') + '</div>' +
      (n.descripcion ? '<div class="d">' + escapeHtml_(n.descripcion) + '</div>' : '') + mbHtmlFotos_(D.fotos.filter(f => f.registro_id === n.id)) +   // xss-ok: mbHtmlFotos_ escapa; el resto va con escapeHtml_
      (ab ? '' : '<div class="r">' + escapeHtml_([n.atendida_nombre, mbDia_(n.atendida_en)].filter(Boolean).join(' · ')) + (n.respuesta ? ': «' + escapeHtml_(n.respuesta) + '»' : '') + '</div>') +
      '</div><div class="a">' + (ab ? '<button class="br-mini br-guardar" data-mb-atender="' + escapeHtml_(n.id) + '">✅ Atender</button>' : '<button class="br-mini" data-mb-reabrir="' + escapeHtml_(n.id) + '">↶ Reabrir</button>') + '</div></div>';
  }).join('');

  const unDia = R.desde === R.hasta, chip = (c, t, suave) => '<span class="br-badge' + (suave ? ' suave' : '') + '" style="--c:' + c + '">' + escapeHtml_(t) + '</span>';   // xss-ok: c es un color fijo
  const filas = act.map(a => {
    const m = a.m, est = a.sin.length ? chip('#DC2626', unDia ? '⚠️ De turno, sin registro' : '⚠️ ' + a.sin.length + (a.sin.length === 1 ? ' día sin registro' : ' días sin registro'))
      : a.dias.size ? chip('#16A34A', '✅ Registra') : !m.recurso_id ? chip('#D97706', 'Falta su recurso', true) : a.turnos.size ? chip('#16A34A', '✅ Al día') : chip('#64748B', unDia ? '🏠 Sin turno' : '🏠 Sin turnos en el período', true);
    return '<tr><td><b>' + escapeHtml_(m.nombre) + '</b>' + (m.codigo ? ' <span class="br-id">' + escapeHtml_(m.codigo) + '</span>' : '') + (m.telefono ? '<br><small><a href="tel:' + escapeHtml_(String(m.telefono).replace(/[^\d+]/g, '')) + '">📞 ' + escapeHtml_(m.telefono) + '</a></small>' : '') + '</td>' +
      '<td>' + escapeHtml_(m.empresa || 'Sin empresa') + '<br><small>' + escapeHtml_(m.sector ? 'Sector ' + m.sector : '') + '</small></td>' +
      '<td>' + ((m.bosques || []).filter(id => B.has(id)).map(id => '<a href="#" data-mb-bosque="' + escapeHtml_(id) + '">' + escapeHtml_(nomB(id)) + '</a>').join('<br>') || '—') + '</td>' +   // xss-ok: cada bosque va con escapeHtml_
      '<td>' + est + (a.sin.length && !unDia ? '<br><small>' + escapeHtml_(a.sin.slice(-4).map(f => f.slice(8) + '-' + f.slice(5, 7)).join(' · ') + (a.sin.length > 4 ? ' y ' + (a.sin.length - 4) + ' más' : '')) + '</small>' : '') + '</td>' +   // xss-ok: est se arma con chip(), que escapa
      '<td style="text-align:center">' + Number(a.turnos.size) + '</td><td style="text-align:center">' + Number(a.dias.size) + '</td>' +
      '<td style="text-align:right"><b>' + (a.personas ? brNum_(a.personas) : '—') + '</b>' + (a.grupos ? '<br><small>' + Number(a.grupos) + ' grupo(s)</small>' : '') + (a.vacios ? '<br><small>🍃 ' + (unDia ? 'No llegó nadie' : Number(a.vacios) + ' día(s) sin gente') + '</small>' : '') + '</td><td style="text-align:center">' + (Number(a.avisos) || '—') + '</td>' +   // xss-ok: solo números
      '<td style="text-align:center">' + (a.revs.length ? '<button class="br-mini" data-mb-rev="' + escapeHtml_(a.revs[0].id) + '" title="Ver la última revisión">🪑 ' + Number(a.revs.length) + '</button>' : '—') + '</td>' +
      '<td>' + (m.ultimo_registro ? escapeHtml_(mbDia_(m.ultimo_registro)) + ' ' + mbHora_(m.ultimo_registro) : '<small>Nunca ha registrado</small>') + '</td></tr>';   // xss-ok: mbHora_ devuelve solo una hora HH:MM
  }).join('');

  // 📷 Fotos de las visitas: una tarjeta por grupo, la más reciente primero
  const fotosDe = new Map(); D.fotos.filter(f => f.tipo === 'visita').forEach(f => fotosDe.set(f.registro_id, (fotosDe.get(f.registro_id) || []).concat(f)));
  const conFoto = D.visitas.filter(v => fotosDe.has(v.id)).sort((a, b) => (a.hora < b.hora ? 1 : -1)), tope = S.nFotos || 24;
  const htmlVis = conFoto.slice(0, tope).map(v => {
    const fs = fotosDe.get(v.id), tomada = fs[0].tomada_en ? ' · tomada el ' + mbDia_(fs[0].tomada_en) + ' ' + mbHora_(fs[0].tomada_en) : '';
    return '<figure><img data-mb-path="' + escapeHtml_(fs[0].path) + '" data-mb-foto="' + escapeHtml_(v.id) + '" alt="Foto de la visita" title="' + escapeHtml_('Ver en grande' + tomada) + '">' +
      (fs.length > 1 ? '<em>+' + Number(fs.length - 1) + '</em>' : '') + '<figcaption><b>' + escapeHtml_(brNum_(v.personas) + (v.personas === 1 ? ' persona' : ' personas') + (v.tipo ? ' · ' + v.tipo : '')) + '</b>' +
      escapeHtml_(nomB(v.id_br)) + '<br>' + escapeHtml_(brFechaTxt_(v.fecha) + ' ' + mbHora_(v.hora)) + '</figcaption></figure>';
  }).join('');

  cuerpo.innerHTML = barra +   // xss-ok: barra armada arriba con escapeHtml_
    '<div class="br-kpis">' +
      kpi(String(conReg.length), conReg.length === 1 ? 'monitor registró' : 'monitores registraron', faltan.length ? '#DC2626' : '#16A34A', faltan.length ? '⚠️ ' + faltan.length + ' de turno sin registro · ' + R.txt : R.txt) +
      kpi(brNum_(total), 'personas · ' + R.txt, '#2563EB', gente.length + ' grupos' + (ninos ? ' · ' + brNum_(ninos) + ' niños' : '') + (autos ? ' · ' + brNum_(autos) + ' vehículos' : '')) +
      kpi(peak == null ? '—' : peak + ':00', 'hora con más llegadas', '#0EA5E9', peak == null ? 'sin visitas en el período' : brNum_(horas[peak]) + ' personas llegaron entre las ' + peak + ' y las ' + (peak + 1)) +
      kpi(String(sinAtender.length), 'avisos sin atender', sinAtender.length ? '#DC2626' : '#15803D', urg ? urg + ' urgente(s)' : nAtend + ' atendido(s) en el período') +
      kpi(String(conMon.size), 'bosques con monitor', sinMon ? '#D97706' : '#15803D', activos.length + ' monitor(es) activo(s) · ' + (sinMon ? sinMon + ' de ' + llevan.length + ' que van con monitor no tienen uno' : 'todos los que van con monitor tienen uno')) +
    '</div>' +
    '<div class="br-card"><div class="br-sec">📣 Avisos de los monitores <small>primero los urgentes; al atender, el monitor ve tu respuesta en su celular</small><span style="flex:1"></span>' +
      (nAtend ? '<button class="br-mini" data-mb-atendidas>' + (S.verAtendidas ? 'Ocultar atendidos' : 'Ver atendidos (' + nAtend + ')') + '</button>' : '') + '</div>' +   // xss-ok: nAtend es un número
      (htmlNov ? '<div class="mb-novs">' + htmlNov + '</div>' : '<div class="tb-vacio">✅ No hay avisos sin atender.</div>') + '</div>' +   // xss-ok: htmlNov armado arriba con escapeHtml_
    '<div class="br-graficos">' +
      '<div class="br-card"><div class="br-sec">🕐 Personas por hora de llegada <small>' + escapeHtml_(R.txt) + '</small></div>' + (total ? '<div class="mb-horas">' + barras + '</div>' : '<div class="tb-vacio">Sin visitas registradas en el período.</div>') + '</div>' +   // xss-ok: barras: solo números
      '<div class="br-card"><div class="br-sec">🌳 Personas por bosque <small>' + escapeHtml_(R.txt) + '</small></div>' + (ranking.length ? '<div class="mb-rank">' + ranking.slice(0, 12).map(([id, n]) =>
        '<div data-mb-bosque="' + escapeHtml_(id) + '" title="Ver la ficha del bosque"><span>' + escapeHtml_(nomB(id)) + '</span><i><u style="width:' + Math.round(100 * n / ranking[0][1]) + '%"></u></i><b>' + brNum_(n) + '</b></div>').join('') + '</div>' : '<div class="tb-vacio">Sin visitas registradas en el período.</div>') + '</div>' +
    '</div>' +
    (conFoto.length ? '<div class="br-card"><div class="br-sec">📷 Fotos de las visitas <small>' + Number(conFoto.length) + ' grupo(s) con foto · ' + escapeHtml_(R.txt) + '</small></div><div class="mb-vis">' + htmlVis + '</div>' +   // xss-ok: htmlVis armado arriba con escapeHtml_
      (conFoto.length > tope ? '<div style="text-align:center;margin-top:10px;"><button class="br-mini" data-mb-masfotos>Ver más fotos (' + Number(conFoto.length - tope) + ')</button></div>' : '') + '</div>' : '') +
    '<div class="br-card"><div class="br-sec">👷 Quién registra y quién no <small>' + escapeHtml_(R.txt) + ' · los días de turno salen del 📅 Calendario de Turnos</small></div>' + (filas ? '<div class="br-tabla-wrap"><table class="admin-table br-tabla"><thead><tr>' +   // xss-ok: filas armado arriba con escapeHtml_
      '<th>Monitor</th><th>Empresa</th><th>Bosques</th><th>Registro</th><th style="text-align:center">Días de turno</th><th style="text-align:center">Días con registro</th><th style="text-align:right">Personas</th><th style="text-align:center">Avisos</th><th style="text-align:center">Revisiones</th><th>Último registro</th></tr></thead><tbody>' + filas + '</tbody></table></div>'
      : '<div class="tb-vacio">Aún no hay monitores en estos bosques: ' + (brEsAdmin_() ? 'créalos en Administración › Usuarios › 🌳 Monitores de bosque.' : 'el Administrador crea sus cuentas.') + '</div>') + '</div>';

  enlazar();
  cuerpo.querySelectorAll('[data-mb-bosque]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); abrirFichaBosque_(a.dataset.mbBosque); }));
  cuerpo.querySelectorAll('[data-mb-atender]').forEach(b => b.addEventListener('click', () => mbModalAtender_(D.novedades.find(n => n.id === b.dataset.mbAtender), nomB)));
  cuerpo.querySelectorAll('[data-mb-reabrir]').forEach(b => b.addEventListener('click', () => { b.disabled = true; mbAtender_(b.dataset.mbReabrir, false, '').catch(e => { b.disabled = false; mostrarToast_('⚠️ ' + (e.message || e)); }); }));
  cuerpo.querySelectorAll('[data-mb-rev]').forEach(b => b.addEventListener('click', () => mbModalRevision_(D.revisiones.find(r => r.id === b.dataset.mbRev), nomB)));
  const va = cuerpo.querySelector('[data-mb-atendidas]'); if (va) va.addEventListener('click', () => { S.verAtendidas = !S.verAtendidas; renderBosques_(); });
  const mf = cuerpo.querySelector('[data-mb-masfotos]'); if (mf) mf.addEventListener('click', () => { S.nFotos = tope + 24; renderBosques_(); });
  mbEnlazarFotos_(cuerpo, D.fotos);
}

/** Por monitor: días de turno (calendario), días con registro y días de turno SIN registro. Primero los que no registran. */
function mbActividad_(D, R) {
  const en = x => x.fecha >= R.desde && x.fecha <= R.hasta;
  return D.monitores.map(m => {
    const de = l => l.filter(x => x.monitor_id === m.id && en(x)), vis = de(D.visitas), nov = de(D.novedades), revs = de(D.revisiones).sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    const dias = new Set(vis.concat(nov, revs).map(x => x.fecha)), turnos = new Set(m.recurso_id ? D.turnos.filter(t => t.recurso_id === m.recurso_id).map(t => t.fecha) : []);
    return { m, dias, turnos, sin: m.activo ? [...turnos].filter(f => !dias.has(f)).sort() : [], personas: vis.reduce((s, v) => s + v.personas, 0), grupos: vis.filter(v => v.personas > 0).length, vacios: new Set(vis.filter(v => !v.personas).map(v => v.fecha)).size, avisos: nov.length, revs };
  }).filter(a => a.m.activo || a.dias.size).sort((a, b) => b.sin.length - a.sin.length || b.dias.size - a.dias.size || a.m.nombre.localeCompare(b.m.nombre, 'es'));
}

/** Datos del período solo de los bosques a la vista (filtros del módulo). */
function mbFiltrar_(lista) {
  const d = state.mb.datos, ids = new Set(lista.map(b => b.id_br)), f = a => a.filter(x => ids.has(x.id_br));
  const novedades = f(d.novedades), visitas = f(d.visitas), revisiones = f(d.revisiones), con = new Set(novedades.concat(visitas, revisiones).map(x => x.monitor_id));
  return { turnos: d.turnos, novedades, visitas, revisiones, fotos: f(d.fotos),
    monitores: d.monitores.filter(m => con.has(m.id) || (m.bosques || []).some(id => ids.has(id))) };
}

function mbEnlazarFotos_(cont, fotos) {
  mbPintarFotos_(cont);
  cont.querySelectorAll('[data-mb-foto]').forEach(i => i.addEventListener('click', () => {
    const grupo = fotos.filter(f => f.registro_id === i.dataset.mbFoto).map(f => f.path);
    mbVisor_(grupo, Math.max(0, grupo.indexOf(i.dataset.mbPath)));
  }));
}
/** Foto en grande, con ‹ › (y flechas del teclado). */
function mbVisor_(paths, i) {
  const o = document.createElement('div'); o.className = 'mb-visor';
  o.innerHTML = '<button data-x title="Cerrar">✕</button><button data-ant title="Anterior">‹</button><img alt="Foto del monitor"><button data-sig title="Siguiente">›</button><span></span>';
  const pintar = () => { const u = state.mb.urls[paths[i]]; if (u) o.querySelector('img').src = u.url; o.querySelector('span').textContent = (i + 1) + ' de ' + paths.length; };
  const mover = n => { i = (i + n + paths.length) % paths.length; pintar(); };
  const cerrar = () => { o.remove(); document.removeEventListener('keydown', tecla, true); };
  const tecla = e => { if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } else if (e.key === 'ArrowLeft') mover(-1); else if (e.key === 'ArrowRight') mover(1); };
  o.classList.toggle('una', paths.length < 2);
  o.addEventListener('click', e => { if (e.target.closest('[data-ant]')) mover(-1); else if (e.target.closest('[data-sig]')) mover(1); else if (e.target === o || e.target.closest('[data-x]')) cerrar(); });
  document.addEventListener('keydown', tecla, true);
  document.body.appendChild(o); pintar();
}

async function mbAtender_(id, atendida, respuesta) {
  const { error } = await supabaseClient.rpc('br_novedad_atender', { p_id: id, p_atendida: atendida, p_respuesta: respuesta || null });
  if (error) throw error;
  mostrarToast_(atendida ? '✅ Aviso atendido' : 'Aviso abierto otra vez');
  await mbCargar_(true); mbAvisoPestana_();
  if (state.br.tab === 'monitores') renderBosques_();
}
function mbModalAtender_(n, nomB) {
  if (!n) return;
  const t = mbTipo_(n.tipo);
  const o = brModal_('<div class="br-ficha-cab" style="--c:#15803D"><div><div class="id">Atender aviso</div><h3>' + t.e + ' ' + escapeHtml_(t.t) + '</h3><div class="sub">' + escapeHtml_(nomB(n.id_br)) + ' · ' + escapeHtml_(brFechaTxt_(n.fecha)) + ' ' + mbHora_(n.hora) + '</div></div><button class="br-x" data-br-cerrar>✕</button></div>' +   // xss-ok: emoji fijo y hora
    '<div style="padding:14px 20px 18px;">' + (n.descripcion ? '<p style="margin:0 0 10px;">' + escapeHtml_(n.descripcion) + '</p>' : '') +
    '<label class="br-campo"><span>¿Qué se hizo? (lo lee el monitor en su celular)</span><textarea id="mb-resp" rows="3" maxlength="500" placeholder="Ejemplo: fue la brigada y apagó el fogón. Gracias por avisar."></textarea></label>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;"><button class="br-mini" data-br-cerrar>Cancelar</button><button class="br-mini br-guardar" id="mb-ok">✅ Marcar como atendido</button></div></div>', 520);
  o.querySelector('#mb-ok').addEventListener('click', async e => {
    e.target.disabled = true;
    try { await mbAtender_(n.id, true, o.querySelector('#mb-resp').value.trim()); cerrarBrModal_(); }
    catch (x) { e.target.disabled = false; mostrarToast_('⚠️ ' + (x.message || x)); }
  });
}
function mbModalRevision_(r, nomB) {
  if (!r) return;
  const fotos = state.mb.datos.fotos.filter(f => f.registro_id === r.id), n = v => (v == null ? '—' : brNum_(v));
  const fila = (t, k, d) => '<tr><td>' + t + '</td><td>' + n(r[k + '_total']) + '</td><td class="br-dan">' + n(r[d]) + '</td><td class="br-nue">' + n(r[k + '_nuevas'] != null ? r[k + '_nuevas'] : r[k + '_nuevos']) + '</td></tr>';   // xss-ok: t fijo y cantidades con brNum_
  const o = brModal_('<div class="br-ficha-cab" style="--c:#2563EB"><div><div class="id">Revisión del bosque</div><h3>🪑 ' + escapeHtml_(nomB(r.id_br)) + '</h3><div class="sub">' + escapeHtml_(brFechaTxt_(r.fecha)) + ' · ' + escapeHtml_(r.autor || '') + '</div></div><button class="br-x" data-br-cerrar>✕</button></div>' +
    '<div style="padding:14px 20px 18px;"><table class="br-impl-mini"><thead><tr><th></th><th>Hay</th><th>Malos</th><th>Faltan</th></tr></thead><tbody>' +
    fila('Mesas', 'mesas', 'mesas_danadas') + fila('Fogones', 'fogones', 'fogones_danados') + fila('Letreros', 'letreros', 'letreros_danados') + '</tbody></table>' +
    (r.observaciones ? '<p>' + escapeHtml_(r.observaciones) + '</p>' : '') + mbHtmlFotos_(fotos) + '</div>', 520);   // xss-ok: mbHtmlFotos_ escapa
  mbEnlazarFotos_(o, fotos);
}

async function mbExcel_(lista) {
  if (!state.mb.datos) { mostrarToast_('Aún no hay datos para descargar.'); return; }
  try {
    const XLSX = await tbCargarSheetJs_(), D = mbFiltrar_(lista), R = mbRango_(), wb = XLSX.utils.book_new();
    const B = new Map(lista.map(b => [b.id_br, b])), M = new Map(D.monitores.map(m => [m.id, m]));
    const base = x => { const b = B.get(x.id_br) || {}, m = M.get(x.monitor_id) || {}; return { 'Fecha': x.fecha, 'Bosque': b.nombre || x.id_br, 'ID': x.id_br, 'Área': aTitulo_(b.area || ''), 'Comuna': b.comuna || '', 'Monitor': m.nombre || '' }; };
    const orden = (a, k) => a.slice().sort((x, y) => (x[k] < y[k] ? -1 : 1));
    const hoja = (n, filas) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.length ? filas : [{ 'Sin registros': '' }]), n);
    const dias = new Map(); D.visitas.forEach(v => { const k = v.fecha + '|' + v.id_br, d = dias.get(k) || { x: v, p: 0, g: 0, n: 0, a: 0 }; d.p += v.personas; d.g += v.personas ? 1 : 0; d.n += v.ninos || 0; d.a += v.vehiculos || 0; dias.set(k, d); });
    hoja('Visitas por día', [...dias.values()].sort((a, b) => (a.x.fecha < b.x.fecha ? -1 : 1)).map(d => { const f = base(d.x); delete f.Monitor; return Object.assign(f, { 'Personas': d.p, 'Grupos': d.g, 'Niños': d.n, 'Vehículos': d.a }); }));
    hoja('Grupos', orden(D.visitas.filter(v => v.personas > 0), 'hora').map(v => Object.assign(base(v), { 'Hora': mbHora_(v.hora), 'Personas': v.personas, 'Niños': v.ninos, 'Vehículos': v.vehiculos, 'Quiénes': v.tipo || '', 'Fotos': D.fotos.filter(f => f.registro_id === v.id).length, 'Observación': v.observacion || '' })));
    const act = mbActividad_(D, R), mon = m => ({ 'ID recurso': m.codigo || '', 'Monitor': m.nombre, 'Teléfono': m.telefono || '', 'Empresa': m.empresa || '', 'Sector': m.sector || '', 'Bosques': (m.bosques || []).map(id => (B.get(id) || {}).nombre || id).join(', ') });
    hoja('Quién registra', act.map(a => Object.assign(mon(a.m), { 'Días de turno': a.turnos.size, 'Días con registro': a.dias.size, 'Días de turno sin registro': a.sin.length, 'Personas': a.personas, 'Grupos': a.grupos, 'Días en que no llegó nadie': a.vacios, 'Avisos': a.avisos, 'Revisiones': a.revs.length,
      'Último registro': a.m.ultimo_registro ? mbDia_(a.m.ultimo_registro) + ' ' + mbHora_(a.m.ultimo_registro) : 'Nunca' })));
    hoja('Días sin registro', act.flatMap(a => a.sin.map(x => Object.assign({ 'Fecha': x }, mon(a.m)))));
    hoja('Avisos', orden(D.novedades, 'hora').map(n => Object.assign(base(n), { 'Hora': mbHora_(n.hora), 'Qué pasó': mbTipo_(n.tipo).t, 'Urgente': n.urgente ? 'Sí' : 'No', 'Descripción': n.descripcion || '', 'Lat': n.lat, 'Lng': n.lng,
      'Fotos': D.fotos.filter(f => f.registro_id === n.id).length, 'Estado': n.estado === 'abierta' ? 'Sin atender' : 'Atendido', 'Respuesta': n.respuesta || '', 'Atendió': n.atendida_nombre || '' })));
    hoja('Revisiones', orden(D.revisiones, 'fecha').map(r => Object.assign(base(r), { 'Mesas': r.mesas_total, 'Mesas malas': r.mesas_danadas, 'Mesas faltan': r.mesas_nuevas, 'Fogones': r.fogones_total, 'Fogones malos': r.fogones_danados, 'Fogones faltan': r.fogones_nuevos,
      'Letreros': r.letreros_total, 'Letreros malos': r.letreros_danados, 'Letreros faltan': r.letreros_nuevos, 'Observaciones': r.observaciones || '' })));
    XLSX.writeFile(wb, 'monitores_bosques_' + R.desde + (R.hasta !== R.desde ? '_al_' + R.hasta : '') + '.xlsx');
    mostrarToast_('✅ Excel descargado.');
  } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
}

/* ==================== Administración › Usuarios › 🌳 Monitores de bosque (solo Administrador) ==================== */
async function mbInvocar_(body) {
  const { data, error } = await supabaseClient.functions.invoke('admin-cuentas-monitores', { body });
  if (error || !data || !data.ok) {
    let msg = await mensajeErrorEdgeFunction_(data, error);
    if (/Failed to send|not found|404|FunctionsFetchError|FunctionsRelayError/i.test(msg)) msg = 'Falta crear la Edge Function «admin-cuentas-monitores» en Supabase (' + msg + ').';
    else if (/Acción no reconocida/i.test(msg)) msg = 'Falta volver a pegar la Edge Function «admin-cuentas-monitores» en Supabase: la publicada es la versión anterior.';
    throw new Error(msg);
  }
  return data;
}
async function adminSeccionUsuariosMonitores_(c) {
  const tit = '🌳 Usuarios · Monitores de bosque';
  c.innerHTML = adminHead_(tit, 'Cargando…');   // xss-ok: tit es un texto fijo
  const [cta, bos, ar, se, so] = await Promise.all([
    supabaseClient.rpc('br_monitores_cuentas'),
    supabaseClient.from('bosques_recreativos').select('id_br, nombre, area, comuna, id_area, id_sector, estado, vigente, con_monitor').order('nombre').limit(1000)   // vigente / con_monitor: SQL 244
      .then(r => (r.error && /vigente|con_monitor/i.test(r.error.message) ? supabaseClient.from('bosques_recreativos').select('id_br, nombre, area, comuna, id_area, id_sector, estado').order('nombre').limit(1000) : r)),
    supabaseClient.from('area_homologacion').select('id_area, nombre, area, vigente').order('nombre'),
    supabaseClient.from('sector_homologacion').select('id_area, id_sector, sector').order('id_sector'),
    supabaseClient.rpc('br_solicitudes_monitores'),
    cargarEmpresasGestion_(),   // js/06: catálogo de empresas y sus áreas (state.gr.empresas)
  ]);
  const error = cta.error || bos.error || ar.error || se.error;
  if (error) {
    c.innerHTML = adminHead_(tit, '') + '<div class="gr-aviso">⚠️ ' + escapeHtml_(/br_monitores_cuentas|schema cache/i.test(error.message) ? 'Falta ejecutar en Supabase el SQL 236.' : error.message) + '</div>';   // xss-ok: tit es un texto fijo
    return;
  }
  state.mbc.filas = cta.data || []; state.mbc.bosques = bos.data || [];
  state.mbc.areas = (ar.data || []).filter(a => a.vigente !== false); state.mbc.sectores = se.data || [];
  state.mbc.sin239 = state.mbc.filas.length > 0 && !('recurso_id' in state.mbc.filas[0]);
  state.mbc.sin244 = state.mbc.bosques.length > 0 && !('vigente' in state.mbc.bosques[0]);
  state.mbc.sin242 = !!so.error; mbcPonerSols_(so.data || []);
  mbcRender_(c);
  clearInterval(state.mbc.timer);   // las solicitudes que van llegando aparecen solas (p. ej. en una capacitación)
  state.mbc.timer = setInterval(async () => {
    if (state.vistaActual !== 'admin' || state.adminSeccion !== 'usuariosMonitores' || !c.querySelector('#mbc-q')) { clearInterval(state.mbc.timer); return; }
    if (document.hidden || state.mbc.sin242) return;
    const antes = mbcClaveSols_(); await mbcAvisoMenu_(true);
    if (antes !== mbcClaveSols_() && !document.querySelector('#ur-overlay.show') && document.activeElement !== c.querySelector('#mbc-q')) mbcRender_(c);
  }, 30000);
}
const mbcClaveSols_ = () => state.mbc.sols.map(s => s.id).join(',');
/** Guarda las solicitudes y pone la cantidad en el botón del menú de Administración. */
function mbcPonerSols_(l) {
  state.mbc.sols = l; state.mbc.solsEn = Date.now();
  const b = document.querySelector('.admin-menu-item[data-seccion="usuariosMonitores"]');
  if (b) b.textContent = '🌳 Monitores de bosque' + (l.length ? ' 🔴 ' + l.length : '');
}
/** Cuántos monitores esperan aprobación. La llama js/03 al moverse por Administración (máx. 1 consulta por minuto). */
async function mbcAvisoMenu_(forzar) {
  if (!forzar && Date.now() - (state.mbc.solsEn || 0) < 60000) return;
  state.mbc.solsEn = Date.now();
  const { data, error } = await supabaseClient.rpc('br_solicitudes_monitores');
  if (!error) mbcPonerSols_(data || []);
}
const mbcNombreSol_ = s => [s.nombres, s.apellido_paterno, s.apellido_materno].filter(Boolean).join(' ');
/** Nombre en tres partes: las guardadas o, en los monitores anteriores al SQL 242, una propuesta que el Administrador revisa al guardar. */
function mbcPartes_(m) {
  if (!m) return ['', '', ''];
  if (m.nombres) return [m.nombres, m.apellido_paterno || '', m.apellido_materno || ''];
  const p = String(m.nombre || '').trim().split(/\s+/), n = p.length;
  return n >= 4 ? [p.slice(0, n - 2).join(' '), p[n - 2], p[n - 1]] : [p[0] || '', p[1] || '', p[2] || ''];
}
/* Tallas de polera del monitor: solo S · M · L · XL · XXL (pedido del usuario 18-12-2026; = TALLAS de app-bosques/app.html). La base (CHECK del SQL 237)
 * acepta también XS / 3XL / 4XL: si un monitor ya tiene una de esas, se sigue mostrando (extras) para no perderla al editar. */
const MB_TALLAS = ['S', 'M', 'L', 'XL', 'XXL'];
const mbcTallas_ = (extras) => MB_TALLAS.concat([...new Set((extras || []).filter(x => x && !MB_TALLAS.includes(x)))]);
/** Guarda datos, talla, bosques y recurso del área (si viene id_area). Devuelve un aviso si a la base le falta algo: SQL 237 (talla) o 239 (recurso). */
async function mbcGuardar_(p) {
  const { data, error } = await supabaseClient.rpc('br_monitor_guardar', { p });
  if (error) throw error;
  if (p.id_area && !(data && data.codigo)) return '⚠️ No quedó en los recursos del área: falta ejecutar en Supabase el SQL 239.';
  if (p.jornadas_asignadas !== undefined && !(data && 'jornadas_asignadas' in data)) return '⚠️ Las jornadas asignadas y su valor no se guardaron: falta ejecutar en Supabase el SQL 244.';
  return !p.talla_polera || (data && data.talla_polera === p.talla_polera) ? '' : '⚠️ La talla de polera no se guardó: falta ejecutar en Supabase el SQL 237.';
}
const mbcBosque_ = id => state.mbc.bosques.find(b => b.id_br === id) || { id_br: id, nombre: id };
/** ¿Se puede asignar a un monitor? Vigente, con monitor y no cerrado (SQL 244; sin el 244 basta con no estar cerrado). */
const mbcElegible_ = b => b.vigente !== false && b.con_monitor !== false && String(b.estado || '').toUpperCase() !== 'CERRADO';
const mbcPorQue_ = b => (b.vigente === false ? 'No vigente' : b.con_monitor === false ? 'Sin monitor' : 'Cerrado');

/** Solicitudes del QR que esperan la decisión del Administrador. */
function mbcHtmlSols_() {
  const S = state.mbc;
  if (S.sin242) return '<div class="gr-aviso">⚠️ Falta ejecutar en Supabase el <b>SQL 242</b>: sin él los monitores no pueden crear su cuenta con el QR.</div>';   // xss-ok: texto fijo
  if (!S.sols.length) return '';
  const filas = S.sols.map(s => '<tr><td><b>' + escapeHtml_(mbcNombreSol_(s)) + '</b><small style="display:block;color:var(--text-tertiary);">' + escapeHtml_([s.rut, s.telefono, s.talla_polera && 'Polera ' + s.talla_polera].filter(Boolean).join(' · ')) + '</small>' +   // xss-ok: los datos van con escapeHtml_
    (s.ya_cuenta ? '<small class="mbc-ojo">⚠️ Este RUT ya tiene cuenta: ' + escapeHtml_(urU_(s.ya_cuenta)) + '</small>' : '') + (s.repetidas ? '<small class="mbc-ojo">⚠️ Hay otra solicitud con este RUT</small>' : '') + '</td>' +
    '<td><code>' + escapeHtml_(urU_(s.usuario)) + '</code></td>' +
    '<td>' + escapeHtml_(s.area) + '<small style="display:block;color:' + (s.sector ? 'var(--text-secondary)' : '#D97706') + ';">' + escapeHtml_(s.sector || 'Falta el sector') + '</small><small style="display:block;color:' + (s.empresa ? 'var(--text-tertiary)' : '#D97706') + ';">' + escapeHtml_(s.empresa || 'Sin empresa') + '</small></td>' +
    '<td>' + (s.bosques || []).map(id => '<span class="br-badge suave" style="--c:#15803D;margin:1px;">🌳 ' + escapeHtml_(mbcBosque_(id).nombre) + '</span>').join(' ') + '</td>' +   // xss-ok: cada bosque va con escapeHtml_
    '<td style="white-space:nowrap;">' + escapeHtml_(urFecha_(s.creado_en)) + '</td>' +
    '<td style="white-space:nowrap;"><button class="popup-btn mbc-si" data-mbc-aprobar="' + escapeHtml_(s.id) + '">✅ Aprobar</button> <button class="popup-btn" data-mbc-revisar="' + escapeHtml_(s.id) + '">✏️ Revisar y modificar</button> <button class="popup-btn" data-mbc-rechazar="' + escapeHtml_(s.id) + '">✖ Rechazar</button></td></tr>').join('');
  return '<section class="mbc-sols"><h3>📝 Solicitudes por aprobar <span>' + Number(S.sols.length) + '</span></h3><p>Crearon su cuenta con el código QR. Al aprobarla, la app del monitor se abre sola con todo habilitado.</p>' +
    '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Monitor</th><th>Usuario</th><th>Área · Sector · Empresa</th><th>Bosques</th><th>Enviada</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div></section>';   // xss-ok: filas ya armadas con escapeHtml_
}

function mbcRender_(c) {
  const S = state.mbc, q = normalizarBusqueda_(S.q);
  const vis = S.filas.filter(m => (!S.estado || (S.estado === 'activa') === m.activo) &&
    (!q || normalizarBusqueda_([m.nombre, m.usuario, m.rut, m.telefono, m.codigo, m.area, m.sector, m.empresa].concat((m.bosques || []).flatMap(id => { const b = mbcBosque_(id); return [b.nombre, b.area, b.comuna]; })).join(' ')).includes(q)));
  const conMon = new Set(S.filas.filter(m => m.activo).flatMap(m => m.bosques || []));
  const act = S.filas.filter(m => m.activo), sinTalla = act.filter(m => !m.talla_polera).length, sinRec = act.filter(m => !m.recurso_id).length, sinEmp = act.filter(m => m.recurso_id && !m.empresa).length;
  const porTalla = mbcTallas_(act.map(m => m.talla_polera)).map(t => [t, act.filter(m => m.talla_polera === t).length]).filter(x => x[1]).map(x => x[0] + ': ' + x[1]).join(' · ');
  const filas = vis.map(m => '<tr><td><b>' + escapeHtml_(m.nombre) + '</b><small style="display:block;color:var(--text-tertiary);">' + escapeHtml_([m.rut, m.telefono].filter(Boolean).join(' · ')) + '</small></td>' +   // xss-ok: los datos del monitor van con escapeHtml_
    '<td style="white-space:nowrap;"><code>' + escapeHtml_(urU_(m.usuario)) + '</code></td>' +
    '<td>' + (m.recurso_id ? '<b>' + escapeHtml_(m.codigo) + '</b><small style="display:block;color:var(--text-secondary);">' + escapeHtml_([m.area, m.sector].filter(Boolean).join(' · ')) + '</small><small style="display:block;color:' + (m.empresa ? 'var(--text-tertiary)' : '#D97706') + ';">' + escapeHtml_(m.empresa || 'Sin empresa') + '</small>' : '<button class="popup-btn" data-mbc-editar="' + escapeHtml_(m.id) + '" title="Agregarlo a los recursos del área">⚠️ Elegir área y sector</button>') + '</td>' +
    '<td style="text-align:center;">' + (m.talla_polera ? '<b>' + escapeHtml_(m.talla_polera) + '</b>' : '<span style="color:#D97706;font-size:12px;">Sin talla</span>') + '</td>' +
    '<td style="white-space:nowrap;">' + (m.jornadas_asignadas != null ? '<b>' + Number(m.jornadas_asignadas) + '</b> asignadas' : '<span style="color:#D97706;font-size:12px;">Sin jornadas</span>') +   // xss-ok: solo números (SQL 244)
      '<small style="display:block;color:var(--text-secondary);">📅 ' + Number(m.turnos || 0) + ' en el calendario' + (m.turnos_futuros ? ' (' + Number(m.turnos_futuros) + ' por venir)' : '') + '</small>' +
      (m.valor_jornada != null ? '<small style="display:block;color:var(--text-tertiary);">' + escapeHtml_(mbjPeso_(m.valor_jornada)) + ' c/u</small>' : '') +
      (m.recurso_id ? '<button class="popup-btn" data-mbc-cal="' + escapeHtml_(m.id) + '" title="Generar o cambiar su calendario de turno">📅 Calendario</button>' : '') + '</td>' +
    '<td>' + ((m.bosques || []).map(id => { const b = mbcBosque_(id); return '<span class="br-badge suave" style="--c:#15803D;margin:1px;" title="' + escapeHtml_([aTitulo_(b.area || ''), b.comuna].filter(Boolean).join(' · ')) + '">🌳 ' + escapeHtml_(b.nombre) + '</span>'; }).join(' ') || '<span style="color:#DC2626;font-size:12px;">Sin bosque: no puede registrar</span>') + ' <button class="popup-btn" data-mbc-bosques="' + escapeHtml_(m.id) + '" title="Elegir los bosques donde trabaja">🌳 Asignar bosque</button></td>' +   // xss-ok: cada bosque va con escapeHtml_
    '<td><span class="br-badge" style="--c:' + (m.activo ? '#16A34A' : '#DC2626') + '">' + (m.activo ? 'Activa' : 'Desactivada') + '</span>' + (m.en_uso ? '<small style="display:block;margin-top:4px;white-space:nowrap;" title="' + escapeHtml_('Teléfono: ' + (m.sesion_agente || '—')) + '">📱 En uso desde ' + escapeHtml_(urFecha_(m.sesion_desde)) + '</small><button class="popup-btn" data-mbc-liberar="' + escapeHtml_(m.id) + '" title="Para que pueda entrar en otro teléfono">🔓 Liberar</button>' : '') + '</td>' +
    '<td>' + (m.ultimo_ingreso ? escapeHtml_(urFecha_(m.ultimo_ingreso)) : '<span style="color:var(--text-tertiary);">Nunca</span>') + '</td>' +
    '<td style="text-align:center;">' + Number(m.registros || 0) + (m.ultimo_registro ? '<small style="display:block;color:var(--text-tertiary);">último ' + escapeHtml_(urFecha_(m.ultimo_registro)) + '</small>' : '') + '</td>' +
    '<td style="white-space:nowrap;"><button class="popup-btn" data-mbc-editar="' + escapeHtml_(m.id) + '" title="Datos y usuario">✏️ Editar</button> <button class="popup-btn" data-mbc-clave="' + escapeHtml_(m.id) + '" title="Asignar una clave nueva">🔑 Clave</button> ' +
      '<button class="popup-btn" data-mbc-estado="' + escapeHtml_(m.id) + '">' + (m.activo ? '⏸️ Desactivar' : '▶️ Activar') + '</button> <button class="popup-btn" data-mbc-borrar="' + escapeHtml_(m.id) + '" title="Eliminar la cuenta">🗑️</button></td></tr>').join('');
  c.innerHTML = adminHead_('🌳 Usuarios · Monitores de bosque',
    'Cuentas con las que los monitores de los bosques recreativos ingresan a la <b>App Monitor de Bosque</b> (' + escapeHtml_(MB_APP_URL.replace('https://', '')) + '). No entran a la web del copamiento. Lo que registran se ve en Prevención › 🌳 Gestión Bosque Recreativo › 👷 Monitores.',
    '<button class="btn-secondary" id="mbc-qr" title="Para que cada monitor cree su cuenta desde su celular">🔳 QR de registro</button> <button class="btn-primary" id="mbc-nuevo">➕ Nuevo monitor</button>') +
    mbcHtmlSols_() +   // xss-ok: escapa por dentro
    (S.sin244 ? '<div class="gr-aviso">⚠️ Falta ejecutar en Supabase el <b>SQL 244</b>: sin él no se guardan las jornadas asignadas, su valor ni el calendario de turno.</div>' : '') +   // xss-ok: texto fijo
    (S.sin239 ? '<div class="gr-aviso">⚠️ Falta ejecutar en Supabase el <b>SQL 239</b>: sin él los monitores no quedan en los recursos del área y la cuenta se puede abrir en más de un teléfono.</div>'
      : sinRec || sinEmp ? '<div class="gr-aviso">' + (sinRec ? '⚠️ <b>' + Number(sinRec) + ' monitor(es) sin área ni sector</b>: aún no están en los recursos del área ni en 📅 Turnos. ' : '') + (sinEmp ? '⚠️ <b>' + Number(sinEmp) + ' sin empresa</b>: su Supervisor no los ve en la App Bitácora. ' : '') + 'Complétalos con ✏️ Editar.</div>' : '') +   // xss-ok: solo números y textos fijos
    '<div class="dash-kpis" style="margin-bottom:14px;">' + kpi_('Monitores activos', S.filas.filter(m => m.activo).length, S.filas.length + ' cuentas') +   // xss-ok: cantidades
      kpi_('Ya ingresaron', S.filas.filter(m => m.ultimo_ingreso).length, 'al menos una vez') + kpi_('Bosques con monitor', conMon.size, 'de ' + S.bosques.filter(mbcElegible_).length + ' que van con monitor') + kpi_('👕 Con talla de polera', act.length - sinTalla, porTalla || 'monitores activos') + '</div>' +   // xss-ok: textos fijos según el estado
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;"><input id="mbc-q" class="admin-search" placeholder="Buscar monitor, usuario, bosque, comuna…" value="' + escapeHtml_(S.q) + '" style="max-width:320px;">' +
      '<select id="mbc-estado" class="admin-search" style="max-width:200px;"><option value="">Todos los estados</option><option value="activa"' + (S.estado === 'activa' ? ' selected' : '') + '>Activa</option><option value="inactiva"' + (S.estado === 'inactiva' ? ' selected' : '') + '>Desactivada</option></select></div>' +
    '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Monitor</th><th>Usuario</th><th>Recurso · Área y sector</th><th>👕 Polera</th><th>📅 Jornadas</th><th>Bosques</th><th>Cuenta</th><th>Último ingreso</th><th>Registros</th><th></th></tr></thead><tbody>' +
      (filas || '<tr><td colspan="10">' + (S.filas.length ? 'Ningún monitor con esos filtros' : 'Aún no hay monitores. Crea el primero con «➕ Nuevo monitor».') + '</td></tr>') + '</tbody></table></div>';

  const de = id => S.filas.find(m => m.id === id), recargar = () => adminSeccionUsuariosMonitores_(c);
  const en = (attr, fn) => c.querySelectorAll('[data-mbc-' + attr + ']').forEach(b => b.addEventListener('click', () => fn(de(b.getAttribute('data-mbc-' + attr)), b)));
  const hacer = async (b, body, msg) => { b.disabled = true; try { await mbInvocar_(body); mostrarToast_(msg); recargar(); } catch (e) { b.disabled = false; mostrarToast_('⚠️ ' + e.message); } };
  c.querySelector('#mbc-nuevo').addEventListener('click', () => mbcModal_(c, null));
  c.querySelector('#mbc-qr').addEventListener('click', mbcQr_);
  const enSol = (attr, fn) => c.querySelectorAll('[data-mbc-' + attr + ']').forEach(b => b.addEventListener('click', () => { const s = S.sols.find(x => x.id === b.getAttribute('data-mbc-' + attr)); if (s) fn(s, b); }));
  enSol('revisar', s => mbcModal_(c, null, false, s));
  enSol('rechazar', s => mbcModalRechazar_(c, s));
  enSol('aprobar', async (s, b) => {
    if (s.id_sector == null) { mostrarToast_('Falta el sector: elígelo y aprueba.'); mbcModal_(c, null, false, s); return; }
    if (!confirm('¿Aprobar la cuenta de ' + mbcNombreSol_(s) + '?\n\nUsuario: ' + urU_(s.usuario) + '\nÁrea: ' + s.area + '\nBosques: ' + (s.bosques || []).map(id => mbcBosque_(id).nombre).join(', ') + (s.ya_cuenta ? '\n\n⚠️ Ese RUT ya tiene la cuenta ' + urU_(s.ya_cuenta) + '.' : ''))) return;
    b.disabled = true; b.textContent = 'Aprobando…';
    try { await mbcAprobar_(c, s, Object.assign({}, s, { nombre: mbcNombreSol_(s) })); }
    catch (e) { b.disabled = false; b.textContent = '✅ Aprobar'; mostrarToast_('⚠️ ' + (e.message || e)); }
  });
  c.querySelector('#mbc-estado').addEventListener('change', e => { S.estado = e.target.value; mbcRender_(c); });
  const iq = c.querySelector('#mbc-q');
  iq.addEventListener('input', () => { clearTimeout(S.tq); S.tq = setTimeout(() => { S.q = iq.value; mbcRender_(c); const n = c.querySelector('#mbc-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); });
  en('editar', m => mbcModal_(c, m));
  en('bosques', m => mbcModal_(c, m, true));
  en('cal', m => mbjCalendario_(m, () => adminSeccionUsuariosMonitores_(c)));   // js/53
  en('clave', m => mbcModalClave_(m));
  en('estado', (m, b) => { if (!m.activo || confirm('¿Desactivar la cuenta de ' + m.nombre + '? No podrá ingresar a la app hasta que la actives.')) hacer(b, { action: 'estado', monitor_id: m.id, activo: !m.activo }, m.activo ? 'Cuenta desactivada' : '✅ Cuenta activada'); });
  en('liberar', async (m, b) => {
    if (!confirm('¿Liberar la cuenta de ' + m.nombre + '? El teléfono que la usa ahora se cerrará y podrá entrar en otro. Lo que tenga sin enviar queda guardado en ese teléfono.')) return;
    b.disabled = true; const { error } = await supabaseClient.rpc('br_monitor_liberar_sesion', { p_monitor: m.id });
    if (error) { b.disabled = false; mostrarToast_('⚠️ ' + error.message); return; }
    mostrarToast_('🔓 Cuenta liberada'); recargar();
  });
  en('borrar', (m, b) => { if (confirm('¿Eliminar la cuenta de ' + m.nombre + '? No se puede deshacer.' + (Number(m.registros) ? '\n\nLo que registró (' + m.registros + ' registros) se conserva y su recurso queda con término hoy. Si solo deja de trabajar por un tiempo, es mejor DESACTIVAR.' : ''))) hacer(b, { action: 'eliminar', monitor_id: m.id }, 'Cuenta eliminada'); });
}

const mbcBotones_ = ok => '<div class="gr-aviso" id="mbc-err" style="display:none;"></div><div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;"><button class="btn-secondary" data-cerrar>Cancelar</button><button class="btn-primary" id="mbc-ok">' + escapeHtml_(ok) + '</button></div>';
function mbcAbrir_(html, ancho) {
  const ov = urOverlay_();
  ov.innerHTML = '<div class="modal-card" style="max-width:' + Number(ancho) + 'px;">' + html + '</div>';   // xss-ok: html armado aquí con escapeHtml_
  ov.classList.add('show');
  ov.querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', () => ov.classList.remove('show')));
  return ov;
}

/** Aprueba una solicitud: crea la cuenta (con la clave que eligió el monitor) y luego guarda talla, área, sector y empresa, igual que al crearla a mano. */
async function mbcAprobar_(c, s, p) {
  const d = await mbInvocar_({ action: 'aprobar', solicitud_id: s.id, nombre: p.nombre, usuario: p.usuario, rut: p.rut, telefono: p.telefono, bosques: p.bosques });
  const aviso = await mbcGuardar_(Object.assign({ id: d.cuenta.id, nombre: p.nombre, nombres: p.nombres, apellido_paterno: p.apellido_paterno, apellido_materno: p.apellido_materno, rut: p.rut, telefono: p.telefono, talla_polera: p.talla_polera || '',
    id_area: p.id_area, id_sector: p.id_sector, empresa: p.empresa || '', fecha_inicio: p.fecha_inicio || tbHoyISO_() }, 'jornadas_asignadas' in p ? { jornadas_asignadas: p.jornadas_asignadas, valor_jornada: p.valor_jornada } : {}))
    .catch(e => '⚠️ La cuenta quedó aprobada, pero no entró en los recursos del área: ' + (e.message || e) + ' Complétalo con ✏️ Editar.');
  const t = '🌳 App Monitor de Bosque\nHola ' + String(p.nombres || p.nombre).split(' ')[0] + ', tu cuenta ya está aprobada.\nAbre la app en tu celular: ' + MB_APP_URL + '\n\nTu usuario: ' + urU_(d.cuenta.usuario) + '\nTu clave es la que escribiste al registrarte.';
  const tel = String(p.telefono || '').replace(/\D/g, '');
  mbcAbrir_('<h3>✅ Cuenta aprobada</h3><p class="coords"><b>' + escapeHtml_(p.nombre) + '</b> entra con el usuario <code>' + escapeHtml_(urU_(d.cuenta.usuario)) + '</code> y la clave que eligió. Si tiene la app abierta, entra sola.</p><p class="coords" style="font-weight:600;">' +
    escapeHtml_(aviso || '✅ Quedó en los recursos del área como Monitor de Bosque Recreativo. Carga sus días en 📅 Turnos.') + '</p><div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">' +
    '<a class="btn-secondary" style="text-decoration:none;" target="_blank" rel="noopener" href="https://wa.me/' + (/^569\d{8}$/.test(tel) ? tel : '') + '?text=' + encodeURIComponent(t) + '">💬 Avisarle por WhatsApp</a><button class="btn-primary" data-cerrar>Listo</button></div>', 460);   // xss-ok: tel: solo dígitos validados
  adminSeccionUsuariosMonitores_(c);
}
function mbcModalRechazar_(c, s) {
  const ov = mbcAbrir_('<h3>✖ Rechazar a ' + escapeHtml_(mbcNombreSol_(s)) + '</h3><div class="form-group"><label>¿Qué debe corregir?</label><textarea id="mbc-mot" rows="3" maxlength="300" placeholder="Ejemplo: elige el bosque donde trabajas, no todos los del área."></textarea>' +
    '<small style="color:var(--text-tertiary);">El monitor lo lee en su celular y puede corregir y enviar otra vez.</small></div>' + mbcBotones_('Rechazar'), 440);   // xss-ok: mbcBotones_ escapa su texto
  const ok = ov.querySelector('#mbc-ok');
  ok.addEventListener('click', async () => {
    const er = ov.querySelector('#mbc-err'), falla = t => { er.textContent = '⚠️ ' + t; er.style.display = ''; }, motivo = ov.querySelector('#mbc-mot').value.trim();
    if (!motivo) return falla('Escribe qué debe corregir.');
    ok.disabled = true;
    const { error } = await supabaseClient.rpc('br_solicitud_rechazar', { p_id: s.id, p_motivo: motivo });
    if (error) { ok.disabled = false; return falla(error.message); }
    ov.classList.remove('show'); mostrarToast_('Solicitud rechazada'); adminSeccionUsuariosMonitores_(c);
  });
}
/** 🔳 Código QR para que el monitor cree su cuenta: mostrar en pantalla, imprimir o enviar el enlace. */
function mbcQr_() {
  const a = APPS_SISTEMA.find(x => x.id === 'bosques'), op = { url: MB_REG_URL, sub: 'Crea tu cuenta', archivo: 'qr_registro_monitores.png' };
  const t = '🌳 *App Monitor de Bosque*\n\nCrea tu cuenta desde tu celular:\n' + MB_REG_URL + '\n\n1. Abre el enlace.\n2. Escribe tus datos y elige tus bosques.\n3. Espera la aprobación: la app se abre sola.';
  const ov = mbcAbrir_('<div class="aps-qr"><h3>🔳 Crea tu cuenta de monitor</h3><p>Apunta la cámara del celular a este código y toca el enlace que aparece.</p><div class="aps-qr-img">' + apsQrSvg_(MB_REG_URL) + '</div><code>' + escapeHtml_(MB_REG_URL.replace('https://', '')) + '</code>' +   // xss-ok: SVG generado con números
    '<p class="coords">El mismo código sirve para todos. Cada cuenta queda en «Solicitudes por aprobar» hasta que la apruebes.</p></div>' +
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:center;margin-top:12px;flex-wrap:wrap;"><button class="btn-secondary" data-cerrar>Cerrar</button><button class="btn-secondary" id="mbc-qc">🔗 Copiar enlace</button>' +
    '<a class="btn-secondary" style="text-decoration:none;" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(t) + '">💬 WhatsApp</a><button class="btn-primary" id="mbc-qp">⬇️ Descargar imagen</button></div>', 500);
  ov.querySelector('#mbc-qc').addEventListener('click', () => apsCopiar_(MB_REG_URL, '🔗 Enlace copiado'));
  ov.querySelector('#mbc-qp').addEventListener('click', () => apsQrPng_(a, op));
}

/** Crear (m = null) o editar un monitor: datos, usuario y bosques. soloBosques: solo la lista de bosques (🌳 Asignar bosque).
 *  sol: solicitud del QR (SQL 242); la misma ventana con sus datos, y el botón la aprueba con lo que quede escrito. */
function mbcModal_(c, m, soloBosques, sol) {
  const S = state.mbc, o = m || sol, sel = new Set((o && o.bosques) || []), antes = new Set((m && m.bosques) || []), partes = mbcPartes_(o);
  const campo = (id, t, v, ph, nota) => '<div class="form-group"><label>' + escapeHtml_(t) + '</label><input id="' + id + '" autocomplete="off" value="' + escapeHtml_(v || '') + '" placeholder="' + escapeHtml_(ph || '') + '">' + (nota ? '<small style="color:var(--text-tertiary);">' + escapeHtml_(nota) + '</small>' : '') + '</div>';
  const ov = mbcAbrir_('<h3>' + (soloBosques ? '🌳 Bosques de ' + escapeHtml_(m.nombre) : m ? '✏️ ' + escapeHtml_(m.nombre) : sol ? '📝 Solicitud de ' + escapeHtml_(mbcNombreSol_(sol)) : '➕ Nuevo monitor de bosque') + '</h3>' +   // xss-ok: los nombres van con escapeHtml_
    (sol && sol.ya_cuenta ? '<div class="gr-aviso">⚠️ Este RUT ya tiene la cuenta <b>' + escapeHtml_(urU_(sol.ya_cuenta)) + '</b>. Si olvidó su clave, rechaza la solicitud y asígnale una con 🔑 Clave.</div>' : '') + '<div' + (soloBosques ? ' hidden' : '') + '>' +
    '<div class="mbc-3col">' + campo('mbc-n', 'Nombre', partes[0], 'Juan') + campo('mbc-ap', 'Apellido paterno', partes[1], 'Pérez') + campo('mbc-am', 'Apellido materno', partes[2], 'Soto') + '</div>' +   // xss-ok: campo() escapa todo
    '<div style="display:grid;grid-template-columns:1fr 1.15fr .9fr;gap:10px;align-items:end;">' + campo('mbc-r', 'RUT', o && o.rut, 'Opcional') + campo('mbc-t', 'Teléfono', o && o.telefono, 'Opcional') +   // xss-ok: campo() escapa todo
      '<div class="form-group"><label>👕 Talla polera</label><select id="mbc-tp"><option value="">— Elegir —</option>' + mbcTallas_([o && o.talla_polera]).map(t => '<option value="' + escapeHtml_(t) + '"' + (o && o.talla_polera === t ? ' selected' : '') + '>' + escapeHtml_(t) + '</option>').join('') + '</select></div></div>' +   // xss-ok: t es una talla de MB_TALLAS o la guardada, con escapeHtml_
    '<div class="' + (o ? '' : 'br-2col') + '">' + campo('mbc-u', 'Usuario', o && urU_(o.usuario), 'JPEREZ', m ? 'Si lo cambias, el monitor debe ingresar con el nuevo. La clave no cambia.' : sol ? 'Puedes cambiarlo: el monitor ve el definitivo en su celular. La clave es la que él eligió.' : 'Se propone con el nombre. Puede escribirlo en mayúsculas o minúsculas.') +   // xss-ok: campo() escapa todo
      (o ? '' : campo('mbc-k', 'Clave', '', 'Vacía = se crea una fácil de dictar', 'Mínimo 6 caracteres si la escribes.')) + '</div>' +
    '</div><div class="form-group"><label>Bosques donde trabaja <span id="mbc-nb" class="br-id"></span></label><input id="mbc-bq" autocomplete="off" placeholder="Buscar bosque, comuna o área…"><div class="mb-lista" id="mbc-lb"></div></div>' +
    '<div' + (soloBosques ? ' hidden' : '') + '><div class="mbc-sec">🚒 Recurso del área <small>queda como «Monitor de Bosque Recreativo» en los recursos del área y en 📅 Turnos</small></div>' +
      '<div class="br-2col"><div class="form-group"><label>Área de Relacionamiento</label><select id="mbc-area"></select></div><div class="form-group"><label>Sector</label><select id="mbc-sector"></select></div>' +
      '<div class="form-group"><label>Empresa</label><select id="mbc-emp"></select><small style="color:var(--text-tertiary);">Su Supervisor lo verá en la App Bitácora.</small></div>' +
      '<div class="form-group"><label>Inicio de operación</label><input type="date" id="mbc-ini" value="' + escapeHtml_(m && m.recurso_id ? m.fecha_inicio || '' : (sol && sol.fecha_inicio) || tbHoyISO_()) + '"></div></div>' +
      '<div class="mbc-sec">📅 Jornadas <small>el calendario de turno se genera con 📅 Calendario en la lista; pago = jornadas validadas × valor</small></div>' +
      '<div class="br-2col"><div class="form-group"><label>Total de jornadas asignadas</label><input type="number" id="mbc-jor" min="0" max="400" step="1" value="' + escapeHtml_(m && m.jornadas_asignadas != null ? m.jornadas_asignadas : '') + '" placeholder="Ej.: 34"></div>' +
      '<div class="form-group"><label>Valor de cada jornada ($)</label><input type="number" id="mbc-val" min="0" max="10000000" step="1" value="' + escapeHtml_(m && m.valor_jornada != null ? m.valor_jornada : '') + '" placeholder="Ej.: 35000"></div></div></div>' + mbcBotones_(m ? 'Guardar' : sol ? '✅ Aprobar cuenta' : 'Crear cuenta'), 600);
  const $ = id => ov.querySelector('#' + id), err = $('mbc-err'), ok = $('mbc-ok');
  const falla = t => { err.textContent = '⚠️ ' + t; err.style.display = ''; };
  const pintarB = () => {
    const q = normalizarBusqueda_($('mbc-bq').value);
    // Solo los bosques vigentes y con monitor (SQL 244); los que ya tenía asignados se muestran aunque ya no lo sean, para poder quitarlos
    const l = S.bosques.filter(b => (mbcElegible_(b) || antes.has(b.id_br)) && (!q || normalizarBusqueda_([b.nombre, b.comuna, b.area, b.id_br].join(' ')).includes(q))).sort((a, b) => sel.has(b.id_br) - sel.has(a.id_br));
    $('mbc-lb').innerHTML = l.map(b => '<label><input type="checkbox" value="' + escapeHtml_(b.id_br) + '"' + (sel.has(b.id_br) ? ' checked' : '') + '> <span><b>' + escapeHtml_(b.nombre) + '</b> <small>' + escapeHtml_([b.comuna, aTitulo_(b.area || '')].filter(Boolean).join(' · ')) + '</small>' +   // xss-ok: cada bosque va con escapeHtml_
      (mbcElegible_(b) ? '' : ' <span class="br-badge suave" style="--c:#6B7280">' + escapeHtml_(mbcPorQue_(b)) + '</span>') + '</span></label>').join('') || '<small>Ningún bosque coincide (solo se ofrecen los vigentes y con monitor; se cambian en 🛠️ Mantenedor).</small>';   // xss-ok: textos fijos; el motivo va con escapeHtml_
    $('mbc-nb').textContent = sel.size ? '· ' + sel.size + ' elegido(s)' : '· elige uno o más';
  };
  // Área, sector y empresa: los del recurso; si aún no tiene, se proponen los del primer bosque elegido
  const R = { area: o && o.id_area ? String(o.id_area) : '', sector: o && o.id_sector != null ? String(o.id_sector) : '', emp: (o && o.empresa) || '', mano: !!(sol || (m && m.recurso_id)) };
  const ops = (l, v, t0) => '<option value="">' + escapeHtml_(t0) + '</option>' + l.map(([k, t]) => '<option value="' + escapeHtml_(k) + '"' + (String(k) === v ? ' selected' : '') + '>' + escapeHtml_(t) + '</option>').join('');   // xss-ok: clave y texto con escapeHtml_
  const pintarR = () => {
    const a = S.areas.find(x => String(x.id_area) === R.area), emps = a ? grEmpresasDeArea_(a.area) || [] : [], todas = (state.gr.empresas || []).filter(e => e.activo);
    const le = (emps.length ? emps : todas).map(e => e.nombre); if (R.emp && !le.includes(R.emp)) le.unshift(R.emp);
    $('mbc-area').innerHTML = ops(S.areas.map(x => [x.id_area, x.nombre || aTitulo_(x.area)]), R.area, '— Elegir —');   // xss-ok: ops() escapa todo
    $('mbc-sector').innerHTML = ops(S.sectores.filter(x => String(x.id_area) === R.area).map(x => [x.id_sector, x.id_sector + ' · ' + x.sector]), R.sector, R.area ? '— Elegir —' : 'Primero elige el área');   // xss-ok: ops() escapa todo
    $('mbc-emp').innerHTML = ops(le.map(n => [n, n]), R.emp, '— Sin empresa —');   // xss-ok: ops() escapa todo
  };
  const proponer = () => {
    if (R.mano) return;
    const b = [...sel].map(mbcBosque_).find(x => x.id_area != null && S.areas.some(a => a.id_area === x.id_area));
    R.area = b ? String(b.id_area) : ''; R.sector = b && S.sectores.some(x => x.id_area === b.id_area && x.id_sector === b.id_sector) ? String(b.id_sector) : ''; pintarR();
  };
  proponer(); pintarR();
  $('mbc-area').addEventListener('change', e => { R.mano = true; R.area = e.target.value; R.sector = ''; R.emp = ''; pintarR(); });
  $('mbc-sector').addEventListener('change', e => { R.mano = true; R.sector = e.target.value; });
  $('mbc-emp').addEventListener('change', e => { R.emp = e.target.value; });
  pintarB();
  $('mbc-bq').addEventListener('input', pintarB);
  $('mbc-lb').addEventListener('change', e => { if (e.target.checked) sel.add(e.target.value); else sel.delete(e.target.value); $('mbc-nb').textContent = '· ' + sel.size + ' elegido(s)'; proponer(); });
  let tocado = !!o;
  $('mbc-u').addEventListener('input', () => { tocado = true; });
  ['mbc-n', 'mbc-ap'].forEach(id => $(id).addEventListener('input', () => { if (!tocado) { const L = t => normalizarBusqueda_(t).replace(/[^a-z]/g, ''), n = L($('mbc-n').value), a = L($('mbc-ap').value); $('mbc-u').value = n && a ? urU_((n[0] + a).slice(0, 40)) : ''; } }));
  ok.addEventListener('click', async () => {
    const L = id => $(id).value.replace(/\s+/g, ' ').trim(), N = { nombres: L('mbc-n'), apellido_paterno: L('mbc-ap'), apellido_materno: L('mbc-am') };
    const nombre = soloBosques ? m.nombre : mbcNombreSol_(N), usuario = $('mbc-u').value.trim().toLowerCase(), rut = grRut_($('mbc-r').value), telefono = $('mbc-t').value.trim(), talla_polera = $('mbc-tp').value, clave = o ? '' : $('mbc-k').value.trim(), bosques = [...sel];
    if (!soloBosques && N.nombres.length < 2) return falla('Escribe el nombre del monitor.');
    if (!soloBosques && N.apellido_paterno.length < 2) return falla('Escribe el apellido paterno.');
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(usuario)) return falla('Usuario no válido: 3 a 40 letras, números, punto o guion.');
    if (!rut.ok) return falla(rut.msg || 'El RUT no es válido.');
    if (clave && !urClaveOk_(clave)) return falla('La clave debe tener al menos ' + UR_CLAVE_MIN + ' caracteres (o déjala vacía).');
    if (!bosques.length) return falla('Elige al menos un bosque.');
    if (!soloBosques && !R.area) return falla('Elige el Área de Relacionamiento.');
    if (!soloBosques && !R.sector) return falla('Elige el sector.');
    const jor = $('mbc-jor').value.trim(), val = $('mbc-val').value.trim();
    if (!soloBosques && jor && !(/^\d+$/.test(jor) && Number(jor) <= 400)) return falla('Las jornadas asignadas van de 0 a 400.');
    if (!soloBosques && val && !(/^\d+$/.test(val) && Number(val) <= 10000000)) return falla('El valor de la jornada debe ser un número entero en pesos.');
    const recurso = soloBosques ? {} : { nombres: N.nombres, apellido_paterno: N.apellido_paterno, apellido_materno: N.apellido_materno, id_area: R.area, id_sector: R.sector, empresa: R.emp, fecha_inicio: $('mbc-ini').value };
    if (!soloBosques && !S.sin244) Object.assign(recurso, { jornadas_asignadas: jor, valor_jornada: val });   // SQL 244
    const txt = ok.textContent; ok.disabled = true; ok.textContent = 'Guardando…';
    try {
      if (sol) { await mbcAprobar_(c, sol, Object.assign({ nombre, usuario, rut: rut.v, telefono, talla_polera, bosques }, recurso)); return; }
      if (m) {
        const aviso = await mbcGuardar_(Object.assign({ id: m.id, nombre, rut: rut.v, telefono, talla_polera, bosques }, recurso));
        if (usuario !== m.usuario) await mbInvocar_({ action: 'usuario', monitor_id: m.id, usuario });
        ov.classList.remove('show'); mostrarToast_(aviso || (soloBosques ? '✅ Bosques asignados: el monitor los ve al tener señal' : '✅ Monitor guardado'));
      } else {
        const d = await mbInvocar_({ action: 'crear', nombre, usuario, clave: clave || undefined, rut: rut.v, telefono, bosques });
        mbcCredencial_(d.cuenta, 'Cuenta creada');
        // La cuenta ya existe y su clave está a la vista: si el recurso falla, solo se avisa (se completa con ✏️ Editar)
        const aviso = await mbcGuardar_(Object.assign({ id: d.cuenta.id, nombre, rut: rut.v, telefono, talla_polera }, recurso)).catch(e => '⚠️ La cuenta se creó, pero no quedó en los recursos del área: ' + (e.message || e) + ' Complétalo con ✏️ Editar.');
        const n = document.getElementById('mbc-nota'); if (n) n.textContent = aviso || '✅ Quedó en los recursos del área como Monitor de Bosque Recreativo. Carga sus días en 📅 Turnos.';
      }
      adminSeccionUsuariosMonitores_(c);
    } catch (e) { ok.disabled = false; ok.textContent = txt; falla(e.message || String(e)); }
  });
}

function mbcModalClave_(m) {
  const ov = mbcAbrir_('<h3>🔑 Clave nueva · ' + escapeHtml_(m.nombre) + '</h3><p class="coords">Usuario <code>' + escapeHtml_(urU_(m.usuario)) + '</code>. La clave anterior deja de servir y el teléfono que la usa tendrá que entrar otra vez.</p>' +
    '<div class="form-group"><label>Clave nueva</label><input id="mbc-k" autocomplete="new-password" placeholder="Vacía = se crea una fácil de dictar"><small style="color:var(--text-tertiary);">Mínimo 6 caracteres si la escribes.</small></div>' + mbcBotones_('Asignar clave'), 420);
  const ok = ov.querySelector('#mbc-ok'), err = ov.querySelector('#mbc-err');
  ok.addEventListener('click', async () => {
    const clave = ov.querySelector('#mbc-k').value.trim(), falla = t => { err.textContent = '⚠️ ' + t; err.style.display = ''; };
    if (clave && !urClaveOk_(clave)) return falla('La clave debe tener al menos ' + UR_CLAVE_MIN + ' caracteres (o déjala vacía).');
    ok.disabled = true;
    try { const d = await mbInvocar_({ action: 'clave', monitor_id: m.id, clave: clave || undefined }); mbcCredencial_(d.cuenta, 'Clave asignada'); }
    catch (e) { ok.disabled = false; falla(e.message); }
  });
}

/** Usuario y clave recién creados: copiar o enviar por WhatsApp (la clave no se vuelve a ver). */
function mbcCredencial_(k, titulo) {
  const t = '🌳 App Monitor de Bosque\nHola ' + String(k.nombre || '').split(' ')[0] + ', entra aquí desde tu celular:\n' + MB_APP_URL + '\n\nUsuario: ' + urU_(k.usuario) + '\nClave: ' + k.clave + '\n\nGuarda este mensaje.';
  const tel = String((state.mbc.filas.find(m => m.usuario === k.usuario) || {}).telefono || '').replace(/\D/g, '');
  const ov = mbcAbrir_('<h3>✅ ' + escapeHtml_(titulo) + '</h3><p class="coords">Envíale al monitor su usuario y clave. <b>La clave no se puede volver a ver</b>; si se pierde, asigna otra con 🔑 Clave. La cuenta se usa en un solo teléfono.</p><p class="coords" id="mbc-nota" style="font-weight:600;"></p>' +
    '<div class="mb-cred"><div><small>Usuario</small><b>' + escapeHtml_(urU_(k.usuario)) + '</b></div><div><small>Clave</small><b>' + escapeHtml_(k.clave) + '</b></div></div>' +
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap;"><button class="btn-secondary" id="mbc-copiar">📋 Copiar mensaje</button>' +
    '<a class="btn-secondary" style="text-decoration:none;" target="_blank" rel="noopener" href="https://wa.me/' + (/^569\d{8}$/.test(tel) ? tel : '') + '?text=' + encodeURIComponent(t) + '">💬 WhatsApp</a><button class="btn-primary" data-cerrar>Listo</button></div>', 460);   // xss-ok: tel: solo dígitos validados
  ov.querySelector('#mbc-copiar').addEventListener('click', async () => { try { await navigator.clipboard.writeText(t); mostrarToast_('📋 Copiado'); } catch (e) { prompt('Copia el mensaje:', t); } });
}
