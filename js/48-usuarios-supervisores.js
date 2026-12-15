/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 👷 USUARIOS DE SUPERVISORES (Administración, solo Administrador) — 13-12-2026, SQL 230
 * Pedido del usuario: separar Usuarios en 3 vistas (👥 Usuarios Copamiento Territorial · 🔑 Usuarios de Recursos CMPC · 👷 Usuarios de
 * Supervisores) y registrar aquí el RUT de cada cuenta de Supervisor de empresa (EESS), para que la App Prevención lo cargue sola en
 * «Quién recibe» al entregar GPS (gps_supervisores_empresas lo entrega desde el SQL 230).
 *   · Supervisor = Visor + perfil_supervisor (empresa) + perfil_areas (SQL 195). El RUT vive en perfil_supervisor_rut (solo la lee el
 *     Administrador) y se guarda con la RPC asignar_rut_supervisor (valida el dígito verificador).
 *   · Crear / editar la cuenta sigue en el formulario de usuarios (js/30, abrirModalUsuario_), que también tiene el campo RUT (#u-sup-rut).
 *   · Agrupado por empresa; al final las empresas del catálogo SIN supervisor. Excel con lo que se ve.
 * ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
state.supv = { q: '', empresa: '', soloSinRut: false, editados: {} };

/** RUT del supervisor: vacío vale (se borra); si viene, válido y con cuerpo de 6 a 8 dígitos (igual que ins_rut_valido_ del SQL 216). */
function supRutValidar_(s) {
  const r = grRut_(s);   // js/06: limpia, valida el dígito verificador y da formato 12.345.678-5
  if (!r.ok) return r;
  const cuerpo = String(r.v || '').replace(/[^0-9K]/gi, '').slice(0, -1);
  if (r.v && (cuerpo.length < 6 || cuerpo.length > 8)) return { ok: false, v: r.v, msg: 'RUT con largo inválido' };
  return r;
}
/** Mensaje bajo el campo RUT del formulario de usuario (js/30). */
function supRutMsgModal_() {
  const i = document.getElementById('u-sup-rut'), m = document.getElementById('u-sup-rut-msg'); if (!i || !m) return;
  const v = i.value.trim();
  if (!v) { m.textContent = 'Sin RUT: en la entrega de GPS habrá que escribirlo.'; m.style.color = 'var(--text-tertiary)'; return; }
  const r = supRutValidar_(v);
  m.textContent = r.ok ? '✅ RUT válido · ' + r.v : '❌ ' + r.msg; m.style.color = r.ok ? '#15803D' : '#DC2626';
}
document.addEventListener('DOMContentLoaded', () => {
  const i = document.getElementById('u-sup-rut'); if (i) i.addEventListener('input', supRutMsgModal_);
});

/** Lee cuentas (Edge Function admin-usuarios), marcas de Supervisor, RUT, teléfonos y empresas. Deja state.usuarios / state.supPorPerfil
 *  al día para que el formulario de usuario (js/30) funcione igual que desde 👥 Usuarios Copamiento Territorial. */
async function supvCargar_() {
  const { data, error } = await supabaseClient.functions.invoke('admin-usuarios', { body: { action: 'listar' } });
  if (error || !data || !data.ok) throw new Error(await mensajeErrorEdgeFunction_(data, error));
  state.usuarios = data.usuarios || [];
  state.supPorPerfil = {}; state.supEmpresaPorPerfil = {};
  const { data: su, error: eSu } = await supabaseClient.from('perfil_supervisor').select('perfil_id, empresa_id, empresas(nombre)');
  if (eSu) throw new Error(eSu.message + (/does not exist|schema cache/i.test(eSu.message) ? ' (¿se ejecutó el SQL 195?)' : ''));
  (su || []).forEach(x => { state.supPorPerfil[x.perfil_id] = x.empresa_id; state.supEmpresaPorPerfil[x.perfil_id] = (x.empresas && x.empresas.nombre) || ''; });
  state.usuarios.forEach(u => { if (state.supPorPerfil[u.id] && u.perfil === 'Visor') u.perfil = PERFIL_SUP; });
  // RUT (SQL 230): sin la tabla, la vista funciona y avisa
  state.supRutPorPerfil = {}; state.supv.faltaSql = false;
  const { data: rs, error: eR } = await supabaseClient.from('perfil_supervisor_rut').select('perfil_id, rut');
  if (eR) state.supv.faltaSql = true; else (rs || []).forEach(x => { state.supRutPorPerfil[x.perfil_id] = x.rut; });
  // Teléfono (SQL 137): la lista de la Edge Function no lo trae
  const ids = Object.keys(state.supPorPerfil);
  state.supv.tel = {};
  if (ids.length) {
    const { data: tf } = await supabaseClient.from('perfiles').select('id, telefono').in('id', ids);
    (tf || []).forEach(x => { if (x.telefono) state.supv.tel[x.id] = x.telefono; });
  }
  const { data: em } = await supabaseClient.from('empresas').select('id, nombre, activo').order('nombre');
  state.supv.empresas = (em || []).filter(e => e.activo !== false);
  state.supv.editados = {};
}

async function adminSeccionUsuariosSupervisores_(c, sinRecargar) {
  const S = state.supv;
  if (!sinRecargar || !S.empresas) {
    c.innerHTML = adminHead_('👷 Usuarios · Supervisores EESS', 'Cargando…');
    try { await supvCargar_(); }
    catch (e) { c.innerHTML = adminHead_('👷 Usuarios · Supervisores EESS', 'Supervisores de empresa (EESS)') + '<div class="layer-empty-msg">No se pudo cargar: ' + escapeHtml_(e.message || String(e)) + '</div>'; return; }   // xss-ok: mensaje con escapeHtml_
  }
  const sups = state.usuarios.filter(u => u.perfil === PERFIL_SUP).map(u => Object.assign(u, {
    _emp: state.supEmpresaPorPerfil[u.id] || '—', _empId: state.supPorPerfil[u.id] || '', _rut: state.supRutPorPerfil[u.id] || '', _tel: u.telefono || S.tel[u.id] || '' }));
  const render = () => {
    const q = normalizarBusqueda_(S.q || '');
    const lista = sups.filter(u => (!S.empresa || u._empId === S.empresa) && (!S.soloSinRut || !u._rut) &&
      (!q || normalizarBusqueda_([u.nombre_completo, u.email, u._emp, u._rut].join(' ')).includes(q)));
    const conRut = sups.filter(u => u._rut).length, act = sups.filter(u => u.estado === 'activo').length;
    const empConSup = new Set(sups.filter(u => u.estado === 'activo').map(u => u._empId));
    const sinSup = S.empresas.filter(e => !empConSup.has(e.id));
    const nEd = Object.keys(S.editados).length;
    c.innerHTML = adminHead_('👷 Usuarios · Supervisores EESS', 'Supervisores de empresa (EESS): empresa, áreas y RUT. El RUT se propone solo en «Quién recibe» al entregar GPS en la App Prevención.',
      '<input id="supv-q" class="admin-search" placeholder="Buscar por nombre, correo, empresa o RUT…" value="' + escapeHtml_(S.q) + '">' +
      '<select id="supv-emp" class="admin-search" style="min-width:0;max-width:230px;"><option value="">Todas las empresas</option>' +
        S.empresas.map(e => '<option value="' + escapeHtml_(e.id) + '"' + (e.id === S.empresa ? ' selected' : '') + '>' + escapeHtml_(e.nombre) +   // xss-ok: condición del selected; textos con escapeHtml_
          ' (' + sups.filter(u => u._empId === e.id).length + ')</option>').join('') + '</select>' +   // xss-ok: número
      '<span class="admin-count">' + lista.length + ' de ' + sups.length + '</span>' + densToggle_() +
      '<button class="popup-btn" id="supv-excel" style="padding:9px 12px;" title="Descargar a Excel los supervisores que se ven">⬇️ Excel</button>' +
      '<button class="btn-primary" id="supv-nuevo" style="padding:9px 14px;">+ Nuevo supervisor</button>') +
      (S.faltaSql ? '<div class="layer-empty-msg" style="border-left:4px solid #F59E0B;margin-bottom:10px;">⚠️ Falta ejecutar <b>230_rut_supervisores_empresa.sql</b> en Supabase: hasta entonces no se puede guardar el RUT.</div>' : '') +
      '<div class="adm-kpis">' +
      admKpi_('👷', '#FEF9C3', 'Supervisores', sups.length, { click: '', activo: !S.soloSinRut }) +
      admKpi_('🪪', '#DCFCE7', 'Con RUT', conRut) +
      admKpi_('⚠️', '#FEE2E2', 'Sin RUT', sups.length - conRut, { click: 'sinrut', activo: S.soloSinRut }) +
      admKpi_('🏢', '#E0E7FF', 'Empresas con supervisor', empConSup.size + ' / ' + S.empresas.length) +
      admKpi_('✅', '#DCFCE7', 'Activos / Inactivos', act + ' / ' + (sups.length - act)) +
      '</div>' +
      '<div class="admin-table-wrap"><table class="admin-table dens-' + state.admDensidad + '"><thead><tr><th>Supervisor</th><th>Teléfono</th><th>Áreas</th><th style="min-width:190px;">RUT</th><th>Estado</th><th></th></tr></thead><tbody id="supv-tbody"></tbody></table></div>' +
      (nEd ? '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;"><button class="popup-btn" id="supv-desc">Descartar cambios</button>' +
        '<button class="btn-primary" id="supv-guardar-todo">💾 Guardar ' + nEd + ' RUT</button></div>' : '') +   // xss-ok: número
      (sinSup.length && !S.empresa ? '<div style="margin-top:14px;font-size:12px;color:var(--text-secondary);line-height:1.6;"><b>🏢 Empresas sin supervisor activo (' + sinSup.length + '):</b> ' +
        escapeHtml_(sinSup.map(e => e.nombre).join(' · ')) + '<br><span style="color:var(--text-tertiary);">En la entrega de GPS de estas empresas hay que escribir los datos de quien recibe.</span></div>' : '');
    let html = '';
    const porEmp = {};
    lista.forEach(u => { (porEmp[u._emp] = porEmp[u._emp] || []).push(u); });
    Object.keys(porEmp).sort((a, b) => a.localeCompare(b, 'es')).forEach(emp => {
      const g = porEmp[emp];
      html += grupoRow_(emp, g.length, 6);
      g.sort((a, b) => String(a.nombre_completo).localeCompare(String(b.nombre_completo), 'es')).forEach(u => {
        const ed = S.editados[u.id], val = ed != null ? ed : u._rut, chk = val ? supRutValidar_(val) : { ok: true, v: '' };
        const areas = (u.area_ids || []).map(aTitulo_).sort((a, b) => a.localeCompare(b, 'es')).join(', ') || '—';
        html += '<tr' + (ed != null ? ' style="background:#FFFBEB;"' : '') + '><td><div class="cell-persona">' + avatar_(u.nombre_completo) + '<div><div class="cp-nombre">' + escapeHtml_(u.nombre_completo) +
            '</div><div class="cp-sub">' + escapeHtml_(u.email) + (u.cargo ? ' · ' + escapeHtml_(u.cargo) : '') + '</div></div></div></td>' +
          '<td style="font-size:12px;">' + (u._tel ? escapeHtml_(u._tel) : '<span style="color:var(--text-tertiary);">—</span>') + '</td>' +
          '<td style="font-size:11.5px;font-weight:600;color:#0F766E;max-width:220px;">' + escapeHtml_(areas) + '</td>' +
          '<td><div style="display:flex;gap:5px;align-items:center;"><input class="admin-search" data-supv-rut="' + escapeHtml_(u.id) + '" value="' + escapeHtml_(val) +
            '" placeholder="12.345.678-9" autocomplete="off" style="min-width:0;width:135px;padding:6px 8px;' + (chk.ok ? '' : 'border-color:#DC2626;') + '"' + (S.faltaSql ? ' disabled' : '') + '>' +
            (ed != null ? '<button class="popup-btn" data-supv-g="' + escapeHtml_(u.id) + '" style="padding:5px 8px;" title="Guardar este RUT">💾</button>' : '') + '</div>' +
            '<div style="font-size:10.5px;margin-top:2px;color:' + (!val ? '#B45309' : chk.ok ? '#15803D' : '#DC2626') + ';" data-supv-msg="' + escapeHtml_(u.id) + '">' +
            escapeHtml_(!val ? 'Sin RUT' : chk.ok ? (ed != null ? 'Sin guardar · ' + chk.v : '✅ Registrado') : '❌ ' + chk.msg) + '</div></td>' +
          '<td>' + (u.estado === 'activo' ? '<span class="bdg bdg-ok">Activo</span>' : '<span class="bdg bdg-off">Inactivo</span>') + '</td>' +
          '<td class="acciones-cell"><span class="act-btns">' + actBtn_('editar', 'data-supv-e="' + escapeHtml_(u.id) + '"') +
            actBtn_('clave', 'data-supv-k="' + escapeHtml_(u.id) + '"') +
            actBtn_(u.estado === 'activo' ? 'desactivar' : 'activar', 'data-supv-s="' + escapeHtml_(u.id) + '"') + '</span></td></tr>';
      });
    });
    document.getElementById('supv-tbody').innerHTML = html || '<tr><td colspan="6" style="padding:14px;color:var(--text-tertiary);">' +
      (sups.length ? 'Sin resultados con estos filtros.' : 'Aún no hay Supervisores de empresa. Créalos con «+ Nuevo supervisor».') + '</td></tr>';
    enlazar();
  };
  const usuario = id => state.usuarios.find(x => x.id === id);
  const guardar = async ids => {
    const malos = ids.filter(id => !supRutValidar_(S.editados[id]).ok);
    if (malos.length) { mostrarToast_('Hay ' + malos.length + ' RUT no válido(s): corrígelos o déjalos vacíos.'); return; }
    let ok = 0; const errores = [];
    for (const id of ids) {
      const v = supRutValidar_(S.editados[id]).v;
      const { error } = await supabaseClient.rpc('asignar_rut_supervisor', { p_perfil: id, p_rut: v || null });
      if (error) { errores.push(((usuario(id) || {}).nombre_completo || id) + ': ' + error.message); continue; }
      state.supRutPorPerfil[id] = v; const u = usuario(id); if (u) u._rut = v;
      delete S.editados[id]; ok++;
    }
    if (errores.length) alert('⚠️ No se guardaron ' + errores.length + ' RUT:\n' + errores.join('\n') + (errores.some(e => /function|does not exist|schema cache/i.test(e)) ? '\n(¿Se ejecutó el SQL 230?)' : ''));
    if (ok) mostrarToast_('✅ ' + ok + ' RUT guardado(s): se proponen al entregar GPS.');
    render();
  };
  const enlazar = () => {
    const iq = document.getElementById('supv-q');
    let t; iq.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { S.q = iq.value; render(); const i = document.getElementById('supv-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); });
    document.getElementById('supv-emp').addEventListener('change', e => { S.empresa = e.target.value; render(); });
    c.querySelectorAll('[data-kpi]').forEach(k => k.addEventListener('click', () => { S.soloSinRut = k.dataset.kpi === 'sinrut'; render(); }));
    bindDensidad_(c, render);
    document.getElementById('supv-nuevo').addEventListener('click', () => {
      abrirModalUsuario_(null);
      document.getElementById('user-modal-sub').textContent = 'Crea la cuenta de un Supervisor de empresa (EESS)';
      document.getElementById('u-perfil').value = PERFIL_SUP;
      actualizarVisibilidadComunasSegunPerfil_();
    });
    document.getElementById('supv-excel').addEventListener('click', () => supvExcel_(sups.filter(u => (!S.empresa || u._empId === S.empresa) && (!S.soloSinRut || !u._rut))));
    c.querySelectorAll('[data-supv-rut]').forEach(i => {
      i.addEventListener('input', () => {
        const id = i.dataset.supvRut, u = usuario(id), v = i.value.trim();
        const habia = S.editados[id] != null;
        if (v === ((u && u._rut) || '')) delete S.editados[id]; else S.editados[id] = v;
        if (habia !== (S.editados[id] != null)) { const pos = i.selectionStart; render(); const n = c.querySelector('[data-supv-rut="' + CSS.escape(id) + '"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } return; }
        const r = v ? supRutValidar_(v) : { ok: true, v: '' }, m = c.querySelector('[data-supv-msg="' + CSS.escape(id) + '"]');
        i.style.borderColor = r.ok ? '' : '#DC2626';
        if (m) { m.textContent = !v ? 'Sin RUT' : r.ok ? 'Sin guardar · ' + r.v : '❌ ' + r.msg; m.style.color = !v ? '#B45309' : r.ok ? '#15803D' : '#DC2626'; }
      });
      i.addEventListener('keydown', e => { if (e.key === 'Enter' && S.editados[i.dataset.supvRut] != null) guardar([i.dataset.supvRut]); });
    });
    c.querySelectorAll('[data-supv-g]').forEach(b => b.addEventListener('click', () => guardar([b.dataset.supvG])));
    const gt = document.getElementById('supv-guardar-todo'); if (gt) gt.addEventListener('click', () => guardar(Object.keys(S.editados)));
    const ds = document.getElementById('supv-desc'); if (ds) ds.addEventListener('click', () => { S.editados = {}; render(); });
    c.querySelectorAll('[data-supv-e]').forEach(b => b.addEventListener('click', () => abrirModalUsuario_(usuario(b.dataset.supvE))));
    c.querySelectorAll('[data-supv-k]').forEach(b => b.addEventListener('click', () => { const u = usuario(b.dataset.supvK); if (u) resetearClaveUsuario_(u.id, u.email); }));
    c.querySelectorAll('[data-supv-s]').forEach(b => b.addEventListener('click', () => { const u = usuario(b.dataset.supvS); if (u) toggleEstadoUsuario_(u.id, u.estado); }));
  };
  render();
}

async function supvExcel_(lista) {
  if (!lista.length) { mostrarToast_('No hay supervisores para descargar con estos filtros.'); return; }
  const filas = lista.slice().sort((a, b) => a._emp.localeCompare(b._emp, 'es') || String(a.nombre_completo).localeCompare(String(b.nombre_completo), 'es')).map(u => ({
    'Empresa': u._emp, 'Nombre': u.nombre_completo || '', 'RUT': u._rut || '', 'Correo': u.email || '', 'Teléfono': u._tel || '', 'Cargo': u.cargo || '',
    'Áreas': (u.area_ids || []).map(aTitulo_).join(', '), 'Estado': u.estado === 'activo' ? 'Activo' : 'Inactivo' }));
  try {
    const XLSX = await tbCargarSheetJs_();
    const wb = XLSX.utils.book_new(), ws = XLSX.utils.json_to_sheet(filas);
    ws['!cols'] = [22, 30, 14, 32, 16, 18, 40, 9].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, 'Supervisores');
    XLSX.writeFile(wb, 'supervisores_empresa_' + fechaISO_(new Date()) + '.xlsx');
    mostrarToast_('✅ Descargados ' + lista.length + ' supervisor(es).');
  } catch (e) { mostrarToast_('No se pudo generar el Excel: ' + (e.message || e)); }
}
