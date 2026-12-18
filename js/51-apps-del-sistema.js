/* ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * 📲 APPS Y MANUALES (Administración, solo Administrador) — 15-12-2026
 * Pedido del usuario: un apartado con todas las apps del sistema para compartir el enlace y un manual de instalación muy fácil.
 *   · APPS_SISTEMA = ÚNICA lista de apps. La usan esta vista y el generador de manuales (herramientas/generar_manuales_apps.js).
 *   · Manual de cada app = instalar.html en su carpeta (GENERADO, no editar a mano): página pública con pasos y dibujos, sin datos ni claves.
 *   · Lo que se comparte es el MANUAL (instala y desde ahí se abre la app). El mensaje nunca lleva usuario ni clave: eso se envía
 *     desde cada vista de Usuarios.
 *   · Código QR hecho aquí mismo (apsQr_, sin librerías ni servicios externos).
 *   · App nueva = una entrada aquí + sus textos en el generador + correrlo + su carpeta en preparar_github.ps1.
 * ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
const APS_SITIO = 'https://www.copamientoterritorial.cl/';
const APPS_SISTEMA = [
  { id: 'bitacora', carpeta: 'app-bitacora', nombre: 'Bitácora', ico: '📋', color: '#0F5132',
    para: 'Brigadas y vigías, supervisores de empresa y gestores',
    sirve: 'Abrir la jornada, registrar actividades con fotos y cerrar el día.',
    entra: 'Usuario y clave que entrega el Administrador. Supervisores y gestores entran con su correo.',
    mensaje: 'Entra con el usuario y la clave que te entregaron.',
    cuentas: { seccion: 'usuariosRecursos', texto: '🔑 Crear usuario' } },
  { id: 'prevencion', carpeta: 'app-prevencion', nombre: 'Prevención Territorial', ico: '🛡️', color: '#1E3A8A',
    para: 'Jefes de Área, GRT, Subgerentes y demás usuarios de la plataforma',
    sirve: 'Registrar acciones del PPA en terreno y ver recursos, copamiento y meteorología.',
    entra: 'El mismo correo y clave de Copamiento Territorial.',
    mensaje: 'Entra con el mismo correo y clave que usas en Copamiento Territorial.',
    cuentas: { seccion: 'usuarios', texto: '👥 Crear usuario' } },
  { id: 'patrullaje', carpeta: 'app-patrullero', nombre: 'Patrullaje Territorial', ico: '🚓', color: '#1D4ED8',
    para: 'Patrulleros de municipalidades y otras instituciones',
    sirve: 'Patrullar una ruta con GPS y reportar lo que se encuentra en el camino.',
    entra: 'Sin clave: pide acceso con su teléfono y el GRD de su comuna lo aprueba.',
    mensaje: 'No necesitas clave: escribe tus datos, toca «Solicitar acceso» y espera la aprobación de tu comuna.',
    cuentas: { seccion: 'usuariosPatrullaje', texto: '📱 Ver solicitudes' } },
  { id: 'bosques', carpeta: 'app-bosques', nombre: 'Monitor de Bosque', ico: '🌳', color: '#15803D',
    para: 'Monitores de los bosques recreativos',
    sirve: 'Anotar las visitas, avisar problemas con foto y revisar el bosque.',
    entra: 'Crea su cuenta en la app y el Administrador la aprueba, o usa el usuario y clave que le entregan.',
    mensaje: 'Entra con el usuario y la clave que te entregaron, o toca «Crear mi cuenta» y espera la aprobación.',
    cuentas: { seccion: 'usuariosMonitores', texto: '🌳 Usuarios y QR de registro' } },
  { id: 'agricultores', carpeta: 'app-agricultores', nombre: 'Agricultores Malleco', ico: '🌾', color: '#4D7C0F',
    para: 'Asociación de Agricultores Malleco',
    sirve: 'Registrar visitas y actividades con los agricultores, también sin señal.',
    entra: 'El mismo correo y clave de Copamiento Territorial.',
    mensaje: 'Entra con el mismo correo y clave que usas en Copamiento Territorial.',
    cuentas: { seccion: 'usuarios', texto: '👥 Crear usuario' } }
];
// Páginas que se usan en el computador: no se instalan, basta el enlace
const APS_PAGINAS = [
  { id: 'web', ruta: '', nombre: 'Copamiento Territorial', ico: '🗺️', color: '#1E3A8A', para: 'Todos los usuarios de la plataforma', entra: 'Correo y clave personales.' },
  { id: 'central', ruta: 'gestioncentral/', nombre: 'Gestión Central', ico: '🚛', color: '#166534', para: 'Central de Transporte CMPC', entra: 'Correo y clave personales.' }
];
const apsUrlApp_ = a => APS_SITIO + (a.carpeta ? a.carpeta + '/app.html' : a.ruta);
const apsUrlManual_ = a => APS_SITIO + a.carpeta + '/instalar.html';

/** Mensaje listo para WhatsApp o correo (los * son negritas en WhatsApp). Sin claves. */
function apsMensaje_(a) {
  if (!a.carpeta) return a.ico + ' *' + a.nombre + '*\nÁbrelo en tu computador, en Chrome o Edge:\n' + apsUrlApp_(a) + '\n\nEntra con tu correo y tu clave.';
  return a.ico + ' *App ' + a.nombre + '*\n\nInstálala en tu celular, son 2 minutos:\n' + apsUrlManual_(a) +
    '\n\n1. Abre el enlace en tu celular.\n2. Sigue los pasos con dibujos para instalarla.\n3. ' + a.mensaje + '\n\nGuarda este mensaje.';
}

/* ── Código QR (modo byte, corrección M, versiones 1 a 6 = hasta 106 caracteres). Devuelve una matriz de 0 / 1. ── */
function apsQr_(texto) {
  const datos = Array.from(new TextEncoder().encode(texto));
  const T = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]];   // [corrección por bloque, bloques, datos por bloque]
  let v = 1; while (v <= 6 && datos.length + 2 > T[v][1] * T[v][2]) v++;
  if (v > 6) throw new Error('Enlace demasiado largo para el código QR');
  const nEc = T[v][0], nBl = T[v][1], nDat = T[v][2], cap = nBl * nDat;
  // 1) Bits: modo, largo, datos, término y relleno
  const bits = []; const pon = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  pon(4, 4); pon(datos.length, 8); datos.forEach(b => pon(b, 8));
  for (let i = 0; i < 4 && bits.length < cap * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const cod = []; for (let i = 0; i < bits.length; i += 8) cod.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; cod.length < cap; i++) cod.push(i % 2 ? 0x11 : 0xEC);
  // 2) Corrección de errores (Reed-Solomon en GF(256))
  const ex = [], lg = []; for (let i = 0, x = 1; i < 255; i++) { ex[i] = x; lg[x] = i; x <<= 1; if (x > 255) x ^= 0x11D; }
  const mul = (a, b) => a && b ? ex[(lg[a] + lg[b]) % 255] : 0;
  let gen = [1]; for (let i = 0; i < nEc; i++) { const g = gen.concat(0); gen.forEach((c, k) => { g[k + 1] ^= mul(c, ex[i]); }); gen = g; }
  const bl = [], ec = [];
  for (let b = 0; b < nBl; b++) {
    const d = cod.slice(b * nDat, (b + 1) * nDat), r = d.concat(Array(nEc).fill(0));
    for (let i = 0; i < nDat; i++) { const f = r[i]; if (f) gen.forEach((c, k) => { r[i + k] ^= mul(c, f); }); }
    bl.push(d); ec.push(r.slice(nDat));
  }
  const fin = []; for (let i = 0; i < nDat; i++) bl.forEach(d => fin.push(d[i])); for (let i = 0; i < nEc; i++) ec.forEach(e => fin.push(e[i]));
  // 3) Figuras fijas
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => Array(n).fill(0)), fijo = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (x, y, val) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = val ? 1 : 0; fijo[y][x] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([cx, cy]) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); } });
  if (v > 1) { const p = n - 7; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(p + dx, p + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  const formato = k => {
    let r = k; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
    const f = ((k << 10) | r) ^ 0x5412, b = i => (f >> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, b(i));
    set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, b(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, b(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, b(i));
    set(8, n - 8, 1);
  };
  formato(0);
  // 4) Datos en zigzag
  let i = 0;
  for (let der = n - 1; der >= 1; der -= 2) {
    if (der === 6) der = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = der - j, y = ((der + 1) & 2) === 0 ? n - 1 - k : k;
      if (!fijo[y][x] && i < fin.length * 8) { m[y][x] = (fin[i >> 3] >> (7 - (i & 7))) & 1; i++; }
    }
  }
  // 5) Máscara con menor penalización
  const MASC = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2 === 0,
    (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const aplicar = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fijo[y][x] && MASC[k](x, y)) m[y][x] ^= 1; };
  const pena = () => {
    let p = 0, osc = 0;
    const lineas = m.map(f => f.join('')).concat(m.map((_, x) => m.map(f => f[x]).join('')));
    lineas.forEach(l => { (l.match(/0{5,}|1{5,}/g) || []).forEach(s => { p += s.length - 2; }); p += 40 * ((l.match(/(?=10111010000|00001011101)/g) || []).length); });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { osc += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3; }
    return p + 10 * Math.floor(Math.abs(osc * 20 / (n * n) - 10));
  };
  let mejor = 0, min = Infinity;
  for (let k = 0; k < 8; k++) { aplicar(k); formato(k); const p = pena(); if (p < min) { min = p; mejor = k; } aplicar(k); }
  aplicar(mejor); formato(mejor);
  return m;
}
/** QR como SVG (borde blanco de 4 módulos, que necesitan las cámaras). */
function apsQrSvg_(texto) {
  const m = apsQr_(texto), n = m.length + 8;
  let d = ''; m.forEach((f, y) => f.forEach((b, x) => { if (b) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z'; }));
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="Código QR"><path fill="#fff" d="M0 0h' + n + 'v' + n + 'H0z"/><path fill="#000" d="' + d + '"/></svg>';   // xss-ok: solo números
}

/* ── Vista ── */
async function apsCopiar_(t, aviso) {
  try { await navigator.clipboard.writeText(t); mostrarToast_(aviso); } catch (e) { prompt('Copia el texto:', t); }
}
async function adminSeccionApps_(c) {
  const wa = a => 'https://wa.me/?text=' + encodeURIComponent(apsMensaje_(a));
  const tarjeta = a => '<article class="aps-card" style="--c:' + colorSeguro_(a.color) + '" data-aps="' + escapeHtml_(a.id) + '">' +
    '<div class="aps-cab"><img src="' + escapeHtml_(a.carpeta) + '/icon-192.png" alt=""><div><h3>' + escapeHtml_(a.nombre) + '</h3><p>' + escapeHtml_(a.sirve) + '</p></div></div>' +
    '<div class="aps-aviso" hidden>⚠️ Esta app aún no está publicada en el sitio. Espera a publicarla antes de compartir el enlace.</div>' +
    '<dl><dt>Para quién</dt><dd>' + escapeHtml_(a.para) + '</dd><dt>Cómo entra</dt><dd>' + escapeHtml_(a.entra) + '</dd></dl>' +
    '<a class="aps-wa" target="_blank" rel="noopener" href="' + escapeHtml_(wa(a)) + '">💬 Enviar por WhatsApp</a>' +
    '<div class="aps-btns"><button class="popup-btn" data-aps-a="mensaje">📋 Copiar mensaje</button><button class="popup-btn" data-aps-a="qr">🔳 Código QR</button>' +
      '<a class="popup-btn" target="_blank" rel="noopener" href="' + escapeHtml_(a.carpeta) + '/instalar.html">📖 Ver manual</a>' +
      '<a class="popup-btn" target="_blank" rel="noopener" href="' + escapeHtml_(a.carpeta) + '/instalar.html?imprimir=1">🖨️ Imprimir manual</a></div>' +
    '<div class="aps-pie"><button data-aps-a="enlace" title="Copiar solo el enlace directo a la app, para quien ya sabe instalarla">🔗 Copiar enlace directo</button>' +
      '<button data-aps-a="cuentas">' + escapeHtml_(a.cuentas.texto) + ' ›</button></div></article>';
  const pagina = a => '<div class="aps-pag" style="--c:' + colorSeguro_(a.color) + '" data-aps="' + escapeHtml_(a.id) + '"><span class="aps-pag-ico">' + escapeHtml_(a.ico) + '</span>' +
    '<div class="aps-pag-t"><b>' + escapeHtml_(a.nombre) + '</b><small>' + escapeHtml_(a.para) + '. ' + escapeHtml_(a.entra) + '</small><code>' + escapeHtml_(apsUrlApp_(a).replace(/^https:\/\/|\/$/g, '')) + '</code></div>' +
    '<div class="aps-btns"><a class="popup-btn" target="_blank" rel="noopener" href="' + escapeHtml_(wa(a)) + '">💬 WhatsApp</a><button class="popup-btn" data-aps-a="mensaje">📋 Copiar mensaje</button>' +
    '<button class="popup-btn" data-aps-a="enlace">🔗 Copiar enlace</button></div></div>';
  c.innerHTML = adminHead_('📲 Apps y manuales', 'Envía a cada persona la app que necesita. El mensaje lleva un manual con dibujos que la guía hasta dejarla instalada.') +
    '<ol class="aps-pasos"><li><b>Crea su cuenta</b>, si la app la necesita.</li><li><b>Envía la app</b> por WhatsApp, correo o código QR.</li><li><b>Envía su usuario y clave</b> desde la vista de Usuarios. Este mensaje no los lleva.</li></ol>' +
    '<div class="aps-grid">' + APPS_SISTEMA.map(tarjeta).join('') + '</div>' +   // xss-ok: tarjeta() escapa todo
    '<h3 class="aps-sub">💻 Páginas para usar en el computador</h3><p class="aps-nota">No se instalan: basta con abrir el enlace.</p>' + APS_PAGINAS.map(pagina).join('');   // xss-ok: pagina() escapa todo
  c.querySelectorAll('[data-aps-a]').forEach(b => b.addEventListener('click', () => {
    const id = b.closest('[data-aps]').dataset.aps, a = APPS_SISTEMA.concat(APS_PAGINAS).find(x => x.id === id), q = b.dataset.apsA;
    if (q === 'mensaje') apsCopiar_(apsMensaje_(a), '📋 Mensaje copiado: pégalo en WhatsApp o en un correo');
    else if (q === 'enlace') apsCopiar_(apsUrlApp_(a), '🔗 Enlace copiado');
    else if (q === 'cuentas') cargarSeccionAdmin_(a.cuentas.seccion);
    else if (q === 'qr') apsVerQr_(a);
  }));
  // Aviso en la tarjeta si la carpeta de la app todavía no está en el sitio
  APPS_SISTEMA.forEach(async a => {
    try {
      const r = await fetch(a.carpeta + '/instalar.html', { method: 'HEAD', cache: 'no-store' });
      const av = r.status === 404 && c.querySelector('[data-aps="' + a.id + '"] .aps-aviso');
      if (av) av.hidden = false;
    } catch (e) { /* sin señal: no se avisa */ }
  });
}

/** Código QR del manual: mostrar en pantalla (reuniones, capacitaciones) o descargar para un afiche. */
function apsVerQr_(a) {
  const ov = urOverlay_(), url = apsUrlManual_(a);
  ov.innerHTML = '<div class="modal-card aps-qr" style="max-width:420px;"><h3>' + escapeHtml_(a.ico + ' ' + a.nombre) + '</h3><p>Apunta la cámara del celular a este código y toca el enlace que aparece.</p>' +
    '<div class="aps-qr-img">' + apsQrSvg_(url) + '</div><code>' + escapeHtml_(url.replace('https://', '')) + '</code>' +   // xss-ok: SVG generado con números
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:center;margin-top:14px;"><button class="btn-secondary" data-cerrar>Cerrar</button><button class="btn-primary" id="aps-qr-png">⬇️ Descargar imagen</button></div></div>';
  ov.classList.add('show');
  ov.querySelector('[data-cerrar]').addEventListener('click', () => ov.classList.remove('show'));
  ov.querySelector('#aps-qr-png').addEventListener('click', () => apsQrPng_(a));
}
/** op (opcional): { url, sub, archivo } para otro código de la misma app (p. ej. el QR de registro de js/50). */
async function apsQrPng_(a, op) {
  const o = Object.assign({ url: apsUrlManual_(a), sub: 'Instálala en tu celular', archivo: 'qr_app_' + a.id + '.png' }, op);
  const m = apsQr_(o.url), W = 900, cv = document.createElement('canvas'); cv.width = W; cv.height = 1120;
  const g = cv.getContext('2d'), mod = Math.floor(720 / m.length), x0 = Math.round((W - mod * m.length) / 2), y0 = 250;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, cv.height);
  g.fillStyle = a.color; g.fillRect(0, 0, W, 190);
  const img = new Image(); img.src = a.carpeta + '/icon-192.png';
  try { await img.decode(); g.drawImage(img, 40, 35, 120, 120); } catch (e) { /* sin ícono */ }
  g.fillStyle = '#fff'; g.textBaseline = 'middle';
  g.font = '800 52px Inter, Arial, sans-serif'; g.fillText(a.nombre, 190, 75, 670);
  g.font = '500 30px Inter, Arial, sans-serif'; g.fillText(o.sub, 190, 130, 670);
  g.fillStyle = '#000'; m.forEach((f, y) => f.forEach((b, x) => { if (b) g.fillRect(x0 + x * mod, y0 + y * mod, mod, mod); }));
  g.fillStyle = '#0F172A'; g.textAlign = 'center';
  g.font = '700 34px Inter, Arial, sans-serif'; g.fillText('Apunta la cámara del celular al código', W / 2, 1025);
  g.fillStyle = '#475569'; g.font = '400 25px Inter, Arial, sans-serif'; g.fillText(o.url.replace('https://', ''), W / 2, 1072, 840);
  const l = document.createElement('a'); l.href = cv.toDataURL('image/png'); l.download = o.archivo; l.click();
  mostrarToast_('✅ Imagen descargada');
}
