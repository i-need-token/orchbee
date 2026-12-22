import type { SessionConnectionMessageId } from '../en-US';

export const esESSessionConnectionMessages = {
	'session.connection.disconnected': 'Desconectado',
	'session.connection.editsHeldBack':
		'Desconectado: las ediciones sin guardar son demasiado grandes para conservarlas al volver a conectar',
	'session.connection.reconnect': 'Volver a conectar',
	'session.connection.reconnectDescription':
		'Vuelve a conectar esta ventana e inicia de nuevo la sesión de Orchbee si se detuvo.',
	'session.connection.unavailable.description':
		'Esta ventana no pudo conectarse a la sesión de Orchbee.',
	'session.connection.unavailable.desktopTooOld':
		'Orchbee Desktop {desktopVersion} es demasiado antiguo para {hasSessionVersion, select, true {la sesión en ejecución ({sessionVersion})} other {la sesión en ejecución}}. Actualiza Orchbee con <command>orchbee update</command> y vuelve a intentarlo.',
	'session.connection.unavailable.developmentBuildMismatch':
		'Esta compilación de desarrollo no puede unirse a la sesión en ejecución. Detenla con <command>orchbee server stop</command> y vuelve a intentarlo.',
	'session.connection.unavailable.otherEnvironment':
		'Esta copia de Orchbee Desktop pertenece a otro entorno y no puede unirse a la sesión en ejecución.',
	'session.connection.unavailable.olderSession.command':
		'Orchbee no pudo abrir una ventana de terminal. Ejecuta este comando en un terminal y escribe el nombre de la sesión cuando te lo pida; cuando Orchbee {sessionVersion} detenga la sesión, esta ventana la volverá a iniciar.',
	'session.connection.unavailable.olderSession.copied': 'Copiado',
	'session.connection.unavailable.olderSession.copy': 'Copiar comando',
	'session.connection.unavailable.olderSession.offered':
		'Orchbee {sessionVersion} ejecuta esta sesión, y Orchbee Desktop {desktopVersion} no puede unirse a ella ni mantener sus terminales en ejecución. Reiniciar terminales abre {system, select, windows {una ventana de consola} macos {una ventana de Terminal} other {una ventana de terminal}} donde Orchbee {sessionVersion} detiene la sesión cuando escribes su nombre, y después esta ventana la vuelve a iniciar: cada terminal se reinicia en su carpeta y los programas que se ejecutan en ellos terminan.',
	'session.connection.unavailable.olderSession.opened':
		'Escribe el nombre de la sesión en {system, select, windows {la ventana de consola} macos {la ventana de Terminal} other {la ventana de terminal}} que se ha abierto. Cuando Orchbee {sessionVersion} detenga la sesión, esta ventana la volverá a iniciar.',
	'session.connection.unavailable.olderSession.restart': 'Reiniciar terminales…',
	'session.connection.unavailable.pathRefused.accessControlList':
		'{system, select, windows {Orchbee no puede usar {path}: sus permisos contienen una entrada que Orchbee no puede comprobar. Quita esa entrada en Propiedades > Seguridad > Opciones avanzadas o establece ORCHBEE_HOME en una carpeta que solo tú puedas abrir.} other {Orchbee no puede usar {path}: tiene una lista de control de acceso que puede dar acceso a otros usuarios. Ejecuta <command>chmod -RN {path}</command> y vuelve a iniciar Orchbee.}}',
	'session.connection.unavailable.pathRefused.locksUnsupported':
		'Orchbee no puede guardar sus datos en {path}: este sistema de archivos no admite bloqueos de archivos. Establece ORCHBEE_HOME en una carpeta del disco de este equipo.',
	'session.connection.unavailable.pathRefused.otherOwner':
		'{system, select, windows {Orchbee no puede usar {path}: su propietario es una cuenta distinta de la tuya, SYSTEM o Administrators. Haz que tu cuenta sea su propietaria en Propiedades > Seguridad > Opciones avanzadas o establece ORCHBEE_HOME en una carpeta de tu propiedad.} other {Orchbee no puede usar {path}: pertenece a otro usuario. Si iniciaste Orchbee con sudo, ejecútalo con tu propio usuario o establece ORCHBEE_HOME en una carpeta de tu propiedad.}}',
	'session.connection.unavailable.pathRefused.othersCanChange':
		'{system, select, windows {Orchbee no puede usar {path}: no tiene permisos, así que cualquier cuenta puede modificarlo. Establece ORCHBEE_HOME en una carpeta del disco de este equipo.} other {Orchbee no puede usar {path}: otros usuarios pueden modificarlo. Ejecuta <command>chmod go-w {path}</command> y vuelve a iniciar Orchbee.}}',
	'session.connection.unavailable.pathRefused.othersCanRead':
		'{system, select, windows {Orchbee no puede usar {path}: sus permisos dan acceso a una cuenta distinta de la tuya, SYSTEM o Administrators. Quita ese acceso en Propiedades > Seguridad > Opciones avanzadas o establece ORCHBEE_HOME en una carpeta que solo tú puedas abrir.} other {Orchbee no puede usar {path}: otros usuarios pueden leerlo. Ejecuta <command>chmod -R go-rwx {path}</command> y vuelve a iniciar Orchbee.}}',
	'session.connection.unavailable.pathRefused.permissionsNotKept':
		'Orchbee no puede guardar sus datos en {path}: este sistema de archivos no conserva los permisos de archivo. Establece ORCHBEE_HOME en una carpeta del disco de este equipo.',
	'session.connection.unavailable.pathRefused.symbolicLink':
		'{system, select, windows {Orchbee no puede usar {path}: es un vínculo o una unión. Orchbee solo guarda sus datos en carpetas reales; establece ORCHBEE_HOME en una de ellas.} other {Orchbee no puede usar {path}: es un enlace simbólico. Solo la propia carpeta de datos y config.toml pueden ser enlaces.}}',
	'session.connection.unavailable.pathRefused.unsafeSocketFolder':
		'Orchbee no puede usar {path} para sus sockets: pertenece a otro usuario o está abierto a otros usuarios. Elimínalo y vuelve a iniciar Orchbee.',
	'session.connection.unavailable.recoveryBlocked':
		'Orchbee no puede iniciar esta sesión mientras el {role, select, server {Server} worker {Worker} other {Terminal Host}} de un inicio anterior siga en ejecución ({program}, proceso {processId}). {system, select, linux {Finaliza ese proceso con <command>kill {processId}</command>} macos {Finaliza ese proceso en Monitor de Actividad} other {Finaliza ese proceso en el Administrador de tareas}} o reinicia el equipo; el siguiente inicio recuperará la sesión por sí solo.',
	'session.connection.unavailable.recoveryRequired':
		'La sesión necesita recuperarse antes de poder iniciarse. Para inspeccionarla, ejecuta <command>orchbee doctor</command> en un terminal.',
	'session.connection.unavailable.serverNotStarted':
		'{cause, select, missing {Orchbee no pudo iniciar esta sesión: el sistema no encontró su archivo de programa. Reinstala Orchbee o comprueba si un software de seguridad eliminó el archivo.} denied {Orchbee no pudo iniciar esta sesión: el sistema denegó el acceso a su archivo de programa. Puede que lo esté bloqueando un software de seguridad o una directiva del sistema.} code {Orchbee no pudo iniciar esta sesión: el sistema se negó a ejecutar su programa (error {code}).} other {Orchbee no pudo iniciar esta sesión: el sistema se negó a ejecutar su programa.}}',
	'session.connection.unavailable.sessionTooOld':
		'{hasSessionVersion, select, true {La sesión en ejecución ({sessionVersion}) es demasiado antigua para Orchbee Desktop {desktopVersion}, y Orchbee no pudo actualizarla. Vuelve a intentarlo dentro de un momento. Si sigue fallando, ejecuta} other {La sesión en ejecución la inició un Orchbee anterior a las comprobaciones de versión. Ejecuta}} <command>server stop</command> con el Orchbee que la inició y vuelve a intentarlo; sus terminales se reiniciarán en sus carpetas.',
	'session.connection.unavailable.storeUnavailable':
		'No se pudo instalar Orchbee en este equipo, así que no puede iniciarse desde este AppImage. Comprueba el espacio libre en disco y <command>ORCHBEE_INSTALL_DIR</command>, y vuelve a intentarlo.',
	'session.connection.unavailable.title': 'La sesión de Orchbee no está disponible',
	'session.connection.unavailable.tryAgain': 'Reintentar',
	'session.connection.workbenchFailed.description':
		'Tus terminales siguen en ejecución en la sesión de Orchbee. Vuelve a cargar la ventana para mostrarlos de nuevo.',
	'session.connection.workbenchFailed.reload': 'Volver a cargar',
	'session.connection.workbenchFailed.title': 'Algo ha fallado en esta ventana',
} as const satisfies Readonly<Partial<Record<SessionConnectionMessageId, string>>>;
