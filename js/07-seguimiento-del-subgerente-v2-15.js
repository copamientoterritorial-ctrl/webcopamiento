/* ==================== 📈 SEGUIMIENTO DEL SUBGERENTE (v2, 15-10-2026) ====================
 * Solo el perfil Subgerente de Relacionamiento (el Administrador lo prueba con «Ver como… › 📈 Modo
 * Subgerente»). Dos vistas simples, separadas:
 *   🏘️ Comunas y copamiento — por área, TODAS sus comunas con su prioridad (Comunas Prioritarias) y su
 *      AVANCE = nivel de copamiento (promedio de Normal · Amarilla · Roja sobre la zona de incendios del
 *      trienio), estado (⛔ sin iniciar / 🟠 en curso / ✅ 3 escenarios) y los usuarios que trabajaron en ella.
 *   🌲 Inicio de recursos — fechas de inicio de operación por área: gráfico por semana, línea de tiempo y
 *      lista, con filtros rápidos (área, periodo, tipo). */
state.sg = { datos: null, vista: 'comunas', area: '', estado: '', prios: [], q: '', rArea: '', rPeriodo: '', rTipo: '', tPer: 'mes', tArea: '', turnos: {}, listeners: false };
const SG_MAX_LIBRES = 4;   // más de 4 días libres seguidos (operando) = calendario de turnos incompleto
let chartSgInicios = null, chartSgActivacion = null;
/** 16-10-2026: el Administrador también ve el Seguimiento, con ambas subgerencias y un filtro (Ambas / Norte / Sur). */
function sgModoAdmin_() { return !state.subgerencia && !!(state.perfil && state.perfil.perfil === 'Administrador'); }
function puedeSeguimiento_() { return esSubgerente_() || sgModoAdmin_(); }
/** Subgerencia que se está mirando: la propia (Subgerente) o la del filtro del Administrador ('' = ambas). */
function sgSubgActiva_() { return sgModoAdmin_() ? (state.sg.subg || '') : (state.subgerencia || ''); }
function sgTituloSubg_() { const s = sgSubgActiva_(); return s ? 'Subgerencia ' + aTitulo_(s) : 'Ambas subgerencias'; }
/** Filtro de subgerencia del Administrador: guarda lo calculado de la subgerencia actual y carga la nueva. */
function cambiarSubgSeguimiento_(v) {
  const S = state.sg; if ((S.subg || '') === v) return;
  S.cachePor = S.cachePor || {};
  if (S.datos) S.cachePor[S.subg || ''] = { datos: S.datos, turnos: S.turnos, ultimoTurnos: S.ultimoTurnos };
  S.subg = v; S.area = ''; S.rArea = ''; S.tArea = '';
  const c = S.cachePor[v];
  S.datos = c ? c.datos : null; S.turnos = c ? c.turnos : {}; S.ultimoTurnos = c ? c.ultimoTurnos : null;
  abrirSeguimiento_();
}
function renderFiltroSubgSeguimiento_() {
  const cont = document.getElementById('sg-subg'); if (!cont) return;
  if (!sgModoAdmin_()) { cont.style.display = 'none'; return; }
  const lista = state.sg.subgsDisponibles || [];
  cont.style.display = '';
  cont.innerHTML = '<span class="tit">Subgerencia</span>' + [['', 'Ambas']].concat(lista.map(s => [s, aTitulo_(s)])).map(([v, t]) =>
    '<button class="sg-chip' + ((state.sg.subg || '') === v ? ' on' : '') + '" data-sg-subg="' + escapeHtml_(v) + '">' + escapeHtml_(t) + '</button>').join('');
}
const SG_KEY = a => plNorm_(a).replace(/[^A-Z0-9]/g, '');
const SG_DIA = 864e5;
const SG_MIN_HA_CMPC = 100;   // presencia CMPC mínima (ha) = filtro por defecto de Comunas Prioritarias
function sgFecha_(s) { if (!s) return null; const d = new Date(String(s).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? null : d; }
function sgFechaTxt_(d) { return d ? d.toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'; }
function sgColorAv_(p) { return p >= 60 ? '#16A34A' : p >= 30 ? '#D97706' : p > 0 ? '#EA580C' : '#DC2626'; }

/** Nombres de usuarios por id. 19-10-2026 (SQL 124): por RPC, porque la RLS de `perfiles` no deja al Subgerente /
 *  Jefe leer el perfil de otras personas (veía «Usuario (27)»). Sin el SQL 124, lectura directa como antes. */
async function nombresPerfiles_(ids) {
  const out = {};
  if (!ids || !ids.length) return out;
  const { data, error } = await supabaseClient.rpc('nombres_perfiles', { p_ids: ids });
  if (!error) { (data || []).forEach(p => { out[p.id] = p.nombre_completo; }); }
  const faltan = ids.filter(id => !out[id]);
  if (faltan.length) {
    const { data: pf } = await supabaseClient.from('perfiles').select('id, nombre_completo').in('id', faltan);
    (pf || []).forEach(p => { out[p.id] = p.nombre_completo; });
  }
  return out;
}

async function abrirSeguimiento_() {
  if (!state.sg.listeners) {
    state.sg.listeners = true;
    document.getElementById('sg-vistas').addEventListener('click', e => {
      const b = e.target.closest('[data-sg-vista]'); if (!b) return;
      state.sg.vista = b.dataset.sgVista; renderSeguimiento_();
    });
    document.getElementById('sg-recargar').addEventListener('click', () => cargarSeguimiento_(true));
    document.getElementById('sg-excel').addEventListener('click', descargarSeguimiento_);
    const cuerpo = document.getElementById('sg-cuerpo');
    cuerpo.addEventListener('click', e => {
      const vm = e.target.closest('[data-sg-mapa]'); if (vm) { verCopamientoMapaSg_(vm.dataset.sgMapa); return; }
      const pp = e.target.closest('[data-sg-ppa]'); if (pp) { if (!pp.disabled) sgPpaAccion_(pp.dataset.sgPpa); return; }   // 📋 PPA: modales
      // Prioridad: selección múltiple
      const bp = e.target.closest('[data-sg-prio]');
      if (bp) {
        const p = bp.dataset.sgPrio, S = state.sg;
        S.prios = p === '__todas__' ? [] : (S.prios || []).includes(p) ? S.prios.filter(x => x !== p) : (S.prios || []).concat(p);
        renderSeguimiento_(); return;
      }
      const c = e.target.closest('[data-sg-f]'); if (!c) return;
      const [k, v] = c.dataset.sgF.split('|');
      if (k === 'pRecargar') { state.sg.personas = null; renderSeguimiento_(); return; }
      state.sg[k] = state.sg[k] === v && k !== 'area' && k !== 'rArea' && k !== 'tPer' && k !== 'ppaArea' && k !== 'uDias' && k !== 'gMes' ? '' : v;
      renderSeguimiento_();
    });
    cuerpo.addEventListener('input', e => { if (e.target.id === 'sg-q') { clearTimeout(state.sg.tq); state.sg.tq = setTimeout(() => { state.sg.q = e.target.value; renderSeguimiento_(true); }, 200); } });
    cuerpo.addEventListener('change', e => {
      if (e.target.id === 'sg-rtipo') { state.sg.rTipo = e.target.value; renderSeguimiento_(); }
      else if (e.target.id === 'sg-ptipo') { state.sg.pTipo = e.target.value; state.sg.pArea = ''; renderSeguimiento_(); }
    });
  }
  if (!state.sg.listenerSubg) {
    state.sg.listenerSubg = true;
    document.getElementById('sg-subg').addEventListener('click', e => { const b = e.target.closest('[data-sg-subg]'); if (b) cambiarSubgSeguimiento_(b.dataset.sgSubg); });
  }
  document.getElementById('sg-titulo').textContent = '📈 Seguimiento · ' + sgTituloSubg_();
  renderFiltroSubgSeguimiento_();
  if (!state.sg.datos) await cargarSeguimiento_();
  else renderSeguimiento_();
}

async function cargarSeguimiento_(forzar) {
  const est = document.getElementById('sg-estado'), cuerpo = document.getElementById('sg-cuerpo');
  if (state.sg.datos && !forzar) { renderSeguimiento_(); return; }
  state.sg.turnos = {};   // los calendarios se vuelven a leer al abrir la vista Turnos
  state.sg.personas = null;   // y las personas, al abrir la vista Personas
  if (forzar) state.sg.ppaRecargar = true;   // y el PPA, al abrir la vista 📋 PPA
  if (forzar) state.sg.gt = null;   // y los turnos de los gestores, al abrir su vista
  est.textContent = 'Calculando…';
  if (!state.sg.datos) cuerpo.innerHTML = '<div class="tb-vacio">Reuniendo comunas, copamiento y recursos de la subgerencia…</div>';
  try {
    const misAreas = new Set((state.misAreasIds || []).map(SG_KEY));
    // 22-10-2026: lo que NO depende de la subgerencia se lee UNA vez (en paralelo) y se reutiliza al cambiar el filtro
    // Ambas / Norte / Sur; 🔄 Actualizar lo vuelve a leer.
    if (forzar || !state.sg.base) {
      est.textContent = 'Leyendo datos…';
      const leerRecursos = async () => {
        const out = [];
        for (let d = 0; ; d += 1000) {
          const { data, error } = await supabaseClient.from('referencia_recursos')
            .select('id, codigo_ref, alias, area_nombre, subgerencia, tipo_recurso, n_personas, fecha_inicio_operacion, fecha_termino_operacion').range(d, d + 999);
          if (error) throw error;
          out.push(...(data || [])); if (!data || data.length < 1000) break;
        }
        return out;
      };
      const [rec, acR, cpR, ppR, etR, paR, pfR, psR, gtR] = await Promise.all([
        leerRecursos(),
        supabaseClient.from('v_area_comunas_admin').select('area, area_norm, id_comuna'),
        supabaseClient.from('comunas_prioridad').select('*'),
        supabaseClient.from('prioridad_parametros').select('id, parametros'),
        supabaseClient.from('implementacion_etapas').select('id_comuna, etapa, completada, fecha'),
        supabaseClient.from('perfil_areas').select('perfil_id, area'),
        supabaseClient.from('perfiles').select('id, nombre_completo, perfil'),
        supabaseClient.from('perfil_subgerencias').select('perfil_id'),
        supabaseClient.from('perfil_gestor_territorial').select('perfil_id'),   // GRT (SQL 119): no son Jefes de Área
      ]);
      state.sg.base = { recursos: rec, ac: acR.data || [], cp: cpR, pp: ppR, et: etR, pa: paR, pf: pfR, ps: psR, gt: gtR, usuariosPor: {} };
    }
    const B = state.sg.base;
    // Recursos de la subgerencia (con fechas de operación)
    const recursos = B.recursos;
    // Áreas de la subgerencia con el MISMO criterio del filtro Subgerencia de Comunas Prioritarias
    // (cargarAreasPrio_): el área toma la subgerencia de sus recursos. Sin subgerencia: perfil_areas.
    const subgDeArea = {};
    recursos.forEach(r => { const k = SG_KEY(r.area_nombre); if (k && r.subgerencia && !subgDeArea[k]) subgDeArea[k] = r.subgerencia; });
    // Administrador: todas las áreas con subgerencia (Ambas) o las de la subgerencia del filtro
    state.sg.subgsDisponibles = [...new Set(Object.values(subgDeArea).map(s => String(s).toUpperCase()))].sort((a, b) => a.localeCompare(b, 'es'));
    renderFiltroSubgSeguimiento_();
    const miSubg = SG_KEY(sgSubgActiva_());
    const areasSubg = new Set(Object.keys(subgDeArea).filter(k => sgModoAdmin_() && !miSubg ? true : (miSubg && SG_KEY(subgDeArea[k]) === miSubg)));
    const esMia = k => areasSubg.size ? areasSubg.has(k) : misAreas.has(k);
    const areas = {};
    const area = (k, nom) => (areas[k] = areas[k] || { k, nombre: nom || k, comunas: new Set(), rec: [], jefes: [] });
    recursos.forEach(r => { const k = SG_KEY(r.area_nombre); if (k && esMia(k)) area(k, r.area_nombre).rec.push(r); });
    // Comunas de cada área (asignación administrativa, SQL 94)
    const ac = B.ac;
    // Áreas y subgerencias de TODAS las comunas (para mostrar las 103 CMPC con su subgerencia, 18-10-2026)
    const areasPorComuna = {}, subgsPorComuna = {};
    (ac || []).forEach(x => {
      if (x.id_comuna == null) return;
      const id = Number(x.id_comuna), k = SG_KEY(x.area_norm || x.area);
      (areasPorComuna[id] = areasPorComuna[id] || []); if (!areasPorComuna[id].some(a => SG_KEY(a) === k)) areasPorComuna[id].push(x.area);
      const s = subgDeArea[k]; if (s) { (subgsPorComuna[id] = subgsPorComuna[id] || []); if (!subgsPorComuna[id].includes(String(s).toUpperCase())) subgsPorComuna[id].push(String(s).toUpperCase()); }
      if (esMia(k)) area(k, (areas[k] || {}).nombre || x.area).comunas.add(id);
    });
    const idsCom = new Set(); Object.values(areas).forEach(a => a.comunas.forEach(id => idsCom.add(id)));
    // Prioridad (Comunas Prioritarias: misma matriz y parámetros vigentes) — toda la matriz
    const cp = B.cp, pp = B.pp;
    // Comunas = las mismas del mapa de Comunas Prioritarias con el filtro de la subgerencia (aunque la
    // comuna aún no esté habilitada en el sistema: entonces no tiene planes y figura «sin iniciar»).
    const habil = {}; (state.comunas || []).forEach(c => { habil[Number(c.id_comuna)] = c; });
    const comunas = [...idsCom].map(id => {
      const m = (cp.data || []).find(x => Number(x.id_comuna) === id);
      // Solo comunas con presencia CMPC ≥ 100 ha (filtro por defecto del mapa: las ~103 de la matriz)
      return m && Number(m.v1_ha_cmpc) >= SG_MIN_HA_CMPC ? (habil[id] || { id: null, id_comuna: id, comuna: m.comuna }) : null;
    }).filter(Boolean).sort((a, b) => a.comuna.localeCompare(b.comuna, 'es'));
    const idsLista = new Set(comunas.map(c => Number(c.id_comuna)));
    Object.values(areas).forEach(a => { a.comunas = new Set([...a.comunas].filter(id => idsLista.has(id))); });
    // Las ~103 comunas con presencia CMPC: de la subgerencia («mia»), de otra subgerencia («otra») o sin área («sin»)
    const todas = (cp.data || []).filter(m => Number(m.v1_ha_cmpc) >= SG_MIN_HA_CMPC).map(m => {
      const id = Number(m.id_comuna);
      return { c: habil[id] || { id: null, id_comuna: id, comuna: m.comuna }, alcance: idsLista.has(id) ? 'mia' : (areasPorComuna[id] ? 'otra' : 'sin'),
        subgs: subgsPorComuna[id] || [] };
    }).sort((a, b) => a.c.comuna.localeCompare(b.c.comuna, 'es'));
    const vig = (pp.data || []).find(f => f.id === 'vigente');
    const P = paramsCompletosPrio_(vig ? vig.parametros : null);
    const prioPor = {}; (cp.data || []).forEach(c => { prioPor[c.id_comuna] = calcularPrio_(c, P); });
    // Copamiento sobre incendios por escenario (mismo resumen de Comunas Prioritarias)
    // 22-10-2026: resumen compartido (js/02). Si hay uno en memoria o en el navegador se usa AL INSTANTE y, si está viejo,
    // se refresca en segundo plano y se vuelve a dibujar. Solo se espera la consulta si no hay ninguno (primera vez) o con 🔄.
    const disp = resumenCopamientoDisponible_();
    let resumen = (!forzar && disp) ? disp.mapa : null;
    if (!resumen) {
      est.textContent = 'Leyendo copamiento…';
      resumen = await obtenerResumenCopamiento_(!!forzar);
    } else if (Date.now() - disp.en > RESUMEN_COP_TTL) {
      obtenerResumenCopamiento_().then(m => {
        if (state.sg.datos && state.sg.datos.resumen !== m) {
          Object.values(state.sg.cachePor || {}).forEach(c => { if (c && c.datos) c.datos.resumen = m; });
          state.sg.datos.resumen = m;
          if (state.vistaActual === 'seguimiento' || document.getElementById('sg-lista')) renderSeguimiento_();
        }
      }).catch(() => {});
    }
    // Usuarios que trabajaron en cada comuna (quién creó entidades en sus planes)
    // 22-10-2026: se guarda por comuna (B.usuariosPor) y solo se consultan las comunas que faltan, con las tandas en paralelo
    const usuariosPor = B.usuariosPor;
    try {
      const slugs = comunas.map(c => c.id).filter(s => s && !usuariosPor[s]);
      if (slugs.length) {
        est.textContent = 'Leyendo quién trabajó en cada comuna…';
        const { data: planes } = await supabaseClient.from('planes_contingencia').select('id, comuna_id').in('comuna_id', slugs);
        const comunaDePlan = {}; (planes || []).forEach(p => { comunaDePlan[p.id] = p.comuna_id; });
        slugs.forEach(s => { usuariosPor[s] = usuariosPor[s] || {}; });
        const pids = Object.keys(comunaDePlan), ids = new Set(), tandas = [];
        for (let i = 0; i < pids.length; i += 120) tandas.push(supabaseClient.from('planificacion_recursos').select('plan_id, creado_por').in('plan_id', pids.slice(i, i + 120)));
        (await Promise.all(tandas)).forEach(({ data }) => (data || []).forEach(r => {
          if (!r.creado_por) return; const u = usuariosPor[comunaDePlan[r.plan_id]]; u[r.creado_por] = (u[r.creado_por] || 0) + 1; ids.add(r.creado_por);
        }));
        const faltan = [...ids].filter(id => !(state.sg.nombres || {})[id]);
        if (faltan.length) state.sg.nombres = Object.assign(state.sg.nombres || {}, await nombresPerfiles_(faltan));
      }
    } catch (e) { /* sin detalle de usuarios */ }
    // 🪜 Avance de la implementación por comuna (SQL 124; solo las 24 comunas relevantes V6)
    let etapas = null;
    if (B.et && !B.et.error) { etapas = {}; (B.et.data || []).forEach(r => { if (r.completada) (etapas[r.id_comuna] = etapas[r.id_comuna] || {})[r.etapa] = r; }); }
    // Jefes de cada área
    try {
      const pa = B.pa, pf = B.pf, ps = B.ps;
      // 16-11-2026: Jefe de Área = perfil Jefe de Área SIN subgerencia y SIN ser GRT (los GRT y Subgerentes tienen el mismo perfil técnico)
      const subgs = new Set((ps.data || []).map(x => x.perfil_id).concat(((B.gt && B.gt.data) || []).map(x => x.perfil_id)));
      const nom = {}; (pf.data || []).forEach(p => { if (esJefeAreaPerfil_(p.perfil) && !subgs.has(p.id)) nom[p.id] = p.nombre_completo; });
      (pa.data || []).forEach(x => { const a = areas[SG_KEY(x.area)]; if (a && nom[x.perfil_id] && !a.jefes.includes(nom[x.perfil_id])) a.jefes.push(nom[x.perfil_id]); });
    } catch (e) { /* sin nombres */ }
    state.sg.datos = { areas, comunas, todas, areasPorComuna, prioPor, resumen, usuariosPor, listas: P.listas || {}, responsables: P.responsables || {},
      etapas, implIds: new Set(((P.v6 && P.v6.ids) || PRIO_RELEVANTES_DEFECTO).map(Number)) };
    est.textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    est.textContent = 'Error';
    cuerpo.innerHTML = '<div class="tb-vacio">No se pudo calcular el seguimiento: ' + escapeHtml_(e.message || String(e)) + '</div>';
    return;
  }
  renderSeguimiento_();
}

/** 🪜 Torta del avance de la implementación de la comuna (7 etapas) con la lista de etapas al pasar el mouse. */
function sgImplHtml_(c) {
  const D = state.sg.datos;
  if (!D || !D.etapas) return '';   // sin el SQL 124
  const id = Number(c.id_comuna);
  if (!D.implIds.has(id)) return '<div class="sg-impl" title="Esta comuna no está entre las 24 comunas de implementación"><span class="sg-impl-na">—</span><small>Fuera de<br>implementación</small></div>';
  const M = D.etapas[id] || {}, N = IM_ETAPAS.length;
  const h = IM_ETAPAS.filter(([k]) => M[k]).length, p = Math.round(h * 100 / N);
  const fmtF = f => f ? new Date(String(f).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' }) : '';
  return '<div class="sg-impl im-av-torta" tabindex="0">' + imTorta_(p, 64) + '<small><b style="color:var(--text-secondary);">🪜 Implementación</b><br>' + h + ' de ' + N + ' etapas<br><span style="color:var(--cobalt);">ver detalle ›</span></small>' +
    '<div class="im-pop"><b>🪜 ' + escapeHtml_(c.comuna) + ' · ' + p + '%</b>' + IM_ETAPAS.map(([k, ico, nom]) => {
      const r = M[k];
      return '<div class="' + (r ? 'ok' : 'pend') + '">' + (r ? '✅' : '⬜') + ' ' + ico + ' ' + escapeHtml_(nom) + (r && r.fecha ? ' <small>' + fmtF(r.fecha) + '</small>' : '') + '</div>';
    }).join('') + '</div></div>';
}

/** Comuna: avance = nivel de copamiento (promedio N·A·R), estado y usuarios. */
function sgComuna_(c) {
  const D = state.sg.datos, r = D.resumen[c.id_comuna] || {};
  const num = v => (v == null || isNaN(Number(v))) ? 0 : Number(v);
  const pN = num(r.pct_verde), pA = num(r.pct_amarilla), pR = num(r.pct_roja);
  const esc = { n: (r.ent_verde || 0) > 0, a: (r.ent_amarilla || 0) > 0, r: (r.ent_roja || 0) > 0 };
  const nEsc = Object.values(esc).filter(Boolean).length;
  const estado = nEsc === 0 ? 'sin' : nEsc === 3 ? 'ok' : 'curso';
  const falta = [!esc.n && 'Normal', !esc.a && 'Amarilla', !esc.r && 'Roja'].filter(Boolean);
  const pr = D.prioPor[c.id_comuna];
  const u = D.usuariosPor[c.id] || {};
  const usuarios = Object.keys(u).sort((a, b) => u[b] - u[a]).map(id => ({ nombre: (state.sg.nombres || {})[id] || 'Usuario', n: u[id] }));
  let areas = Object.values(D.areas).filter(a => a.comunas.has(Number(c.id_comuna))).map(a => a.nombre);
  if (!areas.length) areas = (D.areasPorComuna || {})[Number(c.id_comuna)] || [];   // comunas de otra subgerencia
  // Responsable de la comuna (Comunas Prioritarias › 👥 Asignar responsables): [Jefe de Área, Responsable]
  const resp = (D.responsables || {})[c.id_comuna] || (D.responsables || {})[String(c.id_comuna)] || ['', ''];
  // 🧭 Jefe = el Jefe REAL del área en el sistema (perfil_areas). La matriz de responsables puede estar desactualizada
  // (ej.: Yumbel figura con Christian S., pero la administra el área Concepción): si no coincide, se avisa.
  const jefesArea = [...new Set(Object.values(D.areas).filter(a => a.comunas.has(Number(c.id_comuna))).flatMap(a => a.jefes))];
  const mismoNombre = (a, b) => { const x = normalizarBusqueda_(a).split(/\s+/), y = normalizarBusqueda_(b).split(/\s+/);
    return x[0] === y[0] && (!x[1] || !y[1] || x[1][0] === y[1][0]); };
  const jefeMatriz = resp[0] || '';
  const jefeDistinto = !!(jefeMatriz && jefesArea.length && !jefesArea.some(j => mismoNombre(j, jefeMatriz)));
  return { c, pN, pA, pR, avance: Math.round((pN + pA + pR) / 3), estado, falta, prio: pr ? pr.prio : 3, nivel: pr ? pr.nivel : null,
    usuarios, grd: r.grd_nombres || '', areas, jefe: jefesArea.length ? jefesArea.join(', ') : jefeMatriz, jefeMatriz, jefeDistinto, responsable: resp[1] || '',
    lista: !!(D.listas[c.id_comuna] || D.listas[String(c.id_comuna)]) };
}

function renderSeguimiento_(soloLista) {
  const D = state.sg.datos; if (!D) return;
  document.querySelectorAll('#sg-vistas [data-sg-vista]').forEach(b => b.classList.toggle('on', b.dataset.sgVista === state.sg.vista));
  if (state.sg.vista !== 'ppa' && state.sg.ppaHost !== 'ppa') sgPpaLimpiar_();   // gráficos y mapa del tablero PPA
  if (state.sg.vista === 'recursos') renderSgRecursos_();
  else if (state.sg.vista === 'turnos') renderSgTurnos_();
  else if (state.sg.vista === 'personas') renderSgPersonas_();
  else if (state.sg.vista === 'ppa') renderSgPpa_();
  else if (state.sg.vista === 'uso') renderSgUso_();
  else if (state.sg.vista === 'gestores') renderSgGestores_();
  else renderSgComunas_(soloLista);
}

/* ── 📅 Vista Turnos: completitud del calendario por área (16-10-2026) ──
 * Un recurso tiene el calendario COMPLETO en el periodo si, en los días que opera (ya inició —o no tiene
 * fecha de inicio, como en el Calendario— y no terminó), no tiene más de SG_MAX_LIBRES días libres seguidos.
 * Un área está completa cuando todos sus recursos que operan lo están. */
function sgPeriodoTurnos_(k) {
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const y = hoy.getFullYear(), m = hoy.getMonth();
  let d0, d1, nombre;
  if (/^m\d{4}-\d{2}$/.test(k)) {   // mes puntual de la temporada (diciembre a marzo)
    const [yy, mm] = k.slice(1).split('-').map(Number);
    d0 = new Date(yy, mm - 1, 1); d1 = new Date(yy, mm, 0); nombre = TURNOS_MESES[mm - 1] + ' ' + yy;
  } else if (k === 'sig') { d0 = new Date(y, m + 1, 1); d1 = new Date(y, m + 2, 0); nombre = TURNOS_MESES[d0.getMonth()] + ' ' + d0.getFullYear(); }
  else if (k === '30') { d0 = new Date(y, m, hoy.getDate()); d1 = new Date(y, m, hoy.getDate() + 29); nombre = 'próximos 30 días'; }
  else { d0 = new Date(y, m, 1); d1 = new Date(y, m + 1, 0); nombre = TURNOS_MESES[m] + ' ' + y; }
  const dias = []; for (let d = new Date(d0); d <= d1; d.setDate(d.getDate() + 1)) dias.push(fechaISO_(d));
  return { k, dias, nombre };
}
/** Diciembre, enero, febrero y marzo de la temporada en curso o la próxima (de abril a diciembre: dic de
 *  este año → mar del siguiente; de enero a marzo: la temporada que empezó el diciembre pasado). */
function sgMesesTemporada_() {
  const hoy = new Date(), y = hoy.getFullYear(), y0 = hoy.getMonth() <= 2 ? y - 1 : y;
  return [[y0, 12], [y0 + 1, 1], [y0 + 1, 2], [y0 + 1, 3]].map(([yy, mm]) =>
    ({ k: 'm' + yy + '-' + String(mm).padStart(2, '0'), txt: TURNOS_MESES[mm - 1] + ' ' + String(yy).slice(2) }));
}
function sgEvaluarTurnos_(r, dias, activos) {
  const fin = r.fecha_termino_operacion ? String(r.fecha_termino_operacion).slice(0, 10) : null;
  let operan = 0, turnos = 0, racha = 0, max = 0, ini = null, maxIni = null, maxFin = null;
  dias.forEach(iso => {
    if (!turnoPermitido_(r, iso) || (fin && iso > fin)) { racha = 0; return; }
    operan++;
    if (activos.has(r.id + '|' + iso)) { turnos++; racha = 0; return; }
    if (!racha) ini = iso;
    racha++;
    if (racha > max) { max = racha; maxIni = ini; maxFin = iso; }
  });
  return { operan, turnos, max, maxIni, maxFin, completo: operan > 0 && max <= SG_MAX_LIBRES };
}
async function cargarSgTurnos_(forzar) {
  const S = state.sg, D = S.datos, P = sgPeriodoTurnos_(S.tPer);
  if (S.turnos[P.k] && !forzar) return S.turnos[P.k];
  const recs = Object.values(D.areas).flatMap(a => a.rec);
  const filas = recs.length ? await turnosDeRecursosRango_(recs.map(r => r.id), P.dias[0], P.dias[P.dias.length - 1]) : [];
  const activos = new Set(filas.filter(t => t.activo).map(t => t.recurso_id + '|' + String(t.fecha).slice(0, 10)));
  return (S.turnos[P.k] = { P, activos });
}
async function renderSgTurnos_() {
  const S = state.sg, D = S.datos, cuerpo = document.getElementById('sg-cuerpo');
  const P = sgPeriodoTurnos_(S.tPer);
  if (!S.turnos[P.k]) {
    cuerpo.innerHTML = '<div class="tb-vacio">Leyendo los calendarios de turnos (' + escapeHtml_(P.nombre) + ')…</div>';
    try { await cargarSgTurnos_(); }
    catch (e) { cuerpo.innerHTML = '<div class="tb-vacio">No se pudieron leer los turnos: ' + escapeHtml_(e.message || String(e)) + '</div>'; return; }
    if (S.vista !== 'turnos') return;
  }
  const { activos } = S.turnos[P.k];
  const fmtD = iso => { const d = parseISOLocal_(iso); return d.getDate() + ' ' + TURNOS_MESES[d.getMonth()].slice(0, 3).toLowerCase(); };
  const areas = Object.values(D.areas).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(a => {
    const ev = a.rec.map(r => Object.assign({ r }, sgEvaluarTurnos_(r, P.dias, activos))).filter(x => x.operan);
    const inc = ev.filter(x => !x.completo).sort((p, q) => q.max - p.max || compararTipoRecurso_(p.r.tipo_recurso, q.r.tipo_recurso));
    return { a, ev, inc, pct: ev.length ? Math.round(100 * (ev.length - inc.length) / ev.length) : null, sinTurnos: ev.filter(x => !x.turnos).length };
  }).sort((p, q) => (p.pct == null ? 101 : p.pct) - (q.pct == null ? 101 : q.pct) || p.a.nombre.localeCompare(q.a.nombre, 'es'));
  const conRec = areas.filter(x => x.ev.length);
  const completas = conRec.filter(x => !x.inc.length).length;
  const nEv = conRec.reduce((s, x) => s + x.ev.length, 0), nInc = conRec.reduce((s, x) => s + x.inc.length, 0);
  const pctTot = nEv ? Math.round(100 * (nEv - nInc) / nEv) : 0;
  const chip = (k, v, txt) => '<button class="sg-chip' + (S[k] === v ? ' on' : '') + '" data-sg-f="' + k + '|' + v + '">' + txt + '</button>';
  const html = areas.map(x => {
    const col = x.pct == null ? '#94A3B8' : x.pct === 100 ? '#16A34A' : x.pct >= 80 ? '#D97706' : '#DC2626';
    const abierta = S.tArea === x.a.k;
    const est = !x.ev.length ? '<span class="sg-estado" style="background:#F1F5F9;color:#475569;">Sin recursos operando</span>'
      : !x.inc.length ? '<span class="sg-estado ok">✅ Calendario completo</span>'
      : '<span class="sg-estado sin">⚠️ Falta completar · ' + x.inc.length + ' recurso(s)</span>';
    const detalle = abierta && x.inc.length ? '<div class="sg-tu-det">' + x.inc.map(i =>
      '<div><b>📻 ' + escapeHtml_(claveIdRecurso_(i.r) || '—') + '</b><span>' + escapeHtml_(aTitulo_(i.r.tipo_recurso || '')) + '</span>' +
      '<em>' + (i.turnos ? i.max + ' días libres seguidos (' + fmtD(i.maxIni) + ' – ' + fmtD(i.maxFin) + ')' : 'Sin ningún turno en el periodo') + '</em>' +
      '<small>' + i.turnos + ' de ' + i.operan + ' días en turno</small></div>').join('') + '</div>' : '';
    return '<div class="sg-tu-area" style="--c:' + col + '">' +
      '<div class="cab" ' + (x.inc.length ? 'data-sg-f="tArea|' + escapeHtml_(x.a.k) + '" title="Ver los recursos que faltan"' : '') + '>' +
        '<div class="nom"><b>' + escapeHtml_(aTitulo_(x.a.nombre)) + '</b><small>' + (x.a.jefes.length ? 'Jefe de Área: ' + escapeHtml_(x.a.jefes.join(', ')) : 'Sin Jefe de Área asignado') + '</small></div>' +
        '<div class="barra"><i><em style="width:' + (x.pct || 0) + '%"></em></i><span>' + (x.ev.length ? (x.ev.length - x.inc.length) + ' de ' + x.ev.length + ' recursos completos' : '—') + '</span></div>' +
        '<div class="pct">' + (x.pct == null ? '—' : x.pct + '%') + '</div>' +
        '<div>' + est + (x.sinTurnos ? '<div class="sg-tu-nota">' + x.sinTurnos + ' sin ningún turno</div>' : '') + '</div>' +
        '<div class="flecha">' + (x.inc.length ? (abierta ? '▲' : '▼') : '') + '</div>' +
      '</div>' + detalle + '</div>';
  }).join('') || '<div class="tb-vacio">La subgerencia no tiene recursos.</div>';
  cuerpo.innerHTML =
    '<div class="sg-chips"><span class="tit">Periodo</span>' + chip('tPer', 'mes', '📅 Este mes') + chip('tPer', 'sig', '➡️ Próximo mes') + chip('tPer', '30', '⏳ Próximos 30 días') +
      '<span class="tit" style="margin-left:10px;">Temporada</span>' + sgMesesTemporada_().map(x => chip('tPer', x.k, x.txt)).join('') +
      '<span style="margin-left:auto;font-size:11.5px;color:var(--text-tertiary);">Regla: un recurso con <b>más de ' + SG_MAX_LIBRES + ' días libres seguidos</b> (en días que opera) tiene el calendario incompleto.</span></div>' +
    '<div class="sg-resumen">' +
      '<div style="--c:' + (completas === conRec.length ? '#16A34A' : '#DC2626') + '"><b>' + completas + ' / ' + conRec.length + '</b><span>áreas con calendario completo · ' + escapeHtml_(P.nombre) + '</span></div>' +
      '<div style="--c:' + (pctTot === 100 ? '#16A34A' : pctTot >= 80 ? '#D97706' : '#DC2626') + '"><b>' + pctTot + '%</b><span>recursos con calendario completo (' + (nEv - nInc) + ' de ' + nEv + ')</span></div>' +
      '<div style="--c:#DC2626"><b>' + nInc + '</b><span>⚠️ recursos por completar</span></div>' +
      '<div style="--c:#B45309"><b>' + conRec.reduce((s, x) => s + x.sinTurnos, 0) + '</b><span>sin ningún turno en el periodo</span></div>' +
    '</div>' +
    '<div class="sg-tu-lista">' + html + '</div>';
  S.ultimoTurnos = { P, areas };
}

/* ── 👥 Vista Personas por Área (04-11-2026, SQL 147–149) ──
 * Avance de la actualización de las personas de cada recurso (Gestión de Recursos › 👥): mismo cálculo del KPI de js/06
 * (avance = Σ mín(registradas, N° personas) / Σ N° personas). Por área: avance, recursos completos (N° personas cubierto + titular),
 * titulares, curso Call Fire, conductores y primera temporada; al abrir un área, los recursos que faltan. */
async function cargarSgPersonas_(forzar) {
  const S = state.sg;
  if (S.personas && !forzar) return S.personas;
  const ids = Object.values(S.datos.areas).flatMap(a => a.rec.map(r => r.id));
  const porRec = {};
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabaseClient.from('recurso_personas').select('recurso_id, cargo, titular, conductor, curso_call_fire, temporada')
      .in('recurso_id', ids.slice(i, i + 150));
    if (error) throw new Error(/recurso_personas|does not exist/i.test(error.message) ? 'Falta el SQL 147 (personas por recurso).' : error.message);
    (data || []).forEach(p => { (porRec[p.recurso_id] = porRec[p.recurso_id] || []).push(p); });
  }
  return (S.personas = porRec);
}
function sgPersonasArea_(a, porRec) {
  const x = { a, recursos: a.rec.length, esperadas: 0, cubiertas: 0, registradas: 0, completos: 0, titulares: 0, callFire: 0, conductores: 0, primera: 0, sinN: 0, faltan: [], cargos: {} };
  a.rec.forEach(r => {
    const ps = porRec[r.id] || [], total = Number(r.n_personas) || 0, tit = ps.some(p => p.titular);
    x.registradas += ps.length; if (tit) x.titulares++;
    ps.forEach(p => { if (p.curso_call_fire) x.callFire++; if (p.conductor) x.conductores++; if (Number(p.temporada) === 1) x.primera++; x.cargos[p.cargo] = (x.cargos[p.cargo] || 0) + 1; });
    const ok = total ? ps.length >= total && tit : ps.length > 0 && tit;
    if (ok) x.completos++; else x.faltan.push({ r, n: ps.length, total, tit });
    if (!total) { x.sinN++; return; }
    x.esperadas += total; x.cubiertas += Math.min(ps.length, total);
  });
  x.pct = x.esperadas ? Math.round(x.cubiertas * 1000 / x.esperadas) / 10 : null;
  x.faltan.sort((p, q) => (p.n / (p.total || 1)) - (q.n / (q.total || 1)) || compararTipoRecurso_(p.r.tipo_recurso, q.r.tipo_recurso));
  return x;
}
async function renderSgPersonas_() {
  const S = state.sg, D = S.datos, cuerpo = document.getElementById('sg-cuerpo');
  if (!S.personas) {
    cuerpo.innerHTML = '<div class="tb-vacio">Leyendo las personas de los recursos…</div>';
    try { await cargarSgPersonas_(); }
    catch (e) { cuerpo.innerHTML = '<div class="tb-vacio">No se pudieron leer las personas: ' + escapeHtml_(e.message || String(e)) + '</div>'; return; }
    if (S.vista !== 'personas') return;
  }
  // 06-11-2026: filtro por Tipo de recurso (Brigada Multipropósito, Disuasiva, Vigía…): las áreas y los KPI se calculan solo con ese tipo
  const tipoKey = t => normalizarBusqueda_(t || '');
  const tiposAll = {};
  Object.values(D.areas).forEach(a => a.rec.forEach(r => { const k = tipoKey(r.tipo_recurso); if (k && !tiposAll[k]) tiposAll[k] = r.tipo_recurso; }));
  if (S.pTipo && !tiposAll[S.pTipo]) S.pTipo = '';
  const conTipo = a => S.pTipo ? Object.assign({}, a, { rec: a.rec.filter(r => tipoKey(r.tipo_recurso) === S.pTipo) }) : a;
  const areas = Object.values(D.areas).map(conTipo).filter(a => a.rec.length).map(a => sgPersonasArea_(a, S.personas))
    .sort((p, q) => (p.pct == null ? 101 : p.pct) - (q.pct == null ? 101 : q.pct) || p.a.nombre.localeCompare(q.a.nombre, 'es'));
  const T = areas.reduce((t, x) => { ['recursos', 'esperadas', 'cubiertas', 'registradas', 'completos', 'titulares', 'callFire', 'conductores', 'primera'].forEach(k => { t[k] += x[k]; }); return t; },
    { recursos: 0, esperadas: 0, cubiertas: 0, registradas: 0, completos: 0, titulares: 0, callFire: 0, conductores: 0, primera: 0 });
  const pctTot = T.esperadas ? Math.round(T.cubiertas * 1000 / T.esperadas) / 10 : 0;
  const colP = p => p == null ? '#94A3B8' : p >= 90 ? '#16A34A' : p >= 50 ? '#D97706' : '#DC2626';
  const pc = (n, d) => d ? Math.round(n * 100 / d) + '%' : '—';
  const html = areas.map(x => {
    const abierta = S.pArea === x.a.k, col = colP(x.pct);
    const est = !x.faltan.length ? '<span class="sg-estado ok">✅ Personas al día</span>' : '<span class="sg-estado sin">⚠️ Faltan ' + x.faltan.length + ' recurso(s)</span>';
    const detalle = abierta && x.faltan.length ? '<div class="sg-tu-det">' + x.faltan.map(f =>
      '<div><b>📻 ' + escapeHtml_(claveIdRecurso_(f.r) || '—') + '</b><span>' + escapeHtml_(aTitulo_(f.r.tipo_recurso || '')) + '</span>' +
      '<em>' + f.n + ' de ' + (f.total || '¿?') + ' persona(s)' + (f.tit ? '' : ' · sin titular') + '</em>' +
      '<small>' + (f.total ? Math.round(Math.min(f.n, f.total) * 100 / f.total) + '% registrado' : 'sin N° de personas') + '</small></div>').join('') + '</div>' : '';
    return '<div class="sg-tu-area" style="--c:' + col + '">' +
      '<div class="cab" ' + (x.faltan.length ? 'data-sg-f="pArea|' + escapeHtml_(x.a.k) + '" title="Ver los recursos que faltan"' : '') + '>' +
        '<div class="nom"><b>' + escapeHtml_(aTitulo_(x.a.nombre)) + '</b><small>' + (x.a.jefes.length ? 'Jefe de Área: ' + escapeHtml_(x.a.jefes.join(', ')) : 'Sin Jefe de Área asignado') + '</small></div>' +
        '<div class="barra"><i><em style="width:' + (x.pct || 0) + '%"></em></i><span>' + x.registradas + ' de ' + x.esperadas + ' personas · ' + x.completos + ' de ' + x.recursos + ' recursos completos</span>' +
          '<span style="display:block;margin-top:2px;font-size:11px;font-weight:500;color:var(--text-tertiary);">👤 Titulares ' + x.titulares + '/' + x.recursos + ' · 🔥 Call Fire ' + pc(x.callFire, x.registradas) + ' · 🚗 Conductores ' + x.conductores + ' · 🆕 1ª temporada ' + x.primera +
            (Object.keys(x.cargos).length ? ' · ' + Object.keys(x.cargos).sort().map(c => escapeHtml_(c) + ' ' + x.cargos[c]).join(' · ') : '') + '</span></div>' +
        '<div class="pct">' + (x.pct == null ? '—' : String(x.pct).replace('.', ',') + '%') + '</div>' +
        '<div>' + est + (x.sinN ? '<div class="sg-tu-nota">' + x.sinN + ' sin N° de personas</div>' : '') + '</div>' +
        '<div class="flecha">' + (x.faltan.length ? (abierta ? '▲' : '▼') : '') + '</div>' +
      '</div>' + detalle + '</div>';
  }).join('') || '<div class="tb-vacio">' + (S.pTipo ? 'No hay recursos de ese tipo en la subgerencia.' : 'La subgerencia no tiene recursos.') + '</div>';
  const alDia = areas.filter(x => !x.faltan.length).length;
  cuerpo.innerHTML =
    '<div class="sg-chips"><span class="tit">Tipo de recurso</span><select id="sg-ptipo" class="admin-search" style="max-width:260px;">' +
      '<option value="">Todos los tipos (' + Object.keys(tiposAll).length + ')</option>' +
      Object.keys(tiposAll).sort((a, b) => compararTipoRecurso_(tiposAll[a], tiposAll[b])).map(k => {
        const n = Object.values(D.areas).reduce((s, a) => s + a.rec.filter(r => tipoKey(r.tipo_recurso) === k).length, 0);
        return '<option value="' + escapeHtml_(k) + '"' + (S.pTipo === k ? ' selected' : '') + '>' + escapeHtml_(aTitulo_(tiposAll[k])) + ' (' + n + ')</option>';
      }).join('') + '</select></div>' +
    '<div class="sg-chips"><span style="font-size:11.5px;color:var(--text-tertiary);">Avance = personas registradas (hasta el N° de personas de cada recurso) / personas esperadas. ' +
      'Un recurso está <b>completo</b> con todas sus personas y su titular. Se cargan en <b>Gestión de Recursos › 👥</b>.</span>' +
      '<button class="sg-chip" data-sg-f="pRecargar|1" style="margin-left:auto;">🔄 Volver a leer</button></div>' +
    '<div class="sg-resumen">' +
      '<div style="--c:' + colP(pctTot) + '"><b>' + String(pctTot).replace('.', ',') + '%</b><span>avance de personas (' + T.cubiertas + ' de ' + T.esperadas + ')</span></div>' +
      '<div style="--c:' + (alDia === areas.length ? '#16A34A' : '#DC2626') + '"><b>' + alDia + ' / ' + areas.length + '</b><span>áreas con las personas al día</span></div>' +
      '<div style="--c:' + colP(T.recursos ? T.completos * 100 / T.recursos : 0) + '"><b>' + T.completos + ' / ' + T.recursos + '</b><span>recursos completos</span></div>' +
      '<div style="--c:#2563EB"><b>' + T.titulares + '</b><span>👤 recursos con titular</span></div>' +
      '<div style="--c:#EA580C"><b>' + pc(T.callFire, T.registradas) + '</b><span>🔥 con curso Call Fire (' + T.callFire + ')</span></div>' +
      '<div style="--c:#7C3AED"><b>' + T.conductores + '</b><span>🚗 conductores · 🆕 ' + T.primera + ' en 1ª temporada</span></div>' +
    '</div>' +
    '<div class="sg-tu-lista">' + html + '</div>';
  S.ultimoPersonas = areas;
}

/* ── 🖥️ Uso del sistema (23-11-2026, SQL 197): actividad de los usuarios por Área de Relacionamiento ──
 * Usuarios que cuentan: Jefes de Área, GRT y GRD activos del área (RPC uso_sistema_usuarios; GRD por sus comunas).
 * % de usabilidad = usuarios que ingresaron en el período ÷ usuarios del área. Semáforo por usuario: 🟢 ingresó en el período ·
 * 🟡 ingresó antes, no en el período · 🔴 nunca ingresó. Período: últimos 7 / 30 días (state.sg.uDias); filtro por rol (state.sg.uRol). */
const SG_USO_ROLES = ['Jefe de Área', 'GRT', 'GRD'];
async function cargarSgUso_(forzar) {
  const S = state.sg, dias = Number(S.uDias) || 7;
  S.uso = S.uso || {};
  if (S.uso[dias] && !forzar) return S.uso[dias];
  const desde = new Date(Date.now() - dias * SG_DIA);
  const { data, error } = await supabaseClient.rpc('uso_sistema_usuarios', { p_desde: desde.toISOString() });
  if (error) throw new Error(/uso_sistema_usuarios|schema cache|does not exist|PGRST202/i.test(error.message) ? 'Falta ejecutar el SQL 197 (uso del sistema por área).' : error.message);
  return (S.uso[dias] = data || []);
}
function sgUsoHace_(ts) {
  if (!ts) return 'nunca';
  const d = Math.floor((Date.now() - new Date(ts).getTime()) / SG_DIA);
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : 'hace ' + d + ' días';
}
function sgUsoEstado_(u) { return u.sesiones > 0 ? 'activo' : u.ultimo_acceso ? 'inactivo' : 'nunca'; }
const SG_USO_EST = { activo: { e: '🟢', t: 'Ingresó en el período', c: '#16A34A' }, inactivo: { e: '🟡', t: 'No ingresó en el período', c: '#D97706' }, nunca: { e: '🔴', t: 'Nunca ingresó', c: '#DC2626' } };
async function renderSgUso_() {
  const S = state.sg, D = S.datos, cuerpo = document.getElementById('sg-cuerpo');
  if (!S.uDias) S.uDias = '7';
  const dias = Number(S.uDias) || 7;
  let lista;
  try {
    if (!(S.uso && S.uso[dias])) cuerpo.innerHTML = '<div class="tb-vacio">Leyendo el uso del sistema…</div>';
    lista = await cargarSgUso_(S.uRecargar); S.uRecargar = false;
  } catch (e) { cuerpo.innerHTML = '<div class="tb-vacio">No se pudo leer el uso del sistema: ' + escapeHtml_(e.message || String(e)) + '</div>'; return; }
  if (S.vista !== 'uso') return;
  const rolOk = u => !S.uRol || u.rol === S.uRol;
  const usuarios = lista.filter(rolOk);
  // Áreas de la subgerencia (las del Seguimiento); cada usuario cuenta en cada una de sus áreas
  const areas = Object.values(D.areas).map(a => {
    const us = usuarios.filter(u => (u.areas || []).some(x => SG_KEY(x) === a.k));
    const act = us.filter(u => u.sesiones > 0);
    return { a, us, act: act.length, pct: us.length ? Math.round(act.length * 100 / us.length) : null,
      min: us.reduce((s, u) => s + Number(u.minutos || 0), 0), cambios: us.reduce((s, u) => s + (u.cambios || 0), 0),
      sesiones: us.reduce((s, u) => s + (u.sesiones || 0), 0) };
  }).sort((p, q) => (p.pct == null ? 101 : p.pct) - (q.pct == null ? 101 : q.pct) || p.a.nombre.localeCompare(q.a.nombre, 'es'));
  // Totales: cada usuario una sola vez (aunque tenga varias áreas)
  const enSubg = usuarios.filter(u => (u.areas || []).some(x => D.areas[SG_KEY(x)]));
  const actT = enSubg.filter(u => u.sesiones > 0).length, nunca = enSubg.filter(u => !u.ultimo_acceso).length;
  const pctT = enSubg.length ? Math.round(actT * 100 / enSubg.length) : 0;
  const horas = m => { m = Math.round(Number(m) || 0); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; };
  const colP = p => p == null ? '#94A3B8' : p >= 70 ? '#16A34A' : p >= 40 ? '#D97706' : '#DC2626';
  const chip = (k, v, t) => '<button class="sg-chip' + (String(S[k] || '') === String(v) ? ' on' : '') + '" data-sg-f="' + k + '|' + escapeHtml_(String(v)) + '">' + escapeHtml_(t) + '</button>';
  const html = areas.map(x => {
    const abierta = S.uArea === x.a.k, col = colP(x.pct);
    const det = abierta ? '<div class="sg-tu-det">' + (x.us.slice().sort((p, q) => (q.sesiones - p.sesiones) || String(p.nombre).localeCompare(q.nombre, 'es')).map(u => {
      const e = SG_USO_EST[sgUsoEstado_(u)];
      return '<div><b>' + e.e + ' ' + escapeHtml_(u.nombre || 'Usuario') + '</b><span>' + escapeHtml_(u.rol) + '</span>' +
        '<em>Último ingreso: ' + escapeHtml_(sgUsoHace_(u.ultimo_acceso)) + '</em>' +
        '<small>' + u.dias_activos + ' día(s) con uso · ' + horas(u.minutos) + ' · ' + (u.cambios || 0) + ' cambio(s) guardado(s)</small></div>';
    }).join('') || '<div><b>Sin usuarios</b></div>') + '</div>' : '';
    return '<div class="sg-tu-area" style="--c:' + col + '">' +
      '<div class="cab" data-sg-f="uArea|' + escapeHtml_(x.a.k) + '" title="Ver los usuarios del área">' +
        '<div class="nom"><b>' + escapeHtml_(aTitulo_(x.a.nombre)) + '</b><small>' + (x.a.jefes.length ? 'Jefe de Área: ' + escapeHtml_(x.a.jefes.join(', ')) : 'Sin Jefe de Área asignado') + '</small></div>' +
        '<div class="barra"><i><em style="width:' + (x.pct || 0) + '%"></em></i><span>' + x.act + ' de ' + x.us.length + ' usuarios ingresaron · ' + x.sesiones + ' sesiones · ' +
          horas(x.min) + ' de uso · ' + x.cambios + ' cambios</span></div>' +
        '<div class="pct">' + (x.pct == null ? '—' : x.pct + '%') + '</div>' +
        '<div>' + (x.pct == null ? '<span class="sg-estado sin">Sin usuarios</span>' : x.pct >= 70 ? '<span class="sg-estado ok">✅ Buen uso</span>' :
          x.pct >= 40 ? '<span class="sg-estado">🟠 Uso medio</span>' : '<span class="sg-estado sin">⚠️ Bajo uso</span>') + '</div>' +
        '<div class="flecha">' + (abierta ? '▲' : '▼') + '</div>' +
      '</div>' + det + '</div>';
  }).join('') || '<div class="tb-vacio">La subgerencia no tiene áreas.</div>';
  cuerpo.innerHTML =
    '<div class="sg-chips"><span class="tit">Período</span>' + chip('uDias', 7, 'Últimos 7 días') + chip('uDias', 30, 'Últimos 30 días') +
      '<span class="tit" style="margin-left:12px;">Usuarios</span>' + chip('uRol', '', 'Todos') + SG_USO_ROLES.map(r => chip('uRol', r, r === 'Jefe de Área' ? 'Jefes de Área' : r)).join('') +
      '<button class="sg-chip" data-sg-f="uRecargar|1" style="margin-left:auto;">🔄 Volver a leer</button></div>' +
    '<div class="sg-chips"><span style="font-size:11.5px;color:var(--text-tertiary);">% de uso = usuarios que ingresaron al sistema en el período ÷ usuarios del área (Jefes de Área, GRT y GRD de sus comunas). ' +
      'Tiempo = uso real (con clics o teclas). Clic en un área para ver a cada usuario: 🟢 ingresó · 🟡 no ingresó en el período · 🔴 nunca ingresó.</span></div>' +
    '<div class="sg-resumen">' +
      '<div style="--c:' + colP(pctT) + '"><b>' + pctT + '%</b><span>de uso del sistema (' + actT + ' de ' + enSubg.length + ' usuarios)</span></div>' +
      '<div style="--c:#16A34A"><b>' + areas.filter(x => x.pct != null && x.pct >= 70).length + ' / ' + areas.length + '</b><span>áreas con buen uso (70 % o más)</span></div>' +
      '<div style="--c:#2563EB"><b>' + enSubg.reduce((s, u) => s + (u.sesiones || 0), 0) + '</b><span>sesiones en el período</span></div>' +
      '<div style="--c:#7C3AED"><b>' + horas(enSubg.reduce((s, u) => s + Number(u.minutos || 0), 0)) + '</b><span>de uso real</span></div>' +
      '<div style="--c:#0F766E"><b>' + enSubg.reduce((s, u) => s + (u.cambios || 0), 0) + '</b><span>cambios guardados</span></div>' +
      '<div style="--c:#DC2626"><b>' + nunca + '</b><span>🔴 usuarios que nunca ingresaron</span></div>' +
    '</div>' +
    '<div class="sg-tu-lista">' + html + '</div>';
  S.ultimoUso = { dias, areas, usuarios: enSubg };
}

/* ── 🧑‍🤝‍🧑 Turnos de gestores (08-12-2026, sin SQL; usa SQL 134 / 157 / 185) ──
 * Resumen del MES de las personas de turno según 👥 Turnos de Gestores (Planificador CMPC ▾, js/12). 08-12-2026 (v2, pedido del usuario:
 * «más simple de leer»): barra superior SOLO con las fechas que se programan —sábados, domingos y feriados (tabla feriados)—, agrupadas
 * por fin de semana / feriado; una fila por ÁREA con el nombre de quien está de turno (estado 'turno' en gestor_turnos; ⭐ = Jefe de Área).
 * Fecha sin nadie de turno = celda ROJA «Sin turno» (el calendario debe estar al día). Sin áreas no vigentes (area_homologacion.vigente =
 * false: Maule Chillán, SQL 179). Mes: state.sg.gMes ('AAAA-MM', ◀ ▶), área: state.sg.gArea; la subgerencia la da el filtro del Seguimiento.
 * Solo lectura: los turnos se programan en 👥 Turnos de Gestores. Caché por mes en state.sg.gt (🔄 Actualizar la vacía). */
function sgGtMesInicial_() {
  const h = new Date(), m = h.getMonth();
  // Fuera de la temporada de turnos (abril → octubre) se parte en noviembre, su primer mes
  return (m >= 3 && m <= 9) ? h.getFullYear() + '-11' : h.getFullYear() + '-' + String(m + 1).padStart(2, '0');
}
function sgGtMover_(mes, d) {
  const [y, m] = mes.split('-').map(Number), x = new Date(y, m - 1 + d, 1);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0');
}
function sgGtMesTxt_(mes) { const [y, m] = mes.split('-').map(Number); return TG_MES_NOMBRE[m - 1] + ' ' + y; }
async function cargarSgGestores_(forzar) {
  const S = state.sg, mes = S.gMes;
  S.gt = S.gt || {};
  if (S.gt[mes] && !forzar) return S.gt[mes];
  const [y, m] = mes.split('-').map(Number), n = new Date(y, m, 0).getDate();
  const ini = mes + '-01', fin = mes + '-' + String(n).padStart(2, '0');
  await cargarGestoresRutas_(!!forzar);   // catálogo de gestores (js/11, SQL 128 / 157)
  if (state.gest.sinSql) throw new Error('Falta ejecutar el SQL 128 (catálogo de gestores).');
  const leerTurnos = async () => {
    const out = [];
    for (let d = 0; ; d += 1000) {
      const { data, error } = await supabaseClient.from('gestor_turnos').select('gestor_id, fecha, estado, horario, observacion')
        .gte('fecha', ini).lte('fecha', fin).order('fecha').range(d, d + 999);
      if (error) throw new Error(/gestor_turnos/.test(error.message) && /does not exist|schema cache|PGRST205/i.test(error.message) ? 'Falta ejecutar el SQL 134 (turnos de gestores).' : error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  };
  const [fe, filas, ah] = await Promise.all([supabaseClient.from('feriados').select('fecha, nombre').gte('fecha', ini).lte('fecha', fin), leerTurnos(),
    supabaseClient.from('area_homologacion').select('area, vigente')]);
  const feriados = {}; if (!fe.error) (fe.data || []).forEach(x => { feriados[String(x.fecha).slice(0, 10)] = x.nombre; });
  // Áreas cerradas (SQL 179: Maule Chillán) no se muestran; se excluye también por nombre por si falta la columna vigente
  const noVigentes = new Set(['MAULECHILLAN']);
  if (!ah.error) (ah.data || []).forEach(x => { if (x.vigente === false || String(x.vigente).toLowerCase() === 'false') noVigentes.add(SG_KEY(x.area)); });
  const turnos = {}; filas.forEach(t => { turnos[t.gestor_id + '|' + String(t.fecha).slice(0, 10)] = t; });
  const dias = [];
  for (let d = 1; d <= n; d++) {
    const f = mes + '-' + String(d).padStart(2, '0'), dow = new Date(y, m - 1, d).getDay();
    dias.push({ f, d, dow, fer: feriados[f] || '', prog: dow === 0 || dow === 6 || !!feriados[f] });
  }
  return (S.gt[mes] = { mes, dias, turnos, noVigentes, sinFeriados: !!fe.error });
}
/** Áreas del Seguimiento con sus gestores y los días de turno de cada uno en el mes G. */
function sgGtAreas_(G) {
  const D = state.sg.datos;
  const gestores = (state.gest.lista || []).filter(g => g.activo !== false);
  const orden = (a, b) => (a.rol === 'Jefe de Área' ? 0 : 1) - (b.rol === 'Jefe de Área' ? 0 : 1) || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
  const prog = G.dias.filter(x => x.prog);
  return Object.values(D.areas).filter(a => !(G.noVigentes && G.noVigentes.has(a.k))).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(a => {
    const gs = gestores.filter(g => tgAreasDe_(g).some(x => SG_KEY(x) === a.k)).sort(orden).map(g => {
      const dt = G.dias.filter(x => { const t = G.turnos[g.id + '|' + x.f]; return t && t.estado === 'turno'; }).map(x => x.f);
      return { g, dt, set: new Set(dt) };
    });
    // Por día: quiénes están de turno en el área (con su turno, para horario / nota)
    const deTurno = {}; G.dias.forEach(x => { deTurno[x.f] = gs.filter(o => o.set.has(x.f)).map(o => ({ g: o.g, t: G.turnos[o.g.id + '|' + x.f] })); });
    const porDia = {}; G.dias.forEach(x => { porDia[x.f] = deTurno[x.f].length; });
    const cub = prog.filter(x => porDia[x.f] > 0).length;
    return { a, gs, deTurno, porDia, prog: prog.length, cub, sinCob: prog.filter(x => !porDia[x.f]).map(x => x.f),
      pct: prog.length ? Math.round(cub * 100 / prog.length) : null, diasTurno: gs.reduce((s, o) => s + o.dt.length, 0) };
  });
}
async function renderSgGestores_() {
  const S = state.sg, cuerpo = document.getElementById('sg-cuerpo');
  if (!S.gMes) S.gMes = sgGtMesInicial_();
  let G;
  try {
    if (!(S.gt && S.gt[S.gMes]) || S.gRecargar) cuerpo.innerHTML = '<div class="tb-vacio">Leyendo los turnos de los gestores (' + escapeHtml_(sgGtMesTxt_(S.gMes)) + ')…</div>';
    G = await cargarSgGestores_(S.gRecargar); S.gRecargar = false;
  } catch (e) { cuerpo.innerHTML = '<div class="tb-vacio">No se pudieron leer los turnos de los gestores: ' + escapeHtml_(e.message || String(e)) + '</div>'; return; }
  if (S.vista !== 'gestores' || G.mes !== S.gMes) return;
  const todas = sgGtAreas_(G);
  if (S.gArea && !todas.some(x => x.a.k === S.gArea)) S.gArea = '';
  const areas = S.gArea ? todas.filter(x => x.a.k === S.gArea) : todas;
  const hoy = tbHoyISO_(), mesHoy = hoy.slice(0, 7);
  const chip = (k, v, t, on) => '<button class="sg-chip' + (on ? ' on' : '') + '" data-sg-f="' + k + '|' + escapeHtml_(String(v)) + '">' + t + '</button>';
  const progT = areas.reduce((s, x) => s + x.prog, 0), cubT = areas.reduce((s, x) => s + x.cub, 0);
  const alDia = areas.filter(x => x.prog && x.cub === x.prog).length;
  const DIA_TXT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const MES_C = TG_MES_NOMBRE[Number(S.gMes.slice(5, 7)) - 1].slice(0, 3).toLowerCase();
  // Barra superior: solo sábados, domingos y feriados, agrupados en bloques de fechas seguidas (fin de semana / feriado)
  const prog = G.dias.filter(x => x.prog), bloques = [];
  prog.forEach(x => { const u = bloques[bloques.length - 1]; if (u && x.d === u.dias[u.dias.length - 1].d + 1) u.dias.push(x); else bloques.push({ dias: [x] }); });
  const nomBloque = b => {
    const fer = b.dias.some(x => x.fer), finde = b.dias.some(x => !x.fer);
    const r = b.dias.length > 1 ? b.dias[0].d + '–' + b.dias[b.dias.length - 1].d : String(b.dias[0].d);
    return (fer && finde ? '🎉 Fin de semana largo ' : fer ? '🎉 Feriado ' : 'Fin de semana ') + r + ' ' + MES_C;
  };
  const cab1 = '<tr><th class="sg-gt-acol" rowspan="2">Área</th>' + bloques.map((b, i) => '<th colspan="' + b.dias.length + '" class="sg-gt-bloque' + (i % 2 ? ' par' : '') +
      (b.dias.some(x => x.fer) ? ' fer' : '') + '">' + escapeHtml_(nomBloque(b)) + '</th>').join('') + '</tr>';
  const cab2 = '<tr>' + bloques.map((b, i) => b.dias.map(x => '<th class="sg-gt-fecha' + (i % 2 ? ' par' : '') + (x.fer ? ' fer' : '') + (x.f === hoy ? ' hoy' : '') + (x.f < hoy ? ' pasado' : '') + '"' +
      (x.fer ? ' title="' + escapeHtml_(x.fer) + '"' : '') + '>' + DIA_TXT[x.dow] + ' ' + x.d + (x.fer ? '<small>' + escapeHtml_(x.fer) + '</small>' : '') + '</th>').join('')).join('') + '</tr>';
  const filas = areas.map(x => {
    const falta = x.prog - x.cub;
    return '<tr><td class="sg-gt-acol' + (falta ? ' mal' : '') + '"><b>' + escapeHtml_(aTitulo_(x.a.nombre)) + '</b><small>' +
        (!x.gs.length ? '⚠️ Sin gestores en el sistema' : falta ? '⚠️ ' + falta + ' de ' + x.prog + ' fecha(s) sin turno' : '✅ Calendario al día') + '</small></td>' +
      bloques.map((b, i) => b.dias.map(d => {
        const lista = x.deTurno[d.f] || [];
        if (!lista.length) return '<td class="sg-gt-sin' + (d.f < hoy ? ' pasado' : '') + '" title="' + escapeHtml_(aTitulo_(x.a.nombre) + ' · ' + DIA_TXT[d.dow] + ' ' + d.d + ': nadie de turno') + '">Sin turno</td>';
        return '<td class="sg-gt-ok' + (i % 2 ? ' par' : '') + (d.f < hoy ? ' pasado' : '') + '">' + lista.map(o =>
          '<div class="sg-gt-per" title="' + escapeHtml_((o.g.nombre || '') + (o.g.rol ? ' · ' + o.g.rol : '') + (o.g.telefono ? ' · ' + o.g.telefono : '') +
            (o.t && o.t.horario ? ' · ' + o.t.horario : '') + (o.t && o.t.observacion ? ' · ' + o.t.observacion : '')) + '">' +
            (o.g.rol === 'Jefe de Área' ? '⭐ ' : '') + escapeHtml_(o.g.nombre || '—') + (o.t && o.t.horario ? '<small>' + escapeHtml_(o.t.horario) + '</small>' : '') + '</div>').join('') + '</td>';
      }).join('')).join('') + '</tr>';
  }).join('');
  cuerpo.innerHTML =
    '<div class="sg-chips"><span class="tit">Mes</span>' + chip('gMes', sgGtMover_(S.gMes, -1), '◀') +
      '<b style="min-width:120px;text-align:center;">' + escapeHtml_(sgGtMesTxt_(S.gMes)) + '</b>' + chip('gMes', sgGtMover_(S.gMes, 1), '▶') +
      (S.gMes !== mesHoy ? chip('gMes', mesHoy, '📅 Este mes') : '') +
      '<button class="sg-chip" data-sg-f="gRecargar|1" style="margin-left:auto;">🔄 Volver a leer</button></div>' +
    '<div class="sg-chips"><span class="tit">Área</span>' + chip('gArea', '', 'Todas (' + todas.length + ')', !S.gArea) +
      todas.map(x => chip('gArea', x.a.k, escapeHtml_(aTitulo_(x.a.nombre)) + ' (' + x.gs.length + ')', S.gArea === x.a.k)).join('') + '</div>' +
    (G.sinFeriados ? '<div class="gr-aviso">⚠️ No se pudieron leer los feriados (SQL 185): solo se muestran los fines de semana.</div>' : '') +
    '<div class="sg-resumen">' +
      '<div style="--c:' + (alDia === areas.length ? '#16A34A' : '#DC2626') + '"><b>' + alDia + ' / ' + areas.length + '</b><span>áreas con el turno de ' + escapeHtml_(sgGtMesTxt_(S.gMes)) + ' al día</span></div>' +
      '<div style="--c:' + (progT - cubT ? '#DC2626' : '#16A34A') + '"><b>' + (progT - cubT) + '</b><span>fechas sin turno (sumando todas las áreas)</span></div>' +
    '</div>' +
    (!areas.length ? '<div class="tb-vacio">La subgerencia no tiene áreas.</div>'
      : !bloques.length ? '<div class="tb-vacio">El mes no tiene fines de semana ni feriados.</div>'
      : '<div class="sg-gt-wrap"><table class="sg-gt-tabla"><thead>' + cab1 + cab2 + '</thead><tbody>' + filas + '</tbody></table></div>') +
    '<div class="tg-ley"><span><i style="background:#DCFCE7;border:1px solid #86EFAC;"></i>Persona de turno (⭐ = Jefe de Área)</span>' +
      '<span><i style="background:#FEE2E2;border:1px solid #FCA5A5;"></i>Sin turno: el área debe actualizar su calendario en 👥 Turnos de Gestores</span>' +
      '<span>🎉 = feriado · pasa el mouse sobre un nombre para ver teléfono y horario</span></div>';
  S.ultimoGestores = { G, areas, bloques };
}

/* ── 📋 Vista PPA (16-11-2026): KPI del Plan de Prevención por Área ──
 * Usa los datos y las reglas del módulo PPA (js/38: cargarPpa_, ppaExigible_, ppaMetaQ_, ppaAvanceTotal_; misma regla de frecuencia).
 *   Total medidas · ⏰ Vencidas = las metas de las quincenas YA TERMINADAS superan el avance cargado ·
 *   ⏳ Por vencer = al día, pero con meta pendiente en lo que queda del mes vigente (vence antes de fin de mes) ·
 *   % de avance a la fecha = acciones que lleva ÷ acciones que debe llevar (ppaALaFecha_ de js/38; desde el 15-12-2026 lo hecho
 *   antes de plazo cuenta como exigido y cumplido, hasta la meta del período; lo adelantado en una no tapa lo atrasado de otra).
 * La subgerencia sale del área de cada medida (area_homologacion); el RLS del PPA ya limita a las áreas del usuario. */
function sgPpaMedida_(a, hoy, mesAct) {
  const id = a.id_ppa, F = ppaALaFecha_(id), exig = F.exig, av = F.av;   // 15-12-2026: debe / lleva incluyen lo hecho antes de plazo
  let pendMes = 0;
  if (mesAct) ['Q1', 'Q2'].forEach(per => {
    const fin = per === 'Q1' ? mesAct.slice(0, 8) + '15' : mesAct.slice(0, 8) + String(ppaUltimoDia_(mesAct)).padStart(2, '0');
    if (fin >= hoy) pendMes += ppaMetaQ_(id, mesAct, per);
  });
  const vencida = exig > 0 && av < exig;
  const porVencer = !vencida && pendMes > 0 && av < exig + pendMes;
  const metaTot = ppaMetaPeriodo_(id);   // 19-11-2026: meta de todo el período (avance general)
  // 30-11-2026: meta de la quincena EN CURSO (aún no exigible; vence al cierre de la quincena de hoy)
  const qAct = ppaQuincenaActual_();
  const metaQAct = qAct ? ppaMetaQ_(id, qAct.mes, qAct.per) : 0;
  return { a, exig, av, debe: F.debe, lleva: F.lleva, adelanto: F.adelanto, metaTot, llevaGen: Math.min(av, metaTot), vencida, porVencer, metaQAct,
    falta: Math.max(0, exig - av), faltaMes: Math.max(0, exig + pendMes - av), vence: sgPpaVence_(a, av, hoy) };
}
/** 29-11-2026 · Vencimiento de la meta pendiente: la PRIMERA quincena (o mes, si la medida es mensual) cuya meta acumulada supera el
 *  avance cargado. Devuelve { fin, txt, pasada } (fin = último día de esa quincena / mes) o null si ya cumplió todo el período. */
function sgPpaVence_(a, av, hoy) {
  const id = a.id_ppa, mensual = a.frecuencia === 'Mensual';
  let acum = 0;
  for (const q of ppaQuincenas_()) {
    const m = ppaMetaQ_(id, q.mes, q.per); if (!m) continue;
    acum += m;
    if (acum > av) {
      const mes = ppaMesTxt_(q.mes).toLowerCase();
      const ini = mensual ? q.mes : q.ini;
      const txt = mensual ? 'mes de ' + mes : (q.per === 'Q1' ? '1ª' : '2ª') + ' quincena de ' + mes;
      return { fin: q.fin, ini, txt, pasada: q.fin < hoy };
    }
  }
  return null;
}
/** Subgerencia del tablero: la del Seguimiento; en el PPA › Tablero de Avance, ninguna (manda el alcance del usuario). */
function sgPpaSubg_() { return state.sg.ppaHost === 'ppa' ? '' : sgSubgActiva_(); }
function sgPpaDatos_() {
  const P = state.ppa, hoy = ppaHoy_(), mesAct = hoy.slice(0, 7) + '-01';
  const enPeriodo = ppaMesesPeriodo_().includes(mesAct) ? mesAct : null;
  const subg = SG_KEY(sgPpaSubg_());
  const porArea = {};
  P.acciones.filter(a => a.activo !== false && (!subg || SG_KEY(a.subgerencia) === subg)).forEach(a => {
    const k = SG_KEY(a.area_nombre || a.area);
    const x = porArea[k] = porArea[k] || { k, idArea: a.id_area, nombre: a.area_nombre || a.area, med: [] };
    x.med.push(sgPpaMedida_(a, hoy, enPeriodo));
  });
  const areas = Object.values(porArea).map(x => Object.assign(x, sgPpaResumir_(x.med)))
    .sort((p, q) => (p.pct == null ? 101 : p.pct) - (q.pct == null ? 101 : q.pct) || p.nombre.localeCompare(q.nombre, 'es'));
  areas.forEach(x => { SG_PPA_GRUPOS[x.k] = x; });
  return { areas, T: sgPpaResumir_(areas.flatMap(x => x.med)), hoy, mesAct: enPeriodo };
}
/** Mes vigente si está dentro del período del PPA (para «por vencer»). */
function sgPpaMesVigente_() { const m = ppaHoy_().slice(0, 7) + '-01'; return ppaMesesPeriodo_().includes(m) ? m : null; }
/** Totales de un grupo de medidas (área o sector): medidas, vencidas, por vencer, al día, debe llevar, lleva y %. */
function sgPpaResumir_(med) {
  const r = { total: med.length, vencidas: 0, porVencer: 0, alDia: 0, sinExig: 0, debe: 0, lleva: 0, falta: 0, adelanto: 0, metaTot: 0, llevaGen: 0, metaQAct: 0 };
  med.forEach(m => { r.debe += m.debe; r.adelanto += m.adelanto; r.lleva += m.lleva; r.falta += m.falta; r.metaTot += m.metaTot || 0; r.llevaGen += m.llevaGen || 0; r.metaQAct += m.metaQAct || 0;
    if (m.vencida) r.vencidas++; else if (m.porVencer) r.porVencer++; else if (m.debe > 0) r.alDia++; else r.sinExig++; });
  r.pct = r.debe > 0 ? Math.round(r.lleva * 1000 / r.debe) / 10 : null;
  r.pctGen = r.metaTot > 0 ? Math.round(r.llevaGen * 1000 / r.metaTot) / 10 : null;   // avance general (todo el período)
  return r;
}
/** Grupos (área del Seguimiento o sector del PPA › 🧩 Avance por sector) que abren los modales, por clave (sin «|»). */
const SG_PPA_GRUPOS = {};
/* 26-11-2026: PALETA SOBRIA del tablero PPA (pedido del usuario: sin naranjos fuertes). Semáforo apagado + series + categóricos. */
const SG_PPA_PAL = { verde: '#10B981', ambar: '#F59E0B', rojo: '#EF4444', gris: '#CBD5E1', general: '#60A5FA', fecha: '#10B981', generalT: '#DBEAFE', fechaT: '#D1FAE5', titulo: '#0F766E' };   // 26-11-2026 v2: tonos limpios y vivos (referencia del usuario)
const SG_PPA_COL = p => p == null ? '#94A3B8' : p >= 100 ? SG_PPA_PAL.verde : p >= 50 ? SG_PPA_PAL.ambar : SG_PPA_PAL.rojo;
const SG_PPA_NUM = v => ppaNum_(v).toLocaleString('es-CL');
const SG_PPA_PCT = p => p == null ? '—' : String(p).replace('.', ',') + '%';
/** 19-11-2026: los dos avances de un grupo (área o sector): general (todo el período) y a la fecha (lo exigible), con barra cada uno. */
function sgPpaDosAvances_(x) {
  const n = SG_PPA_NUM, fila = (ico, t, p, a, b, s) => '<div class="sg-ppa-av2" style="--c:' + SG_PPA_COL(p) + '">' +
    '<div class="sg-ppa-av2-top"><span>' + ico + ' ' + t + '</span><b>' + SG_PPA_PCT(p) + '</b></div>' +
    '<div class="sg-ppa-bar"><em style="width:' + Math.min(100, p || 0) + '%"></em></div>' +
    '<small>' + n(a) + ' de ' + n(b) + ' ' + s + '</small></div>';
  return '<div class="sg-ppa-av2s">' +
    fila('📊', 'Avance general', x.pctGen, x.llevaGen, x.metaTot, 'acciones del período') +
    fila('📅', 'Avance a la fecha', x.pct, x.lleva, x.debe, 'exigibles hoy') + '</div>';
}
/* 26-11-2026: el MISMO tablero se pinta en 📈 Seguimiento › 📋 PPA (host 'sg', #sg-cuerpo) y en 📋 PPA › 📊 Tablero de Avance (host 'ppa',
 * #sg-ppa-host dentro de #ppa-cuerpo; Admin y Jefe / GRT / Subgerente con SUS áreas: cargarPpa_ ya las filtra). Los ids internos (canvas, mapa)
 * son únicos: al pintar en un host se vacía el otro. Con una sola área, el tablero baja directo a sus sectores. */
function sgPpaLimpiar_(mantenerAmp) {
  const S = state.sg;
  if (S.ppaMapaG) { try { S.ppaMapaG.remove(); } catch (e) {} S.ppaMapaG = null; }
  (S.ppaAreaCharts || []).forEach(c => { try { c.destroy(); } catch (e) {} }); S.ppaAreaCharts = [];
  // 14-12-2026: el mapa ampliado vive en un modal del <body>; al repintar se quita (el nuevo vuelve a entrar si seguía ampliado)
  const ov = document.getElementById('sg-ppa-amp-modal');
  if (ov) { ov.querySelectorAll('.sg-ppa-mapa-full').forEach(b => b.remove()); ov.classList.remove('show'); }
  document.body.classList.remove('sg-ppa-amp-on');
  if (!mantenerAmp) S.ppaMapaAmp = false;
}
/** Vuelve a pintar el tablero donde está (Seguimiento o PPA). */
function sgPpaRepintar_() { if (state.sg.ppaHost === 'ppa') renderSgPpa_('ppa'); else renderSeguimiento_(); }
/** Host PPA: los clics de chips / modales (en el Seguimiento los atiende el listener de #sg-cuerpo). */
function sgPpaClicHost_(e) {
  const S = state.sg;
  const pp = e.target.closest('[data-sg-ppa]'); if (pp) { e.preventDefault(); if (!pp.disabled) sgPpaAccion_(pp.dataset.sgPpa); return; }
  const c = e.target.closest('[data-sg-f]'); if (!c) return;
  const [k, v] = c.dataset.sgF.split('|');
  if (k === 'ppaRecargar') { abrirPpa_('ppaavance', true); return; }
  S[k] = S[k] === v && k !== 'ppaArea' ? '' : v;
  if (k === 'ppaArea') S.ppaGrupo = '';
  renderSgPpa_('ppa');
}
async function renderSgPpa_(host) {
  const S = state.sg;
  S.ppaHost = host === 'ppa' ? 'ppa' : 'sg';
  const cuerpo = document.getElementById(S.ppaHost === 'ppa' ? 'sg-ppa-host' : 'sg-cuerpo'); if (!cuerpo) return;
  sgPpaLimpiar_(true);
  const otro = document.getElementById(S.ppaHost === 'ppa' ? 'sg-cuerpo' : 'sg-ppa-host');
  if (otro && otro.querySelector('.sg-ppa-dist, #sg-ppa-gmapa')) otro.innerHTML = '';   // ids únicos (el Seguimiento se repinta al volver)
  if (S.ppaHost === 'ppa' && !cuerpo.dataset.clic) { cuerpo.dataset.clic = '1'; cuerpo.addEventListener('click', sgPpaClicHost_); }
  if (!state.ppa.cargado || S.ppaRecargar) {
    cuerpo.innerHTML = '<div class="tb-vacio">Leyendo el Plan de Prevención por Área…</div>';
    try { await cargarPpa_(); S.ppaRecargar = false; S.ppaAvCache = {}; }
    catch (e) { cuerpo.innerHTML = '<div class="tb-vacio">No se pudo leer el PPA: ' + escapeHtml_(e.message || String(e)) + '</div>'; return; }
    if (S.ppaHost === 'sg' && S.vista !== 'ppa') return;
  }
  const R0 = sgPpaDatos_(), n = SG_PPA_NUM, pctTxt = SG_PPA_PCT;
  if (R0.areas.length === 1) S.ppaArea = R0.areas[0].k;   // una sola área (Jefe / GRT): directo al detalle por sector
  // 22-11-2026: filtro por Área (como en «Comunas y copamiento»): resumen y tarjetas solo del área elegida
  if (S.ppaArea && !R0.areas.some(x => x.k === S.ppaArea)) S.ppaArea = '';
  const areasVis = S.ppaArea ? R0.areas.filter(x => x.k === S.ppaArea) : R0.areas;
  const R = Object.assign({}, R0, { areas: areasVis, T: S.ppaArea ? sgPpaResumir_(areasVis.flatMap(x => x.med)) : R0.T }), T = R.T;
  const chipArea = (v, txt, c) => '<button class="sg-chip' + ((S.ppaArea || '') === v ? ' on' : '') + '" data-sg-f="ppaArea|' + escapeHtml_(v) + '">' + txt + '<small>' + c + '</small></button>';
  const filtroArea = R0.areas.length > 1 ? '<div class="sg-chips"><span class="tit">Área</span>' + chipArea('', 'Todas', R0.T.total) +
    [...R0.areas].sort((p, q) => p.nombre.localeCompare(q.nombre, 'es')).map(x => chipArea(x.k, escapeHtml_(aTitulo_(x.nombre)), x.total)).join('') + '</div>' : '';
  const mesTxt = (R.mesAct ? ppaMesTxt_(R.mesAct) : 'el mes').toLowerCase();
  // 26-11-2026 (pedido del usuario): el Control por área pasa de tarjetas a GRÁFICOS (sgPpaHtmlAreas_ / sgPpaGraficosAreas_)
  // 14-12-2026 (pedido del usuario): DOS COLUMNAS en escritorio — izquierda indicadores y gráficos (se deslizan), derecha el 🗺️ mapa de las
  // acciones FIJO (sticky, alto de lo visible: sgPpaAjustarAlto_). Bajo 1100 px vuelve a una columna (css/04 .sg-ppa-2col).
  const izq =
    '<div class="sg-chips"><span style="font-size:11.5px;color:var(--text-tertiary);">PPA ' + escapeHtml_(state.ppa.periodo ? state.ppa.periodo.nombre : '') + ' al ' + ppaFechaTxt_(R.hoy) +
      '. <b>% de avance a la fecha</b> = acciones que lleva ÷ acciones que debe llevar (metas de las quincenas ya terminadas + lo hecho antes de plazo). <b>⏰ Vencida</b>: no alcanzó lo exigido. ' +
      '<b>⏳ Por vencer</b>: al día, con meta pendiente antes de fin de ' + escapeHtml_(mesTxt) + '.</span>' +
      '<button class="sg-chip" data-sg-f="ppaRecargar|1" style="margin-left:auto;">🔄 Volver a leer</button></div>' +
    filtroArea +
    sgPpaHtmlResumen_(R, mesTxt) +   // 26-11-2026: resumen sobrio (4 indicadores + donas), estilo «Informe de Gestión»
    // 26-11-2026: primero el control por área (tarjetas compactas) y después 🗂️ avance por Grupo + 🗺️ mapa de las acciones registradas
    sgPpaHtmlAreas_(R) +
    sgPpaHtmlGrupos_(R0, R);
  const mapa = sgPpaHtmlMapa_(R);
  cuerpo.innerHTML = mapa
    ? '<div class="sg-ppa-2col"><div class="sg-ppa-2col-izq">' + izq + '</div><aside class="sg-ppa-2col-der" id="sg-ppa-mapa-sitio">' + mapa + '</aside></div>'   // xss-ok: izq y mapa son HTML ya armado y escapado arriba
    : izq;
  S.ultimoPpa = R;
  sgPpaAjustarAlto_();
  sgPpaGraficosAreas_();
  sgPpaMapaGeneral_(R);
}
/** Alto de la columna fija del mapa = lo visible del contenedor que se desliza (#ppa-cuerpo en el PPA, #sg-cuerpo en el Seguimiento). */
function sgPpaAjustarAlto_() {
  const sitio = document.getElementById('sg-ppa-mapa-sitio'); if (!sitio) return;
  const sc = sitio.closest('.ppa-cuerpo, #sg-cuerpo'); if (!sc || !sc.clientHeight) return;
  if (!sc.dataset.sgPpaAlto) {
    sc.dataset.sgPpaAlto = '1';
    let pend = false;
    sc.addEventListener('scroll', () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; sgPpaAjustarAlto_(); }); }, { passive: true });
  }
  if (getComputedStyle(sitio).position !== 'sticky') return;   // pantalla angosta: una columna, alto fijo por CSS
  // Antes de quedar pegada arriba (scroll 0, bajo las pestañas) la columna se acorta para que la simbología no quede bajo el borde
  const r = sc.getBoundingClientRect(), top = sitio.getBoundingClientRect().top;
  const alto = Math.max(360, Math.round(Math.min(sc.clientHeight - 16, r.top + sc.clientHeight - Math.max(top, r.top + 8) - 8)));
  if (sc.style.getPropertyValue('--sg-ppa-alto') !== alto + 'px') {
    sc.style.setProperty('--sg-ppa-alto', alto + 'px');
    clearTimeout(sgPpaAjustarAlto_.t);
    sgPpaAjustarAlto_.t = setTimeout(() => { const m = state.sg.ppaMapaG; if (m && !state.sg.ppaMapaAmp) try { m.invalidateSize(); } catch (e) {} }, 150);
  }
}
window.addEventListener('resize', () => {
  sgPpaAjustarAlto_();
  const m = state.sg && state.sg.ppaMapaG; if (m) setTimeout(() => { try { m.invalidateSize(); } catch (e) {} }, 60);
});

/* ── 🧭 Control por área en GRÁFICOS (26-11-2026, referencia del usuario «Distribución») ──
 * Tres tarjetas blancas: (1) dona «Medidas por área» con el total al centro y leyenda (medidas y %); (2) barras horizontales «Avance por área»
 * (General = índigo, A la fecha = naranja, con el % al final de cada barra; ordenadas por avance a la fecha); (3) barras apiladas «Estado de las
 * medidas» (vencidas / por vencer / al día / sin metas vencidas). Con un ÁREA elegida en los chips, las unidades pasan a ser sus SECTORES.
 * Clic: en un área → filtra por esa área (chips); en un sector → modal de sus medidas; en un tramo del estado → modal filtrado. */
const SG_PPA_UCOL = ['#6366F1', '#10B981', '#F59E0B', '#0EA5E9', '#8B5CF6', '#EC4899', '#14B8A6', '#84CC16', '#F97316', '#64748B', '#06B6D4', '#A855F7', '#EF4444', '#EAB308'];
function sgPpaUnidades_(R) {
  const S = state.sg;
  if (!S.ppaArea || !R.areas[0]) return { tipo: 'area', u: R.areas.map(x => Object.assign({}, x, { etq: aTitulo_(x.nombre) })) };
  const x0 = R.areas[0], porS = {};
  x0.med.forEach(m => { const s = m.a.sector || 'Toda el área'; (porS[s] = porS[s] || []).push(m); });
  return { tipo: 'sector', u: Object.entries(porS).map(([s, med]) => {
    const k = 'S_' + (SG_KEY(s) || 'X') + '_' + x0.k;
    const o = Object.assign({ k, nombre: s + ' · ' + aTitulo_(x0.nombre), etq: s, med, area: x0.nombre }, sgPpaResumir_(med));
    SG_PPA_GRUPOS[k] = o; return o;
  }) };
}
function sgPpaHtmlAreas_(R) {
  const S = state.sg, U = sgPpaUnidades_(R);
  if (!U.u.length) { S.ppaDist = Object.assign(S.ppaDist || {}, { a: null }); return '<h4 class="sg-ppa-h4">🧭 Avance por área</h4><div class="tb-vacio">No hay acciones del PPA en ' + (sgPpaSubg_() ? 'la subgerencia' : 'las áreas') + '.</div>'; }
  const porMed = [...U.u].sort((p, q) => q.total - p.total);
  const col = {}; porMed.forEach((x, i) => { col[x.k] = SG_PPA_UCOL[i % SG_PPA_UCOL.length]; });
  const quien = U.tipo === 'sector' ? 'sector' : 'área';
  const cfg = { pre: 'a', quien, u: U.u, col, total: R.T.total,
    alClic: (x, filtro) => { if (U.tipo === 'area' && filtro == null) { S.ppaArea = x.k; S.ppaGrupo = ''; sgPpaRepintar_(); } else sgPpaModalPendientes_(x.k, filtro || 'todas'); } };
  S.ppaDist = Object.assign(S.ppaDist || {}, { a: cfg });
  // 12-12-2026: antes «Control por …» (pedido del usuario)
  return '<h4 class="sg-ppa-h4">🧭 Avance por ' + quien + (U.tipo === 'sector' ? ' · ' + escapeHtml_(aTitulo_(R.areas[0].nombre)) : '') + '</h4>' + sgPpaHtmlDist_(cfg);
}
/** Las 3 tarjetas (dona de medidas · avance general / a la fecha · estado de las medidas) para cualquier conjunto de unidades (áreas, sectores o
 *  grupos). cfg = { pre (prefijo de los canvas), quien, u: [{k, etq, total, pct, pctGen, …sgPpaResumir_}], col: {k: color}, total, alClic(x, filtro) }. */
function sgPpaHtmlDist_(cfg) {
  const porMed = [...cfg.u].sort((p, q) => q.total - p.total), tot = porMed.reduce((s, x) => s + x.total, 0) || 1;
  const alto = Math.max(240, cfg.u.length * 42 + 40), sel = cfg.sel || '';
  const ley = (c, t) => '<span><i style="background:' + c + '"></i>' + t + '</span>';
  return '<div class="sg-ppa-dist">' +
      '<div class="sg-ppa-dcard2"><div class="cab"><b>Acciones por ' + cfg.quien + '</b></div>' +
        '<div class="dona"><canvas id="sg-ppa-' + cfg.pre + '1"></canvas><div class="centro"><b>' + SG_PPA_NUM(cfg.total) + '</b><span>acciones</span></div></div>' +
        '<div class="ley">' + porMed.map(x => '<div' + (sel && sel !== x.gk ? ' class="off"' : '') + '><i style="background:' + cfg.col[x.k] + '"></i><span title="' + escapeHtml_(x.etq) + '">' + escapeHtml_(x.etq) + '</span><b>' + x.total + '</b><small>' + Math.round(x.total * 100 / tot) + ' %</small></div>').join('') + '</div></div>' +
      '<div class="sg-ppa-dcard2"><div class="cab"><b>Avance por ' + cfg.quien + '</b><div class="lg">' + ley(SG_PPA_PAL.general, 'General') + ley(SG_PPA_PAL.fecha, 'A la fecha') + '</div></div>' +
        '<div class="barras" style="height:' + alto + 'px"><canvas id="sg-ppa-' + cfg.pre + '2"></canvas></div></div>' +
      '<div class="sg-ppa-dcard2"><div class="cab"><b>Estado de las acciones</b><div class="lg">' + ley(SG_PPA_PAL.rojo, 'Vencidas') + ley(SG_PPA_PAL.ambar, 'Por vencer') + ley(SG_PPA_PAL.verde, 'Al día') + ley(SG_PPA_PAL.gris, 'Sin vencer') + '</div></div>' +
        '<div class="barras" style="height:' + alto + 'px"><canvas id="sg-ppa-' + cfg.pre + '3"></canvas></div></div>' +
    '</div>';
}
function sgPpaGraficosAreas_() {
  const S = state.sg;
  (S.ppaAreaCharts || []).forEach(c => { try { c.destroy(); } catch (e) {} }); S.ppaAreaCharts = [];
  if (!window.Chart) return;
  Object.values(S.ppaDist || {}).forEach(cfg => { if (cfg && cfg.u.length) sgPpaGraficosDist_(cfg); });
}
function sgPpaGraficosDist_(cfg) {
  const S = state.sg, col = cfg.col, sel = cfg.sel || '', cs = getComputedStyle(document.body);
  const txtCol = cs.getPropertyValue('--text-secondary').trim() || '#64748B', gridCol = cs.getPropertyValue('--border').trim() || '#E2E8F0';
  const abrir = cfg.alClic, cursor = (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; };
  const alfa = (hex, a) => { const n = parseInt(String(hex).slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };
  const tenue = x => sel && sel !== x.gk;
  // (1) dona
  const porMed = [...cfg.u].sort((p, q) => q.total - p.total);
  const c1 = document.getElementById('sg-ppa-' + cfg.pre + '1');
  if (c1) S.ppaAreaCharts.push(new Chart(c1, {
    type: 'doughnut',
    data: { labels: porMed.map(x => x.etq), datasets: [{ data: porMed.map(x => x.total), backgroundColor: porMed.map(x => alfa(col[x.k] || '#64748B', tenue(x) ? 0.25 : 1)), borderColor: cs.getPropertyValue('--white').trim() || '#fff', borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + c.label + ': ' + c.raw + ' acciones' } } },
      onClick: (e, els) => { if (els.length) abrir(porMed[els[0].index]); }, onHover: cursor },
  }));
  // (2) avance general / a la fecha (ordenadas por avance a la fecha, de mayor a menor)
  const porAv = [...cfg.u].sort((p, q) => (q.pct == null ? -1 : q.pct) - (p.pct == null ? -1 : p.pct) || String(p.etq).localeCompare(String(q.etq), 'es'));
  const etiquetas = {
    id: 'sgPpaEtqBarras',
    afterDatasetsDraw(ch) {
      const c = ch.ctx; c.save(); c.font = '600 10.5px system-ui, sans-serif'; c.fillStyle = txtCol; c.textBaseline = 'middle';
      ch.data.datasets.forEach((d, i) => { if (d.sinEtq) return; ch.getDatasetMeta(i).data.forEach((b, j) => {
        const v = d.data[j]; if (v == null) return; c.fillText(d.fmt ? d.fmt(v, j) : SG_PPA_PCT(Math.round(v * 10) / 10), b.x + 5, b.y); }); });
      c.restore();
    },
  };
  const corto = s => { s = String(s); return s.length > 26 ? s.slice(0, 25) + '…' : s; };
  const ejeY = { ticks: { color: txtCol, font: { size: 11.5, weight: '600' }, callback: function (v) { return corto(this.getLabelForValue(v)); } }, grid: { display: false }, border: { display: false } };
  const c2 = document.getElementById('sg-ppa-' + cfg.pre + '2');
  const maxAv = Math.max(100, ...porAv.map(x => Math.max(x.pct || 0, x.pctGen || 0)));
  if (c2) S.ppaAreaCharts.push(new Chart(c2, {
    type: 'bar',
    data: { labels: porAv.map(x => x.etq), datasets: [
      { label: 'Avance general', data: porAv.map(x => x.pctGen), backgroundColor: porAv.map(x => tenue(x) ? SG_PPA_PAL.generalT : SG_PPA_PAL.general), borderRadius: 6, barPercentage: 0.75, categoryPercentage: 0.7 },
      { label: 'Avance a la fecha', data: porAv.map(x => x.pct), backgroundColor: porAv.map(x => tenue(x) ? SG_PPA_PAL.fechaT : SG_PPA_PAL.fecha), borderRadius: 6, barPercentage: 0.75, categoryPercentage: 0.7 },
    ] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, layout: { padding: { right: 46 } },
      plugins: { legend: { display: false }, tooltip: { callbacks: {
        label: it => ' ' + it.dataset.label + ': ' + SG_PPA_PCT(it.raw),
        afterLabel: it => { const x = porAv[it.dataIndex]; return it.datasetIndex === 0 ? '   ' + SG_PPA_NUM(x.llevaGen) + ' de ' + SG_PPA_NUM(x.metaTot) + ' del período' : '   lleva ' + SG_PPA_NUM(x.lleva) + ' de ' + SG_PPA_NUM(x.debe); } } } },
      scales: { x: { beginAtZero: true, max: Math.ceil(maxAv / 10) * 10, ticks: { color: txtCol, callback: v => v + '%' }, grid: { color: gridCol }, border: { display: false } }, y: ejeY },
      onClick: (e, els) => { if (els.length) abrir(porAv[els[0].index]); }, onHover: cursor },
    plugins: [etiquetas],
  }));
  // (3) estado de las medidas (apiladas; mismo orden que el avance)
  const c3 = document.getElementById('sg-ppa-' + cfg.pre + '3');
  const tramos = [['Vencidas', 'vencidas', SG_PPA_PAL.rojo, 'vencidas'], ['Por vencer', 'porVencer', SG_PPA_PAL.ambar, 'porvencer'], ['Al día', 'alDia', SG_PPA_PAL.verde, 'todas'], ['Sin metas vencidas', 'sinExig', SG_PPA_PAL.gris, 'todas']];
  if (c3) S.ppaAreaCharts.push(new Chart(c3, {
    type: 'bar',
    data: { labels: porAv.map(x => x.etq), datasets: tramos.map(([t, k, c], i) => ({ label: t, data: porAv.map(x => x[k] || 0), backgroundColor: porAv.map(x => alfa(c, tenue(x) ? 0.25 : 1)), stack: 'e',
      barPercentage: 0.6, categoryPercentage: 0.8, borderRadius: i === tramos.length - 1 ? { topRight: 6, bottomRight: 6 } : 0, borderSkipped: false,
      sinEtq: i < tramos.length - 1, fmt: (v, j) => porAv[j].total + ' acciones' })) },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, layout: { padding: { right: 70 } },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: it => ' ' + it.dataset.label + ': ' + it.raw } } },
      scales: { x: { stacked: true, beginAtZero: true, ticks: { color: txtCol, precision: 0 }, grid: { color: gridCol }, border: { display: false } }, y: Object.assign({ stacked: true }, ejeY) },
      onClick: (e, els) => { if (els.length) abrir(porAv[els[0].index], tramos[els[0].datasetIndex][3]); }, onHover: cursor },
    plugins: [etiquetas],
  }));
}
/* ── Resumen sobrio del PPA (26-11-2026, referencia del usuario: «Informe de Gestión Protección Forestal») ──
 * Fila 1: 4 indicadores en tarjetas de tono suave (ícono en cuadro de color, número grande centrado, 2 filas de detalle).
 * Avance general y a la fecha con medidor semicircular (sgPpaMedidor_). Las donas se quitaron a pedido del usuario (26-11-2026). */
const SG_PPA_ICO = {
  lista: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>',
  barras: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  camara: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>',
};
function sgPpaIco_(k) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + SG_PPA_ICO[k] + '</svg>'; }
function sgPpaHtmlResumen_(R, mesTxt) {
  const S = state.sg, T = R.T, n = SG_PPA_NUM, pc = SG_PPA_PCT, med = R.areas.flatMap(x => x.med);
  const ids = new Set(med.map(m => m.a.id_ppa));
  const avs = (state.ppa.avances || []).filter(v => ids.has(v.id_ppa));
  const conAvance = new Set(avs.map(v => v.id_ppa)).size;
  const ultimo = avs.reduce((u, v) => (v.fecha > u ? v.fecha : u), '');
  const pctDe = (a, b) => b ? ' <small>(' + Math.round(a * 100 / b) + ' %)</small>' : '';
  const kpi = (tono, ico, tit, valor, unidad, filas, medidor) => '<div class="sg-ppa-kpi' + (medidor !== undefined ? ' con-medidor' : '') + '" style="--k:' + tono + '">' +
    '<div class="t"><i>' + sgPpaIco_(ico) + '</i>' + tit + '</div>' +
    (medidor !== undefined ? sgPpaMedidor_(medidor, unidad) : '<div class="v"><b>' + valor + '</b><span>' + unidad + '</span></div>') +
    '<div class="f">' + filas.map(f => '<div><span>' + f[0] + '</span><b>' + f[1] + '</b></div>').join('') + '</div></div>';
  const alc = S.ppaArea && R.areas[0] ? aTitulo_(R.areas[0].nombre) : R.areas.length + ' áreas';
  const qAct = ppaQuincenaActual_();
  return '<div class="sg-ppa-kpis4">' +
      kpi('#8B5CF6', 'lista', 'Acciones del PPA', n(T.total), 'acciones · ' + escapeHtml_(alc), [
        ['⏰ Vencidas', n(T.vencidas) + pctDe(T.vencidas, T.total)], ['⏳ Por vencer en ' + escapeHtml_(mesTxt), n(T.porVencer) + pctDe(T.porVencer, T.total)]]) +
      // 30-11-2026 (pedido del usuario): vuelve la Meta general; en «a la fecha», la meta que debe llevar hoy y la de la quincena en curso
      kpi('#10B981', 'barras', 'Avance general', pc(T.pctGen), 'avance general del período', [
        ['🎯 Meta general del período', n(T.metaTot)], ['Acciones realizadas', n(T.llevaGen)]], T.pctGen) +
      kpi('#F59E0B', 'reloj', 'Avance a la fecha', pc(T.pct), 'de lo exigible hoy', [
        ['🎯 Meta que debe llevar hoy', n(T.debe)], ['↗️ De ellas, hechas antes de plazo', n(T.adelanto)], ['Lleva', n(T.lleva)], ['Faltan (acciones vencidas)', n(T.falta)],
        ['⏳ Meta de la quincena en curso' + (qAct ? ' (vence ' + ppaFechaTxt_(qAct.fin) + ')' : ''), n(T.metaQAct)]], T.pct) +
      kpi('#0EA5E9', 'camara', 'Acciones registradas', n(avs.length), 'registros desde la App Prevención', [
        ['Acciones con avance', n(conAvance) + ' de ' + n(T.total) + pctDe(conAvance, T.total)], ['Último registro', ultimo ? ppaFechaTxt_(ultimo) : '—']]) +
    '</div>';
}
/** Medidor semicircular (26-11-2026, referencia del usuario): arco gris + arco de avance con degradado y extremos redondeados, % grande abajo.
 *  Color por avance (rojo < 50 · ámbar 50–99 · verde ≥ 100, como SG_PPA_COL); sobre 100 % el arco queda lleno. */
let sgPpaMedidorN = 0;
function sgPpaMedidor_(p, txt) {
  const id = 'sgPpaGrad' + (++sgPpaMedidorN), v = p == null ? 0 : Math.max(0, Math.min(100, p));
  const c2 = SG_PPA_COL(p), c1 = p == null ? '#CBD5E1' : p >= 100 ? '#A3E635' : p >= 50 ? '#FCD34D' : '#FCA5A5';
  const arco = 'M 20 100 A 80 80 0 0 1 180 100';
  return '<div class="sg-ppa-medidor" title="' + SG_PPA_PCT(p) + ' ' + escapeHtml_(txt) + '">' +
    '<svg viewBox="0 0 200 112" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
      '<path d="' + arco + '" fill="none" stroke="var(--sg-medidor-fondo,#EEF0F3)" stroke-width="18" stroke-linecap="round"/>' +
      (v > 0 ? '<path d="' + arco + '" fill="none" stroke="url(#' + id + ')" stroke-width="18" stroke-linecap="round" pathLength="100" stroke-dasharray="' + v + ' 100"/>' : '') +
    '</svg><b>' + SG_PPA_PCT(p) + '</b><span>' + escapeHtml_(txt) + '</span></div>';
}
/* ── 🗂️ PPA por Grupo (plan) + 🗺️ mapa general (26-11-2026) ──
 * Grupos del PPA (id_grupo / grupo) del alcance visible (subgerencia o el área de los chips) con los mismos 3 gráficos del Control por área
 * (sgPpaHtmlDist_). Al FINAL, el mapa a todo el ancho con TODAS las acciones registradas (ppa_avances con ubicación), color por grupo; clic en
 * el punto = detalle y foto. Base: satélite + 🧭 límite de cada área (sectores) + 🌲 fundos CMPC (Admin / perfil Jefe; con varias áreas se
 * cargan al encender la capa). Tocar un grupo (gráficos o leyenda del mapa) deja solo ese grupo en el mapa (S.ppaGrupo). */
const SG_PPA_GCOL = ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#06B6D4', '#EC4899', '#84CC16', '#F97316', '#6366F1', '#14B8A6', '#A855F7', '#EAB308', '#64748B', '#EF4444'];
function sgPpaGrupoK_(a) { return SG_KEY(a.id_grupo || a.grupo || 'SIN') || 'SIN'; }
/** Color estable por grupo (orden de todos los grupos de la subgerencia, no del filtro). */
function sgPpaColoresGrupo_(med) {
  const ks = [...new Map(med.map(m => [sgPpaGrupoK_(m.a), m.a.id_grupo || m.a.grupo || 'zz'])).entries()]
    .sort((p, q) => String(p[1]).localeCompare(String(q[1]), 'es', { numeric: true })).map(x => x[0]);
  const c = {}; ks.forEach((k, i) => { c[k] = SG_PPA_GCOL[i % SG_PPA_GCOL.length]; }); return c;
}
function sgPpaGrupos_(med, areaNom, sufijo) {
  const g = {};
  med.forEach(m => {
    const k = sgPpaGrupoK_(m.a);
    const x = g[k] = g[k] || { gk: k, idGrupo: m.a.id_grupo || '', nombre: m.a.grupo || 'Sin grupo plan', med: [] };
    x.med.push(m);
  });
  return Object.values(g).map(x => {
    Object.assign(x, sgPpaResumir_(x.med));
    x.k = 'G_' + x.gk + '_' + (sufijo || 'T');   // clave de los modales (sin «|»)
    x.area = areaNom || '';                        // contexto del mapa del modal (solo con un área)
    SG_PPA_GRUPOS[x.k] = Object.assign({}, x, { nombre: x.nombre + (areaNom ? ' · ' + aTitulo_(areaNom) : '') });
    return x;
  }).sort((p, q) => String(p.idGrupo || p.nombre).localeCompare(String(q.idGrupo || q.nombre), 'es', { numeric: true }));
}
function sgPpaHtmlGrupos_(R0, R) {
  const S = state.sg, med = R.areas.flatMap(x => x.med);
  S.ppaGruposVis = null;
  if (!med.length) return '';
  const col = sgPpaColoresGrupo_(R0.areas.flatMap(x => x.med));
  const unaArea = S.ppaArea && R.areas[0] ? R.areas[0].nombre : '';
  const grupos = sgPpaGrupos_(med, unaArea, S.ppaArea || 'T');
  if (S.ppaGrupo && !grupos.some(g => g.gk === S.ppaGrupo)) S.ppaGrupo = '';
  S.ppaGruposVis = grupos; S.ppaGCol = col;
  // 26-11-2026 (pedido del usuario): grupos con los MISMOS 3 gráficos del Control por área (sgPpaHtmlDist_) y, al final, el mapa a todo el ancho.
  // Clic en un grupo (dona o avance) = ver solo ese grupo en el mapa (otra vez = todos); clic en un tramo del estado = modal de esas medidas.
  const cfg = { pre: 'g', quien: 'grupo', u: grupos.map(g => Object.assign(g, { etq: g.nombre })), col: Object.fromEntries(grupos.map(g => [g.k, col[g.gk]])),
    total: med.length, sel: S.ppaGrupo || '',
    alClic: (g, filtro) => { if (filtro == null) { S.ppaGrupo = S.ppaGrupo === g.gk ? '' : g.gk; sgPpaRepintar_(); } else sgPpaModalPendientes_(g.k, filtro); } };
  S.ppaDist = Object.assign(S.ppaDist || {}, { g: cfg });
  const alc = unaArea ? 'Área ' + aTitulo_(unaArea) : (sgPpaSubg_() ? 'Subgerencia ' + aTitulo_(sgPpaSubg_()) : R.areas.length + ' áreas');
  S.ppaMapaAlc = alc;
  return '<h4 class="sg-ppa-h4">🗂️ Avance por Grupo · ' + escapeHtml_(alc) + '<small>' + grupos.length + ' grupo(s) · ' + med.length + ' acciones · toca un grupo para verlo solo en el mapa</small></h4>' +
    sgPpaHtmlDist_(cfg);
}
/** 🗺️ Mapa de las acciones (14-12-2026: va en la columna derecha fija, con su propia cabecera y ⛶ Ampliar → modal sgPpaAmpliarMapa_).
 *  La caja entera (cabecera + mapa + simbología por grupo) es la que viaja al modal, así conserva la misma simbología. Usa los grupos que dejó
 *  sgPpaHtmlGrupos_ (S.ppaGruposVis / S.ppaGCol); sin acciones no hay mapa. */
function sgPpaHtmlMapa_() {
  const S = state.sg, grupos = S.ppaGruposVis, col = S.ppaGCol || {};
  if (!grupos || !grupos.length) return '';
  const gSel = grupos.find(g => g.gk === S.ppaGrupo);
  return '<div class="sg-ppa-mapa-full">' +
      '<div class="sg-ppa-mapa-cab"><b>🗺️ Mapa de las acciones · ' + escapeHtml_(S.ppaMapaAlc || '') + '</b>' +
        '<small id="sg-ppa-gm-est">Cargando…</small>' +
        (gSel ? '<button type="button" class="sg-chip on" data-sg-f="ppaGrupo|' + escapeHtml_(gSel.gk) + '">🗂️ ' + escapeHtml_(gSel.nombre) + ' ✕</button>' : '') +
        '<button type="button" class="sg-ppa-mapa-btn" data-sg-amp="1" title="Ampliar el mapa">⛶ Ampliar</button></div>' +
      '<div class="sg-ppa-gm-mapa"><div id="sg-ppa-gmapa"></div></div>' +
      '<div class="sg-ppa-gm-ley"><span class="tit">Simbología · color por grupo</span>' + grupos.map(g => '<button type="button" class="' + (S.ppaGrupo && S.ppaGrupo !== g.gk ? 'off' : '') + '" data-sg-f="ppaGrupo|' + escapeHtml_(g.gk) + '" title="' + escapeHtml_(g.nombre) + ' · ' + g.total + ' acciones"><i style="background:' + colorSeguro_(col[g.gk]) + '"></i>' + escapeHtml_(g.nombre) + '</button>').join('') + '</div>' +   // xss-ok: g.total es un número; nombres con escapeHtml_, color con colorSeguro_
    '</div>';
}
/** Clics dentro de la caja del mapa (en la columna o en el modal): grupo de la simbología, quitar el grupo elegido y ⛶ / ✕. */
function sgPpaClicMapa_(e) {
  const S = state.sg;
  const a = e.target.closest('[data-sg-amp]');
  if (a) { e.preventDefault(); e.stopPropagation(); sgPpaAmpliarMapa_(!S.ppaMapaAmp); return; }
  const c = e.target.closest('[data-sg-f^="ppaGrupo|"]'); if (!c) return;
  e.preventDefault(); e.stopPropagation();
  const v = c.dataset.sgF.split('|')[1];
  S.ppaGrupo = S.ppaGrupo === v ? '' : v;
  sgPpaRepintar_();
}
/** Mapa general: puntos de todas las acciones registradas del alcance visible (por área, con la misma caché que el modal 📸). */
async function sgPpaMapaGeneral_(R) {
  const S = state.sg, div = document.getElementById('sg-ppa-gmapa');
  if (S.ppaMapaG) { try { S.ppaMapaG.remove(); } catch (e) {} S.ppaMapaG = null; }
  if (!div) { S.ppaMapaAmp = false; document.body.classList.remove('sg-ppa-amp-on'); }
  if (!div || !window.L) return;
  const turno = (S.ppaMapaGN = (S.ppaMapaGN || 0) + 1), vigente = () => S.ppaMapaGN === turno && S.ppaMapaG === m;
  const est = t => { const e = document.getElementById('sg-ppa-gm-est'); if (e && S.ppaMapaGN === turno) e.textContent = t; };
  const caja = div.closest('.sg-ppa-mapa-full');
  if (caja && !caja.dataset.clic) { caja.dataset.clic = '1'; caja.addEventListener('click', sgPpaClicMapa_); }
  const m = L.map(div, { zoomControl: true, attributionControl: false, preferCanvas: false }).setView([-38.2, -72.4], 7);
  S.ppaMapaG = m;
  const b = BASEMAPS.find(x => x.id === 'sat_sobrio') || BASEMAPS[0];
  L.tileLayer(b.url, b.options).addTo(m); if (b.overlayUrl) L.tileLayer(b.overlayUrl, b.overlayOptions).addTo(m);
  if (!m.getPane('sgPpaCtx')) m.createPane('sgPpaCtx').style.zIndex = 350;
  const rend = L.canvas({ padding: 0.3, pane: 'sgPpaCtx' });
  const ctl = L.control.layers(null, null, { collapsed: true, position: 'topright' }).addTo(m);
  setTimeout(() => { try { m.invalidateSize(); } catch (e) {} }, 120);
  const areas = R.areas, col = S.ppaGCol || {}, gSel = S.ppaGrupo || '';
  const pts = []; let nTot = 0, nSin = 0;
  const resumenTxt = () => pts.length + ' en el mapa' + (nSin ? ' · ' + nSin + ' sin ubicación' : '') + (gSel ? ' · solo el grupo elegido' : '');
  // 🧭 Límites de las áreas (sectores oficiales; si no hay, el contorno por comunas del SQL 140)
  const limites = L.layerGroup().addTo(m), limBounds = L.latLngBounds([]);
  ctl.addOverlay(limites, '🧭 Límite de las áreas');
  // ⛶ / 🌐 (01-12-2026, pedido del usuario): ampliar a pantalla completa y ver todas las acciones en una panorámica
  const verTodo = () => {
    if (S.ppaMapaG !== m) return;
    const bb = L.latLngBounds(pts); if (limBounds.isValid()) bb.extend(limBounds);
    if (bb.isValid()) m.fitBounds(bb, { padding: [30, 30], maxZoom: 14 });
  };
  S.ppaVerTodo = verTodo;
  sgPpaControlAmpliar_(m, verTodo);
  areas.forEach(async x => {
    try {
      let feats = await featuresAreaRelacionamiento_(x.nombre);
      if (!feats.length) {
        const { data } = await supabaseClient.rpc('limite_area_geojson', { p_area: x.nombre });
        const f = data && data[0]; if (f && f.geojson) feats = [{ geometry: typeof f.geojson === 'string' ? JSON.parse(f.geojson) : f.geojson }];
      }
      if (!vigente()) return;
      feats.forEach(f => {
        const ly = L.geoJSON(f.geometry, { renderer: rend, interactive: false, style: { color: '#FDE047', weight: 2.2, opacity: 0.95, fill: false } }).addTo(limites);
        try { limBounds.extend(ly.getBounds()); } catch (e) {}
      });
      if (!pts.length && limBounds.isValid()) m.fitBounds(limBounds, { padding: [20, 20] });
    } catch (e) { /* sin capa de áreas */ }
  });
  // 🌲 Fundos CMPC (Admin y perfil Jefe): con UN área se encienden solos; con varias, al encender la capa (son muchos polígonos)
  if (typeof esAdminOJefe_ === 'function' && esAdminOJefe_()) {
    const fundos = L.layerGroup(); let cargados = false;
    const cargarFundos = async () => {
      if (cargados) return; cargados = true; est('Cargando fundos…');
      for (const x of areas) {
        let fs = []; try { fs = await sgPpaFundosArea_(x.nombre); } catch (e) { continue; }
        if (!vigente()) return;
        fs.forEach(f => {
          const g = typeof f.geometry === 'string' ? JSON.parse(f.geometry) : f.geometry; if (!g) return;
          L.geoJSON(g, { renderer: rend, smoothFactor: 1.5, style: { color: '#059669', weight: 1, fillColor: '#34D399', fillOpacity: 0.13 } })
            .bindTooltip(escapeHtml_(f.nombre_fundo || 'Fundo') + (f.sup_ha ? ' · ' + Number(f.sup_ha).toFixed(0) + ' ha' : ''), { sticky: true }).addTo(fundos);
        });
      }
      est(resumenTxt());
    };
    fundos.on('add', cargarFundos);
    ctl.addOverlay(fundos, '🌲 Fundos CMPC');
    if (areas.length === 1) fundos.addTo(m);
  }
  // 📍 Acciones registradas (ppa_avances con ubicación), color por grupo
  const marcas = L.featureGroup().addTo(m);
  ctl.addOverlay(marcas, '📍 Acciones registradas');
  try {
    const lotes = await Promise.all(areas.map(x => sgPpaLeerAvances_(x.k, x.med.map(mm => mm.a.id_ppa)).then(f => ({ x, f })).catch(() => ({ x, f: [] }))));
    if (!vigente()) return;
    const n = SG_PPA_NUM;
    lotes.forEach(({ x, f }) => f.forEach(av => {
      const a = state.ppa.porId.get(av.id_ppa) || {}, gk = sgPpaGrupoK_(a);
      if (gSel && gk !== gSel) return;
      nTot++;
      if (av.lat == null || av.lng == null) { nSin++; return; }
      const quien = (S.nombres || {})[av.registrado_por] || '—';
      const mk = L.circleMarker([av.lat, av.lng], { radius: 7, color: av.evidencia_ruta ? '#fff' : '#1F2937', weight: 2, fillColor: col[gk] || '#2563EB', fillOpacity: 0.95 });
      mk.bindPopup('<div class="sg-ppa-pop">' +
        (av.url && av.esImagen ? '<a href="' + escapeHtml_(av.url) + '" target="_blank" rel="noopener" title="Abrir la foto"><img src="' + escapeHtml_(av.url) + '" alt="" loading="lazy"></a>'
          : av.url ? '<a href="' + escapeHtml_(av.url) + '" target="_blank" rel="noopener">📄 Abrir la evidencia</a><br>' : '<small>📷 Sin foto</small><br>') +
        '<b>' + escapeHtml_(av.id_ppa) + ' · ' + escapeHtml_(a.accion || '') + '</b>' +
        '<br><span style="color:' + (col[gk] || '#2563EB') + ';font-weight:700;">🗂️ ' + escapeHtml_(a.grupo || 'Sin grupo plan') + '</span>' +
        '<br>🧭 ' + escapeHtml_(aTitulo_(x.nombre)) + ' · 📍 ' + escapeHtml_(a.sector || 'Toda el área') +
        '<br>📅 ' + ppaFechaTxt_(av.fecha) + ' · <b>' + n(av.cantidad) + '</b> acción(es) · 👤 ' + escapeHtml_(quien) +
        (av.observacion || av.detalle ? '<br><i>' + escapeHtml_(av.observacion || av.detalle) + '</i>' : '') +
        '<br><a href="https://www.google.com/maps?q=' + av.lat + ',' + av.lng + '" target="_blank" rel="noopener">🧭 Abrir en Google Maps</a></div>', { maxWidth: 270 });
      mk.bindTooltip(escapeHtml_(av.id_ppa) + ' · ' + ppaFechaTxt_(av.fecha), { direction: 'top' });
      mk.addTo(marcas); pts.push([av.lat, av.lng]);
    }));
  } catch (e) { est('No se pudieron leer las acciones: ' + (e.message || e)); return; }
  if (!vigente()) return;
  marcas.bringToFront();
  if (pts.length === 1) m.setView(pts[0], 14);
  else if (pts.length) m.fitBounds(pts, { padding: [30, 30], maxZoom: 14 });
  else if (limBounds.isValid()) m.fitBounds(limBounds, { padding: [20, 20] });
  est(nTot ? resumenTxt() : 'Aún no hay acciones registradas' + (gSel ? ' en este grupo' : '') + ' (se registran desde la App Prevención)');
}
/** ⛶ Ampliar / 🌐 Ver todo en el mapa de las acciones del PPA (01-12-2026). Botones bajo el zoom. */
function sgPpaControlAmpliar_(m, verTodo) {
  const S = state.sg;
  const Ctl = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const d = L.DomUtil.create('div', 'leaflet-bar sg-ppa-amp');
      d.innerHTML = '<a href="#" role="button" data-a="amp"></a><a href="#" role="button" data-a="todo" title="Ver todas las acciones (panorámica)">🌐</a>';
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.on(d, 'click', e => {
        const a = e.target.closest('a[data-a]'); if (!a) return;
        L.DomEvent.preventDefault(e);
        if (a.dataset.a === 'amp') sgPpaAmpliarMapa_(!S.ppaMapaAmp); else verTodo();
      });
      return d;
    }
  });
  new Ctl().addTo(m);
  sgPpaAmpliarMapa_(!!S.ppaMapaAmp, true);   // al repintar (p. ej. al tocar un grupo de la leyenda) se mantiene ampliado
}
/** 14-12-2026 (pedido del usuario): ⛶ abre el mapa en un MODAL desplegable (#sg-ppa-amp-modal en el <body>, fuera de la columna fija y de su
 *  contexto de apilamiento). Viaja la caja completa —cabecera, mapa Leaflet ya cargado (capas, popups con foto) y simbología por grupo—, así se
 *  ve igual que en la columna. Cierra con ✕, Esc o tocando el fondo; al cerrar la caja vuelve a #sg-ppa-mapa-sitio y el mapa se re-dimensiona. */
function sgPpaAmpliarMapa_(on, sinAjustar) {
  const S = state.sg, box = document.querySelector('.sg-ppa-mapa-full');
  S.ppaMapaAmp = !!on && !!box;
  let ov = document.getElementById('sg-ppa-amp-modal');
  if (S.ppaMapaAmp && !ov) {
    ov = document.createElement('div'); ov.id = 'sg-ppa-amp-modal'; ov.className = 'sg-ppa-amp-modal';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Mapa de las acciones ampliado');
    ov.addEventListener('click', e => { if (e.target === ov) sgPpaAmpliarMapa_(false); });
    document.body.appendChild(ov);
  }
  if (box) {
    if (S.ppaMapaAmp && box.parentNode !== ov) ov.appendChild(box);
    else if (!S.ppaMapaAmp && ov && box.parentNode === ov) {
      const sitio = document.getElementById('sg-ppa-mapa-sitio');
      if (sitio) sitio.appendChild(box); else box.remove();
    }
    box.classList.toggle('ampliado', S.ppaMapaAmp);
  }
  if (ov) ov.classList.toggle('show', S.ppaMapaAmp);
  document.body.classList.toggle('sg-ppa-amp-on', S.ppaMapaAmp);
  const b = document.querySelector('.sg-ppa-amp a[data-a="amp"]');
  if (b) { b.textContent = S.ppaMapaAmp ? '✕' : '⛶'; b.title = S.ppaMapaAmp ? 'Cerrar el mapa ampliado (Esc)' : 'Ampliar el mapa'; }
  const bc = document.querySelector('.sg-ppa-mapa-btn[data-sg-amp]');
  if (bc) { bc.textContent = S.ppaMapaAmp ? '✕ Cerrar' : '⛶ Ampliar'; bc.title = S.ppaMapaAmp ? 'Cerrar el mapa ampliado (Esc)' : 'Ampliar el mapa'; }
  const m = S.ppaMapaG;
  if (m && !sinAjustar) setTimeout(() => { try { m.invalidateSize(); if (S.ppaVerTodo) S.ppaVerTodo(); } catch (e) {} }, 220);
  else if (m) setTimeout(() => { try { m.invalidateSize(); } catch (e) {} }, 220);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.sg && state.sg.ppaMapaAmp) sgPpaAmpliarMapa_(false); });

/* ── Modales del PPA (16-11-2026) ── */
function sgPpaModal_() {
  let ov = document.getElementById('sg-ppa-modal');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'sg-ppa-modal'; ov.className = 'modal-overlay'; ov.style.position = 'fixed'; ov.style.zIndex = '2000';
    document.body.appendChild(ov);
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.closest('[data-sg-ppa-cerrar]')) { sgPpaCerrarModal_(); return; }
      const b = e.target.closest('[data-sg-ppa]'); if (b) { e.preventDefault(); sgPpaAccion_(b.dataset.sgPpa); return; }
      const f = e.target.closest('[data-sg-ppa-av]'); if (f) { sgPpaEnfocarAvance_(f.dataset.sgPpaAv); }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && ov.classList.contains('show')) sgPpaCerrarModal_(); });
  }
  return ov;
}
function sgPpaCerrarModal_() {
  const ov = document.getElementById('sg-ppa-modal'); if (ov) ov.classList.remove('show');
  if (state.sg.ppaMapa) { try { state.sg.ppaMapa.remove(); } catch (e) {} state.sg.ppaMapa = null; }
}
/** Acciones de los botones: «pend|área|filtro» → pendientes y atrasadas · «acc|área|id_ppa» → acciones registradas (de la medida si viene el id). */
function sgPpaAccion_(v) {
  const [t, k, x] = String(v).split('|');
  if (t === 'pend') sgPpaModalPendientes_(k, x || '');
  else if (t === 'acc') sgPpaModalAcciones_(k, x || '', '');
  else if (t === 'accf') sgPpaModalAcciones_(k, (state.sg.ppaAccMedida || ''), x || '');
}
function sgPpaArea_(k) { return SG_PPA_GRUPOS[k] || ((state.sg.ultimoPpa || {}).areas || []).find(a => a.k === k) || null; }

/** ⚠️ Modal 1: medidas vencidas y por vencer del área, agrupadas por sector y con su grupo plan. */
function sgPpaModalPendientes_(k, filtro) {
  const x = sgPpaArea_(k); if (!x) return;
  const n = SG_PPA_NUM, pctTxt = SG_PPA_PCT, ov = sgPpaModal_();
  if (state.sg.ppaMapa) { try { state.sg.ppaMapa.remove(); } catch (e) {} state.sg.ppaMapa = null; }
  const lista = x.med.filter(m => filtro === 'todas' ? true : filtro === 'vencidas' ? m.vencida : filtro === 'porvencer' ? m.porVencer : (m.vencida || m.porVencer))
    .sort((p, q) => (q.vencida - p.vencida) || (q.porVencer - p.porVencer) || q.falta - p.falta || q.faltaMes - p.faltaMes);
  const sectores = new Map();
  lista.forEach(m => { const s = m.a.sector || 'Toda el área'; if (!sectores.has(s)) sectores.set(s, []); sectores.get(s).push(m); });
  const orden = [...sectores.entries()].sort((p, q) => q[1].filter(m => m.vencida).length - p[1].filter(m => m.vencida).length || p[0].localeCompare(q[0], 'es'));
  const cuerpo = orden.map(([s, ms]) => {
    const nv = ms.filter(m => m.vencida).length, np = ms.filter(m => m.porVencer).length;
    const tot = x.med.filter(m => (m.a.sector || 'Toda el área') === s), debe = tot.reduce((t, m) => t + m.debe, 0), lleva = tot.reduce((t, m) => t + m.lleva, 0);
    const pS = debe > 0 ? Math.round(lleva * 1000 / debe) / 10 : null;
    return '<h5 class="sg-ppa-sect">📍 ' + escapeHtml_(s) + '<span>' + tot.length + ' acción(es) · ' + (nv ? '<b class="ve">⏰ ' + nv + ' vencida(s)</b>' : '') + (nv && np ? ' · ' : '') +
        (np ? '<b class="pv">⏳ ' + np + ' por vencer</b>' : '') + ' · avance ' + pctTxt(pS) + ' (lleva ' + n(lleva) + ' de ' + n(debe) + ')</span></h5>' +
      ms.map(m => {
        const nAv = (state.ppa.avPorId.get(m.a.id_ppa) || []).length;
        const estado = m.vencida ? ['⏰ ', '', 'Vencida · faltan ' + n(m.falta)]
          : m.porVencer ? ['⏳ ', ' style="color:#D97706;"', 'Por vencer · faltan ' + n(m.faltaMes) + ' antes de fin de mes']
          : m.debe > 0 ? ['✅ ', ' style="color:#16A34A;"', m.adelanto > 0 ? 'Al día · ' + n(m.adelanto) + ' antes de plazo' : 'Al día'] : ['⚪ ', ' style="color:var(--text-tertiary);"', 'Aún sin metas vencidas'];
        // 29-11-2026: la descripción de la medida va como título, el id en gris; fecha de vencimiento de la meta (quincena o mes) y color suave por estado
        const clase = m.vencida ? 've' : m.porVencer ? 'pv' : m.debe > 0 ? 'ok' : '';
        const v = m.vence;
        const vence = v ? '<small class="sg-ppa-vence' + (v.pasada ? ' pasada' : '') + '">📅 ' + (v.pasada ? 'Venció el ' : 'Vence el ') + ppaFechaTxt_(v.fin) +
            ' · ' + escapeHtml_(v.txt) + ' (' + ppaFechaTxt_(v.ini).slice(0, 5) + ' al ' + ppaFechaTxt_(v.fin).slice(0, 5) + ')</small>'
          : (m.metaTot > 0 ? '<small class="sg-ppa-vence ok">📅 Meta del período cumplida</small>' : '<small class="sg-ppa-vence">📅 Sin metas con fecha</small>');
        return '<div class="' + clase + '"><b>' + estado[0] + escapeHtml_(m.a.accion || m.a.id_ppa) + '</b><small class="sg-ppa-id">' + escapeHtml_(m.a.id_ppa) + '</small>' +
          vence +
          '<small class="sg-ppa-grupo">🗂️ ' + escapeHtml_(m.a.grupo || 'Sin grupo plan') + (x.k && x.k.startsWith('G_') ? ' · 🧭 ' + escapeHtml_(aTitulo_(m.a.area_nombre || m.a.area || '')) : '') + '</small>' +
          '<em' + estado[1] + '>' + estado[2] + '</em>' +
          '<small>Lleva ' + n(m.av) + ' de ' + n(m.debe) + ' a la fecha</small>' +
          (nAv ? '<a href="#" class="sg-ppa-link" data-sg-ppa="acc|' + escapeHtml_(k) + '|' + escapeHtml_(m.a.id_ppa) + '">📸 Ver sus ' + nAv + ' acción(es) registrada(s)</a>' : '<small style="color:var(--text-tertiary);">Sin acciones registradas</small>') +
        '</div>';
      }).join('');
  }).join('');
  const chip = (f, t, c) => '<button class="sg-chip' + (filtro === f ? ' on' : '') + '" data-sg-ppa="pend|' + escapeHtml_(k) + '|' + f + '">' + t + ' <small>' + c + '</small></button>';
  ov.innerHTML = '<div class="modal-card sg-ppa-modal">' +
    '<div class="sg-ppa-mcab"><div><h3>' + (filtro === 'todas' ? '📋 Acciones' : '⚠️ Pendientes y atrasadas') + ' · ' + escapeHtml_(aTitulo_(x.nombre)) + '</h3>' +
      '<p class="coords">Al ' + ppaFechaTxt_(ppaHoy_()) + ' · avance del área ' + pctTxt(x.pct) + ' (lleva ' + n(x.lleva) + ' de ' + n(x.debe) + ' acciones)</p></div>' +
      '<button class="turnos-btn" data-sg-ppa-cerrar>✕</button></div>' +
    '<div class="sg-chips" style="margin:0 0 8px;">' + chip('todas', '📋 Todas las acciones', x.total) + chip('', '⚠️ Pendientes', x.vencidas + x.porVencer) + chip('vencidas', '⏰ Vencidas', x.vencidas) + chip('porvencer', '⏳ Por vencer', x.porVencer) + '</div>' +
    '<div class="sg-ppa-mbody">' + (lista.length ? '<div class="sg-tu-det sg-ppa-det">' + cuerpo + '</div>' : '<div class="tb-vacio">Sin acciones en este filtro. 🎉</div>') + '</div></div>';
  ov.classList.add('show');
}

/** Lee los avances (con evidencia y ubicación) de las medidas del área; queda en caché hasta «Volver a leer». */
async function sgPpaLeerAvances_(k, ids) {
  const S = state.sg; S.ppaAvCache = S.ppaAvCache || {};
  if (S.ppaAvCache[k]) return S.ppaAvCache[k];
  const filas = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabaseClient.from('ppa_avances')
      .select('id, id_ppa, fecha, cantidad, observacion, detalle, origen, lat, lng, evidencia_ruta, evidencia_nombre, evidencia_tipo, registrado_por, creado_en')
      .in('id_ppa', ids.slice(i, i + 150)).order('fecha', { ascending: false });
    if (error) throw error;
    filas.push(...(data || []));
  }
  filas.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.creado_en).localeCompare(String(a.creado_en)));
  // Nombres de quienes registraron y enlaces firmados de las evidencias (bucket privado ppa-evidencias, 1 hora)
  const uids = [...new Set(filas.map(f => f.registrado_por).filter(Boolean))];
  const faltan = uids.filter(id => !(S.nombres || {})[id]);
  if (faltan.length) { try { S.nombres = Object.assign(S.nombres || {}, await nombresPerfiles_(faltan)); } catch (e) { /* sin nombres */ } }
  const rutas = [...new Set(filas.map(f => f.evidencia_ruta).filter(Boolean))], url = {};
  for (let i = 0; i < rutas.length; i += 100) {
    const { data } = await supabaseClient.storage.from('ppa-evidencias').createSignedUrls(rutas.slice(i, i + 100), 3600);
    (data || []).forEach(d => { if (d && d.signedUrl) url[d.path] = d.signedUrl; });
  }
  filas.forEach(f => { f.url = f.evidencia_ruta ? url[f.evidencia_ruta] || null : null; f.esImagen = /^image\//i.test(f.evidencia_tipo || '') || /\.(jpe?g|png|webp|heic)$/i.test(f.evidencia_ruta || ''); });
  return (S.ppaAvCache[k] = filas);
}

/** 📸 Modal 2: acciones registradas (avances) del área o de una medida, con su foto / PDF y su ubicación en el mapa. */
async function sgPpaModalAcciones_(k, idPpa, filtro) {
  const x = sgPpaArea_(k); if (!x) return;
  const S = state.sg, ov = sgPpaModal_(), n = SG_PPA_NUM;
  S.ppaAccMedida = idPpa || '';
  if (S.ppaMapa) { try { S.ppaMapa.remove(); } catch (e) {} S.ppaMapa = null; }
  const cab = '<div class="sg-ppa-mcab"><div><h3>📸 Acciones registradas · ' + escapeHtml_(aTitulo_(x.nombre)) + '</h3>' +
    '<p class="coords">' + (idPpa ? 'Acción ' + escapeHtml_(idPpa) + ' · ' + escapeHtml_((state.ppa.porId.get(idPpa) || {}).accion || '') : 'Todas las acciones del área') + '</p></div>' +
    '<button class="turnos-btn" data-sg-ppa-cerrar>✕</button></div>';
  ov.innerHTML = '<div class="modal-card sg-ppa-modal sg-ppa-modal-ancho">' + cab + '<div class="tb-vacio">Leyendo las acciones, fotos y ubicaciones…</div></div>';
  ov.classList.add('show');
  let todas;
  try { todas = await sgPpaLeerAvances_(k, x.med.map(m => m.a.id_ppa)); }
  catch (e) { ov.querySelector('.tb-vacio').textContent = 'No se pudieron leer las acciones: ' + (e.message || e); return; }
  if (!ov.classList.contains('show')) return;
  const base = idPpa ? todas.filter(f => f.id_ppa === idPpa) : todas;
  const lista = base.filter(f => filtro === 'foto' ? !!f.evidencia_ruta : filtro === 'geo' ? (f.lat != null && f.lng != null) : true);
  const nFoto = base.filter(f => f.evidencia_ruta).length, nGeo = base.filter(f => f.lat != null && f.lng != null).length;
  const chip = (f, t, c) => '<button class="sg-chip' + ((filtro || '') === f ? ' on' : '') + '" data-sg-ppa="accf|' + escapeHtml_(k) + '|' + f + '">' + t + ' <small>' + c + '</small></button>';
  const tarjeta = f => {
    const a = state.ppa.porId.get(f.id_ppa) || {}, geo = f.lat != null && f.lng != null;
    const quien = (S.nombres || {})[f.registrado_por] || (f.origen === 'excel' ? 'Carga inicial' : '—');
    const foto = f.url ? (f.esImagen ? '<a href="' + escapeHtml_(f.url) + '" target="_blank" rel="noopener" class="sg-ppa-foto" title="Abrir la foto"><img src="' + escapeHtml_(f.url) + '" alt="" loading="lazy"></a>'
        : '<a href="' + escapeHtml_(f.url) + '" target="_blank" rel="noopener" class="sg-ppa-foto doc" title="Abrir el archivo">📄<small>PDF</small></a>')
      : '<span class="sg-ppa-foto vacia" title="Sin evidencia">📷<small>sin foto</small></span>';
    return '<div class="sg-ppa-av' + (geo ? ' geo' : '') + '" data-sg-ppa-av="' + f.id + '"' + (geo ? ' title="Ver en el mapa"' : '') + '>' + foto +
      '<div class="txt"><b>' + escapeHtml_(f.id_ppa) + ' · ' + escapeHtml_(a.accion || '') + '</b>' +
        '<small class="sg-ppa-grupo">🗂️ ' + escapeHtml_(a.grupo || 'Sin grupo plan') + ' · 📍 ' + escapeHtml_(a.sector || 'Toda el área') + '</small>' +
        '<span>📅 ' + ppaFechaTxt_(f.fecha) + ' · <b>' + n(f.cantidad) + '</b> acción(es) · 👤 ' + escapeHtml_(quien) + '</span>' +
        (f.observacion || f.detalle ? '<em>' + escapeHtml_(f.observacion || f.detalle) + '</em>' : '') +
        '<span class="ubi">' + (geo ? '🗺️ ' + Number(f.lat).toFixed(5) + ', ' + Number(f.lng).toFixed(5) : '🚫 Sin ubicación') + '</span></div></div>';
  };
  ov.innerHTML = '<div class="modal-card sg-ppa-modal sg-ppa-modal-ancho">' + cab +
    '<div class="sg-chips" style="margin:0 0 8px;">' + chip('', 'Todas', base.length) + chip('foto', '📷 Con foto', nFoto) + chip('geo', '🗺️ Con ubicación', nGeo) +
      (idPpa ? '<button class="sg-chip" data-sg-ppa="acc|' + escapeHtml_(k) + '|" style="margin-left:auto;">Ver todas las del área</button>' : '') + '</div>' +
    (lista.length ? '<div class="sg-ppa-acc-grid"><div class="sg-ppa-acc-lista">' + lista.map(tarjeta).join('') + '</div>' +
      '<div class="sg-ppa-acc-mapa"><div id="sg-ppa-mapa"></div>' + (lista.some(f => f.lat != null && f.lng != null) ? '' : '<div class="sg-ppa-sinmapa">Ninguna de estas acciones tiene ubicación registrada.</div>') + '</div></div>'
      : '<div class="tb-vacio">' + (base.length ? 'Ninguna acción en este filtro.' : 'Aún no hay acciones registradas' + (idPpa ? ' para esta acción.' : ' en el área.') + ' Se registran desde la App Prevención Territorial.') + '</div>') +
  '</div>';
  if (lista.length) sgPpaMapaAcciones_(lista, 'area' in x ? x.area : x.nombre);   // grupo con varias áreas: sin capas de contexto
}
/* 19-11-2026: capas de contexto del mapa de Acciones registradas: 🧭 límite del área (con sus sectores) y 🌲 fundos CMPC
 * (con nombre al acercarse). Se encienden/apagan en el control de capas del mapa. Fundos: Admin y perfil Jefe (RLS decide). */
const SG_PPA_ZOOM_ETQ = 13, SG_PPA_MAX_ETQ = 60;
async function sgPpaFundosArea_(area) {
  const S = state.sg; S.ppaFundos = S.ppaFundos || {};
  const k = SG_KEY(area); if (S.ppaFundos[k]) return S.ppaFundos[k];
  const s = String(area || ''), sin = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const variantes = [...new Set([s, s.toUpperCase(), sin, sin.toUpperCase()])].filter(Boolean);
  const { data, error } = await supabaseClient.from('v_fundos_cmpc').select('id, nombre_fundo, sup_ha, sector, geometry').in('area', variantes);
  if (error) throw error;
  return (S.ppaFundos[k] = data || []);
}
async function sgPpaCapasContexto_(m, area, ctl) {
  if (!area) return;
  // Panel propio BAJO las marcas (overlayPane = 400): el lienzo de fundos no tapa ni bloquea los puntos de las acciones
  if (!m.getPane('sgPpaCtx')) m.createPane('sgPpaCtx').style.zIndex = 350;
  const rend = L.canvas({ padding: 0.3, pane: 'sgPpaCtx' });
  // 🧭 Límite del área: sus sectores (capa oficial); si no hay, el contorno por comunas (SQL 140)
  const limite = L.layerGroup();
  try {
    let feats = await featuresAreaRelacionamiento_(area);
    if (feats.length) feats.forEach(f => L.geoJSON(f.geometry, { renderer: rend, interactive: false,
      style: { color: '#FDE047', weight: 2.5, opacity: 0.95, fill: false, dashArray: '' } }).addTo(limite));
    else {
      const { data } = await supabaseClient.rpc('limite_area_geojson', { p_area: area });
      const fila = data && data[0];
      if (fila && fila.geojson) L.geoJSON(typeof fila.geojson === 'string' ? JSON.parse(fila.geojson) : fila.geojson,
        { renderer: rend, interactive: false, style: { color: '#FDE047', weight: 3, fill: false } }).addTo(limite);
    }
  } catch (e) { /* sin capa de áreas */ }
  if (state.sg.ppaMapa !== m) return;
  limite.addTo(m); ctl.addOverlay(limite, '🧭 Límite del área');
  // 🌲 Fundos CMPC (+ etiquetas solo de lo visible desde el zoom 13, con tope)
  if (!(typeof esAdminOJefe_ === 'function' && esAdminOJefe_())) return;
  let fundos = [];
  try { fundos = await sgPpaFundosArea_(area); } catch (e) { return; }
  if (state.sg.ppaMapa !== m || !fundos.length) return;
  const capa = L.layerGroup(), etq = L.layerGroup(), centros = [];
  fundos.forEach(f => {
    const g = typeof f.geometry === 'string' ? JSON.parse(f.geometry) : f.geometry; if (!g) return;
    const ly = L.geoJSON(g, { renderer: rend, smoothFactor: 1.5, style: { color: '#059669', weight: 1.2, fillColor: '#34D399', fillOpacity: 0.15 } })
      .bindPopup('<b>🌲 ' + escapeHtml_(f.nombre_fundo || 'Fundo') + '</b><br>' + escapeHtml_([f.sector ? 'Sector ' + f.sector : '', f.sup_ha ? Number(f.sup_ha).toFixed(1) + ' ha' : ''].filter(Boolean).join(' · ')))
      .addTo(capa);
    try { centros.push({ c: ly.getBounds().getCenter(), n: f.nombre_fundo || '', ha: Number(f.sup_ha) || 0 }); } catch (e) {}
  });
  centros.sort((a, b) => b.ha - a.ha);
  const pintarEtq = () => {
    etq.clearLayers();
    if (!m.hasLayer(capa) || !m.hasLayer(etq) || m.getZoom() < SG_PPA_ZOOM_ETQ) return;
    const vis = m.getBounds();
    centros.filter(x => x.n && vis.contains(x.c)).slice(0, SG_PPA_MAX_ETQ).forEach(x =>
      L.tooltip({ permanent: true, direction: 'center', className: 'sg-ppa-etq-fundo', interactive: false }).setLatLng(x.c).setContent(escapeHtml_(x.n)).addTo(etq));
  };
  capa.addTo(m); etq.addTo(m);
  ctl.addOverlay(capa, '🌲 Fundos CMPC (' + fundos.length + ')');
  ctl.addOverlay(etq, '🏷️ Nombres de fundos (al acercar)');
  m.on('moveend zoomend overlayadd overlayremove', pintarEtq);
  pintarEtq();
}
function sgPpaMapaAcciones_(lista, area) {
  const div = document.getElementById('sg-ppa-mapa'); if (!div || !window.L) return;
  const m = L.map(div, { zoomControl: true, attributionControl: false }).setView([-38.2, -72.4], 7);
  const b = BASEMAPS.find(x => x.id === 'sat_sobrio') || BASEMAPS[0];
  L.tileLayer(b.url, b.options).addTo(m); if (b.overlayUrl) L.tileLayer(b.overlayUrl, b.overlayOptions).addTo(m);
  const marcas = {}, pts = [];
  lista.filter(f => f.lat != null && f.lng != null).forEach(f => {
    const a = state.ppa.porId.get(f.id_ppa) || {};
    const mk = L.circleMarker([f.lat, f.lng], { radius: 8, color: '#fff', weight: 2, fillColor: f.evidencia_ruta ? '#2563EB' : '#F59E0B', fillOpacity: 0.95 }).addTo(m);
    mk.bindPopup('<div class="sg-ppa-pop">' + (f.url && f.esImagen ? '<a href="' + escapeHtml_(f.url) + '" target="_blank" rel="noopener"><img src="' + escapeHtml_(f.url) + '" alt=""></a>' : '') +
      '<b>' + escapeHtml_(f.id_ppa) + ' · ' + escapeHtml_(a.accion || '') + '</b><br>📅 ' + ppaFechaTxt_(f.fecha) + ' · ' + SG_PPA_NUM(f.cantidad) + ' acción(es)' +
      (f.observacion ? '<br><i>' + escapeHtml_(f.observacion) + '</i>' : '') +
      '<br><a href="https://www.google.com/maps?q=' + f.lat + ',' + f.lng + '" target="_blank" rel="noopener">🧭 Abrir en Google Maps</a></div>', { maxWidth: 260 });
    marcas[f.id] = mk; pts.push([f.lat, f.lng]);
  });
  if (pts.length === 1) m.setView(pts[0], 15); else if (pts.length) m.fitBounds(pts, { padding: [30, 30], maxZoom: 15 });
  state.sg.ppaMapa = m; state.sg.ppaMarcas = marcas;
  setTimeout(() => { try { m.invalidateSize(); if (pts.length > 1) m.fitBounds(pts, { padding: [30, 30], maxZoom: 15 }); } catch (e) {} }, 150);
  const ctl = L.control.layers(null, null, { collapsed: false, position: 'topright' }).addTo(m);
  sgPpaCapasContexto_(m, area, ctl).catch(() => {});
}
function sgPpaEnfocarAvance_(id) {
  const mk = (state.sg.ppaMarcas || {})[id], m = state.sg.ppaMapa; if (!mk || !m) return;
  document.querySelectorAll('.sg-ppa-av.on').forEach(e => e.classList.remove('on'));
  const el = document.querySelector('.sg-ppa-av[data-sg-ppa-av="' + id + '"]'); if (el) el.classList.add('on');
  m.setView(mk.getLatLng(), Math.max(m.getZoom(), 15)); mk.openPopup();
}

/* ── 🏘️ Vista Comunas y copamiento ── */
function renderSgComunas_(soloLista) {
  const D = state.sg.datos, S = state.sg, cuerpo = document.getElementById('sg-cuerpo');
  const areas = Object.values(D.areas).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (S.area && !D.areas[S.area]) S.area = '';
  S.alcance = ''; S.estado = '';   // 22-10-2026: los filtros «Mostrar» y «Estado» ya no están en pantalla
  // Alcance (18-10-2026): '' = comunas de mi subgerencia · 'todas' = las ~103 con presencia CMPC (las de otra
  // subgerencia o sin área aparecen identificadas y atenuadas, para que el Subgerente vea cuáles tiene disponibles)
  const T = D.todas || [];
  const nMia = T.filter(x => x.alcance === 'mia').length, nOtra = T.filter(x => x.alcance === 'otra').length, nSin = T.filter(x => x.alcance === 'sin').length;
  const base = S.alcance === 'todas' && !S.area ? T : D.comunas.map(c => ({ c, alcance: 'mia', subgs: [] }));
  const delArea = S.area ? base.filter(x => D.areas[S.area].comunas.has(Number(x.c.id_comuna))) : base;
  const todasSinPrio = delArea.map(x => Object.assign(sgComuna_(x.c), { alcance: x.alcance, subgs: x.subgs }));
  // 19-10-2026: el filtro de PRIORIDAD va primero y admite varias a la vez (p. ej. Alta + Media); los conteos y
  // tarjetas de resumen se calculan sobre las comunas de las prioridades elegidas.
  S.prios = S.prios || [];
  const todas = S.prios.length ? todasSinPrio.filter(f => S.prios.includes(String(f.prio))) : todasSinPrio;
  const q = normalizarBusqueda_(S.q || '');
  const filas = todas.filter(f => (!S.estado || f.estado === S.estado) && (!q || normalizarBusqueda_(f.c.comuna).includes(q)))
    .sort((a, b) => ({ mia: 0, otra: 1, sin: 2 }[a.alcance] || 0) - ({ mia: 0, otra: 1, sin: 2 }[b.alcance] || 0) ||   // primero las de la subgerencia
      a.prio - b.prio || (b.nivel || 0) - (a.nivel || 0) || a.c.comuna.localeCompare(b.c.comuna, 'es'));
  const fmt = v => Number(v || 0).toLocaleString('es-CL', { maximumFractionDigits: 0 });
  const chip = (k, v, txt, n) => '<button class="sg-chip' + (S[k] === v ? ' on' : '') + '" data-sg-f="' + k + '|' + escapeHtml_(v) + '">' + txt + (n != null ? '<small>' + n + '</small>' : '') + '</button>';
  // 19-10-2026: sin promedio; una tarjeta por alerta (Normal · Amarilla · Roja) con su % y barra
  const tarjetaAlerta = (lbl, p, c) => '<div class="sg-al" style="--a:' + c + '"><span>' + lbl + '</span><b>' + fmt(p) + '%</b><i><em style="width:' + Math.min(100, p) + '%"></em></i></div>';
  const colEstado = { sin: '#DC2626', curso: '#D97706', ok: '#16A34A' };
  const lista = filas.map(f => {
    const n = prioInfo_(f.prio), col = colEstado[f.estado] || '#94A3B8';
    const est = f.estado === 'sin' ? '<span class="sg-estado sin">⛔ Sin iniciar</span>'
      : f.estado === 'ok' ? '<span class="sg-estado ok">✅ 3 escenarios</span>' : '<span class="sg-estado curso">🟠 En curso · falta ' + f.falta.join(', ') + '</span>';
    const usu = f.usuarios.length
      ? '👤 Trabajaron: ' + f.usuarios.slice(0, 4).map(u => '<b>' + escapeHtml_(u.nombre) + '</b> (' + u.n + ')').join(', ') + (f.usuarios.length > 4 ? ' y ' + (f.usuarios.length - 4) + ' más' : '')
      : '👤 Nadie ha trabajado aún en esta comuna';
    const ajena = f.alcance && f.alcance !== 'mia';
    // 19-10-2026: la torta de implementación va junto al nombre (aprovecha el espacio de la primera columna)
    return '<div class="sg-com' + (ajena ? ' ajena' : '') + '" style="--c:' + (ajena ? '#94A3B8' : col) + '">' +
      '<div class="sg-nom-impl"><div class="nom"><b>' + escapeHtml_(f.c.comuna) + (f.lista ? ' ✅' : '') + '</b>' +
        '<span class="prio-badge" style="background:' + n.color + ';color:' + n.texto + ';">Prioridad ' + n.nombre + (f.nivel != null ? ' · ' + fmtNivelPrio_(f.nivel) : '') + '</span>' +
        // Etiquetas: responsable y jefe (Comunas Prioritarias › 👥 Asignar responsables) y SIEMPRE el área de relacionamiento
        '<div class="sg-resp">' +
          (ajena ? (f.alcance === 'otra'
            ? '<span class="sg-etq otra" title="Esta comuna es de otra subgerencia">🔒 Subgerencia ' + escapeHtml_(f.subgs.map(aTitulo_).join(' / ') || '—') + '</span>'
            : '<span class="sg-etq sinarea" title="Sin área de relacionamiento: asígnala en Administración › Comunas por área">⚠️ Sin área asignada</span>') : '') +
          (f.responsable ? '<span class="sg-etq resp" title="Responsable de la comuna">👤 ' + escapeHtml_(f.responsable) + '</span>'
                         : '<span class="sg-etq vacio" title="Asígnalo en Comunas Prioritarias › 👥 Asignar responsables">👤 Sin responsable</span>') +
          // 19-10-2026: sin las etiquetas de Jefe de Área y Área de relacionamiento (siguen en el Excel y en el filtro Área)
        '</div></div>' + sgImplHtml_(f.c) + '</div>' +
      '<div class="sg-alertas" title="Nivel de copamiento por alerta sobre la zona de incendios del trienio">' +
        tarjetaAlerta('🟢 Normal', f.pN, '#16A34A') + tarjetaAlerta('🟡 Amarilla', f.pA, '#D97706') + tarjetaAlerta('🔴 Roja', f.pR, '#DC2626') + '</div>' +
      '<div>' + est + '<div class="sg-usu">' + usu + (f.grd ? '<br>🏛️ GRD: ' + escapeHtml_(f.grd) : '') + '</div>' +
        (ajena ? '' : '<button class="sg-ver-mapa" data-sg-mapa="' + f.c.id_comuna + '" title="Ver el copamiento de ' + escapeHtml_(f.c.comuna) + ' en el mapa (Normal, Amarilla y Roja)">🗺️ Ver copamiento en el mapa</button>') + '</div>' +
    '</div>';
  }).join('') || '<div class="tb-vacio">Sin comunas con este filtro.</div>';
  if (soloLista && document.getElementById('sg-lista')) {
    document.getElementById('sg-lista').innerHTML = lista;
    const kImpl = document.getElementById('sg-impl-kpi'); if (kImpl) kImpl.innerHTML = sgImplKpiHtml_(filas);
    const nCom = document.querySelector('#sg-n-comunas b'); if (nCom) nCom.textContent = filas.length;
    return;
  }
  const cuentaPrio = p => todasSinPrio.filter(f => String(f.prio) === p).length;
  const chipPrio = (p, txt) => '<button class="sg-chip' + (S.prios.includes(p) ? ' on' : '') + '" data-sg-prio="' + p + '">' + txt + '<small>' + cuentaPrio(p) + '</small></button>';
  const A = S.area ? D.areas[S.area] : null;
  const verTodas = S.alcance === 'todas' && !S.area;
  const subgTxt = sgModoAdmin_() && !sgSubgActiva_() ? 'las subgerencias' : 'tu subgerencia';
  cuerpo.innerHTML =
    // Prioridad primero (varias a la vez)
    '<div class="sg-chips sg-chips-prio"><span class="tit">Prioridad</span>' + chipPrio('1', '🔴 Alta') + chipPrio('2', '🟠 Media') + chipPrio('3', '🟢 Baja') +
      (S.prios.length ? '<button class="sg-chip" data-sg-prio="__todas__">✕ Todas</button>' : '') +
      '<span style="font-size:11px;color:var(--text-tertiary);margin-left:6px;">Puedes marcar varias (p. ej. Alta + Media)</span>' +
      // 22-10-2026: el filtro de comuna va en esta fila, a la derecha
      '<input id="sg-q" class="admin-search" placeholder="🔎 Filtro de comuna" title="Filtro de comuna" value="' + escapeHtml_(S.q || '') + '" style="max-width:220px;margin-left:auto;"></div>' +
    // 22-10-2026: sin la franja «N comunas con presencia CMPC · Mostrar», sin la fila «Estado» y sin la cabecera del área
    // elegida (pedido del usuario). El buscador pasa a la fila de Área.
    '<div class="sg-chips"><span class="tit">Área</span>' + chip('area', '', 'Todas', D.comunas.length) +
      areas.map(a => chip('area', a.k, escapeHtml_(aTitulo_(a.nombre)), a.comunas.size)).join('') +
      // 22-10-2026: sin las tarjetas de resumen; queda solo el N.º de comunas (junto al buscador)
      '<span class="sg-n-comunas" id="sg-n-comunas" title="Comunas' + (A ? ' del área' : verTodas ? ' mostradas (todas las CMPC)' : ' de la subgerencia') + ' con presencia CMPC">' +
        '🏘️ <b>' + filas.length + '</b> comuna(s)</span></div>' +
    '<div id="sg-impl-kpi">' + sgImplKpiHtml_(filas) + '</div>' +
    '<div class="sg-lista" id="sg-lista">' + lista + '</div>';
  state.sg.ultimoComunas = filas;
}

/** 🪜 Avance de la implementación (mismo bloque de Prevención › Implementación por comuna) sobre las comunas que dejan
 *  los filtros del Seguimiento (prioridad, área, búsqueda), solo las que están entre las 24 de implementación. */
function sgImplKpiHtml_(filas) {
  const D = state.sg.datos;
  if (!D || !D.etapas || typeof imKpiGlobalHtml_ !== 'function') return '';   // sin el SQL 124
  const vistos = new Set(), comunas = [];
  filas.filter(f => !f.alcance || f.alcance === 'mia').forEach(f => {
    const id = Number(f.c.id_comuna);
    if (D.implIds.has(id) && !vistos.has(id)) { vistos.add(id); comunas.push({ id, nombre: f.c.comuna }); }
  });
  if (!comunas.length) return '<div class="tb-vacio" style="padding:8px;">🪜 Ninguna de estas comunas está entre las comunas de implementación.</div>';
  const filtrado = state.sg.area || (state.sg.prios || []).length || state.sg.q;
  return imKpiGlobalHtml_(comunas, (id, k) => !!(D.etapas[id] && D.etapas[id][k]), filtrado ? ' · según los filtros' : '', true);
}

/** 🗺️ Ver el copamiento de la comuna en el mapa (interactivo): Planificador de Alertas en modo consulta,
 *  con las capas Normal, Amarilla y Roja encendidas, y un botón para volver al Seguimiento. */
function verCopamientoMapaSg_(idComuna) {
  const cm = (state.comunas || []).find(c => Number(c.id_comuna) === Number(idComuna));
  if (!cm) { mostrarToast_('Esta comuna no está habilitada en el sistema.'); return; }
  if (hayModoTrabajoActivo_()) { mostrarToast_('🔒 Termina o cancela ' + nombreModoTrabajo_() + ' antes de cambiar de comuna.'); return; }
  mostrarVista_('mapa', 'planificador');
  if (state.activeComunaId !== cm.id) seleccionarComuna_(cm.id);
  const encender = () => {
    const capas = {
      verde: [capaAlertaVerdeLayer, planificacionRecursosVerdeLayer],
      amarilla: [capaAlertaAmarillaLayer, planificacionRecursosAmarillaLayer],
      roja: [capaAlertaRojaLayer, planificacionRecursosRojaLayer],
    };
    Object.keys(capas).forEach(k => { state.alertaLayersOn[k] = true; capas[k].forEach(l => { if (!map.hasLayer(l)) l.addTo(map); }); });
    try { renderTab(state.activeTab || 'capas'); } catch (e) { /* panel cerrado */ }
  };
  setTimeout(encender, 400); setTimeout(encender, 1500);   // tras cargar la comuna y su planificación
  // Botón flotante para volver al tablero
  let b = document.getElementById('btn-volver-sg');
  if (!b) {
    b = document.createElement('button'); b.id = 'btn-volver-sg'; b.type = 'button';
    b.addEventListener('click', () => { b.style.display = 'none'; mostrarVista_('seguimiento'); });
    document.body.appendChild(b);
  }
  b.textContent = '← Volver a Seguimiento · ' + cm.comuna;
  b.style.display = '';
  mostrarToast_('🗺️ ' + cm.comuna + ': copamiento Normal · Amarilla · Roja. Clic en rutas y puntos para ver su detalle.');
}

/* ── 🌲 Vista Inicio de recursos ── */
function sgRecursosFiltrados_() {
  const D = state.sg.datos, S = state.sg, hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const todos = Object.values(D.areas).flatMap(a => a.rec.map(r => Object.assign({ _area: a }, r)));
  return todos.filter(r => {
    if (S.rArea && r._area.k !== S.rArea) return false;
    if (S.rTipo && r.tipo_recurso !== S.rTipo) return false;
    const d = sgFecha_(r.fecha_inicio_operacion), dias = d ? Math.round((d - hoy) / SG_DIA) : null;
    if (S.rPeriodo === 'iniciados' && !(d && dias <= 0)) return false;
    if (S.rPeriodo === '7' && !(d && dias > 0 && dias <= 7)) return false;
    if (S.rPeriodo === '30' && !(d && dias > 0 && dias <= 30)) return false;
    if (S.rPeriodo === 'futuro' && !(d && dias > 30)) return false;
    if (S.rPeriodo === 'sin' && d) return false;
    return true;
  }).sort((a, b) => (sgFecha_(a.fecha_inicio_operacion) || 9e15) - (sgFecha_(b.fecha_inicio_operacion) || 9e15) || compararTipoRecurso_(a.tipo_recurso, b.tipo_recurso));
}
function renderSgRecursos_() {
  const D = state.sg.datos, S = state.sg, cuerpo = document.getElementById('sg-cuerpo');
  const areas = Object.values(D.areas).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const base = Object.values(D.areas).flatMap(a => a.rec.map(r => Object.assign({ _area: a }, r))).filter(r => !S.rArea || r._area.k === S.rArea);
  const diasDe = r => { const d = sgFecha_(r.fecha_inicio_operacion); return d ? Math.round((d - hoy) / SG_DIA) : null; };
  const cnt = f => base.filter(f).length;
  const chip = (k, v, txt, n) => '<button class="sg-chip' + (S[k] === v ? ' on' : '') + '" data-sg-f="' + k + '|' + escapeHtml_(v) + '">' + txt + (n != null ? '<small>' + n + '</small>' : '') + '</button>';
  const tipos = [...new Set(base.map(r => r.tipo_recurso).filter(Boolean))].sort(compararTipoRecurso_);
  const lista = sgRecursosFiltrados_();
  const paleta = ['#2563EB', '#16A34A', '#D97706', '#7C3AED', '#DC2626', '#0891B2', '#DB2777', '#65A30D', '#EA580C', '#0F766E'];
  const colorArea = {}; areas.forEach((a, i) => { colorArea[a.k] = paleta[i % paleta.length]; });
  // Línea de tiempo: eje entre la primera y la última fecha de inicio (y hoy)
  const fechas = lista.map(r => sgFecha_(r.fecha_inicio_operacion)).filter(Boolean);
  let tl = '<div class="tb-vacio" style="padding:10px;">Sin fechas de inicio para graficar con este filtro.</div>';
  if (fechas.length) {
    const t0 = new Date(Math.min(hoy, ...fechas)); t0.setDate(1);
    const t1 = new Date(Math.max(hoy, ...fechas)); t1.setMonth(t1.getMonth() + 1, 1);
    const pos = d => ((d - t0) / (t1 - t0) * 100).toFixed(2) + '%';
    const meses = []; for (const m = new Date(t0); m <= t1; m.setMonth(m.getMonth() + 1)) meses.push(new Date(m));
    const carriles = S.rArea
      ? [...new Set(lista.map(r => r.tipo_recurso || 'Sin tipo'))].sort(compararTipoRecurso_).map(t => ({ lbl: aTitulo_(t), rs: lista.filter(r => (r.tipo_recurso || 'Sin tipo') === t) }))
      : areas.map(a => ({ lbl: aTitulo_(a.nombre), rs: lista.filter(r => r._area.k === a.k) })).filter(x => x.rs.length);
    tl = '<div class="sg-tl-eje">' + meses.map(m => '<span style="left:' + pos(m) + '">' + TURNOS_MESES[m.getMonth()].slice(0, 3) + ' ' + String(m.getFullYear()).slice(2) + '</span>').join('') + '</div>' +
      carriles.map(c => '<div class="sg-tl-fila"><div class="lbl" title="' + escapeHtml_(c.lbl) + '">' + escapeHtml_(c.lbl) + ' <small>' + c.rs.length + '</small></div><div class="pista">' +
        (hoy >= t0 && hoy <= t1 ? '<div class="sg-tl-hoy" style="left:' + pos(hoy) + '"></div>' : '') +
        c.rs.filter(r => sgFecha_(r.fecha_inicio_operacion)).map(r => '<span class="sg-tl-punto" style="left:' + pos(sgFecha_(r.fecha_inicio_operacion)) + ';background:' + (S.rArea ? plColorTipo_(r.tipo_recurso) : colorArea[r._area.k]) + ';" title="' +
          escapeHtml_(claveIdRecurso_(r) + ' · ' + aTitulo_(r.tipo_recurso || '') + ' · inicia ' + sgFechaTxt_(sgFecha_(r.fecha_inicio_operacion))) + '"></span>').join('') +
        '</div></div>').join('');
  }
  const estadoTxt = r => { const d = diasDe(r); return d == null ? '<span style="color:#B45309;font-weight:700;">❓ Sin fecha</span>' : d <= 0 ? '<span style="color:#16A34A;font-weight:700;">✅ Iniciado hace ' + (-d) + ' día(s)</span>' : '<span style="color:' + (d <= 7 ? '#DC2626' : '#2563EB') + ';font-weight:700;">⏳ Inicia en ' + d + ' día(s)</span>'; };
  cuerpo.innerHTML =
    '<div class="sg-chips"><span class="tit">Área</span>' + chip('rArea', '', 'Toda la subgerencia', Object.values(D.areas).reduce((s, a) => s + a.rec.length, 0)) +
      areas.map(a => chip('rArea', a.k, '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + colorArea[a.k] + ';margin-right:4px;"></span>' + escapeHtml_(aTitulo_(a.nombre)), a.rec.length)).join('') + '</div>' +
    '<div class="sg-chips"><span class="tit">Inicio</span>' +
      chip('rPeriodo', 'iniciados', '✅ Ya iniciados', cnt(r => { const d = diasDe(r); return d != null && d <= 0; })) +
      chip('rPeriodo', '7', '⏳ Próximos 7 días', cnt(r => { const d = diasDe(r); return d != null && d > 0 && d <= 7; })) +
      chip('rPeriodo', '30', '📅 Próximos 30 días', cnt(r => { const d = diasDe(r); return d != null && d > 0 && d <= 30; })) +
      chip('rPeriodo', 'futuro', '🗓️ Más adelante', cnt(r => { const d = diasDe(r); return d != null && d > 30; })) +
      chip('rPeriodo', 'sin', '❓ Sin fecha', cnt(r => diasDe(r) == null)) +
      '<select id="sg-rtipo" class="admin-search" style="margin-left:auto;max-width:210px;"><option value="">Todos los tipos</option>' +
        tipos.map(t => '<option value="' + escapeHtml_(t) + '"' + (S.rTipo === t ? ' selected' : '') + '>' + escapeHtml_(aTitulo_(t)) + '</option>').join('') + '</select></div>' +
    '<div class="sg-resumen">' +
      '<div><b>' + lista.length + '</b><span>recursos con este filtro</span></div>' +
      '<div style="--c:#16A34A"><b>' + lista.filter(r => { const d = diasDe(r); return d != null && d <= 0; }).length + '</b><span>✅ ya iniciados</span></div>' +
      '<div style="--c:#2563EB"><b>' + lista.filter(r => { const d = diasDe(r); return d != null && d > 0 && d <= 30; }).length + '</b><span>⏳ inician en 30 días</span></div>' +
      '<div style="--c:#B45309"><b>' + lista.filter(r => diasDe(r) == null).length + '</b><span>❓ sin fecha de inicio</span></div>' +
    '</div>' +
    '<div class="sg-graficos">' +
    '<div class="sg-tl"><div class="sg-sec" style="margin-top:0;">📅 Inicios de operación ' + (S.rArea ? 'por tipo · ' + escapeHtml_(aTitulo_(D.areas[S.rArea].nombre)) : 'por área') + ' <small>cada punto es un recurso · línea roja = hoy</small></div>' +
      '<div class="sg-tl-cuerpo">' + tl + '</div></div>' +
    '<div class="sg-tl"><div class="sg-sec" style="margin-top:0;">📈 Activación de recursos por quincena</div>' +
      '<p style="margin:-6px 0 8px;font-size:11.5px;color:var(--text-tertiary);">Barras: recursos que inician en cada quincena, por tipo · línea verde: % acumulado hasta el 100%' +
      (lista.length - lista.filter(r => sgFecha_(r.fecha_inicio_operacion)).length ? ' · ' + (lista.length - lista.filter(r => sgFecha_(r.fecha_inicio_operacion)).length) + ' sin fecha de inicio' : '') + '</p>' +
      '<div class="sg-graf-canvas"><canvas id="sg-chart-quincena"></canvas></div></div>' +
    '</div>' +
    '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Recurso</th><th>Tipo</th><th>Área</th><th>Inicio</th><th>Término</th><th>Estado</th></tr></thead><tbody>' +
      (lista.map(r => '<tr><td><b>📻 ' + escapeHtml_(claveIdRecurso_(r) || '—') + '</b></td><td>' + escapeHtml_(aTitulo_(r.tipo_recurso || '')) + '</td>' +
        '<td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + colorArea[r._area.k] + ';margin-right:5px;"></span>' + escapeHtml_(aTitulo_(r._area.nombre)) + '</td>' +
        '<td>' + sgFechaTxt_(sgFecha_(r.fecha_inicio_operacion)) + '</td><td>' + sgFechaTxt_(sgFecha_(r.fecha_termino_operacion)) + '</td><td>' + estadoTxt(r) + '</td></tr>').join('') ||
        '<tr><td colspan="6" style="padding:14px;color:var(--text-tertiary);">Sin recursos con este filtro.</td></tr>') +
    '</tbody></table></div>';
  // Gráfico: activación por quincena (igual al Tablero de Recursos): barras apiladas por tipo + % acumulado
  if (chartSgInicios) { chartSgInicios.destroy(); chartSgInicios = null; }
  if (chartSgActivacion) { chartSgActivacion.destroy(); chartSgActivacion = null; }
  const conFecha = lista.filter(r => sgFecha_(r.fecha_inicio_operacion));
  const canvas = document.getElementById('sg-chart-quincena');
  if (canvas && window.Chart && conFecha.length) {
    const fechasQ = conFecha.map(r => String(r.fecha_inicio_operacion).slice(0, 10)).sort();
    const quincenas = [];
    const hoyQ = tbHoyISO_();
    let q = tbQuincena_(hoyQ < fechasQ[0] ? hoyQ : fechasQ[0]); const ultima = tbQuincena_(fechasQ[fechasQ.length - 1]).key;
    for (let i = 0; i < 48; i++) { quincenas.push(q); if (q.key === ultima) break; q = tbQuincenaSiguiente_(q); }
    const recPorQ = {}; quincenas.forEach(x => { recPorQ[x.key] = []; });
    conFecha.forEach(r => { const k = tbQuincena_(r.fecha_inicio_operacion).key; (recPorQ[k] = recPorQ[k] || []).push(r); });
    const tiposQ = [...new Set(conFecha.map(r => r.tipo_recurso || 'Sin tipo'))].sort(compararTipoRecurso_);
    const oscuro = document.body.classList.contains('tema-oscuro');
    const txt = oscuro ? '#CBD5E1' : '#475569', grid = oscuro ? 'rgba(148,163,184,.15)' : 'rgba(15,23,42,.07)';
    let a = 0;
    const acumN = quincenas.map(x => (a += (recPorQ[x.key] || []).length));
    const total = lista.length;
    const acumulado = acumN.map(n => Math.round(1000 * n / total) / 10);
    const etiquetasPct = {
      id: 'sgEtiquetasPct',
      afterDatasetsDraw(chart) {
        const i = chart.data.datasets.length - 1, meta = chart.getDatasetMeta(i);
        if (!meta || meta.hidden) return;
        const ctx = chart.ctx; ctx.save();
        ctx.font = '700 11px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        meta.data.forEach((pt, k) => {
          const v = chart.data.datasets[i].data[k];
          if (k > 0 && v === chart.data.datasets[i].data[k - 1]) return;   // sin cambio: no se repite
          const t = (v > 0 && v < 10 ? v.toLocaleString('es-CL') : Math.round(v)) + '%';
          const w = ctx.measureText(t).width + 8, x = pt.x, y = pt.y - 8;
          ctx.fillStyle = oscuro ? 'rgba(15,23,42,.92)' : 'rgba(255,255,255,.95)';
          ctx.strokeStyle = '#16A34A'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - 16, w, 16, 6) : ctx.rect(x - w / 2, y - 16, w, 16); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#16A34A'; ctx.fillText(t, x, y - 2);
        });
        ctx.restore();
      },
    };
    chartSgInicios = new Chart(canvas, {
      plugins: [etiquetasPct],
      data: {
        labels: quincenas.map(x => x.label),
        datasets: tiposQ.map(t => ({
          type: 'bar', label: aTitulo_(t), stack: 'q', backgroundColor: plColorTipo_(t), borderRadius: 3, yAxisID: 'y',
          data: quincenas.map(x => (recPorQ[x.key] || []).filter(r => (r.tipo_recurso || 'Sin tipo') === t).length),
        })).concat([{ type: 'line', label: 'Activación acumulada (%)', data: acumulado, yAxisID: 'y2', borderColor: '#16A34A',
          backgroundColor: '#16A34A', borderWidth: 2.5, pointRadius: 4, pointBackgroundColor: oscuro ? '#E2E8F0' : '#0F172A', tension: 0.25, borderDash: [5, 4] }]),
      },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'bottom', labels: { color: txt, boxWidth: 12, font: { size: 11 } } },
          tooltip: { callbacks: {
            label: it => it.dataset.type === 'line' ? ' Activación acumulada: ' + it.parsed.y.toLocaleString('es-CL') + '% (' + acumN[it.dataIndex] + ' de ' + total + ')'
                                                    : ' ' + it.dataset.label + ': ' + it.parsed.y,
            footer: items => 'Se activan: ' + items.filter(i => i.dataset.type === 'bar').reduce((s, i) => s + i.parsed.y, 0) } },
        },
        layout: { padding: { top: 22 } },
        scales: {
          x: { stacked: true, ticks: { color: txt, font: { size: 11 } }, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, title: { display: true, text: 'Recursos que se activan', color: txt }, ticks: { color: txt, precision: 0 }, grid: { color: grid } },
          y2: { position: 'right', min: 0, max: 100, title: { display: true, text: 'Activación acumulada', color: txt }, ticks: { color: txt, callback: v => v + '%' }, grid: { display: false } },
        },
      },
    });
  }
  state.sg.ultimoRecursos = lista;
}

async function descargarSeguimiento_() {
  const D = state.sg.datos; if (!D) { mostrarToast_('No hay datos para descargar.'); return; }
  try {
    const XLSX = await tbCargarSheetJs_();
    const wb = XLSX.utils.book_new();
    const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
    // Las ~103 comunas CMPC, indicando si son de la subgerencia (18-10-2026)
    const baseX = D.todas || D.comunas.map(c => ({ c, alcance: 'mia', subgs: [] }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(baseX.map(x => Object.assign(sgComuna_(x.c), { alcance: x.alcance, subgs: x.subgs }))
      .sort((a, b) => (a.alcance === 'mia' ? 0 : 1) - (b.alcance === 'mia' ? 0 : 1) || a.prio - b.prio || a.c.comuna.localeCompare(b.c.comuna, 'es')).map(f => ({
      'Comuna': f.c.comuna,
      'Alcance': f.alcance === 'mia' ? 'De la subgerencia' : f.alcance === 'otra' ? 'Otra subgerencia (' + f.subgs.map(aTitulo_).join(' / ') + ')' : 'Sin área asignada',
      'Responsable': f.responsable, 'Jefe de Área': f.jefe, 'Área(s)': f.areas.map(aTitulo_).join(' / '), 'Prioridad': prioInfo_(f.prio).nombre, 'Nivel': f.nivel,
      'Copamiento Normal %': Math.round(f.pN), 'Copamiento Amarilla %': Math.round(f.pA), 'Copamiento Roja %': Math.round(f.pR),
      'Estado': f.estado === 'sin' ? 'Sin iniciar' : f.estado === 'ok' ? '3 escenarios' : 'En curso (falta ' + f.falta.join(', ') + ')',
      'Usuarios que trabajaron': f.usuarios.map(u => u.nombre + ' (' + u.n + ')').join(', '), 'GRD': f.grd, 'Lista': f.lista ? 'Sí' : 'No',
    }))), 'Comunas');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Object.values(D.areas).flatMap(a => a.rec.map(r => {
      const d = sgFecha_(r.fecha_inicio_operacion), dias = d ? Math.round((d - hoy) / SG_DIA) : null;
      return { 'Clave · ID': claveIdRecurso_(r), 'Tipo': aTitulo_(r.tipo_recurso || ''), 'Área': aTitulo_(a.nombre), 'Inicio': d ? d.toISOString().slice(0, 10) : '',
        'Término': (sgFecha_(r.fecha_termino_operacion) || { toISOString: () => '' }).toISOString().slice(0, 10),
        'Estado': dias == null ? 'Sin fecha' : dias <= 0 ? 'Iniciado' : 'Inicia en ' + dias + ' día(s)' };
    }))), 'Inicio de recursos');
    // Turnos: completitud del calendario (si ya se abrió la vista 📅 Turnos)
    const T = state.sg.ultimoTurnos;
    if (T) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(T.areas.flatMap(x => x.ev.map(i => ({
      'Periodo': T.P.nombre, 'Área': aTitulo_(x.a.nombre), 'Jefe de Área': x.a.jefes.join(', '), 'Clave · ID': claveIdRecurso_(i.r), 'Tipo': aTitulo_(i.r.tipo_recurso || ''),
      'Días que opera': i.operan, 'Días en turno': i.turnos, 'Máx. días libres seguidos': i.max,
      'Calendario': i.completo ? 'Completo' : 'Falta completar', 'Racha libre': i.max ? i.maxIni + ' a ' + i.maxFin : '',
    })))), 'Turnos');
    // Personas por área (si ya se abrió la vista 👥 Personas)
    const PA = state.sg.ultimoPersonas;
    if (PA) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(PA.map(x => ({
        'Área': aTitulo_(x.a.nombre), 'Tipo de recurso': state.sg.pTipo ? aTitulo_(state.sg.pTipo) : 'Todos', 'Jefe de Área': x.a.jefes.join(', '), 'Avance %': x.pct, 'Personas registradas': x.registradas, 'Personas esperadas': x.esperadas,
        'Recursos': x.recursos, 'Recursos completos': x.completos, 'Con titular': x.titulares, 'Curso Call Fire': x.callFire, 'Conductores': x.conductores,
        '1ª temporada': x.primera, 'Sin N° de personas': x.sinN,
      }))), 'Personas por área');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(PA.flatMap(x => x.faltan.map(f => ({
        'Área': aTitulo_(x.a.nombre), 'Clave · ID': claveIdRecurso_(f.r), 'Tipo': aTitulo_(f.r.tipo_recurso || ''), 'Registradas': f.n, 'N° personas': f.total || '', 'Titular': f.tit ? 'Sí' : 'No',
      })))), 'Personas faltantes');
    }
    // 📋 PPA por área y medidas vencidas / por vencer (si ya se abrió la vista PPA)
    const PP = state.sg.ultimoPpa;
    if (PP) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(PP.areas.map(x => ({
        'Área': aTitulo_(x.nombre), 'Total acciones': x.total, 'Por vencer': x.porVencer, 'Vencidas': x.vencidas,
        'Al día': x.alDia, 'Sin metas vencidas aún': x.sinExig, 'Acciones que debe llevar': ppaNum_(x.debe), 'De ellas, hechas antes de plazo': ppaNum_(x.adelanto), 'Acciones que lleva': ppaNum_(x.lleva),
        'Avance a la fecha %': x.pct,
      }))), 'PPA por área');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(PP.areas.flatMap(x => x.med.filter(m => m.vencida || m.porVencer).map(m => ({
        'Área': aTitulo_(x.nombre), 'ID': m.a.id_ppa, 'Acción': m.a.accion, 'Sector': m.a.sector || 'Toda el área', 'Grupo plan': m.a.grupo || '',
        'Estado': m.vencida ? 'Vencida' : 'Por vencer', 'Debe llevar a la fecha': ppaNum_(m.debe), 'Lleva': ppaNum_(m.av),
        'Faltan': ppaNum_(m.vencida ? m.falta : m.faltaMes),
      })))), 'PPA acciones');
    }
    // 🖥️ Uso del sistema (si ya se abrió la vista; SQL 197)
    const UU = state.sg.ultimoUso;
    if (UU) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(UU.areas.map(x => ({
        'Área': aTitulo_(x.a.nombre), 'Período (días)': UU.dias, 'Usuarios': x.us.length, 'Ingresaron': x.act, '% de uso': x.pct,
        'Sesiones': x.sesiones, 'Minutos de uso': Math.round(x.min), 'Cambios guardados': x.cambios,
      }))), 'Uso por área');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(UU.usuarios.map(u => ({
        'Usuario': u.nombre, 'Rol': u.rol, 'Áreas': (u.areas || []).map(aTitulo_).join(' / '), 'Estado': SG_USO_EST[sgUsoEstado_(u)].t,
        'Sesiones': u.sesiones, 'Días con uso': u.dias_activos, 'Minutos de uso': Math.round(Number(u.minutos || 0)), 'Cambios guardados': u.cambios,
        'Último ingreso': u.ultimo_acceso ? new Date(u.ultimo_acceso).toLocaleString('es-CL') : 'Nunca',
      }))), 'Uso por usuario');
    }
    // 🧑‍🤝‍🧑 Turnos de gestores del mes (si ya se abrió la vista): área × fechas sáb / dom / feriado con quién está de turno, y el detalle
    const GG = state.sg.ultimoGestores;
    if (GG) {
      const G = GG.G, mesTxt = sgGtMesTxt_(G.mes);
      const DIA_X = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
      const colDia = x => DIA_X[x.dow] + ' ' + String(x.d).padStart(2, '0') + '-' + G.mes.slice(5, 7) + (x.fer ? ' 🎉' : '');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(GG.areas.map(x => {
        const fila = { 'Mes': mesTxt, 'Área': aTitulo_(x.a.nombre) };
        G.dias.filter(d => d.prog).forEach(d => { const l = x.deTurno[d.f] || []; fila[colDia(d)] = l.length ? l.map(o => o.g.nombre + (o.t && o.t.horario ? ' (' + o.t.horario + ')' : '')).join(' / ') : 'SIN TURNO'; });
        fila['Fechas sin turno'] = x.prog - x.cub;
        return fila;
      })), 'Turnos gestores');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(GG.areas.flatMap(x => x.gs.flatMap(o => G.dias.filter(d => G.turnos[o.g.id + '|' + d.f]).map(d => {
        const t = G.turnos[o.g.id + '|' + d.f];
        return { 'Fecha': d.f, 'Día': ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][d.dow], 'Feriado': d.fer, 'Área': aTitulo_(x.a.nombre),
          'Código': o.g.codigo || '', 'Gestor': o.g.nombre || '', 'Rol': o.g.rol || '', 'Teléfono': o.g.telefono || '',
          'Estado': (TG_ESTADOS[t.estado] || { t: t.estado }).t, 'Horario': t.horario || '', 'Observación': t.observacion || '' };
      })))), 'Turnos gestores detalle');
    }
    XLSX.writeFile(wb, 'seguimiento_subgerencia_' + tbHoyISO_() + '.xlsx');
    mostrarToast_('✅ Seguimiento descargado.');
  } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
}

