import type { ProjectedTerminalMessageId } from '../en-US';

export const esESProjectedTerminalMessages = {
	'terminal.projected.action.category': 'Terminal',
	'terminal.projected.action.clear': 'Borrar terminal',
	'terminal.projected.action.copy': 'Copiar',
	'terminal.projected.action.copyLink': 'Copiar vínculo o ruta de acceso',
	'terminal.projected.action.findNext': 'Buscar coincidencia siguiente',
	'terminal.projected.action.findOpen': 'Buscar en el terminal',
	'terminal.projected.action.findPrevious': 'Buscar coincidencia anterior',
	'terminal.projected.action.hintsOpen': 'Selección rápida',
	'terminal.projected.action.insertPaths': 'Insertar rutas',
	'terminal.projected.action.insertText': 'Insertar texto',
	'terminal.projected.action.openLink': 'Abrir vínculo o archivo',
	'terminal.projected.action.paste': 'Pegar',
	'terminal.projected.action.promptNext': 'Desplazarse al siguiente símbolo del sistema del shell',
	'terminal.projected.action.promptPrevious':
		'Desplazarse al anterior símbolo del sistema del shell',
	'terminal.projected.action.reset': 'Restablecer terminal',
	'terminal.projected.action.scrollLineDown': 'Desplazarse una línea hacia abajo',
	'terminal.projected.action.scrollLineUp': 'Desplazarse una línea hacia arriba',
	'terminal.projected.action.scrollPageDown': 'Desplazarse una página hacia abajo',
	'terminal.projected.action.scrollPageUp': 'Desplazarse una página hacia arriba',
	'terminal.projected.action.scrollToBottom': 'Desplazarse al final',
	'terminal.projected.action.scrollToTop': 'Desplazarse al principio',
	'terminal.projected.action.selectAll': 'Seleccionar todo',
	'terminal.projected.action.takeControl': 'Escribir aquí',
	'terminal.projected.action.quotaResumeDecline': 'No reanudar tras restablecerse la cuota',
	'terminal.projected.action.quotaResumeRequest': 'Reanudar tras restablecerse la cuota',
	'terminal.projected.unavailable.disconnected': 'Terminal desconectado',
	'terminal.projected.unavailable.noSelection': 'Selecciona texto primero',
	'terminal.projected.accessibility.deleted': 'Eliminado: {text}',
	'terminal.projected.accessibility.row': 'Fila {row} del terminal: {text}',
	'terminal.projected.accessibility.screenCursor':
		'Pantalla del terminal, cursor en la fila {row}, columna {column}',
	'terminal.projected.accessibility.selection': 'Texto seleccionado: {text}',
	'terminal.projected.connectionFailure': 'Error en la conexión del terminal.',
	'terminal.projected.connectionRecovering': 'Volviendo a conectar…',
	'terminal.projected.disconnected': 'Desconectado',
	'terminal.projected.exited': 'El terminal ha terminado',
	'terminal.projected.connectionRetry': 'Reintentar',
	'terminal.projected.machine.disconnected': 'Máquina desconectada',
	'terminal.projected.machine.disconnectedDescription':
		"Los programas siguen ejecutándose allí; lo que escribas no se envía. Para conectar la máquina, selecciona Conectar en su página de Configuración › Máquinas o ejecuta 'orchbee machine connect'.",
	'terminal.projected.machine.givenUpDescription':
		'Orchbee ha dejado de intentar volver a conectarse a la máquina de este terminal y no puede llegar a sus terminales. Un terminal nuevo en la máquina lo volverá a intentar.',
	'terminal.projected.machine.heldBySession': 'Esperando a otra sesión',
	'terminal.projected.machine.heldBySessionDescription':
		'La sesión «{session}» sigue ejecutando Orchbee {version} y mantiene las conexiones con las máquinas. Los programas siguen ejecutándose allí; lo que escribas no se envía. Cuando esa sesión se actualice, las máquinas se conectarán aquí por sí solas. Al cambiar a ella, se actualiza.',
	'terminal.projected.machine.heldBySessionUnnamedDescription':
		'Otra sesión sigue ejecutando Orchbee {version} y mantiene las conexiones con las máquinas. Los programas siguen ejecutándose allí; lo que escribas no se envía. Cuando esa sesión se actualice, las máquinas se conectarán aquí por sí solas. Al cambiar a una sesión más antigua, se actualiza.',
	'terminal.projected.machine.hubElevated': 'Bloqueado por un Orchbee de administrador',
	'terminal.projected.machine.hubElevatedDescription':
		'Un Orchbee que se ejecuta como administrador en este equipo, como uno abierto por SSH o en un terminal de administrador, mantiene las conexiones con las máquinas, así que la máquina de este terminal no puede volver a conectarse. Cierra ese Orchbee y la máquina se volverá a conectar por sí sola. Los programas siguen ejecutándose allí; lo que escribas no se envía.',
	'terminal.projected.machine.localNeedsUpdate': 'Este equipo necesita actualizarse',
	'terminal.projected.machine.localNeedsUpdateDescription':
		'El Orchbee de la máquina de este terminal es más reciente que el de este equipo. Los programas siguen ejecutándose allí; lo que escribas no se envía. Para actualizar este equipo, abre Configuración › Acerca de › Actualizaciones.',
	'terminal.projected.machine.needsUpdate': 'La máquina necesita actualizarse',
	'terminal.projected.machine.needsUpdateDescription':
		"El Orchbee de la máquina de este terminal es más antiguo que el de este equipo. Los programas siguen ejecutándose allí; lo que escribas no se envía. Para actualizarlo, selecciona Actualizar en su página de Configuración › Máquinas o ejecuta 'orchbee machine connect --install'.",
	'terminal.projected.machine.reconnectingDescription':
		'Orchbee ha perdido el contacto con la máquina de este terminal y está volviendo a conectarse. Los programas siguen ejecutándose allí; lo que escribas hasta entonces no se envía.',
	'terminal.projected.machine.removed': 'Máquina quitada',
	'terminal.projected.machine.stopped': 'Detenido por {machine}',
	'terminal.projected.machine.stoppedDescription':
		'{machine} ha recuperado estos terminales y los programas que se ejecutaban en ellos han terminado. Un terminal nuevo en {machine} volverá a usarla.',
	'terminal.projected.machine.stoppedUnnamed': 'Detenido por su máquina',
	'terminal.projected.machine.stoppedUnnamedDescription':
		'Su máquina ha recuperado estos terminales y los programas que se ejecutaban en ellos han terminado. Un terminal nuevo en esa máquina volverá a usarla.',
	'terminal.projected.machine.switchToSession': 'Cambiar a {session}',
	'terminal.projected.machine.update': 'Actualizar',
	'terminal.projected.machine.updateThisComputer': 'Actualizar este equipo',
	'terminal.projected.machine.updating': 'Actualizando máquina…',
	'terminal.projected.machine.updatingDescription':
		'Orchbee está actualizando la máquina de este terminal a la versión de este equipo. Los programas siguen ejecutándose allí; lo que escribas hasta entonces no se envía.',
	'terminal.projected.runtime.givenUp': 'No se puede volver a conectar',
	'terminal.projected.runtime.givenUpDescription':
		'Los programas siguen ejecutándose, pero Orchbee no puede llegar a ellos y lo sigue intentando. Detener todas las sesiones y salir los detiene; el siguiente inicio vuelve a abrir tu diseño.',
	'terminal.projected.runtime.reconnectingDescription':
		'Orchbee ha perdido el contacto con sus terminales y está volviendo a conectarse. Los programas siguen ejecutándose; lo que escribas hasta entonces no se envía.',
	'terminal.projected.control.busy':
		'No se pudo escribir aquí: las ventanas de Orchbee muestran demasiados terminales a la vez. Muestra menos y vuelve a intentarlo.',
	'terminal.projected.control.outcomeUnknown':
		'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
	'terminal.projected.control.refused': 'No se pudo pasar la escritura a esta ventana.',
	'terminal.projected.control.take': 'Escribir aquí',
	'terminal.projected.control.taking': 'Cambiando…',
	'terminal.projected.control.viewOnly': 'Solo ver',
	'terminal.projected.control.viewOnlyCropped': 'Solo ver · Solo se muestra una parte',
	'terminal.projected.control.viewOnlyCroppedReason':
		'Envía lo que escribes a este terminal. Hasta entonces, solo se muestra la parte que rodea al cursor; desplázate hacia arriba para leer el resto.',
	'terminal.projected.control.viewOnlyReason': 'Envía lo que escribes a este terminal.',
	'terminal.projected.quotaResume.accept': 'Reanudar',
	'terminal.projected.quotaResume.decline': 'No reanudar',
	'terminal.projected.quotaResume.dismiss': 'Descartar',
	'terminal.projected.quotaResume.due':
		'Reanudando ahora · {sends, select, prompt {envía: {prompt}} other {envía tu borrador}}',
	'terminal.projected.quotaResume.failed': 'No se pudo reanudar',
	'terminal.projected.quotaResume.held':
		'Se reanuda cuando termines · {sends, select, prompt {envía: {prompt}} other {envía tu borrador}}',
	'terminal.projected.quotaResume.inUse': 'No se reanudó: el terminal estaba en uso',
	'terminal.projected.quotaResume.notChanged': 'No se pudo aplicar el cambio.',
	'terminal.projected.quotaResume.now': 'Reanudar ahora',
	'terminal.projected.quotaResume.offered': '¿Reanudar ({time})?',
	'terminal.projected.quotaResume.waiting':
		'Reanudación: {time} · {sends, select, prompt {envía: {prompt}} other {envía tu borrador}}',
	'terminal.projected.failure.control':
		'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
	'terminal.projected.failure.input': 'No se pudo enviar la entrada.',
	'terminal.projected.failure.request': 'No se pudo completar la acción del terminal.',
	'terminal.projected.failure.resize': 'No se pudo cambiar el tamaño del terminal.',
	'terminal.projected.failure.selection': 'No se pudo actualizar la selección.',
	'terminal.projected.runtimeFailure': 'Error del terminal',
	'terminal.projected.copy.failed': 'No se pudo copiar la selección.',
	'terminal.projected.clipboard.writeFailed': 'No se pudo copiar el texto al portapapeles.',
	'terminal.projected.commandCompleted.body':
		'El comando se completó en {duration, number} segundos con el código de salida {exitCode, number}.',
	'terminal.projected.commandCompleted.title': 'Comando del terminal completado',
	'terminal.projected.find.close': 'Cerrar búsqueda',
	'terminal.projected.find.idle': 'Busca en la salida conservada del terminal.',
	'terminal.projected.find.invalidRegex': 'Escribe una expresión regular válida.',
	'terminal.projected.find.label': 'Buscar en el terminal',
	'terminal.projected.find.matchCase': 'Coincidir mayúsculas y minúsculas',
	'terminal.projected.find.next': 'Coincidencia siguiente',
	'terminal.projected.find.noResults': 'No hay coincidencias',
	'terminal.projected.find.placeholder': 'Buscar',
	'terminal.projected.find.previous': 'Coincidencia anterior',
	'terminal.projected.find.result': '{current, number} de {total, number} coincidencias',
	'terminal.projected.find.resultLimit': 'Se muestran las primeras {total, number} coincidencias.',
	'terminal.projected.find.searching': 'Buscando en la salida conservada del terminal…',
	'terminal.projected.find.timeout': 'La búsqueda se detuvo al alcanzar el límite de tiempo.',
	'terminal.projected.find.unavailable': 'No se pudo buscar en la salida del terminal.',
	'terminal.projected.find.useRegex': 'Usar expresión regular',
	'terminal.projected.find.wholeWord': 'Solo palabras completas',
	'terminal.projected.history.evicted':
		'La salida anterior del terminal se ha descartado del historial conservado.',
	'terminal.projected.history.range':
		'Se muestran las filas {start} a {end} de {total} del terminal.',
	'terminal.projected.history.unavailable':
		'El historial conservado del terminal no está disponible para esta conexión.',
	'terminal.projected.hints.active':
		'{count, plural, one {Hay una pista de terminal activa.} other {Hay # pistas de terminal activas.}} Escribe una etiqueta o pulsa Esc para cancelar.',
	'terminal.projected.hints.failed': 'No se pudo usar el destino seleccionado.',
	'terminal.projected.hints.loading': 'Buscando pistas en el terminal…',
	'terminal.projected.hints.noMatches': 'No hay destinos compatibles visibles en el terminal.',
	'terminal.projected.hints.stale': 'No se pudo seleccionar el destino: la salida ha cambiado.',
	'terminal.projected.hints.unavailable': 'No se pudieron buscar destinos en la salida visible.',
	'terminal.projected.input': 'Entrada del terminal',
	'terminal.projected.mobile.alt': 'Alt',
	'terminal.projected.mobile.arrowDown': 'Flecha abajo',
	'terminal.projected.mobile.arrowLeft': 'Flecha izquierda',
	'terminal.projected.mobile.arrowRight': 'Flecha derecha',
	'terminal.projected.mobile.arrowUp': 'Flecha arriba',
	'terminal.projected.mobile.control': 'Control',
	'terminal.projected.mobile.controls': 'Controles móviles del terminal',
	'terminal.projected.mobile.escape': 'Escape',
	'terminal.projected.mobile.keyboard.hide': 'Ocultar teclado',
	'terminal.projected.mobile.keyboard.show': 'Mostrar teclado',
	'terminal.projected.mobile.tab': 'Tab',
	'terminal.projected.progress.label': 'Progreso de la tarea del terminal',
	'terminal.projected.link.actions': 'Acciones del vínculo',
	'terminal.projected.link.blocked':
		'No se pudo abrir el vínculo: los vínculos de este tipo están bloqueados.',
	'terminal.projected.link.copied': 'Copiado',
	'terminal.projected.link.copy': 'Copiar vínculo',
	'terminal.projected.link.copyEmail': 'Copiar dirección de correo',
	'terminal.projected.link.copyFailed': 'No se pudo copiar el vínculo.',
	'terminal.projected.link.copyPath': 'Copiar ruta de acceso',
	'terminal.projected.link.failed': 'No se pudo abrir el vínculo o el archivo.',
	'terminal.projected.link.fileMissing': 'No se pudo abrir el archivo: no existe.',
	'terminal.projected.link.fileOutside':
		'No se pudo abrir el archivo: está fuera del directorio actual del espacio de trabajo.',
	'terminal.projected.link.folder': 'No se pueden previsualizar carpetas.',
	'terminal.projected.link.onlyOn': 'Solo accesible en {machine}',
	'terminal.projected.link.openEmail': 'Redactar correo',
	'terminal.projected.link.openFile': 'Abrir archivo',
	'terminal.projected.link.openInOrchbee': 'Abrir en Orchbee',
	'terminal.projected.link.openInSystemBrowser': 'Abrir en el navegador del sistema',
	'terminal.projected.link.openUrl': 'Abrir vínculo',
	'terminal.projected.link.shortcut': '{modifier} + clic',
	'terminal.projected.link.stale': 'No se pudo abrir el destino: ha cambiado.',
	'terminal.projected.paste.failed': 'No se pudo pegar el texto del portapapeles.',
	'terminal.projected.paste.sendFailed':
		'No se pudo pegar: los archivos no llegaron a la máquina de este terminal.',
	'terminal.projected.paste.sending': 'Enviando a la máquina de este terminal…',
	'terminal.projected.paste.sendNoSpace':
		'No se pudo pegar: la máquina de este terminal no tiene espacio en disco.',
	'terminal.projected.paste.sendTooLarge':
		'No se pudo pegar: lo que se pega en otra máquina puede ocupar como máximo 64 MB.',
	'terminal.projected.paste.sendUnreadable':
		'No se pudo pegar: no se pudo leer un archivo. Las carpetas no se pueden pegar en otra máquina.',
	'terminal.projected.pasteReview.cancel': 'Cancelar',
	'terminal.projected.pasteReview.confirm': 'Pegar',
	'terminal.projected.pasteReview.controls':
		'{count, plural, one {# carácter de control se reemplazará} other {# caracteres de control se reemplazarán}} por espacios.',
	'terminal.projected.pasteReview.description': 'Revisa este texto antes de enviarlo al terminal.',
	'terminal.projected.pasteReview.multiline':
		'Lo que vas a pegar contiene varias líneas y puede ejecutar varios comandos.',
	'terminal.projected.pasteReview.original': 'Texto original pegado',
	'terminal.projected.pasteReview.title': 'Revisar lo que se pega en el terminal',
	'terminal.projected.pasteReview.truncated': 'Vista previa truncada.',
	'terminal.projected.screen': 'Pantalla del terminal',
	'terminal.projected.selection.evicted':
		'La selección del terminal se ha descartado del historial conservado.',
	'terminal.projected.launch.close': 'Cerrar',
	'terminal.projected.launch.directoryInaccessible':
		'{place, select, local {No se puede acceder a esta carpeta.} named {No se puede acceder a esta carpeta en {machine}.} other {No se puede acceder a esta carpeta en la máquina de este terminal.}}',
	'terminal.projected.launch.directoryMissing':
		'{place, select, local {Esta carpeta no existe.} named {Esta carpeta no existe en {machine}.} other {Esta carpeta no existe en la máquina de este terminal.}}',
	'terminal.projected.launch.executableFailed':
		'No se pudo iniciar el programa. Comprueba que el archivo existe y es accesible.',
	'terminal.projected.launch.failed': 'No se pudo crear el terminal',
	'terminal.projected.launch.notADirectory':
		'{place, select, local {Esta ruta no es una carpeta.} named {Esta ruta no es una carpeta en {machine}.} other {Esta ruta no es una carpeta en la máquina de este terminal.}}',
	'terminal.projected.newTab': 'Nueva pestaña',
	'terminal.projected.newChildTerminal': 'Nuevo terminal hijo',
	'terminal.projected.launch.shellFailed':
		'No se pudo iniciar el shell. Comprueba su perfil de inicio y su directorio de trabajo.',
	'terminal.projected.launch.unavailable': 'Terminal no disponible',
	'terminal.projected.heldRestore.title': 'Carpeta no disponible',
	'terminal.projected.heldRestore.retry': 'Reintentar',
	'terminal.projected.heldRestore.startInHome': 'Iniciar en la carpeta personal',
	'terminal.projected.endedBeforeRestart.title':
		'{kind, select, exited {El terminal terminó antes del reinicio · código {code}} signaled {El terminal terminó antes del reinicio · señal {signal}} failed {El terminal se detuvo antes del reinicio tras un error de ejecución} other {El terminal terminó antes del reinicio · código de salida no disponible}}',
	'terminal.projected.endedBeforeRestart.reopen': 'Volver a abrir',
	'terminal.projected.display.failed': 'No se pudo mostrar este terminal',
	'terminal.projected.display.failedDescription':
		'El terminal sigue en ejecución. Reinténtalo para volver a mostrarlo.',
	'terminal.projected.display.retry': 'Reintentar',
} as const satisfies Readonly<Partial<Record<ProjectedTerminalMessageId, string>>>;
