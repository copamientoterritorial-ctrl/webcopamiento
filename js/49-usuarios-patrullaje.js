/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 📱 USUARIOS · APPS PATRULLAJE (Administración, solo Administrador) — 14-12-2026
 * Pedido del usuario: consolidar los usuarios en 4 vistas (Copamiento Territorial · Recursos Relac. · Supervisores EESS · Apps Patrullaje)
 * y que los patrulleros APROBADOS POR EL GRD (🛰️ Monitor de Patrullaje › 📱 Patrulleros, SQL 210) también aparezcan aquí.
 *   · Fuente: RPC app_gestion_patrulleros(NULL) (SQL 210; el Administrador recibe todas las comunas) = solicitudes pendientes + cuentas
 *     (`app_usuarios`) con sesiones, último GPS y rutas asignadas. Quién aprobó: `app_usuarios.aprobado_por` → nombresPerfiles_ (js/07).
 *   · Aprobar / rechazar / suspender / reactivar: las mismas funciones del Monitor (monResolverSolicitud_, monActivarCuenta_ en js/45).
 *   · ✏️ Editar y «+ Nuevo patrullero» (con clave, para «Ya tengo cuenta» de la app, SQL 215): modal de js/03 (abrirModalPatrulleroApp_).
 *   · Reemplaza a la antigua sección «📱 Patrulleros App» (data-seccion appPatrulleros, que ahora abre esta vista).
 * ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
state.upat = { q: '', comuna: '', inst: '', estado: '', soloPend: false, datos: null };

async function upatCargar_() {
  const S = state.upat;
  const { data, error } = await supabaseClient.rpc('app_gestion_patrulleros', { p_comuna: null });
  if (error) {
    // Sin el SQL 210: solo las cuentas, leídas directo (el Administrador puede leer app_usuarios, SQL 122)
    const { data: us, error: e2 } = await supabaseClient.from('app_usuarios').select('id, nombre, telefono, institucion, comuna_id, activo, ultimo_acceso, creado_en').order('nombre');
    if (e2) throw new Error(error.message);
    S.datos = { solicitudes: [], usuarios: (us || []).map(u => Object.assign({}, u, { comuna: nombreComuna_(u.comuna_id) })), sin210: true };
  } else S.datos = data || { solicitudes: [], usuarios: [] };
  // Quién aprobó cada cuenta (aprobado_por, SQL 210): no viene en la RPC
  S.aprob = {};
  const { data: ap } = await supabaseClient.from('app_usuarios').select('id, aprobado_por, aprobado_en');
  (ap || []).forEach(x => { if (x.aprobado_por) S.aprob[x.id] = { por: x.aprobado_por, en: x.aprobado_en }; });
  const ids = [...new Set(Object.values(S.aprob).map(x => x.por))];
  S.nombres = ids.length && typeof nombresPerfiles_ === 'function' ? await nombresPerfiles_(ids) : {};
}

/** Origen de la cuenta: aprobada en la app por el GRD / Administrador, o creada a mano en la web (cuenta con clave). */
function upatOrigen_(u) {
  const a = state.upat.aprob[u.id];
  if (!a) return { t: '🛠️ Creada en la web', s: '' };
  return { t: '✅ Aprobada por ' + (state.upat.nombres[a.por] || 'GRD'), s: a.en ? new Date(a.en).toLocaleDateString('es-CL') : '' };
}

async function adminSeccionUsuariosPatrullaje_(c, sinRecargar) {
  const S = state.upat;
  if (!sinRecargar || !S.datos) {
    c.innerHTML = adminHead_('📱 Usuarios Apps Patrullaje', 'Cargando…');
    try { await upatCargar_(); }
    catch (e) { c.innerHTML = adminHead_('📱 Usuarios Apps Patrullaje', 'Cuentas de la App de Patrullaje') + '<div class="layer-empty-msg">No se pudo cargar: ' + escapeHtml_(e.message || String(e)) + '</div>'; return; }   // xss-ok: mensaje con escapeHtml_
  }
  const D = S.datos, us = D.usuarios || [], sol = D.solicitudes || [];
  const comunas = [...new Set(us.map(u => u.comuna).concat(sol.map(s => s.comuna)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const insts = [...new Set(us.map(u => u.institucion).concat(sol.map(s => s.institucion)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const fh = ts => ts ? new Date(ts).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const filtra = x => (!S.comuna || x.comuna === S.comuna) && (!S.inst || x.institucion === S.inst);
  const render = () => {
    const q = normalizarBusqueda_(S.q || '');
    const busca = x => !q || normalizarBusqueda_([x.nombre, x.telefono, x.institucion, x.comuna, x.rut].join(' ')).includes(q);
    const solV = sol.filter(s => filtra(s) && busca(s));
    const lista = S.soloPend ? [] : us.filter(u => filtra(u) && busca(u) && (!S.estado || (S.estado === 'activa') === !!u.activo));
    const act = us.filter(u => u.activo).length, grd = us.filter(u => S.aprob[u.id]).length;
    const hoy = us.filter(u => u.visto && Date.now() - new Date(u.visto).getTime() < 24 * 3600000).length;
    const opc = (v, sel, txt) => '<option value="' + escapeHtml_(v) + '"' + (v === sel ? ' selected' : '') + '>' + escapeHtml_(txt) + '</option>';   // xss-ok: condición del selected; textos con escapeHtml_
    c.innerHTML = adminHead_('📱 Usuarios Apps Patrullaje',
      'Cuentas de la App de Patrullaje. Las que aprueba el GRD en 🛰️ Monitor de Patrullaje › 📱 Patrulleros aparecen aquí solas; también puedes aprobarlas, suspenderlas o crear una cuenta con clave.',
      '<input id="upat-q" class="admin-search" placeholder="Buscar por nombre, teléfono, institución…" value="' + escapeHtml_(S.q) + '">' +
      '<select id="upat-com" class="admin-search" style="min-width:0;max-width:180px;"><option value="">Todas las comunas</option>' + comunas.map(x => opc(x, S.comuna, x)).join('') + '</select>' +
      '<select id="upat-inst" class="admin-search" style="min-width:0;max-width:200px;"><option value="">Todas las instituciones</option>' + insts.map(x => opc(x, S.inst, x)).join('') + '</select>' +
      '<select id="upat-est" class="admin-search" style="min-width:0;max-width:150px;">' + opc('', S.estado, 'Todos los estados') + opc('activa', S.estado, 'Activas') + opc('suspendida', S.estado, 'Suspendidas') + '</select>' +
      '<span class="admin-count">' + lista.length + ' de ' + us.length + '</span>' + densToggle_() +
      '<button class="popup-btn" id="upat-excel" style="padding:9px 12px;" title="Descargar a Excel las cuentas que se ven">⬇️ Excel</button>' +
      '<button class="btn-primary" id="upat-nuevo" style="padding:9px 14px;" title="Cuenta con teléfono y clave («Ya tengo cuenta» en la app)">+ Nuevo patrullero</button>') +
      (D.sin210 ? '<div class="layer-empty-msg" style="border-left:4px solid #F59E0B;margin-bottom:10px;">⚠️ Falta el SQL 210 en Supabase: no se ven las solicitudes ni quién aprobó.</div>' : '') +
      '<div class="adm-kpis">' +
      admKpi_('📱', '#E0E7FF', 'Cuentas', us.length, { click: '', activo: !S.soloPend && !S.estado }) +
      admKpi_('✅', '#DCFCE7', 'Activas / Suspendidas', act + ' / ' + (us.length - act)) +   // xss-ok: números
      admKpi_('⏳', '#FEF3C7', 'Solicitudes pendientes', sol.length, { click: 'pend', activo: S.soloPend }) +
      admKpi_('🏛️', '#F3E8FF', 'Aprobadas por GRD / Admin', grd) +
      admKpi_('📡', '#DBEAFE', 'Con GPS en 24 h', hoy) +
      '</div>' +
      (solV.length ? '<section class="seg-card" style="margin-bottom:12px;"><h3 style="margin:0 0 6px;">⏳ Solicitudes de acceso (' + solV.length + ')</h3>' +
        '<p class="sem-nota">Lo normal es que las apruebe el GRD de la comuna después de llamar al número. Al aprobar, la app de ese teléfono entra sola (sin clave).</p>' +
        '<div class="admin-table-wrap"><table class="admin-table dens-' + state.admDensidad + '"><thead><tr><th>Fecha</th><th>Nombre</th><th>Teléfono</th><th>Institución</th><th>Comuna</th><th></th></tr></thead><tbody>' +
        solV.map(s => '<tr><td style="white-space:nowrap;">' + escapeHtml_(fh(s.creado_en)) + '</td><td><b>' + escapeHtml_(s.nombre) + '</b>' + (s.rut ? '<br><small>' + escapeHtml_(s.rut) + '</small>' : '') +   // xss-ok: todos los valores con escapeHtml_
          (s.existe ? '<br><small class="mon-tag">Ya tenía cuenta: se reemplaza su teléfono</small>' : '') + '</td><td>' + escapeHtml_(s.telefono) + '</td>' +
          '<td>' + escapeHtml_(s.institucion || '') + '</td><td>' + escapeHtml_(s.comuna || '') + '</td>' +
          '<td style="white-space:nowrap;"><button class="turnos-btn mon-ok" data-upat-ok="' + escapeHtml_(s.id) + '">✅ Aprobar</button> ' +
          '<button class="turnos-btn" data-upat-no="' + escapeHtml_(s.id) + '">✕ Rechazar</button></td></tr>').join('') + '</tbody></table></div></section>' : '') +
      (S.soloPend ? (solV.length ? '' : '<div class="layer-empty-msg">No hay solicitudes pendientes.</div>') :
      '<div class="admin-table-wrap"><table class="admin-table dens-' + state.admDensidad + '"><thead><tr><th>Patrullero</th><th>Institución</th><th>Origen</th><th>Estado</th><th>Último GPS</th><th>Ruta</th><th></th></tr></thead><tbody id="upat-tbody"></tbody></table></div>');
    const tb = document.getElementById('upat-tbody');
    if (tb) {
      let html = '';
      const porCom = {};
      lista.forEach(u => { (porCom[u.comuna || 'Sin comuna'] = porCom[u.comuna || 'Sin comuna'] || []).push(u); });
      Object.keys(porCom).sort((a, b) => a.localeCompare(b, 'es')).forEach(com => {
        const g = porCom[com];
        html += grupoRow_(com, g.length, 7);
        g.sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es')).forEach(u => {
          const o = upatOrigen_(u);
          html += '<tr><td><div class="cell-persona">' + avatar_(u.nombre || '?') + '<div><div class="cp-nombre">' + escapeHtml_(u.nombre || '—') + '</div>' +
              '<div class="cp-sub">📞 ' + escapeHtml_(u.telefono || '') + '</div></div></div></td>' +
            '<td style="font-size:12px;">' + escapeHtml_(u.institucion || '—') + '</td>' +
            '<td style="font-size:11.5px;">' + escapeHtml_(o.t) + (o.s ? '<br><small style="color:var(--text-tertiary);">' + escapeHtml_(o.s) + '</small>' : '') + '</td>' +
            '<td>' + (u.activo ? '<span class="bdg bdg-ok">Activa</span>' + (u.sesiones === 0 ? '<br><small style="color:var(--text-tertiary);">sin teléfono vinculado</small>' : '') : '<span class="bdg bdg-off">Suspendida</span>') + '</td>' +   // xss-ok: textos fijos
            '<td style="font-size:12px;white-space:nowrap;">' + escapeHtml_(u.visto ? monHace_(u.visto) : 'sin señal') + '</td>' +
            '<td style="text-align:center;">' + (u.rutas ? '🛣️ ' + Number(u.rutas) : '—') + '</td>' +   // xss-ok: número
            '<td class="acciones-cell"><span class="act-btns">' + actBtn_('editar', 'data-upat-e="' + escapeHtml_(u.id) + '"') +
              actBtn_(u.activo ? 'desactivar' : 'activar', 'data-upat-s="' + escapeHtml_(u.id) + '" data-on="' + (u.activo ? '0' : '1') + '"') + '</span></td></tr>';
        });
      });
      tb.innerHTML = html || '<tr><td colspan="7" style="padding:14px;color:var(--text-tertiary);">' + (us.length ? 'Sin resultados con estos filtros.' : 'Aún no hay cuentas de la App de Patrullaje.') + '</td></tr>';
    }
    enlazar(lista);
  };
  const recargar = () => adminSeccionUsuariosPatrullaje_(c);
  const enlazar = lista => {
    const iq = document.getElementById('upat-q');
    let t; iq.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { S.q = iq.value; render(); const i = document.getElementById('upat-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); });
    document.getElementById('upat-com').addEventListener('change', e => { S.comuna = e.target.value; render(); });
    document.getElementById('upat-inst').addEventListener('change', e => { S.inst = e.target.value; render(); });
    document.getElementById('upat-est').addEventListener('change', e => { S.estado = e.target.value; S.soloPend = false; render(); });
    c.querySelectorAll('[data-kpi]').forEach(k => k.addEventListener('click', () => { S.soloPend = k.dataset.kpi === 'pend'; if (!S.soloPend) S.estado = ''; render(); }));
    bindDensidad_(c, render);
    document.getElementById('upat-nuevo').addEventListener('click', () => abrirModalPatrulleroApp_());
    document.getElementById('upat-excel').addEventListener('click', () => upatExcel_(lista));
    c.querySelectorAll('[data-upat-ok]').forEach(b => b.addEventListener('click', async () => { b.disabled = true; if (await monResolverSolicitud_(b.dataset.upatOk, true)) recargar(); else b.disabled = false; }));
    c.querySelectorAll('[data-upat-no]').forEach(b => b.addEventListener('click', async () => {
      const motivo = prompt('Motivo del rechazo (lo verá el patrullero en la app):', 'No pudimos validar el número');
      if (motivo === null) return;
      if (await monResolverSolicitud_(b.dataset.upatNo, false, motivo)) recargar();
    }));
    c.querySelectorAll('[data-upat-e]').forEach(b => b.addEventListener('click', () => abrirModalPatrulleroApp_(b.dataset.upatE)));
    c.querySelectorAll('[data-upat-s]').forEach(b => b.addEventListener('click', async () => { if (await monActivarCuenta_(b.dataset.upatS, b.dataset.on === '1')) recargar(); }));
  };
  render();
}

async function upatExcel_(lista) {
  if (!lista.length) { mostrarToast_('No hay cuentas para descargar con estos filtros.'); return; }
  const filas = lista.map(u => {
    const a = state.upat.aprob[u.id];
    return { 'Comuna': u.comuna || '', 'Nombre': u.nombre || '', 'Teléfono': u.telefono || '', 'Institución': u.institucion || '',
      'Estado': u.activo ? 'Activa' : 'Suspendida', 'Origen': a ? 'Aprobada en la app' : 'Creada en la web',
      'Aprobada por': a ? (state.upat.nombres[a.por] || '') : '', 'Aprobada el': a && a.en ? new Date(a.en).toLocaleDateString('es-CL') : '',
      'Último GPS': u.visto ? new Date(u.visto).toLocaleString('es-CL') : '', 'Rutas asignadas': Number(u.rutas) || 0 };
  }).sort((a, b) => a['Comuna'].localeCompare(b['Comuna'], 'es') || a['Nombre'].localeCompare(b['Nombre'], 'es'));
  try {
    const XLSX = await tbCargarSheetJs_();
    const wb = XLSX.utils.book_new(), ws = XLSX.utils.json_to_sheet(filas);
    ws['!cols'] = [18, 30, 15, 28, 11, 18, 26, 12, 18, 9].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, 'Apps Patrullaje');
    XLSX.writeFile(wb, 'usuarios_app_patrullaje_' + fechaISO_(new Date()) + '.xlsx');
    mostrarToast_('✅ Descargadas ' + lista.length + ' cuenta(s).');
  } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
}
