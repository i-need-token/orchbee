import type { DesktopWindowMessageId } from '../en-US';

export const esESDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': 'Activar / Desactivar pantalla completa',
	'desktop.window.action.toggleMaximized': 'Maximizar / Restaurar ventana',
	'desktop.window.category': 'Ventana',
	'desktop.window.crashedClose': 'Cerrar',
	'desktop.window.crashedDetail':
		'Se detuvo dos veces en menos de un minuto, así que Orchbee no la ha vuelto a abrir. Tus terminales siguen en ejecución.',
	'desktop.window.crashedReopen': 'Volver a abrir',
	'desktop.window.crashedTitle': 'La ventana se detuvo de forma inesperada',
	'desktop.window.dataFolderLayoutNewer':
		'{root} lo usó por última vez Orchbee {version}, que cambió la organización de la carpeta. Esta versión no puede abrirla; usa Orchbee {version} o posterior.',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'{root} lo usó por última vez una versión más reciente de Orchbee, que cambió la organización de la carpeta. Esta versión no puede abrirla; usa esa versión o una posterior.',
	'desktop.window.dataFolderNotCreated': 'Orchbee no pudo preparar su carpeta de datos {root}.',
	'desktop.window.dataFolderRefused': 'Orchbee no puede abrir su carpeta de datos',
	'desktop.window.dataFolderUnreadable':
		'Orchbee no puede leer {record}, así que no abrirá {root}. Restaura el archivo o mueve la carpeta a otro sitio para empezar de nuevo.',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOME no contiene una ruta que Orchbee pueda usar. Establécela en una ruta completa que empiece por {system, select, windows {una letra de unidad, como C:\\Users\\you\\.orchbee} macos {/, como /Users/you/.orchbee} other {/, como /home/you/.orchbee}} y vuelve a iniciar Orchbee.',
	'desktop.window.homeVariableInvalid':
		'{variable} no contiene una ruta que Orchbee pueda usar. Establécela en la ruta completa de tu carpeta personal, que empiece por {system, select, windows {una letra de unidad, como C:\\Users\\you} macos {/, como /Users/you} other {/, como /home/you}} y vuelve a iniciar Orchbee.',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {Pulsa Return para cerrar esta ventana.} other {Pulsa Enter para cerrar esta ventana.}}',
	'desktop.window.placementNewer':
		'La posición de la ventana la guardó una versión más reciente de Orchbee, así que esta versión no la cambiará. La ventana se abre con su tamaño predeterminado y no recuerda dónde la colocaste.',
	'desktop.window.placementNotUpdated':
		'Orchbee no pudo actualizar la posición de la ventana de una versión anterior y la ha dejado sin cambios. La ventana se abre con su tamaño predeterminado y no recuerda dónde la colocaste.',
	'desktop.window.recordNoticeClose': 'Cerrar',
	'desktop.window.startFailed': 'Vuelve a iniciar Orchbee. Si sigue sin iniciarse, reinstálalo.',
	'desktop.window.startFailedTitle': 'Orchbee no pudo iniciarse',
	'desktop.window.systemPermission.automation':
		'Un programa de un terminal quiere controlar otra aplicación.',
	'desktop.window.systemPermission.camera':
		'Una página web o un programa de un terminal quiere usar la cámara.',
	'desktop.window.systemPermission.microphone':
		'Una página web o un programa de un terminal quiere usar el micrófono.',
	'desktop.window.updating': 'Actualizando a Orchbee {version}…',
} as const satisfies Readonly<Partial<Record<DesktopWindowMessageId, string>>>;
