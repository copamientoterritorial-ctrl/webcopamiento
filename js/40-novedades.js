/* ==================== 🆕 NOVEDADES DEL SISTEMA (16-11-2026) ====================
 * Al ingresar, cada usuario ve UNA VEZ las novedades nuevas que le aplican a su perfil (claves de ayPerfil_(): admin, subgerente, grt,
 * jefe, grd, visor, asoc). Lo visto se guarda por usuario en el navegador (localStorage `novedades_vistas_<id usuario>`); en otro equipo
 * se muestran otra vez. Para avisar algo nuevo: agregar una entrada AL INICIO de NOVEDADES con un `id` nuevo (no reutilizar ids).
 *   { id, fecha, titulo, items: [{ ico, t (título), d (detalle, HTML simple), perfiles: [...] }] }  — sin `perfiles` = todos.
 * Se pueden volver a ver con «🆕 Novedades» (botón del encabezado de Ayuda, abrirNovedades_(true)). */
const NOVEDADES = [
  {
    id: '2026-12-18-alertas-gps', fecha: '18-12-2026', titulo: '🚨 Alertas GPS: velocidad y GPS sin señal',
    items: [
      { ico: '🚨', t: 'Nuevo: 🛰️ Monitor de Patrullaje › Alertas GPS', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'sup'],
        d: 'Los GPS de los recursos en el mapa, actualizados cada minuto. Se avisa (con sonido 🔔) cuando un recurso pasa de <b>80 km/h</b> o cuando un GPS asignado se corta yendo en ruta y no envía señal por más de 30 minutos (un vehículo estacionado no avisa). ' +
           'Toca una alerta para ver dónde fue y su recorrido; con <b>✅ Atender</b> queda registrado quién la revisó y un comentario. Ves los recursos de tus áreas.' },
      { ico: '⚙️', t: 'Límites editables', perfiles: ['admin'],
        d: 'Con <b>⚙️ Límites</b> cambias la velocidad máxima y los minutos sin señal para todos los recursos, sin tocar el sistema.' }
    ]
  },
  {
    id: '2026-12-18-monitores-jornadas', fecha: '18-12-2026', titulo: 'Monitores de bosque: jornadas, calendario, presencia y un mapa nuevo',
    items: [
      { ico: '📅', t: 'Calendario de turno de cada monitor', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En 🌳 Bosque Recreativo › 👷 Monitores › <b>✅ Jornadas, presencia y pago</b> (y en Administración › Monitores de bosque) el botón <b>📅 Calendario</b> carga sus días de turno: por días de la semana, feriados y sin pasar de las jornadas asignadas. Quedan en 📅 Turnos y en el Tablero de Recursos.' },
      { ico: '✅', t: 'Validar jornadas: turno, registros y presencia', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Por día se ve si estaba de turno, qué registró en la app y si su ubicación cae a menos de 500 m del bosque. ✅ Validar / ✖ Rechazar (con motivo) y el monto a pagar = jornadas validadas × valor de la jornada. Con ⬇️ Excel.' },
      { ico: '🌳', t: 'Bosque vigente y con monitor', perfiles: ['admin'],
        d: 'En 🛠️ Mantenedor cada bosque tiene <b>Vigente / No vigente</b> y <b>Con monitor / Sin monitor</b>. Solo los vigentes y con monitor se pueden asignar a un monitor (también en el QR). Cada monitor tiene <b>jornadas asignadas</b> y <b>valor de la jornada</b>.' },
      { ico: '🗺️', t: 'Mapa de los bosques renovado', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Pinchos que se agrandan o achican (📍+ / 📍−), fundos CMPC con nombre y código al acercarse, límites de área y sector, 🏠 ver todo, lupa, 🔎 ir a una coordenada y ⛶ ampliar en una ventana grande. El color del pincho es su estado y los <b>activos para monitor</b> llevan una onda suave.' },
      { ico: '✅', t: 'Bosques por estado: Vigente / No vigente', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'El tablero ya no se arma por administración (queda como antecedente en la ficha y el Excel). Nuevo filtro <b>Estado</b>: parte siempre en <b>Vigentes</b>; cámbialo a No vigentes o Todos.' },
      { ico: '📱', t: 'App Monitor de Bosque 1.4.0', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'El monitor ve <b>📅 Mis turnos</b> y si hoy está de turno; la app guarda dónde estaba al anotar cada grupo y se ve más compacta.' }
    ]
  },
  {
    id: '2026-12-17-claves-radiales-nuevas', fecha: '17-12-2026', titulo: 'Los recursos de Relacionamiento tienen ID y clave radial nuevos',
    items: [
      { ico: '📻', t: 'Claves nuevas en todo el sistema', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'grd', 'visor'],
        d: 'Ejemplo: <b>AV7.5</b> (VCAM-0705) ahora es <b>AV 5.5</b> (VCAM-CAS-0505). Se ven así en el mapa, Turnos, Gestión de Recursos, Tablero, Bitácora, GPS y las apps. Los turnos, las rutas, las personas y lo registrado siguen con cada recurso.' },
      { ico: '📄', t: 'Planillas Excel anteriores', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En Gestión de Recursos, una planilla con el <b>ID anterior</b> se cruza sola con el recurso correcto, pero su clave radial antigua no se aplica. Descarga una planilla nueva para trabajar con las claves vigentes.' }
    ]
  },
  {
    id: '2026-12-17-monitores-qr', fecha: '17-12-2026', titulo: 'Los monitores de bosque crean su propia cuenta con un código QR',
    items: [
      { ico: '🔳', t: 'Administración › Usuarios › Monitores de bosque › QR de registro', perfiles: ['admin'],
        d: 'El monitor apunta su celular al código, escribe sus datos, elige su <b>Área de Relacionamiento</b> y uno o más bosques de esa área. La cuenta queda en <b>Solicitudes por aprobar</b>.' },
      { ico: '✅', t: 'Apruebas, modificas o rechazas', perfiles: ['admin'],
        d: 'Con <b>✏️ Revisar y modificar</b> corriges cualquier dato, también el usuario. Al aprobar, la app del monitor se abre sola con todo habilitado. El nombre ahora va en tres campos: nombre, apellido paterno y apellido materno.' }
    ]
  },
  {
    id: '2026-12-17-turnos-empresa-subgerencia', fecha: '17-12-2026', titulo: 'Calendario de Turnos: filtra por empresa y por subgerencia',
    items: [
      { ico: '🏢', t: 'Filtro por empresa', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En <b>📅 Turnos de Recursos</b>, elige una empresa y ves sus recursos en un área o en <b>todas tus áreas</b> a la vez, separados por área. También está en 📊 Seguimiento y 🗓️ Semana por tipo, y los PDF y el Excel salen con lo filtrado.' },
      { ico: '🏛️', t: 'Filtro por subgerencia', perfiles: ['admin'],
        d: 'Elige Norte o Sur para ver todas sus áreas juntas, o deja solo una.' }
    ]
  },
  {
    id: '2026-12-17-mantenedor-bosques', fecha: '17-12-2026', titulo: 'Bosques recreativos: corrige sus datos y agrega nuevos',
    items: [
      { ico: '🛠️', t: 'Gestión Bosque Recreativo › Mantenedor', perfiles: ['admin'],
        d: 'Cambia el <b>nombre</b>, área, sector, comuna, fundo, año, estado y ubicación de un bosque. Su <b>ID no cambia</b>, así que conserva visitas, revisiones, inversión y monitores. Con <b>➕ Agregar bosque</b> marcas el punto en el mapa y el sistema propone la comuna, el área, el sector y el fundo.' }
    ]
  },
  {
    id: '2026-12-15-monitores-recurso', fecha: '15-12-2026', titulo: 'Los monitores de bosque ya son recursos del área',
    items: [
      { ico: '🚒', t: 'Monitor de Bosque Recreativo en los recursos y en 📅 Turnos', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Cada monitor queda con su <b>área, sector y empresa</b>, y aparece en Gestión de Recursos y en el Calendario de Turnos. Carga sus días de trabajo como a cualquier recurso.' },
      { ico: '👷', t: 'Quién registra y quién no', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En Gestión Bosque Recreativo › <b>👷 Monitores</b>, la tabla muestra primero a quienes estaban <b>de turno y no registraron</b>. La app ya no pide empezar ni terminar turno: el monitor elige el bosque y anota. Si nadie visitó el bosque, toca «Hoy no llegó nadie» y no aparece como pendiente.' },
      { ico: '🔓', t: 'Una cuenta, un teléfono', perfiles: ['admin'],
        d: 'La cuenta de un monitor se usa en un solo celular. Si cambia de teléfono, tócale <b>🔓 Liberar</b> en Administración › Usuarios › 🌳 Monitores de bosque.' },
      { ico: '📋', t: 'App Bitácora: tus monitores de bosque', perfiles: ['sup'],
        d: 'En la App Bitácora, el botón <b>🌳 Monitores de bosque</b> muestra lo que registra cada monitor de tu empresa y quiénes no registraron.' }
    ]
  },
  {
    id: '2026-12-15-apps-y-manuales', fecha: '15-12-2026', titulo: 'Todas las apps en un solo lugar, listas para compartir',
    items: [
      { ico: '📲', t: 'Administración › Apps y manuales', perfiles: ['admin'],
        d: 'Las cinco apps del sistema con su enlace y su <b>manual de instalación paso a paso</b>, para Android y iPhone. Envíalo por <b>WhatsApp</b>, copia el mensaje, muestra el ' +
           '<b>código QR</b> o imprime el manual. El mensaje no lleva usuario ni clave: esos datos se entregan aparte.' }
    ]
  },
  {
    id: '2026-12-15-monitores-bosque', fecha: '15-12-2026', titulo: 'Bosques recreativos: los monitores registran desde su celular',
    items: [
      { ico: '🌳', t: 'Pestaña «👷 Monitores» en Gestión Bosque Recreativo', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Los monitores usan una app muy simple: anotan cada grupo que llega, avisan problemas con foto y revisan mesas, fogones y letreros. Tú ves ' +
           'cuántas personas llegaron y a qué hora, las <b>fotos de las visitas</b> y los <b>avisos sin atender</b>. Al marcar <b>✅ Atender</b>, el monitor lee tu respuesta en su celular.' },
      { ico: '🔑', t: 'Crea las cuentas de los monitores', perfiles: ['admin'],
        d: 'En Administración › Usuarios › <b>🌳 Monitores de bosque</b>: nombre, usuario, clave, talla de polera y los bosques donde trabaja. Se le envía su acceso por WhatsApp.' }
    ]
  },
  {
    id: '2026-12-15-ppa-antes-de-plazo', fecha: '15-12-2026', titulo: 'PPA: lo hecho antes de plazo ya cuenta en el avance a la fecha',
    items: [
      { ico: '📅', t: 'El avance a la fecha incluye las acciones adelantadas', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Si una acción se hizo <b>antes de que venciera su meta</b>, ahora muestra su avance de inmediato (antes salía «—» hasta la fecha de vencimiento). Por eso los ' +
           '<b>porcentajes por área pueden cambiar</b>; las acciones vencidas siguen marcadas igual. En <b>🎯 Metas por fecha</b>, el <b>*</b> indica una meta cubierta ' +
           'con avances hechos en otra fecha.' }
    ]
  },
  {
    id: '2026-12-15-territorial-eliminar-varias', fecha: '15-12-2026', titulo: 'Planificación Territorial: elimina una capa completa de una vez',
    items: [
      { ico: '🗑️', t: 'Botón «Eliminar varias»', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'grd'],
        d: 'En Gestión SIG › Planificación Territorial Comuna, botón 🗺️ del mapa › <b>🗑️ Eliminar varias</b>: marca una capa completa que hayas importado (puentes, ' +
           'cortafuegos…) o solo algunos elementos, y elimínalos juntos. Ya no hay que hacerlo uno a uno.' }
    ]
  },
  {
    id: '2026-12-15-agricultores-actividades', fecha: '15-12-2026', titulo: 'Agricultores: actividades nuevas y acceso para Collipulli y Lumaco',
    items: [
      { ico: '➕', t: 'Agrega actividades a la agenda de la Asociación', perfiles: ['admin'],
        d: 'En 🌾 Agricultores › Gestión Asociación Malleco › 📊 Tablero, <b>➕ Agregar actividad</b> suma una actividad a las 9 existentes (A10, A11…) con su tipo, ' +
           'formulario y meta de cada mes. Con <b>✏️</b> la modificas, desactivas o eliminas. Solo el Administrador las administra; la Asociación las registra desde su app.' },
      { ico: '🌾', t: 'Jefes de Área y GRT de Collipulli y Lumaco: gestiones con los agricultores', perfiles: ['admin', 'jefe', 'grt'],
        d: 'Si tu área es <b>Collipulli</b> o <b>Lumaco</b>, ahora ves el menú <b>🌾 Agricultores</b>: metas y avance, control diario con fotos, planificación, ' +
           'agricultores y mapa. Es solo consulta.' }
    ]
  },
  {
    id: '2026-12-15-rutas-por-institucion', fecha: '15-12-2026', titulo: 'Descargas geográficas: rutas de Municipalidades y de otras instituciones',
    items: [
      { ico: '🏛️', t: 'Dos capas nuevas para guardar las rutas en GeoJSON o KML', perfiles: ['admin'],
        d: 'En Planificador CMPC › 🗺️ Descargas geográficas están <b>🏛️ Rutas de Municipalidades</b> y <b>🤝 Rutas de otras instituciones</b> (sin CMPC). Cada ruta ' +
           'sale <b>una sola vez</b>, con su institución, comuna, área, km y los escenarios en que está (Normal, Alerta Amarilla, Alerta Roja). En «📂 Un archivo ' +
           'por institución» guardas las de una sola.' }
    ]
  },
  {
    id: '2026-12-14-ppa-mapa-fijo', fecha: '14-12-2026', titulo: 'PPA: el mapa de las acciones queda fijo a la derecha',
    items: [
      { ico: '🗺️', t: 'Tablero de Avance en dos columnas: gráficos a la izquierda, mapa siempre a la vista', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En 📋 PPA › 📊 Tablero de Avance (y en 📈 Seguimiento › 📋 PPA) los indicadores y gráficos quedan a la <b>izquierda</b> y se deslizan, mientras el ' +
           '<b>🗺️ Mapa de las acciones</b> queda <b>fijo a la derecha</b>. Con <b>⛶ Ampliar</b> se abre en una ventana grande con la misma simbología por grupo, ' +
           'las capas y las fotos; se cierra con <b>✕</b>, <b>Esc</b> o tocando fuera. En pantallas angostas el mapa va debajo de los gráficos.' }
    ]
  },
  {
    id: '2026-12-14-gestion-recursos-orden', fecha: '14-12-2026', titulo: 'Gestión de Recursos: ordena la tabla por cualquier columna',
    items: [
      { ico: '⇅', t: 'Clic en el encabezado de una columna para ordenar A → Z; otro clic, Z → A', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'sup', 'sso'],
        d: 'En Planificador CMPC › 🗂️ Gestión de Recursos toca el título de una columna (Clave radial, ID, Tipo, Sector, Empresa, Patente, Turno…) y la tabla ' +
           'se ordena alfabéticamente; la flecha <b>▲ / ▼</b> indica el sentido. Los números se ordenan bien (CBL1.4, CBL1.9, CBL1.10), los campos vacíos van al ' +
           'final y el tipo sigue el orden del sistema. El orden se mantiene al filtrar y al recargar, y el <b>Excel</b> sale en el mismo orden.' }
    ]
  },
  {
    id: '2026-12-14-usuarios-en-4-vistas', fecha: '14-12-2026', titulo: 'Usuarios en 4 vistas, con los de la App de Patrullaje',
    items: [
      { ico: '👥', t: 'Administración › Usuarios: Copamiento Territorial · Recursos Relac. · Supervisores EESS · Apps Patrullaje', perfiles: ['admin'],
        d: 'La nueva vista <b>📱 Apps Patrullaje</b> reúne las cuentas de la App de Patrullaje de todas las comunas, también las que <b>aprueba el GRD</b> ' +
           'en 🛰️ Monitor › 📱 Patrulleros (dice quién la aprobó y cuándo), y las <b>solicitudes pendientes</b>. Desde ahí apruebas, suspendes, editas o creas ' +
           'una cuenta con clave, y descargas el Excel. Reemplaza a «📱 Patrulleros App».' },
      { ico: '🛰️', t: 'Monitor › Asignación de rutas: el GRD asigna rutas a patrulleros de cualquier institución, salvo CMPC', perfiles: ['admin', 'grd'],
        d: 'En el periodo crítico, el GRD puede asignar una ruta a un patrullero de <b>otra institución</b> de su comuna (por ejemplo, una ruta de la Municipalidad ' +
           'a un patrullero de Bomberos). Las <b>rutas y los patrulleros de CMPC</b> los asigna <b>solo el Administrador</b>. Las demás instituciones <b>eligen su ruta</b> ' +
           'en la App de Patrullaje y en el Monitor se ve «✋ la eligió él»; la <b>Municipalidad</b> solo patrulla las rutas que le asigna el GRD (o patrullaje libre).' }
    ]
  },
  {
    id: '2026-12-14-turnos-gestores-excel-periodo', fecha: '14-12-2026', titulo: 'Turnos de Gestores: días en los títulos y Excel por periodo',
    items: [
      { ico: '📅', t: 'El día en el título de cada columna de 👥 Turnos de Gestores', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Cada columna dice el día: <b>Sáb 20</b>, <b>Dom 21</b>, <b>Vie 25 🎉</b> (feriado).' },
      { ico: '⬇️', t: 'Excel por periodo con la base de turnos y el resumen', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: '<b>⬇️ Excel</b> abre una ventana para elegir <b>Desde / Hasta</b> (o Temporada, Lo que va, Este mes, Mes anterior) y el área. Muestra por persona de turno ' +
           'la suma de <b>sábados</b>, <b>domingos</b>, <b>feriados</b>, el <b>efectivo</b> (total de días de turno) y <b>los días de turno</b>. El Excel trae solo a las ' +
           '<b>personas de turno</b>, con <b>teléfono y correo</b>: hoja <b>Resumen</b> y hoja <b>Base</b> (una fila por persona y día, para ir juntando periodos).' }
    ]
  },
  {
    id: '2026-12-13-usuarios-en-3-vistas', fecha: '13-12-2026', titulo: 'Usuarios en 3 vistas y RUT de los supervisores',
    items: [
      { ico: '👥', t: 'Administración › Usuarios separados en 3 vistas', perfiles: ['admin'],
        d: '<b>👥 Usuarios Copamiento Territorial</b> (las cuentas de la plataforma), <b>🔑 Usuarios de Recursos CMPC</b> (cuentas de la App Bitácora) y ' +
           '<b>👷 Usuarios de Supervisores</b> (Supervisores de empresa, agrupados por empresa, con las empresas que aún no tienen supervisor).' },
      { ico: '🪪', t: 'RUT de cada supervisor', perfiles: ['admin'],
        d: 'En 👷 Usuarios de Supervisores (o al editar la cuenta) registras el <b>RUT</b> de cada supervisor. En la App Prevención, al entregar GPS, ' +
           '«Quién recibe» propone a los supervisores de la empresa con su RUT ya cargado.' }
    ]
  },
  {
    id: '2026-12-13-planificador-alertas-area', fecha: '13-12-2026', titulo: 'Planificador de Alertas por Área',
    items: [
      { ico: '🧭', t: 'Nuevo: Gestión SIG › Planificador de Alertas por Área (visor de patrullaje SIGEI)', perfiles: ['admin'],
        d: 'Muestra el panorama completo de las <b>rutas SIGEI</b>: todas las áreas, una subgerencia o un área. Eliges <b>un escenario a la vez</b> ' +
           '(🟢 Normal, 🟡 Alerta Amarilla o 🔴 Alerta Roja) y en el mapa cada ruta se ve <b>activada</b> (color del escenario) o <b>sin activar</b> (gris). ' +
           'El panel dice cuántas se activan, por subgerencia, área y sector, y lista las rutas. Los fundos CMPC quedan de fondo.' },
      { ico: '⏫', t: 'Sumar una ruta SIGEI al copamiento desde el mismo mapa', perfiles: ['admin'],
        d: 'Toca una ruta sin activar › <b>⏫ Sumar al copamiento</b>: se propone la comuna donde cae la mayor parte de la ruta, eliges institución, tipo y escenarios. ' +
           '<b>📊 Resumen de todas las áreas</b>: cuántas rutas se activan en cada escenario por subgerencia, área y sector, con Excel.' },
      { ico: '⏬', t: 'Sacar una ruta del copamiento desde el mapa', perfiles: ['admin'],
        d: 'Toca una ruta activada (o ⏬ en la lista de Activadas) › <b>⏬ Sacar del copamiento</b> y marca los escenarios. Se quita del plan <b>el tramo de esa ruta SIGEI</b>, ' +
           'sin restricciones (si otra ruta del plan pasa por el mismo camino, se le quita solo ese tramo); la ruta sigue en el mapa. Se puede <b>↶ deshacer</b>.' }
    ]
  },
  {
    id: '2026-12-13-turnos-pasado-bitacora-area', fecha: '13-12-2026', titulo: 'Turnos, Bitácora y menú de Prevención',
    items: [
      { ico: '🔒', t: 'Turnos: los días pasados quedan cerrados', perfiles: ['subgerente', 'jefe', 'grt', 'sup'],
        d: 'En el Calendario de Turnos ya no se pueden cambiar los días anteriores a hoy (se ven atenuados). Si hay que corregir uno, pídelo al Administrador.' },
      { ico: '🔓', t: 'Turnos: solo tú corriges días pasados', perfiles: ['admin'],
        d: 'En el Calendario de Turnos, los días anteriores a hoy solo los cambia el Administrador; los demás perfiles los ven cerrados.' },
      { ico: '🧭', t: 'Bitácora: solo tus áreas', perfiles: ['subgerente', 'jefe', 'grt'],
        d: 'La Bitácora (web y apps) muestra solo los recursos de tus áreas. Con una sola área, queda fija en ella.' },
      { ico: '🧹', t: 'Menú Prevención más corto', perfiles: ['subgerente', 'jefe', 'grt'],
        d: 'Gestión Patrullajes SIGEI, Acciones de Riesgo, Implementación por comuna, App de Patrullaje y Administración Agricultores ya no aparecen en tu menú.' }
    ]
  },
  {
    id: '2026-12-13-bitacora-sin-iniciar', fecha: '13-12-2026', titulo: 'Recursos que aún no inician operación',
    items: [
      { ico: '🟢', t: 'Turnos: filtro «Operativos en el mes»', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'sup'],
        d: 'En el Calendario de Turnos, el filtro «🟢 Operativos en el mes» deja solo los recursos que ya operan o que inician en cualquier día del mes visible.' },
      { ico: '⏳', t: 'Columna «Sin iniciar operación» en Aperturas', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'sup'],
        d: 'Los recursos cuya fecha de inicio de operación aún no llega ya no aparecen como «Sin apertura»: van en su propia columna, con la fecha en que inician.' },
      { ico: '🧮', t: 'Aperturas: parte en el día de hoy y cuadra con el total', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'sup'],
        d: 'Bitácora › Aperturas abre en el día de hoy. Sin apertura (de turno) + Abierta + Cerrada + Sin servicio + 🏠 Día libre (sin turno ese día) + Sin iniciar operación suman el total de recursos del área; arriba del tablero se ve la suma. Lo mismo en la App Bitácora y en la App Prevención › 📡 Bitácora.' }
    ]
  },
  {
    id: '2026-12-12-ppa-catalogos', fecha: '12-12-2026', titulo: 'PPA: crear Acción general y Grupo / Plan',
    items: [
      { ico: '➕', t: 'Nueva Acción general o Grupo / Plan al agregar una acción', perfiles: ['admin'],
        d: 'En 📋 PPA › ➕ Agregar acción, las listas «Acción general» y «Grupo / plan» traen la opción <b>➕ Nueva…</b>. Escribes el nombre y con ' +
           '<b>✅ Crear</b> queda con el siguiente ID correlativo (AG-## o GP-##), que se muestra antes de crearlo. Si ya existe uno con el mismo nombre, ' +
           'se elige ese y no se duplica. Además, el grupo GP-11 quedó unido en GP-10 y su código no se vuelve a usar.' },
      { ico: '🎯', t: 'Metas por fecha: avance de cada meta y encabezado fijo', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'Bajo cada meta se ve cuánto avance lleva: <b>✅ 2/2</b> cumplida, <b>◐ 1/2</b> con avance, <b>⏳ 0/1</b> programada sin avance aún y ' +
           '<b>⚠️ 0/1</b> plazo terminado sin cumplir. Pasa el mouse sobre la insignia para ver el plazo y los registros. Al bajar en la grilla, ' +
           'el encabezado con los meses queda fijo.' },
    ],
  },
  {
    id: '2026-12-12-nombre-e-icono', fecha: '12-12-2026', titulo: 'Copamiento Territorial: nombre e ícono',
    items: [
      { ico: '🖼️', t: 'Nuevo nombre e ícono del sistema',
        d: 'El sistema pasa a llamarse <b>Copamiento Territorial</b>, igual que el sitio copamientoterritorial.cl. Ahora tiene ícono propio, un pincho con anillos de cobertura, ' +
           'que se ve en la pestaña del navegador y en los marcadores. El nuevo nombre también aparece en los PDF, KML y reportes.' },
    ],
  },
  {
    id: '2026-12-12-turnos-sector-y-areas', fecha: '12-12-2026', titulo: 'Turnos: filtro por sector y solo tus áreas',
    items: [
      { ico: '🧩', t: 'Filtro por Sector en el Calendario de Turnos', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'sup'],
        d: 'En Planificador CMPC › 📅 Turnos, al elegir un área aparece el filtro <b>🧩 Sector</b> con los sectores de esa área (y cuántos recursos tiene cada uno). ' +
           'Filtra la grilla, los indicadores, las claves radiales y los PDF. También está en 📊 Seguimiento y en 🗓️ Semana por tipo (allí también filtra el Excel, que suma la columna Sector).' },
      { ico: '🧭', t: 'Turnos y Turnos de Gestores: solo tus áreas', perfiles: ['subgerente', 'jefe', 'grt'],
        d: 'El 📅 Calendario de Turnos y 👥 Turnos de Gestores muestran solo tus Áreas de Relacionamiento (las asignadas a tu usuario); el Subgerente, las de su subgerencia. ' +
           'Si te falta un área o ves una que no es tuya, pide al Administrador que revise tu usuario en Administración › Usuarios.' },
    ],
  },
  {
    id: '2026-12-12-gps-entrega-masiva', fecha: '12-12-2026', titulo: 'GPS: entrega masiva, GPS por empresa y tablero',
    items: [
      { ico: '📦', t: 'Entrega masiva de GPS a una empresa', perfiles: ['admin'],
        d: 'En Planificador CMPC › 📦 Insumos › 🛰️ GPS (y en la App Prevención › 🛰️ GPS), <b>📦 Entrega masiva</b> entrega varios GPS disponibles en un solo paso: ' +
           'marca un rango (por ejemplo <b>TK-137 al TK-146</b>) o elige las casillas. El supervisor de la empresa queda como contacto y quien recibe por defecto.' },
      { ico: '🏢', t: 'GPS por empresa y 📊 Tablero por empresa', perfiles: ['admin'],
        d: '<b>🏢 GPS por empresa</b> muestra los GPS de cada EESS y permite indicar a qué recurso quedó cada uno; la patente y el contacto se completan con lo cargado ' +
           'en el recurso. <b>📊 Tablero por empresa</b> resume cuántos GPS tiene cada empresa y destaca en rojo los que aún <b>no tienen recurso</b>, para actualizarlos.' },
      { ico: '🛰️', t: 'Supervisores: GPS de su empresa en la App Bitácora', perfiles: ['admin', 'sup'],
        d: 'En la App Bitácora, el Supervisor de empresa ve «🛰️ GPS de mi empresa» (en Inicio y en Mi cuenta): cuántos GPS tiene, cuáles están pendientes y a qué recurso ' +
           'quedó cada uno, y puede asignarlo o cambiarlo (solo a recursos de su empresa en sus áreas).' },
    ],
  },
  {
    id: '2026-12-12-reporte-turnos-correo', fecha: '12-12-2026', titulo: 'Reporte de turnos de gestores para correo',
    items: [
      { ico: '✉️', t: 'Turnos de las Áreas de Relacionamiento, listos para el correo', perfiles: ['admin'],
        d: 'En Planificador CMPC › 👥 Turnos de Gestores, el botón <b>✉️ Reporte para correo</b> arma en UN solo correo el <b>fin de semana completo</b> ' +
           '(sábado y domingo, y el feriado pegado si es fin de semana largo) o un solo día: Área de Relacionamiento · Día · Colega de turno · Teléfono · Correo, ' +
           'con la Subgerencia Norte y Sur en su orden. Las áreas sin turnos cargados dicen «No ha iniciado turno». <b>📋 Copiar reporte</b> y pegar en Outlook ' +
           'o Gmail mantiene la tabla; también se copia el asunto con las fechas o el reporte como texto.' },
    ],
  },
  {
    id: '2026-12-10-insumos-gps-y-camisas', fecha: '10-12-2026', titulo: 'Insumos: GPS aparte y camisas unificadas',
    items: [
      { ico: '🛰️', t: 'Gestión de GPS (Teltonika y Spot)', perfiles: ['admin'],
        d: 'En Planificador CMPC › 📦 Insumos, la pestaña <b>🛰️ GPS</b> lleva cada equipo como el Excel de control: código CMPC, código HG / N° de ' +
           'identificación, estado (disponible, operativo, por devolver, siniestrado, de baja) y a quién está asignado (EESS, clave del recurso, área, cargo, ' +
           'contacto, celular, patente). Desde la ficha se asigna, reasigna, devuelve o cambia de estado, con historial; el Excel trae las hojas GPS-Teltonikas y GPS-Spots.' },
      { ico: '📱', t: 'En la App Prevención, GPS separado de la ropa', perfiles: ['admin'],
        d: 'La App Prevención (1.11.0) tiene el menú <b>🛰️ GPS</b> para asignar en terreno, con nombre, RUT y firma de quien recibe. El menú de insumos pasa a llamarse <b>👕 Ropa</b>.' },
      { ico: '👕', t: 'Camisa Roja y Camisa Amarilla sin separar por logo', perfiles: ['admin'],
        d: 'Las camisas «sin logo» se sumaron a la Camisa Roja y a la Camisa Amarilla, con su stock por talla.' },
    ],
  },
  {
    id: '2026-12-10-usuarios-recursos-clave-predeterminada', fecha: '10-12-2026', titulo: 'Usuarios Recursos: clave predeterminada y cambio de usuario',
    items: [
      { ico: '⚙️', t: 'Clave predeterminada por tipo de recurso', perfiles: ['admin'],
        d: 'En Administración › 🔑 Usuarios Recursos, <b>⚙️ Clave predeterminada</b> define la clave con que se crean las cuentas (una para todos los ' +
           'tipos o una por tipo). Se guarda solo en la base y se propone en «➕ Crear cuenta» y en «🔑 Clave»; si la borras, se usa una al azar.' },
      { ico: '✏️', t: 'Cambiar el usuario de una cuenta', perfiles: ['admin'],
        d: 'El botón <b>✏️</b> junto al usuario de cada cuenta lo modifica sin tocar la clave ni lo registrado. Nuevo filtro <b>🏢 Empresa</b>.' },
      { ico: '🔒', t: 'Una cuenta, un teléfono', perfiles: ['admin'],
        d: 'Una cuenta de recurso ya iniciada en un teléfono no puede ingresar en otro. La columna «Último ingreso» muestra 📱 En uso; ' +
           '<b>🔓 Liberar</b> la cierra en ese teléfono, y cambiar la clave con 🔑 Clave también la libera (App Bitácora 1.8.0).' },
    ],
  },
  {
    id: '2026-12-10-bitacora-eliminar-apertura', fecha: '10-12-2026', titulo: 'Bitácora: eliminar una apertura',
    items: [
      { ico: '🗑️', t: 'Eliminar apertura desde la ficha', perfiles: ['admin'],
        d: 'En 📋 Bitácora › Aperturas, abre la ficha de una apertura y usa <b>🗑️ Eliminar apertura</b>. Si tiene actividades, también se ' +
           'eliminan sus actividades y fotos (queda respaldo en la auditoría).' },
      { ico: '🗑️', t: 'Eliminar apertura sin actividades', perfiles: ['subgerente', 'grt', 'jefe'],
        d: 'En 📋 Bitácora › Aperturas, la ficha de una apertura <b>sin actividades</b> muestra <b>🗑️ Eliminar apertura</b> (útil si se abrió ' +
           'por error). En la App Bitácora, la cuenta del recurso también puede eliminar su apertura mientras no registre actividades.' },
    ],
  },
  {
    id: '2026-12-09-mapa-base-localidades', fecha: '09-12-2026', titulo: 'Mapa base con localidades y comunidades',
    items: [
      { ico: '🏘️', t: 'Nuevo mapa base «Localidades»',
        d: 'El círculo de cambio de mapa (arriba a la derecha del mapa, y abajo a la derecha en el Planificador gráfico) ahora pasa por ' +
           '<b>Mapa → Satélite → Localidades</b>. «Localidades» es un mapa topográfico claro con los nombres de <b>localidades, caseríos y ' +
           'comunidades</b> (en café cursiva las comunidades y reducciones), de OpenStreetMap. Mientras más te acercas, más nombres aparecen. ' +
           'El sistema recuerda el último mapa base que elegiste.' },
      { ico: '🛣️', t: 'Nombres de los caminos',
        d: 'En el mismo mapa «Localidades», al acercarte aparecen los <b>nombres de los caminos</b> escritos siguiendo la curva de cada uno ' +
           '(por ejemplo «Camino Chol Chol - Quelche»), y los caminos rurales y huellas que el mapa no traía, en blanco. ' +
           'Primero las rutas (desde una escala de varias comunas) y luego, más cerca, los caminos rurales y las huellas.' },
    ],
  },
  {
    id: '2026-12-08-seguridad-claves-recursos', fecha: '08-12-2026', titulo: 'Seguridad: claves de las cuentas de recursos',
    items: [
      { ico: '🔐', t: 'Claves al azar y «🔄 Renovar claves»', perfiles: ['admin'],
        d: 'En Administración › <b>🔑 Usuarios Recursos</b> ya no hay clave por defecto: cada cuenta nueva recibe una <b>clave al azar de 10 caracteres</b>. ' +
           'La clave por defecto anterior se podía adivinar, así que usa <b>🔄 Renovar claves</b> (por área, con los filtros) para dar una clave nueva a las ' +
           'cuentas existentes. Se descarga un Excel con las claves nuevas: guárdalo en un lugar seguro y entrégalas a cada recurso.' },
    ],
  },
  {
    id: '2026-12-08-seguimiento-turnos-gestores', fecha: '08-12-2026', titulo: 'Seguimiento: turnos de los gestores',
    items: [
      { ico: '🧑‍🤝‍🧑', t: 'Quién está de turno cada día del mes', perfiles: ['admin', 'subgerente'],
        d: 'En <b>📈 Seguimiento › 🧑‍🤝‍🧑 Turnos de gestores</b> ves, mes a mes (◀ ▶), arriba las fechas de cada <b>fin de semana y feriado</b> y, por área, ' +
           'el <b>nombre de quien está de turno</b> según <b>👥 Turnos de Gestores</b>. Una fecha sin nadie de turno se marca en <b>rojo</b>: el área debe ' +
           'actualizar su calendario. Filtra por área (y por subgerencia, el Administrador) y descarga la tabla con <b>⬇️ Excel</b>.' },
    ],
  },
  {
    id: '2026-12-08-ppa-agregar-eliminar-acciones', fecha: '08-12-2026', titulo: 'PPA: agregar y eliminar acciones',
    items: [
      { ico: '➕', t: 'Agregar acciones al PPA de un área', perfiles: ['admin'],
        d: 'En <b>📋 PPA › 📄 Detalle</b>, el botón <b>➕ Agregar acción</b> abre un formulario con listas: área, sector, acción general, grupo / plan, causa, ' +
           'descripción, frecuencia, plazo y meta. El <b>id AC###</b> se asigna solo, siguiendo el correlativo. En el mismo formulario se ingresan las ' +
           '<b>metas por fecha</b> según la frecuencia (Mensual: una por mes · Quincenal: Q1 y Q2), con «Rellenar» para repetir una meta en varios meses.' },
      { ico: '🗑️', t: 'Eliminar acciones del PPA', perfiles: ['admin'],
        d: 'En <b>✏️ Editar datos / 🗑️ Eliminar</b> marca las acciones y presiona <b>🗑️ Eliminar marcadas</b> (o 🗑️ en la fila, o en la ficha de la acción). ' +
           'Se muestra el id, el área y la descripción antes de confirmar. La acción y sus metas dejan de contar en los tableros; en la base queda un respaldo. ' +
           'Una acción con registros asociados (avances registrados desde la App) <b>no se puede eliminar</b>.' },
    ],
  },
  {
    id: '2026-12-07-insumos-entregas-eess', fecha: '07-12-2026', titulo: 'Insumos: stock y entregas a las EESS',
    items: [
      { ico: '📱', t: 'Entregas desde la App Prevención', perfiles: ['admin'],
        d: 'Menú nuevo <b>📦 Insumos</b> en la App Prevención (v1.10.0): <b>📤 Entregar</b> ropa, botas o GPS a una empresa (EESS) eligiendo las tallas con + / −, ' +
           '<b>🔁 Préstamo</b> a un recurso de la empresa, <b>↩️ Devolución</b> y <b>➕ Ingresar stock</b> con su <b>guía de despacho o factura</b> (número, proveedor, fecha y foto). Cada entrega pide nombre, RUT y firma en pantalla ' +
           'de quien retira (o del supervisor) y admite fotos de la cámara o la galería. No deja entregar más de lo que hay. Funciona sin señal.' },
      { ico: '📦', t: 'Tablero de insumos en la web', perfiles: ['admin'],
        d: 'En <b>Planificador CMPC › 📦 Insumos</b>: stock por insumo y talla, lo entregado y prestado a cada empresa, préstamos abiertos (vencidos en rojo), ' +
           'historial con fotos y firma, ⛔ anular un movimiento, ingreso de stock con guía o factura (foto o PDF adjunto) / ajuste, catálogo de insumos y descarga a Excel.' },
    ],
  },
  {
    id: '2026-12-04-monitor-fotos-rutas-globos', fecha: '04-12-2026', titulo: 'Monitor en vivo: fotos, rutas y nombres',
    items: [
      { ico: '📷', t: 'Fotos de los reportes', perfiles: ['admin', 'grd'],
        d: 'En <b>🛰️ Monitor de Patrullaje › 📡 En vivo</b> los reportes con foto muestran una miniatura en la lista y la foto en su ventana del mapa. ' +
           '<b>📷 Fotos</b> abre la galería: ‹ › o las flechas del teclado para pasar, y <b>📍 Ver en el mapa</b> para ubicar el reporte.' },
      { ico: '🛣️', t: 'Rutas una por una', perfiles: ['admin', 'grd'],
        d: 'En el panel lateral, <b>🛣️ Rutas del periodo</b> tiene una casilla por ruta para mostrarla u ocultarla. 🔍 la encuadra, ◎ deja solo esa ' +
           'y también puedes elegir «Solo asignadas». Se recuerda en tu navegador.' },
      { ico: '💬', t: 'Nombre e institución sobre cada patrullero', perfiles: ['admin', 'grd'],
        d: 'Cada 🚓 lleva un globo con su nombre e institución, del color del patrullero. Con el botón <b>💬</b> del mapa lo ocultas o lo vuelves a mostrar. ' +
           'Si está oculto, aparece al pasar el mouse sobre el patrullero.' },
    ],
  },
  {
    id: '2026-12-04-dashboard-hora-a-hora', fecha: '04-12-2026', titulo: 'El tiempo de hoy, hora a hora',
    items: [
      { ico: '🕒', t: 'Gráfico «Hoy hora a hora» en el Dashboard', perfiles: ['admin', 'grt', 'jefe', 'grd', 'visor'],
        d: 'En el resumen del tiempo del <b>📊 Dashboard</b> hay un gráfico por hora de hoy (temperatura, humedad, viento y ráfagas) con una línea roja ' +
           '<b>«Ahora HH:MM»</b> que avanza sola; lo sombreado ya pasó. Debajo, el <b>🔥 riesgo de incendio de cada hora</b> con la hora actual marcada.' },
      { ico: '📤', t: 'Comparte el resumen del tiempo por WhatsApp', perfiles: ['admin', 'grt', 'jefe', 'grd', 'visor'],
        d: 'Arriba del resumen: <b>📤 Compartir</b> (en el celular abre WhatsApp y otras apps), <b>📋 Copiar imagen</b> (pégala con Ctrl+V en WhatsApp Web), ' +
           '<b>🖼️ Imagen</b> y <b>📄 PDF</b>. La imagen lleva la comuna, la fecha y la hora.' },
    ],
  },
  {
    id: '2026-12-04-asignador-periodo-critico', fecha: '04-12-2026', titulo: 'Asignación de rutas del periodo crítico',
    items: [
      { ico: '🗺️', t: 'Se asignan las rutas del periodo crítico', perfiles: ['admin', 'grd'],
        d: 'En <b>🛰️ Monitor de Patrullaje › 🗺️ Asignación de rutas</b> ya no se elige alerta: el mapa muestra las rutas del <b>periodo crítico activo</b>, ' +
           'numeradas <b>R1, R2…</b> igual que en Modo Emergencia. <b>Pasa el mouse</b> sobre una ruta para asignarla, o <b>arrastra</b> un patrullero de la lista ' +
           'y suéltalo sobre la ruta.' },
      { ico: '💓', t: 'Una ruta por patrullero, latiendo con él', perfiles: ['admin', 'grd'],
        d: 'Cada patrullero tiene <b>una</b> ruta: si le asignas otra, reemplaza la anterior. Cada uno tiene su color y su ruta <b>late junto a su 🚓</b> en el mapa.' },
      { ico: '🗺️', t: 'Mapa Imagen, Calles o Blanco, con tu comuna destacada', perfiles: ['admin', 'grd'],
        d: 'Arriba a la derecha del mapa eliges <b>🛰️ Imagen</b>, <b>🗺️ Calles</b> o <b>⬜ Blanco</b>, todos con calles, rutas y nombres de localidades. Tu comuna se ve con su límite y lo de afuera más oscuro. En <b>⛶ pantalla completa</b> ' +
           'sigues teniendo los controles y la lista de patrulleros.' },
      { ico: '🛣️', t: 'Rutas del periodo en el mapa en vivo', perfiles: ['admin', 'grd'],
        d: 'El mapa en vivo muestra las rutas activas del periodo crítico: la de cada patrullero con <b>su color</b>, latiendo y con su número (R1, R2…). ' +
           'Toca un patrullero o su ruta para resaltarla. Con el botón <b>🛣️</b> las muestras u ocultas.' },
      { ico: '🌤️', t: 'Meteorología y controles en el mapa en vivo', perfiles: ['admin', 'grd'],
        d: 'Arriba del mapa ves la <b>temperatura, humedad, viento y riesgo de incendio</b> de la comuna; con 📈 o en <b>⛶ pantalla completa</b> aparece el gráfico ' +
           'por hora de hoy con una flecha en la hora actual. A la izquierda: 🏠 volver a la comuna, + / −, 🔎 ir a una coordenada (grados, minutos, segundos) y ' +
           '<b>🔔 / 🔕</b> para encender o apagar las alertas de los patrulleros (con aviso y sonido cuando llega un reporte nuevo).' },
      { ico: '📱', t: 'App de Patrullaje: entrar con cuenta existente', perfiles: ['admin', 'grd'],
        d: 'Los patrulleros que ya tenían cuenta con clave pueden entrar con <b>«¿Ya tienes cuenta?»</b> (teléfono y clave), sin pedir acceso de nuevo.' },
      { ico: '⚡', t: 'Monitor en vivo en tiempo real', perfiles: ['admin', 'grd'],
        d: 'Los patrulleros se mueven en el mapa <b>apenas envían su posición</b>, con ondas de su color, y van dejando la <b>huella</b> de su recorrido. ' +
           'Toca un patrullero para ver <b>solo sus reportes</b>.' },
    ],
  },
  {
    id: '2026-12-03-simbologia-rutas-kml', fecha: '03-12-2026', titulo: 'Simbología por organización y KML unido',
    items: [
      { ico: '🗂️', t: 'Simbología: las rutas de cada organización', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'grd', 'visor'],
        d: 'En el Planificador de Alertas la Simbología parte <b>plegada</b>: cada organización muestra <b>cuántas rutas</b> tiene. Al tocarla se abren sus rutas ' +
           'y cada una se enciende o apaga con su cuadrito (en las tres alertas a la vez). <b>◎</b> deja visible solo esa ruta y, si hay muchas, hay un buscador.' },
      { ico: '🔗', t: 'Importar KML: tramos unidos', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'grd'],
        d: 'Al subir un KML/KMZ con varios tramos eliges cómo guardarlos: <b>todo en una sola ruta</b> (por defecto), una ruta por cada nombre del KML, o ' +
           'por separado. Los tramos que se tocan se empalman; los que no, quedan como partes de la misma ruta.' },
    ],
  },
  {
    id: '2026-12-03-modo-emergencia-panel', fecha: '03-12-2026', titulo: 'Modo Emergencia más simple',
    items: [
      { ico: '🔥', t: 'Recursos de la emergencia: panel más claro', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'grd'],
        d: 'El panel ahora va en 3 pasos (marca lo que va · agrega rutas · guarda), con letra y casillas más grandes. Al marcar un recurso el mapa <b>ya no se mueve</b>.' },
      { ico: '➕', t: 'Agregar una ruta desde el mapa', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'grd'],
        d: 'Con <b>➕ Agregar ruta desde el mapa</b> aparecen en gris punteado las rutas de la planificación que faltan en el periodo: tocas una, eliges la ' +
           '<b>institución</b> que la cubre y queda agregada y activada.' },
      { ico: '🛣️', t: 'Rutas de varios tramos sin dividir', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'grd'],
        d: 'Las rutas unidas en el Planificador (por ejemplo en Los Ángeles) entran al periodo como <b>una sola ruta</b>. Si ya estaban partidas, ' +
           '«⬇️ Copiar todo lo que falta» las vuelve a unir.' },
    ],
  },
  {
    id: '2026-12-03-monitor-rutas-municipio', fecha: '03-12-2026', titulo: 'Monitor de rutas del municipio',
    items: [
      { ico: '🛰️', t: 'Menú nuevo: 🛰️ Monitor de Patrullaje', perfiles: ['admin', 'grd'],
        d: '<b>📡 Monitor en vivo</b>: los patrulleros en terreno y los reportes que van enviando, de tu comuna o de todas tus comunas, actualizado cada 20 segundos. ' +
           'Los patrulleros piden su acceso desde la <b>App de Patrullaje</b> con su teléfono (ya no hay contraseña). En <b>📱 Patrulleros</b> los llamas para ' +
           'confirmar el número y los <b>apruebas</b>. En <b>🗺️ Asignación de rutas</b> tocas una ruta del plan y la <b>asignas</b> a un patrullero de la misma institución ' +
           '(requiere un <b>periodo crítico activo</b> en la comuna); la ruta aparece resaltada en su app y lo sigues <b>en línea</b>.' },
    ],
  },
  {
    id: '2026-12-01-bosques-mes-fotos', fecha: '01-12-2026', titulo: 'Visitas por mes y fotos desde la galería',
    items: [
      { ico: '📅', t: 'Bosque Recreativo: visitas por mes', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'En <b>Prevención › 🌳 Gestión Bosque Recreativo › 📊 Resumen</b> hay un gráfico nuevo con el <b>total de visitas de cada mes</b> escrito sobre cada barra, ' +
           'comparando la temporada elegida con la anterior.' },
      { ico: '🖼️', t: 'App Bitácora: fotos desde la galería', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'sup'],
        d: 'Al registrar una actividad, las fotos se toman con <b>📷 Cámara</b> o se eligen del teléfono con <b>🖼️ Galería</b> (varias a la vez, hasta 6).' },
    ],
  },
  {
    id: '2026-12-01-turnos-semana-tipo', fecha: '01-12-2026', titulo: 'Turnos: resumen de la semana por tipo',
    items: [
      { ico: '🗓️', t: 'Turnos › Semana por tipo', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En <b>📅 Turnos</b> hay un botón nuevo, <b>🗓️ Semana por tipo</b>: una tabla de lunes a domingo con, por cada tipo de recurso, el <b>total</b>, ' +
           'los <b>activos</b>, cuántos están <b>con turno</b>, <b>libres</b> y <b>sin turno</b> (sin calendario cargado en la semana). ' +
           'Filtros por subgerencia y área, clic en un tipo para ver sus recursos y <b>📥 Excel</b>.' },
    ],
  },
  {
    id: '2026-12-01-ppa-mapa-ampliar', fecha: '01-12-2026', titulo: 'Mapa de las acciones del PPA',
    items: [
      { ico: '⛶', t: 'Ampliar el mapa y ver todas las acciones', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En el <b>🗺️ Mapa de las acciones</b> del PPA (Seguimiento › PPA y PPA › Tablero de Avance) hay dos botones nuevos bajo el zoom: ' +
           '<b>⛶</b> lo amplía a <b>pantalla completa</b> (✕ o Esc para volver) y <b>🌐</b> encuadra <b>todas las acciones</b> registradas en una sola panorámica.' },
    ],
  },
  {
    id: '2026-11-30-meteo-dmc', fecha: '30-11-2026', titulo: 'Meteorología oficial de la DGAC',
    items: [
      { ico: '🇨🇱', t: 'Dashboard › DGAC con datos oficiales', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'grd', 'visor'],
        d: 'La pestaña <b>DGAC</b> del tablero meteorológico ahora trae los datos de la Dirección Meteorológica de Chile: <b>📋 pronóstico oficial</b> de las ciudades de la región ' +
           '(la más cercana a tu comuna primero), <b>📡 la estación más cercana</b> con las últimas 12 horas, <b>🔥 riesgo de incendio hoy y mañana</b> con la regla 30-30-30 ' +
           'y el <b>🧮 modelo WRF a 5 días</b>. La página de siempre sigue en «🌐 Página DGAC».' },
      { ico: '📝', t: 'Informe ejecutivo de la DGAC', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'grd', 'visor'],
        d: 'Nueva pestaña <b>📝 Informe ejecutivo</b> en DGAC: en una sola página, el <b>riesgo de incendio de hoy y mañana</b>, los mensajes clave, <b>qué hacer</b>, ' +
           'el pronóstico oficial y si los modelos GFS y ECMWF coinciden. Se puede <b>📋 copiar como texto</b> (para WhatsApp) o <b>🖨️ imprimir / guardar en PDF</b>.' },
      { ico: '🎯', t: 'PPA: metas en las tarjetas de avance', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En el tablero del PPA, <b>Avance general</b> muestra la <b>meta general del período</b> y <b>Avance a la fecha</b> la <b>meta que debe llevar hoy</b>, ' +
           'lo que lleva, lo que falta y la <b>meta de la quincena en curso</b> con su fecha de vencimiento.' },
    ],
  },
  {
    id: '2026-11-29-auditoria-control', fecha: '29-11-2026', titulo: 'Auditoría y control del sistema',
    items: [
      { ico: '🔎', t: 'Nueva pestaña 🔎 Auditoría', perfiles: ['admin'],
        d: 'Panel de control por <b>Área de Relacionamiento › Comuna</b>, ordenado por prioridad comunal: copamiento N · A · R, rutas y km por institución, ' +
           'recursos y rutas CMPC (Relacionamiento / Operaciones / Protección), rutas de la Red de Prevención y los usuarios que han hecho rutas. ' +
           'Cada comuna muestra su <b>nivel de información</b> (5 controles) y se descarga a Excel.' },
      { ico: '📅', t: 'PPA: medidas con su fecha de vencimiento', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'En el detalle de las medidas (⚠️ Pendientes / 📋 Todas) cada tarjeta muestra la <b>descripción de la medida</b> (el código va en gris), ' +
           '<b>cuándo vence su meta</b> (la quincena o el mes, con sus fechas) y un color suave: rojo = vencida, ámbar = por vencer, verde = al día.' },
    ],
  },
  {
    id: '2026-11-28-turnos-gestores-noviembre', fecha: '28-11-2026', titulo: 'Turnos de Gestores',
    items: [
      { ico: '👥', t: 'Turnos de Gestores: desde noviembre y solo «Turno»', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'La temporada ahora va de <b>noviembre a marzo</b> (sábados, domingos y feriados). Para programar quedan solo dos opciones: <b>Turno</b> y <b>Borrar</b>.' },
    ],
  },
  {
    id: '2026-11-27-supervisor-edita', fecha: '27-11-2026', titulo: 'Supervisor de empresa: turnos, mapa y gestión',
    items: [
      { ico: '👷', t: 'Ahora gestionas tus recursos', perfiles: ['sup'],
        d: 'Con los recursos de tu empresa en tus áreas: programas el <b>📅 Calendario de Turnos</b>, ubicas y mueves sus puntos en el <b>🧭 Planificador gráfico</b> y editas datos, contacto y ' +
           '<b>👥 personas</b> en <b>🗂️ Gestión de Recursos</b> (menú 🌲 Planificador CMPC).' },
      { ico: '👕', t: 'Tallas de ropa del personal', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'sup'],
        d: 'En <b>🗂️ Gestión de Recursos › 👥 Personas</b> cada persona tiene sus tallas de <b>camisa, polera, pantalón y zapato</b>. También van en la 📋 plantilla de personas y en los Excel.' },
      { ico: '👷', t: 'Supervisor de empresa con más permisos', perfiles: ['admin'],
        d: 'El Supervisor (EESS) ahora edita Turnos, el mapa de recursos y la Gestión de Recursos (datos, contacto y personas) de los recursos de su empresa en sus áreas. No cambia la empresa ni crea o elimina recursos.' },
    ],
  },
  {
    id: '2026-11-26-patrullaje-guiado', fecha: '26-11-2026', titulo: 'Patrullaje guiado en las apps',
    items: [
      { ico: '🧭', t: 'Patrullaje guiado por la ruta asignada', perfiles: ['admin', 'subgerente', 'grt', 'jefe', 'sup'],
        d: 'La <b>App Bitácora</b> (v1.7.0) muestra a cada recurso su ruta asignada y lo guía por ella: el mapa lo sigue, marca lo recorrido, avisa si se sale de la ruta ' +
           'y lo lleva al inicio con Google Maps. En <b>📋 Bitácora › 🗺️ Mapa</b> ves cada patrullaje guiado con el <b>% de la ruta recorrida</b> ' +
           '(verde ≥ 80 %, ámbar ≥ 50 %, rojo menos). La <b>App de Patrullaje</b> (v2.6.0) también tiene el patrullaje guiado.' },
    ],
  },
  {
    id: '2026-11-26-ppa-grupos-mapa', fecha: '26-11-2026', titulo: 'PPA: nuevo Tablero de Avance',
    items: [
      { ico: '📊', t: 'PPA › Tablero de Avance para tu área', perfiles: ['jefe', 'grt', 'subgerente'],
        d: 'En <b>📋 PPA › 📊 Tablero de Avance</b> ves el avance de tu área: avance general y a la fecha, avance y estado de las medidas <b>por sector</b> y <b>por grupo</b> ' +
           '(toca una barra para ver el detalle) y un mapa con las acciones registradas y sus fotos.' },
      { ico: '👷', t: '«Ver como…» Supervisor de empresa', perfiles: ['admin'],
        d: 'En tu menú de usuario › <b>Ver el sistema como… › 👷 Modo Supervisor de empresa (EESS)</b> eliges la empresa y sus áreas y ves lo mismo que ese supervisor: ' +
           'solo 📅 Turnos y 📋 Bitácora de los recursos de esa empresa.' },
      { ico: '🗂️', t: 'Avance del PPA por Grupo y mapa de acciones', perfiles: ['admin', 'subgerente'],
        d: 'En <b>📈 Seguimiento › 📋 PPA</b> hay tarjetas por <b>Grupo</b> con el avance general y a la fecha, medidas, por vencer, vencidas y al día. ' +
           'Al lado, un <b>mapa</b> con todas las acciones registradas (color por grupo, límites de las áreas y fundos CMPC): toca un punto para ver el detalle y la foto. ' +
           'Los chips <b>Área</b> filtran todo al instante y «🗺️ Solo este» deja en el mapa un solo grupo.' },
    ],
  },
  {
    id: '2026-11-26-patente-recurso', fecha: '26-11-2026', titulo: 'Patente de los recursos',
    items: [
      { ico: '🚙', t: 'Gestión de Recursos: columna Patente', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En <b>🌲 Planificador CMPC › Gestión de Recursos</b> hay una columna nueva <b>Patente</b> (también en el Excel). La App Bitácora la propone en la apertura y ' +
           'ahora es <b>obligatoria</b>: si el recurso no la tiene registrada, la escribe en terreno.' },
    ],
  },
  {
    id: '2026-11-25-modo-grd-jefe', fecha: '25-11-2026', titulo: 'Modo GRD y PPA de los Gestores',
    items: [
      { ico: '🏛️', t: 'Ver el sistema como GRD', perfiles: ['jefe', 'subgerente', 'grt'],
        d: 'En tu menú de usuario › <b>Ver el sistema como… › 🏛️ Modo GRD</b> eliges una comuna de tus áreas y ves lo mismo que su GRD (menús, capas y botones). ' +
           'Para volver, «Salir» en la etiqueta de la barra superior. Lo que guardes queda con tus permisos de siempre.' },
      { ico: '📋', t: 'PPA para todos los Gestores', perfiles: ['grt', 'jefe'],
        d: 'Si no veías el PPA de tu área o la App Prevención no te dejaba registrar avances, ya quedó corregido. Si sigue sin verse, pide al Administrador que revise tu área asignada.' },
    ],
  },
  {
    id: '2026-11-23-uso-del-sistema', fecha: '23-11-2026', titulo: 'Seguimiento: uso del sistema',
    items: [
      { ico: '🖥️', t: 'Monitor de uso del sistema por área', perfiles: ['admin', 'subgerente'],
        d: 'En <b>📈 Seguimiento › 🖥️ Uso del sistema</b> ves, por Área de Relacionamiento, el <b>% de usuarios que ingresan</b> (Jefes de Área, GRT y GRD), ' +
           'sus sesiones, tiempo de uso y cambios guardados, en los últimos 7 o 30 días. Clic en un área: cada usuario con 🟢 ingresó · 🟡 no ingresó · 🔴 nunca ingresó.' },
    ],
  },
  {
    id: '2026-11-23-ppa-meses-con-metas', fecha: '23-11-2026', titulo: 'PPA: solo los meses con metas',
    items: [
      { ico: '📅', t: 'Metas por fecha: sin meses vacíos', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'En <b>📋 PPA › 🎯 Metas por fecha</b> la grilla muestra solo los meses que tienen metas (los vacíos del comienzo y del final quedan ocultos). ' +
           'Con <b>📅 Ver todos los meses</b> vuelven a aparecer.' },
    ],
  },
  {
    id: '2026-11-22-supervisor-empresa', fecha: '22-11-2026', titulo: 'Supervisor de empresa y ubicación en vivo',
    items: [
      { ico: '👷', t: 'Nuevo perfil: Supervisor de empresa (EESS)', perfiles: ['admin'],
        d: 'En Administración › <b>👥 Usuarios</b> elige el perfil <b>Supervisor de empresa</b>, su <b>empresa</b> y sus <b>áreas</b>. Ve solo los recursos de su empresa en esas áreas: ' +
           '<b>📅 Calendario de Turnos</b> y <b>📋 Bitácora</b> (solo consulta), y entra a la App Bitácora con el mismo correo y clave.' },
      { ico: '👷', t: 'Bienvenido, Supervisor', perfiles: ['sup'],
        d: 'Revisa en <b>📋 Bitácora</b> las aperturas y actividades de los recursos de tu empresa, y en <b>📅 Turnos</b> su calendario. ' +
           'En <b>🗺️ Mapa</b> ves dónde están ahora (📡 en vivo) y su recorrido del día. También puedes seguirlos desde la <b>App Bitácora</b> en tu teléfono.' },
      { ico: '📡', t: 'Bitácora › Mapa: ubicación en vivo y rutas', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Con la jornada abierta, la App Bitácora envía la ubicación del recurso cada minuto. En <b>📋 Bitácora › 🗺️ Mapa</b> ves dónde está cada uno, su recorrido del día ' +
           'y, si quieres, las <b>━ rutas asignadas</b> de todos los recursos filtrados.' },
    ],
  },
  {
    id: '2026-11-22-bitacora-aperturas', fecha: '22-11-2026', titulo: 'Bitácora (Reportabilidad)',
    items: [
      { ico: '📋', t: 'Menú nuevo 📋 Bitácora', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Reportabilidad de la App Bitácora de tus áreas: <b>Aperturas</b> (brigada, avance del turno, dotación y reemplazantes; Excel Aperturas / Personal), ' +
           '<b>Actividades</b> por clasificación (Prevención, Relacionamiento, Silvicultura, Combate) con fotos, <b>Mapa</b> con la ruta asignada del recurso e ' +
           '<b>Indicadores</b>: % del turno registrado, horas por clasificación y recursos de turno sin apertura.' },
      { ico: '👥', t: 'Reemplazantes en Personas del recurso', perfiles: ['admin', 'subgerente', 'grt', 'jefe'],
        d: 'Quien entra como reemplazo en una apertura (con su RUT) queda en Gestión de Recursos › 👥 Personas marcado <b>Reemplazante</b>.' },
    ],
  },
  {
    id: '2026-11-21-usuarios-recursos', fecha: '21-11-2026', titulo: 'Usuarios Recursos y Modo SSO',
    items: [
      { ico: '🔑', t: 'Usuarios Recursos (App Bitácora)', perfiles: ['admin'],
        d: 'En Administración › <b>🔑 Usuarios Recursos</b> creas la cuenta de cada recurso de prevención: usuario = inicial del nombre + apellido del líder / ⭐ titular (Alex Medina → <code>amedina</code>) y una clave al azar, ' +
           'una por una o <b>todas las faltantes</b> de un área (baja un Excel con usuarios y claves). Cambias claves y activas / desactivas cuentas. Estas cuentas solo entran a la App Bitácora.' },
      { ico: '🦺', t: 'Modo SSO y perfil SSO sin comunas', perfiles: ['admin'],
        d: 'En tu menú de usuario › «Ver como…» está el <b>🦺 Modo SSO</b> para revisar lo que ve ese perfil. Al crear un usuario SSO ya no se piden comunas.' },
    ],
  },
  {
    id: '2026-11-21-turnos-gestores-temporada', fecha: '21-11-2026', titulo: 'Turnos de Gestores',
    items: [
      { ico: '👥', t: 'Turnos de Gestores por temporada', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'Ahora se ve la <b>temporada completa (diciembre a marzo)</b> con solo los <b>sábados, domingos y feriados</b> 🎉. Los días ya pasados quedan bloqueados 🔒. ' +
           'Programan el <b>Jefe de Área</b> y el <b>delegado de prevención</b> del área; si necesitas un cambio, el sistema te indica a qué delegado informar.' },
      { ico: '🦺', t: 'Delegados de prevención', perfiles: ['admin'],
        d: 'En Administración › <b>🦺 Delegados de prevención</b> asignas el delegado de cada área y mantienes la lista de <b>feriados</b>.' },
    ],
  },
  {
    id: '2026-11-21-perfil-sso', fecha: '21-11-2026', titulo: 'Perfil SSO',
    items: [
      { ico: '🦺', t: 'Bienvenido al Sistema de Copamiento', perfiles: ['sso'],
        d: 'Tu perfil <b>SSO (Gestión en Prevención en Seguridad)</b> consulta los recursos de <b>todas las áreas</b> en el menú 🌲 Planificador CMPC: ' +
           '<b>🧭 Planificador gráfico</b> (mapa), <b>📊 Tablero de Recursos</b> y <b>🗂️ Gestión de Recursos</b>, con las 👥 personas de cada recurso. ' +
           'Puedes filtrar y descargar a Excel o PDF; los datos no se modifican desde tu perfil.' },
      { ico: '🦺', t: 'Nuevo perfil SSO', perfiles: ['admin'],
        d: 'En Administración › Usuarios ya puedes crear el <b>Perfil SSO (Gestión en Prevención en Seguridad)</b>: solo consulta de Planificador gráfico, Tablero y ' +
           'Gestión de Recursos de todas las áreas, con las personas de cada recurso.' },
    ],
  },
  {
    id: '2026-11-19-ppa-reporte', fecha: '19-11-2026', titulo: 'PPA: reporte del área y app sin señal',
    items: [
      { ico: '📈', t: 'PPA › Reporte del área', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'Nuevo reporte de tus áreas con el <b>avance general</b> (sobre todo el período) y el <b>avance a la fecha</b>, las medidas pendientes y atrasadas, ' +
           'las acciones registradas con fotos y mapa, y tablas por sector y por plan.' },
      { ico: '🌲', t: 'Fundos y límite del área en las acciones registradas', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'El mapa de 📸 Acciones registradas muestra el límite del área con sus sectores y los fundos CMPC con su nombre (al acercarte). Se apagan en el control de capas del mapa.' },
      { ico: '📵', t: 'App Prevención sin señal', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'grd'],
        d: 'La app abre sin señal con tus datos guardados y deja los avances en pendientes; al volver la señal los envía sola.' },
    ],
  },
  {
    id: '2026-11-18-ppa-eliminar', fecha: '18-11-2026', titulo: 'App Prevención Territorial',
    items: [
      { ico: '📊', t: 'PPA: avance general y avance a la fecha', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'En los tableros del PPA (web y app) hay dos indicadores nuevos: <b>Avance general del PPA</b> (lo hecho sobre la meta de todo el período) ' +
           'y <b>Avance a la fecha</b> (lo hecho sobre lo que ya debía estar hecho).' },
      { ico: '🗂️', t: 'Sectores y fundos al registrar actividades', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'En la app, el mapa para ubicar una actividad muestra los <b>sectores</b> y los <b>fundos CMPC</b> del área con sus nombres. ' +
           'Con el botón 🗂️ puedes apagar cada capa o las etiquetas; los nombres aparecen al acercarte.' },
      { ico: '🗑️', t: 'Eliminar un registro del PPA', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'En la app, en los registros de una medida, quien ingresó un avance puede <b>modificarlo o eliminarlo</b> (el Administrador, cualquiera). ' +
           'Los demás usuarios del área solo lo ven.' },
    ],
  },
  {
    id: '2026-11-18-planificador-capas', fecha: '18-11-2026', titulo: 'Planificador de Alertas: más capas',
    items: [
      { ico: '🗺️', t: 'Entidades territoriales en el Planificador', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'grd', 'visor'],
        d: 'Lo cargado en <b>Planificación Territorial Comuna</b> (juntas de vecinos, fuentes de agua, escuelas, puentes… e incendios registrados) ' +
           'ahora también se ve en el <b>Planificador de Alertas</b>, en 🗂️ Capas › «🗺️ Planificación Territorial». Ahí es solo consulta: se edita en su propio módulo.' },
      { ico: '🌾', t: 'Capas de Agricultores en el Planificador', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'En 🗂️ Capas › «🌾 Agricultores»: <b>predios</b> y <b>agricultores</b> por nivel de riesgo, y las <b>actividades registradas</b> de los últimos 30 días.' },
    ],
  },
  {
    id: '2026-11-17-focos-nasa', fecha: '17-11-2026', titulo: 'Focos de calor NASA',
    items: [
      { ico: '🛰️', t: 'Capa «Focos de calor NASA»', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'grd', 'visor'],
        d: 'En el mapa, panel <b>Capas</b>: incendios activos detectados por los satélites de la NASA (VIIRS y MODIS) en las últimas <b>24 h, 48 h o 7 días</b>. ' +
           'El color indica hace cuánto se detectó y el tamaño la potencia del fuego. Toca un punto para ver hora, satélite y confianza. Es una detección satelital: confírmala en terreno.' },
    ],
  },
  {
    id: '2026-11-17-windfinder', fecha: '17-11-2026', titulo: 'Meteorología: Windfinder',
    items: [
      { ico: '🪁', t: 'Pestaña Windfinder en Meteorología', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'grd', 'visor'],
        d: 'En el Dashboard, junto a <b>API Meteorología</b>, <b>Windy</b> y <b>DGAC</b>, ahora está <b>🪁 Windfinder</b>: pronóstico de viento, ráfagas, ' +
           'temperatura y lluvia del lugar de Windfinder más cercano a la comuna. Puedes elegir otro lugar cercano y de 2 a 4 días.' },
    ],
  },
  {
    id: '2026-11-16', fecha: '16-11-2026', titulo: 'Novedades de noviembre',
    items: [
      { ico: '📋', t: 'PPA para Jefes de Área y Gestores', perfiles: ['jefe', 'grt', 'subgerente'],
        d: 'Nuevo menú <b>📋 PPA ▾</b> con el Plan de Prevención de <b>tus áreas</b> (solo consulta): <b>📄 Detalle</b>, <b>🎯 Metas</b> (meta y avance de cada quincena) y ' +
           '<b>🧩 Avance por sector</b> (medidas, por vencer, vencidas y % a la fecha, con las fotos y la ubicación de las acciones). Filtra por <b>sector</b> y <b>plan</b>.' },
      { ico: '🧩', t: 'PPA › Avance por sector', perfiles: ['admin'],
        d: 'Vista nueva del PPA por sector (misma lógica del Seguimiento). El PPA ya está abierto, solo consulta, a Jefes de Área, Gestores (GRT) y Subgerentes en sus áreas.' },
      { ico: '📈', t: 'Seguimiento › 📋 PPA', perfiles: ['admin', 'subgerente'],
        d: 'Pestaña nueva con cada área: total de medidas, ⏳ por vencer, ⏰ vencidas y % de avance a la fecha. Botones para ver las <b>pendientes y atrasadas</b> (por sector y plan) ' +
           'y las <b>acciones registradas</b> con sus fotos y su ubicación en el mapa. También en el Excel.' },
      { ico: '📊', t: 'PPA › Gráfico de cumplimiento', perfiles: ['admin'],
        d: 'En el Tablero de Gestión: cumplimiento a la fecha por grupo, área, acción general o medida, descargable como imagen.' },
      { ico: '📱', t: 'App Prevención Territorial', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'grd'],
        d: 'Entra con tu mismo correo y clave. Registra los avances del PPA (también sin señal), ve el <b>% de cumplimiento al mes</b>, medidas vencidas y del mes, ' +
           'los <b>recursos</b> de tu área con su ícono y mapa, el <b>copamiento</b> por comuna y la meteorología. Se <b>actualiza sola</b> cuando hay versión nueva.' },
      { ico: '🚓', t: 'App de Patrullaje', perfiles: ['admin', 'subgerente', 'jefe', 'grt', 'grd'],
        d: 'Alertas compartidas en tiempo real con la hora de cada reporte, mapa estilo Waze, botón 🔄 de sincronización, solo los reportes del día y solo las rutas y áreas de la institución del patrullero.' },
      { ico: '🗺️', t: 'Mapa vivo SIG', perfiles: ['admin', 'subgerente', 'jefe'],
        d: 'Prevención › 📱 App de Patrullaje › <b>🗺️ Mapa vivo SIG</b>: las alertas de la jornada y los patrulleros en el mapa, con refresco automático.' },
      { ico: '🌦️', t: 'Meteorología: 3 visiones', perfiles: ['admin', 'jefe', 'grt', 'grd', 'visor'],
        d: 'En el Dashboard puedes alternar entre <b>API-Meteorología</b>, <b>Windy</b> y la <b>DGAC</b> (Dirección Meteorológica de Chile).' },
      { ico: '🏗️', t: 'Recursos de Operaciones', perfiles: ['admin', 'subgerente', 'jefe', 'grt'],
        d: 'Nueva pertenencia «Operaciones» (camión de transporte, jefe y supervisor de faena, <b>punto de faena</b> con ícono de cosechadora) y su grupo en la simbología.' },
    ],
  },
];
function novClave_() { return 'novedades_vistas_' + ((state.user && state.user.id) || (state.perfil && state.perfil.id) || 'anon'); }
function novVistas_() { try { return JSON.parse(localStorage.getItem(novClave_()) || '[]'); } catch (e) { return []; } }
function novMarcarVistas_(ids) { try { localStorage.setItem(novClave_(), JSON.stringify([...new Set(novVistas_().concat(ids))])); } catch (e) { /* sin almacenamiento */ } }
function novPerfil_() { try { return typeof ayPerfil_ === 'function' ? ayPerfil_() : 'visor'; } catch (e) { return 'visor'; } }
/** Novedades (con sus ítems filtrados por perfil) que este usuario aún no ve; con `todas` = las de los últimos envíos aunque ya las haya visto. */
function novPendientes_(todas) {
  const p = novPerfil_(), vistas = new Set(novVistas_());
  return NOVEDADES.filter(n => todas || !vistas.has(n.id))
    .map(n => Object.assign({}, n, { items: n.items.filter(i => !i.perfiles || i.perfiles.includes(p)) }))
    .filter(n => n.items.length);
}
/** Muestra las novedades no vistas (al ingresar). `forzar` = abrirlas desde el botón aunque ya se hayan visto. */
function abrirNovedades_(forzar) {
  const lista = novPendientes_(!!forzar).slice(0, forzar ? 3 : 10);
  if (!lista.length) { if (forzar) mostrarToast_('No hay novedades para tu perfil.'); return; }
  let ov = document.getElementById('nov-modal');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'nov-modal'; ov.className = 'modal-overlay'; ov.style.position = 'fixed'; ov.style.zIndex = '6000';   // sobre la Ayuda (5500)
    document.body.appendChild(ov);
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-nov-ok]')) cerrarNovedades_(); });
  }
  ov.dataset.ids = JSON.stringify(lista.map(n => n.id));
  ov.innerHTML = '<div class="modal-card nov-card" role="dialog" aria-label="Novedades del sistema">' +
    '<div class="nov-cab"><span class="nov-ico">🆕</span><div><h3>Novedades del Sistema de Copamiento</h3><p class="coords">Lo nuevo para tu perfil · se muestra una sola vez</p></div></div>' +
    '<div class="nov-cuerpo">' + lista.map(n => '<div class="nov-bloque"><div class="nov-fecha">' + escapeHtml_(n.titulo) + ' · ' + escapeHtml_(n.fecha) + '</div>' +
      n.items.map(i => '<div class="nov-item"><span>' + i.ico + '</span><div><b>' + escapeHtml_(i.t) + '</b><p>' + i.d + '</p></div></div>').join('') + '</div>').join('') + '</div>' +
    '<div class="nov-pie"><small>Puedes volver a verlas en <b>❓ Ayuda › 🆕 Novedades</b>.</small><button class="btn-primary" data-nov-ok>Entendido</button></div></div>';
  ov.classList.add('show');
}
function cerrarNovedades_() {
  const ov = document.getElementById('nov-modal'); if (!ov) return;
  try { novMarcarVistas_(JSON.parse(ov.dataset.ids || '[]')); } catch (e) { /* nada */ }
  ov.classList.remove('show');
}
/** Llamada al terminar el ingreso (bootstrap, js/01): solo si hay algo nuevo para el perfil. */
function mostrarNovedadesAlIngresar_() {
  if (!state.perfil || document.getElementById('nov-modal')?.classList.contains('show')) return;
  if (novPendientes_(false).length) abrirNovedades_(false);
}
