import type { WorkbenchMessageId } from '../en-US';

export const esESWorkbenchMessages = {
	'workbench.launch.machineDisconnected':
		'La máquina de este espacio de trabajo está desconectada. Para conectarla, selecciona Conectar en su página de Configuración › Máquinas o ejecuta ‘orchbee machine connect’.',
	'workbench.launch.requestTooLarge':
		'No se pudo iniciar el terminal; acorta los argumentos o las variables de entorno del programa en Configuración.',
	'workbench.launch.terminalLimitReached':
		'Esta sesión alcanzó su límite de 1024 terminales. Cierra algunos terminales para abrir otros nuevos.',
	'workbench.machines.change': 'Cambiar máquina',
	'workbench.machines.changeDisconnected':
		'Esa máquina está desconectada. Para conectarla, selecciona Conectar en su página de Configuración › Máquinas o ejecuta ‘orchbee machine connect’.',
	'workbench.machines.changeDisconnectedNoFolder':
		'Esa máquina está desconectada y este espacio de trabajo aún no tiene ninguna carpeta en ella. Para conectarla, selecciona Conectar en su página de Configuración › Máquinas o ejecuta ‘orchbee machine connect’.',
	'workbench.machines.changeDisconnectedNoFolderNamed':
		'{machine} está desconectada y este espacio de trabajo aún no tiene ninguna carpeta en ella. Para conectarla, selecciona Conectar en su página de Configuración › Máquinas o ejecuta ‘orchbee machine connect’.',
	'workbench.machines.disconnectedNamed':
		'{machine} está desconectada. Para conectarla, selecciona Conectar en su página de Configuración › Máquinas o ejecuta ‘orchbee machine connect’.',
	'workbench.machines.changeFailed': 'No se pudo cambiar la máquina.',
	'workbench.machines.moveAlong':
		'Mover también {terminals, plural, =0 {} one {# terminal inactivo} other {# terminales inactivos}}{both, select, true { y } other {}}{pages, plural, =0 {} one {# página web} other {# páginas web}}',
	'workbench.machines.moveAlongUntold':
		'Mover también sus terminales inactivos{pages, plural, =0 {} one { y # página web} other { y # páginas web}}',
	'workbench.machines.moveConfirm': 'Mover',
	'workbench.machines.moveLeft':
		'{failed, plural, =0 {} one {No se pudo mover {failedNames}{reason, select, disconnected {; {machine} está desconectada} limit {; esta sesión alcanzó su límite de terminales} other {}}.} other {No se pudieron mover {failedNames}{reason, select, disconnected {; {machine} está desconectada} limit {; esta sesión alcanzó su límite de terminales} other {}}.}}{running, plural, =0 {} one {{failed, plural, =0 {} other { }}{runningNames} está ejecutando algo ahora, así que se queda donde está.} other {{failed, plural, =0 {} other { }}{runningNames} están ejecutando algo ahora, así que se quedan donde están.}}',
	'workbench.machines.moveName': '“{name}”{count, plural, =1 {} other { (#)}}',
	'workbench.machines.moveNamesMore': '{count, plural, one {# más} other {# más}}',
	'workbench.machines.moveNewTerminals': 'Los terminales nuevos se abrirán allí.',
	'workbench.machines.movePages':
		'{count, plural, one {{names} se vuelve a cargar allí.} other {{names} se vuelven a cargar allí.}}',
	'workbench.machines.moveReading': 'Comprobando qué terminales están inactivos…',
	'workbench.machines.moveRunning':
		'{count, plural, one {{names} está ejecutando algo y se queda donde está.} other {{names} están ejecutando algo y se quedan donde están.}}',
	'workbench.machines.moveTerminals':
		'{count, plural, one {{names} vuelve a iniciarse allí, sin su salida de hasta ahora.} other {{names} vuelven a iniciarse allí, sin su salida de hasta ahora.}}',
	'workbench.machines.moveTitle': '¿Mover “{workspace}” a {machine}?',
	'workbench.machines.moveTitleHere': '¿Mover “{workspace}” a este equipo?',
	'workbench.machines.moveUnknown':
		'{count, plural, one {No se pudo saber si {names} está inactivo, así que se queda donde está.} other {No se pudo saber si {names} están inactivos, así que se quedan donde están.}}',
	'workbench.machines.moveUntold':
		'Los terminales que ejecutan algo se quedan donde están; los demás vuelven a iniciarse allí, sin su salida de hasta ahora.',
	'workbench.machines.restart': 'Reiniciar',
	'workbench.machines.restartStops': '{program} se detendrá. Los archivos no se mueven.',
	'workbench.machines.restartStopsProgram':
		'El programa que se ejecuta en él se detendrá. Los archivos no se mueven.',
	'workbench.machines.restartTitle': '¿Reiniciar este terminal en {machine}?',
	'workbench.machines.restartTitleHere': '¿Reiniciar este terminal en este equipo?',
	'workbench.machines.terminals': '{count, plural, one {# terminal} other {# terminales}}',
	'workbench.workspaces.moveToProject': 'Mover a proyecto',
	'workbench.workspaces.createProject': 'Nuevo proyecto y mover',
	'workbench.workspaces.ungroup': 'Quitar del proyecto',
	'workbench.workspaces.menu.close': 'Cerrar',
	'workbench.workspaces.menu.newProject': 'Nuevo proyecto…',
	'workbench.workspaces.menu.rename': 'Cambiar nombre',
	'workbench.workspaces.rename.title': 'Cambiar nombre del espacio de trabajo',
	'workbench.projects.menu.dissolve': 'Desagrupar',
	'workbench.projects.menu.new': 'Nuevo proyecto',
	'workbench.projects.menu.rename': 'Cambiar nombre',
	'workbench.projects.rename.title': 'Cambiar nombre del proyecto',
	'workbench.names.required': 'Escribe un nombre.',
	'workbench.names.tooLong': 'Usa como máximo 512 caracteres.',
	'workbench.names.renameSubmit': 'Cambiar nombre',
	'workbench.panels.rename.title': 'Cambiar nombre del panel',
	'workbench.panels.rename.menu': 'Cambiar nombre',
	'workbench.panels.rename.help': 'Déjalo vacío para usar el nombre original.',
	'workbench.projects.closeAll': 'Cerrar todos los espacios de trabajo',
	'workbench.projects.close.closing': 'Cerrando los espacios de trabajo del proyecto · {label}',
	'workbench.projects.closeAll.description':
		'Termina todos los terminales de los espacios de trabajo de “{name}”. Se conservan el proyecto, las ramas y las copias de trabajo.',
	'workbench.projects.closeAll.title':
		'{count, plural, =0 {¿Cerrar espacios de trabajo?} =1 {¿Cerrar espacio de trabajo?} other {¿Cerrar # espacios de trabajo?}}',
	'workbench.sidebar.items.newWorkspace': 'Nuevo espacio de trabajo',
	'workbench.projects.newFolder.title': 'Nueva carpeta',
	'workbench.projects.newFolder.description':
		'Crea una carpeta en la carpeta principal seleccionada y ábrela como proyecto.',
	'workbench.projects.newFolder.parent': 'Carpeta principal',
	'workbench.projects.newFolder.name': 'Nombre de la carpeta',
	'workbench.projects.newFolder.nameHint':
		'Escribe un único nombre nuevo, sin ruta ni puntos o espacios al final.',
	'workbench.projects.newFolder.creating': 'Creando la carpeta…',
	'workbench.projects.newFolder.opening': 'Abriendo el proyecto…',
	'workbench.projects.newFolder.retained':
		'La carpeta se creó y se ha conservado. No se confirmó la apertura del proyecto. Si el proyecto no aparece en la barra lateral, usa Seleccionar carpeta para abrir la carpeta existente.',
	'workbench.projects.newFolder.unknown':
		'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
	'workbench.projects.folderAcquisition.failure.alreadyExists':
		'Ya existe un elemento con este nombre. Escribe otro nombre.',
	'workbench.projects.folderAcquisition.failure.invalidName':
		'Usa un nombre de carpeta único y válido de 255 bytes como máximo, sin separadores de ruta ni nombres de dispositivo reservados.',
	'workbench.projects.folderAcquisition.failure.staleParent':
		'La carpeta principal seleccionada ya no está disponible. Cierra este cuadro de diálogo y vuelve a elegir Nueva carpeta.',
	'workbench.actions.categories.navigation': 'Navegación',
	'workbench.actions.categories.panels': 'Paneles',
	'workbench.actions.categories.projects': 'Proyectos',
	'workbench.actions.categories.search': 'Buscar',
	'workbench.actions.categories.terminal': 'Terminal',
	'workbench.actions.categories.tabs': 'Pestañas',
	'workbench.actions.categories.view': 'Ver',
	'workbench.focus.actions.activeTerminal': 'Enfocar el terminal activo',
	'workbench.focus.actions.nextRegion': 'Enfocar la región siguiente',
	'workbench.focus.actions.previousRegion': 'Enfocar la región anterior',
	'workbench.focus.actions.sidebar': 'Enfocar la barra lateral',
	'workbench.focus.actions.tabStrip': 'Enfocar la barra de pestañas',
	'workbench.terminal.actions.closeActive': 'Cerrar el terminal activo',
	'workbench.terminal.actions.fontSize.decrease': 'Reducir el tamaño de fuente del terminal',
	'workbench.terminal.actions.fontSize.increase': 'Aumentar el tamaño de fuente del terminal',
	'workbench.terminal.actions.fontSize.reset': 'Restablecer el tamaño de fuente del terminal',
	'workbench.rail.label': 'Proyectos',
	'workbench.rail.allWorkspaces': 'Todos los espacios de trabajo',
	'workbench.rail.recents': 'Espacios de trabajo sin proyecto',
	'workbench.rail.scopeState': '{scope}, {state}',
	'workbench.rail.more': 'Configuración y más',
	'workbench.rail.more.inBrowser': '{name}, se abre en el navegador del sistema',
	'workbench.rail.more.shortcuts': 'Métodos abreviados de teclado',
	'workbench.rail.more.whatsNew': 'Novedades',
	'workbench.rail.more.x': 'X (Twitter)',
	'workbench.sidebar.productName': 'Orchbee',
	'workbench.sidebar.label': 'Navegación de Workbench',
	'workbench.sidebar.actions.hide': 'Ocultar la barra lateral',
	'workbench.sidebar.actions.show': 'Mostrar la barra lateral',
	'workbench.sidebar.actions.toggle': 'Alternar la barra lateral',
	'workbench.sidebar.items.newTerminal': 'Nuevo terminal',
	'workbench.sidebar.items.search': 'Buscar',
	'workbench.sidebar.items.settings': 'Configuración',
	'workbench.settings.actions.openSetting': 'Abrir opción de configuración',
	'workbench.settings.actions.openFile': 'Abrir archivo de configuración',
	'workbench.sidebar.items.shortcuts': 'Métodos abreviados',
	'workbench.sidebar.items.update': 'Actualizar',
	'workbench.sidebar.items.updateTooltip':
		'Cambiar a Orchbee {version}. Los terminales siguen en ejecución.',
	'workbench.repository.star': 'Dar una estrella en GitHub',
	'workbench.repository.starButton': 'Dar una estrella',
	'workbench.repository.starHint':
		'¿Te gusta Orchbee? Una estrella en GitHub ayuda a que otros lo descubran.',
	'workbench.update.downloading': 'Descargando Orchbee {version}…',
	'workbench.update.downloadingProgress':
		'Descargando Orchbee {version}… {progress, number, percent}',
	'workbench.update.keepsRunning': 'Los terminales y los agentes siguen en ejecución.',
	'workbench.update.name': 'Actualizar a Orchbee {version}',
	'workbench.update.newVersionAt': '{place}, hay una nueva versión',
	'workbench.update.notice.session': 'La sesión necesita actualizarse',
	'workbench.update.notice.title': 'Nueva versión disponible',
	'workbench.update.stopped.backgroundPrograms':
		'Esperando a que termine un comando configurado o una tarea de un complemento.',
	'workbench.update.stopped.busy': 'Esperando a que termine otra actualización de la sesión.',
	'workbench.update.stopped.checkFailed': 'No se pudo buscar actualizaciones.',
	'workbench.update.stopped.clients': 'Esperando a que se cierre un Orchbee anterior.',
	'workbench.update.stopped.downloadFailed': 'No se pudo descargar.',
	'workbench.update.stopped.hostRequired':
		'Esperándote: esta actualización reinicia todos los terminales.',
	'workbench.update.stopped.installFailed': 'No se pudo instalar la actualización.',
	'workbench.update.stopped.launchFailed': 'No se pudo abrir la nueva versión.',
	'workbench.update.stopped.other': 'La actualización de la sesión no terminó.',
	'workbench.update.switching': 'Cambiando a Orchbee {version}…',
	'workbench.update.unavailable': 'Ahora mismo no hay nada que actualizar.',
	'workbench.update.installing': 'Instalando la actualización…',
	'workbench.update.installFailed':
		'No se pudo instalar la actualización. Vuelve a intentarlo o ejecuta orchbee update.',
	'workbench.update.failed':
		'No se pudo abrir la nueva versión. Pulsa Actualizar para volver a intentarlo.',
	'workbench.update.failedSessionStopped':
		'No se pudo abrir la nueva versión después de que se detuviera la sesión. Pulsa Volver a conectar para iniciarla de nuevo.',
	'workbench.update.hostReplacementWithdrawn':
		'La sesión se actualizó mientras tanto. No se reinicia ningún terminal.',
	'workbench.update.waiting.backgroundPrograms':
		'La sesión ejecuta una versión anterior de Orchbee mientras se ejecuta en ella un comando configurado o una tarea de un complemento. Pulsa Actualizar cuando termine.',
	'workbench.update.waiting.backgroundProgramsByItself':
		'La sesión ejecuta una versión anterior de Orchbee mientras se ejecuta en ella un comando configurado o una tarea de un complemento. Cuando termine, la sesión se actualizará sola.',
	'workbench.update.waiting.busy':
		'La sesión ejecuta una versión anterior de Orchbee mientras sigue en curso otra actualización suya. Pulsa Actualizar cuando termine.',
	'workbench.update.waiting.busyByItself':
		'La sesión ejecuta una versión anterior de Orchbee mientras sigue en curso otra actualización suya. Cuando termine, la sesión se actualizará sola.',
	'workbench.update.waiting.clients':
		'La sesión ejecuta una versión anterior de Orchbee porque tiene conectado un Orchbee anterior. Cierra ese y luego pulsa Actualizar.',
	'workbench.update.waiting.clientsByItself':
		'La sesión ejecuta una versión anterior de Orchbee porque tiene conectado un Orchbee anterior. En cuanto lo cierres, la sesión se actualizará sola.',
	'workbench.update.waiting.hostRequired':
		'Actualizar la sesión reinicia todos los terminales, así que espera a que tú lo decidas: pulsa Actualizar cuando estés listo.',
	'workbench.update.waiting.other':
		'La sesión sigue ejecutando una versión anterior de Orchbee porque su actualización no terminó. Pulsa Actualizar para volver a intentarlo.',
	'workbench.update.machines':
		'Actualizando Orchbee en {count, plural, one {# máquina} other {# máquinas}}…',
	'workbench.update.session.updating':
		'Actualizando la sesión a Orchbee {version}. Los terminales siguen en ejecución.',
	'workbench.update.session.backgroundPrograms':
		'La sesión sigue ejecutando Orchbee {sessionVersion} mientras se ejecuta en ella un comando configurado o una tarea de un complemento. Pulsa Actualizar cuando termine.',
	'workbench.update.session.backgroundProgramsByItself':
		'La sesión sigue ejecutando Orchbee {sessionVersion} mientras se ejecuta en ella un comando configurado o una tarea de un complemento. Cuando termine, la sesión se actualizará sola.',
	'workbench.update.session.busy':
		'La sesión sigue ejecutando Orchbee {sessionVersion} mientras sigue en curso otra actualización suya. Pulsa Actualizar cuando termine.',
	'workbench.update.session.busyByItself':
		'La sesión sigue ejecutando Orchbee {sessionVersion} mientras sigue en curso otra actualización suya. Cuando termine, la sesión se actualizará sola.',
	'workbench.update.session.clients':
		'La sesión sigue ejecutando Orchbee {sessionVersion} porque tiene conectado un Orchbee anterior. Cierra ese y luego pulsa Actualizar.',
	'workbench.update.session.clientsByItself':
		'La sesión sigue ejecutando Orchbee {sessionVersion} porque tiene conectado un Orchbee anterior. En cuanto lo cierres, la sesión se actualizará sola.',
	'workbench.update.session.hostRequired':
		'La sesión sigue ejecutando Orchbee {sessionVersion}. Actualizarla reinicia todos los terminales, así que espera a que tú lo decidas: pulsa Actualizar cuando estés listo.',
	'workbench.update.session.other':
		'La sesión sigue ejecutando Orchbee {sessionVersion} porque su actualización no terminó. Pulsa Actualizar para volver a intentarlo.',
	'workbench.update.terminalsLeft.notice':
		'{count, plural, offset:1 =1 {“{title}” ({workspace}) no pudo pasar a la nueva versión. Sigue ejecutándose en la anterior.} one {“{title}” ({workspace}) y # terminal más no pudieron pasar a la nueva versión. Siguen ejecutándose en la anterior.} other {“{title}” ({workspace}) y # terminales más no pudieron pasar a la nueva versión. Siguen ejecutándose en la anterior.}}',
	'workbench.update.terminalsLeft.action':
		'{count, plural, =1 {Mostrar terminal} other {Mostrar terminales}}',
	'workbench.update.terminalsLeft.title': 'Terminales en la versión anterior',
	'workbench.update.terminalsLeft.description':
		'Siguen ejecutándose tal como están. Reiniciar uno termina el programa que tiene. En su lugar se inicia un terminal nuevo, en su carpeta, con la nueva versión. Con la opción Restaurar terminales tras reiniciar activada, muestra la salida anterior. Un agente compatible continúa su conversación.',
	'workbench.update.terminalsLeft.goTo': 'Ir',
	'workbench.update.terminalsLeft.restart': 'Reiniciar',
	'workbench.update.terminalsLeft.restarting': 'Reiniciando…',
	'workbench.update.terminalsLeft.restartFailed':
		'No se pudo reiniciar. Sigue ejecutándose en la versión anterior.',
	'workbench.update.terminalsLeft.restartAll': 'Reiniciar todos',
	'workbench.update.terminalsLeft.close': 'Cerrar',
	'workbench.update.hostReplacement.title': '¿Reiniciar los terminales para actualizar?',
	'workbench.update.hostReplacement.description':
		'Esta actualización no puede mantener los terminales en ejecución. Cada terminal se reinicia en su carpeta y los programas que se ejecutan en ellos terminan.',
	'workbench.update.hostReplacement.confirm': 'Reiniciar',
	'workbench.actions.unavailable': 'Esto no está disponible ahora mismo.',
	'workbench.tabs.rename.notApplied': 'No se pudo cambiar el nombre de la pestaña.',
	'workbench.tabs.move.notApplied': 'No se pudo mover la pestaña.',
	'workbench.tabs.move.menu': 'Mover a',
	'workbench.tabs.move.action': 'Mover pestaña a…',
	'workbench.tabs.switch.notApplied': 'No se pudo cambiar de pestaña.',
	'workbench.panels.move.notApplied': 'No se pudo mover el panel.',
	'workbench.panels.split.notApplied': 'No se pudo dividir el panel.',
	'workbench.panels.split.limit':
		'No se pudo dividir aquí: ya hay demasiadas divisiones. Elige otro sitio o una pestaña nueva.',
	'workbench.terminal.paths.notInserted': 'No se pudieron insertar las rutas en el terminal.',
	'workbench.projects.rename.notApplied': 'No se pudo cambiar el nombre del proyecto.',
	'workbench.workspaces.rename.notApplied': 'No se pudo cambiar el nombre del espacio de trabajo.',
	'workbench.workspaces.create.notApplied': 'No se pudo crear el espacio de trabajo.',
	'workbench.tab.close.notApplied': 'No se pudo cerrar la pestaña.',
	'workbench.panel.close.notApplied': 'No se pudo cerrar el panel.',
	'workbench.sidebar.environment.development': 'Desarrollo',
	'workbench.sidebar.environment.test': 'Prueba',
	'workbench.sidebar.environment.developmentCheckout':
		'Compilación de desarrollo desde la copia de trabajo {checkout}',
	'workbench.sidebar.environment.testCheckout':
		'Compilación de prueba desde la copia de trabajo {checkout}',
	'workbench.sidebar.sections.project': 'Espacios de trabajo',
	'workbench.sidebar.sections.recents': 'Espacios de trabajo',
	'workbench.recents.actions.collapse': 'Contraer espacios de trabajo',
	'workbench.recents.actions.expand': 'Expandir espacios de trabajo',
	'workbench.recents.actions.toggleExpansion': 'Alternar la expansión de los espacios de trabajo',
	'workbench.sidebar.drop.endOfProjects': 'Final de los proyectos',
	'workbench.projects.actions.collapse': 'Contraer proyecto',
	'workbench.projects.actions.create': 'Crear proyecto',
	'workbench.projects.actions.createWorkspaceAtDirectory':
		'Elegir directorio para el nuevo espacio de trabajo…',
	'workbench.projects.actions.createWorkspace': 'Nuevo espacio de trabajo',
	'workbench.projects.actions.expand': 'Expandir proyecto',
	'workbench.projects.actions.manage': 'Administrar proyecto…',
	'workbench.projects.actions.new': 'Nuevo proyecto…',
	'workbench.projects.actions.newFolder': 'Nueva carpeta…',
	'workbench.projects.actions.options': 'Opciones del proyecto',
	'workbench.projects.actions.remove': 'Desagrupar',
	'workbench.projects.actions.reorder': 'Reordenar proyecto',
	'workbench.projects.actions.selectFolder': 'Seleccionar carpeta…',
	'workbench.sidebar.actions.chooseScope': 'Elegir el proyecto que muestra la barra lateral',
	'workbench.projects.actions.toggleExpansion': 'Alternar la expansión del proyecto',
	'workbench.projects.create.description':
		'Esta carpeta pasa a ser la ubicación inicial del proyecto y de su espacio de trabajo principal.',
	'workbench.projects.create.path': 'Ruta de la carpeta',
	'workbench.projects.create.pathDescription':
		'Escribe una ruta absoluta. El navegador no puede comprobar que exista.',
	'workbench.projects.create.pathOnMachine':
		'Una carpeta en {machine}.{home, select, known { ~ es su carpeta personal.} other {}}',
	'workbench.projects.create.pathPlaceholder': '/ruta/al/proyecto',
	'workbench.projects.create.title': 'Seleccionar carpeta del proyecto',
	'workbench.projects.folderAcquisition.failure.busy': 'Ya hay otra selección de carpeta en curso.',
	'workbench.projects.folderAcquisition.failure.controlUnavailable':
		'La selección de carpetas del escritorio ya no está disponible. Vuelve a intentarlo cuando la ventana se vuelva a conectar.',
	'workbench.projects.folderAcquisition.failure.dialogFailed':
		'No se pudo abrir el selector de carpetas del sistema.',
	'workbench.projects.folderAcquisition.failure.dismiss': 'Aceptar',
	'workbench.projects.folderAcquisition.failure.notFound':
		'La carpeta seleccionada ya no está disponible.',
	'workbench.projects.folderAcquisition.failure.permissionDenied':
		'Orchbee no puede leer ni acceder a la carpeta seleccionada.',
	'workbench.projects.folderAcquisition.failure.title': 'No se pudo añadir la carpeta',
	'workbench.projects.folderAcquisition.failure.validationFailed':
		'No se pudo comprobar la carpeta seleccionada.',
	'workbench.projects.groups.folders': 'Nuevo espacio de trabajo en la carpeta',
	'workbench.resource.actions.cancel': 'Cancelar',
	'workbench.resource.actions.close': 'Cerrar',
	'workbench.resource.actions.create': 'Crear',
	'workbench.workspaces.actions.delete': 'Cerrar espacio de trabajo',
	'workbench.workspaces.actions.activate': 'Activar espacio de trabajo',
	'workbench.workspaces.actions.manage': 'Administrar espacio de trabajo…',
	'workbench.workspaces.actions.options': 'Opciones del espacio de trabajo',
	'workbench.workspaces.actions.reorder': 'Reordenar espacio de trabajo',
	'workbench.workspaces.agents.actions.collapse':
		'Ocultar {count, plural, one {# agente} other {# agentes}} de {workspace}',
	'workbench.workspaces.agents.actions.expand':
		'Mostrar {count, plural, one {# agente} other {# agentes}} de {workspace}',
	'workbench.workspaces.agents.actions.navigate': 'Abrir agente',
	'workbench.workspaces.agents.count':
		'{count, plural, one {# agente en ejecución} other {# agentes en ejecución}}',
	'workbench.workspaces.agents.location': '{tab} · Panel {panel} · {terminal}',
	'workbench.workspaces.agents.location.childTerminal': 'Terminal {position}',
	'workbench.workspaces.agents.location.primaryTerminal': 'Terminal principal',
	'workbench.workspaces.agents.navigationLabel': '{provider}, {status}, {location}',
	'workbench.workspaces.agents.navigationUnavailable': 'Este agente ya no está disponible',
	'workbench.workspaces.close.changed': 'No se pudo cerrar el espacio de trabajo; ha cambiado.',
	'workbench.workspaces.close.closing': 'Cerrando el espacio de trabajo · {label}',
	'workbench.workspaces.confirmDelete.description':
		'Termina todos los terminales de “{name}”. Se conservan las ramas y las copias de trabajo.',
	'workbench.workspaces.confirmDelete.title': '¿Cerrar el espacio de trabajo?',
	'workbench.workspaces.empty.directory': 'Directorio: {path}',
	'workbench.workspaces.empty.noDirectory': 'No hay ningún directorio configurado.',
	'workbench.workspaces.empty.startAgent': 'Iniciar agente',
	'workbench.workspaces.git.added':
		'{count, plural, one {# línea añadida} other {# líneas añadidas}}',
	'workbench.workspaces.git.removed':
		'{count, plural, one {# línea quitada} other {# líneas quitadas}}',
	'workbench.workspaces.machineBlocked': 'Bloqueada',
	'workbench.workspaces.machineDisconnected': 'Desconectada',
	'workbench.workspaces.names.default': 'Espacio de trabajo',
	'workbench.workspaces.setup.directoryRefused.inaccessible': 'No se puede acceder a esta carpeta.',
	'workbench.workspaces.setup.directoryRefused.missing': 'Esta carpeta no existe.',
	'workbench.workspaces.setup.directoryRefused.notADirectory': 'Esta ruta no es una carpeta.',
	'workbench.workspaces.setup.directoryRefused.unavailable': 'Esta carpeta no se puede usar.',
	'workbench.workspaces.setup.directoryRefusedNotice.inaccessible':
		'No se pudo usar {path}: no se puede acceder a la carpeta.',
	'workbench.workspaces.setup.directoryRefusedNotice.missing':
		'No se pudo usar {path}: la carpeta no existe.',
	'workbench.workspaces.setup.directoryRefusedNotice.notADirectory':
		'No se pudo usar {path}: no es una carpeta.',
	'workbench.workspaces.setup.directoryRefusedNotice.unavailable': 'No se pudo usar {path}.',
	'workbench.workspaces.setup.notApplied': 'No se pudo aplicar el cambio.',
	'workbench.workspaces.setup.outcomeUnknown':
		'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
	'workbench.workspaces.setup.stale': 'No se pudo aplicar el cambio porque antes cambió otra cosa.',
	'workbench.search.dialog.title': 'Buscar en Orchbee',
	'workbench.search.dialog.description':
		'Busca agentes, espacios de trabajo, acciones, opciones de configuración y archivos, y abre o ejecuta el resultado seleccionado.',
	'workbench.search.filters.label': 'Filtros de búsqueda',
	'workbench.search.filters.all': 'Todo',
	'workbench.search.filters.agents': 'Agentes',
	'workbench.search.filters.workspaces': 'Espacios de trabajo',
	'workbench.search.filters.actions': 'Acciones',
	'workbench.search.filters.settings': 'Configuración',
	'workbench.search.filters.files': 'Archivos',
	'workbench.search.input.all':
		'Buscar agentes, espacios de trabajo, acciones, configuración y archivos…',
	'workbench.search.input.agents': 'Buscar agentes…',
	'workbench.search.input.workspaces': 'Buscar espacios de trabajo…',
	'workbench.search.input.actions': 'Buscar acciones…',
	'workbench.search.input.settings': 'Buscar en la configuración…',
	'workbench.search.input.files': 'Buscar archivos por nombre…',
	'workbench.search.results.label': 'Resultados de la búsqueda',
	'workbench.search.results.count':
		'{count, plural, =0 {Sin resultados} one {# resultado} other {# resultados}}',
	'workbench.search.searching': 'Buscando…',
	'workbench.search.groups.top': 'Mejor resultado',
	'workbench.search.groups.recent': 'Recientes',
	'workbench.search.groups.suggested': 'Sugerencias',
	'workbench.search.groups.waiting': 'Esperándote',
	'workbench.search.showAll.agents': 'Mostrar los {count} agentes',
	'workbench.search.showAll.workspaces': 'Mostrar los {count} espacios de trabajo',
	'workbench.search.showAll.actions': 'Mostrar las {count} acciones',
	'workbench.search.showAll.settings': 'Mostrar las {count} opciones de configuración',
	'workbench.search.showAll.files': 'Mostrar los {count} archivos',
	'workbench.search.noMatch.all': 'Nada coincide con “{query}”',
	'workbench.search.noMatch.agents': 'Ningún agente coincide con “{query}”',
	'workbench.search.noMatch.workspaces': 'Ningún espacio de trabajo coincide con “{query}”',
	'workbench.search.noMatch.actions': 'Ninguna acción coincide con “{query}”',
	'workbench.search.noMatch.settings': 'Ninguna opción de configuración coincide con “{query}”',
	'workbench.search.noMatch.files': 'Ningún archivo coincide con “{query}”',
	'workbench.search.noMatch.options': 'Ninguna opción coincide con “{query}”',
	'workbench.search.searchAll':
		'{count, plural, =0 {Buscar “{query}” en todo} one {Buscar “{query}” en todo (# resultado)} other {Buscar “{query}” en todo (# resultados)}}',
	'workbench.search.find.terminal': 'Buscar “{query}” en el terminal',
	'workbench.search.find.files': 'Buscar “{query}” en los archivos',
	'workbench.search.empty.all': 'Aún no hay nada que mostrar',
	'workbench.search.empty.agents': 'No hay agentes',
	'workbench.search.empty.workspaces': 'No hay espacios de trabajo',
	'workbench.search.empty.actions': 'No hay acciones',
	'workbench.search.empty.settings': 'No hay opciones de configuración',
	'workbench.search.empty.files': 'Escribe el nombre de un archivo para encontrarlo',
	'workbench.search.empty.filesIn': 'Escribe el nombre de un archivo para buscar en {workspace}',
	'workbench.search.goToLine.noEditor': 'Abre primero un editor de texto para ir a una línea.',
	'workbench.search.providers.loading': 'Buscando en {provider}…',
	'workbench.search.providers.failed': 'No se pudo buscar en {provider}.',
	'workbench.search.providers.retry': 'Reintentar',
	'workbench.search.providers.files': 'archivos',
	'workbench.search.files.offline':
		'{machine} no está conectada, así que no se pueden buscar sus archivos.',
	'workbench.search.files.limited':
		'Se muestran los primeros {count} archivos. Sigue escribiendo para acotarlos.',
	'workbench.search.workspace.current': 'Actual',
	'workbench.search.machine.notConnected': 'No conectada',
	'workbench.notifications.close': 'Cerrar notificación',
	'workbench.quickInput.busy': 'Trabajando…',
	'workbench.quickInput.cancel': 'Cancelar',
	'workbench.quickInput.label': 'Entrada rápida',
	'workbench.quickInput.noMatches': 'No hay elementos coincidentes',
	'workbench.quickInput.ok': 'Aceptar',
	'workbench.quickInput.selectedCount': '{count} seleccionados',
	'workbench.quickInput.step': 'Paso {current} de {total}',
	'workbench.search.actions.needsContext':
		'Abre el elemento correspondiente antes de ejecutar esta acción.',
	'workbench.search.arguments.prompt': 'Elige una opción para {action}',
	'workbench.search.arguments.placeholder': 'Buscar opciones…',
	'workbench.search.footer.select': 'Seleccionar',
	'workbench.search.footer.run': 'Ejecutar',
	'workbench.search.footer.openSetting': 'Abrir en Configuración',
	'workbench.search.footer.openFile': 'Abrir archivo',
	'workbench.search.footer.goToAgent': 'Ir al agente',
	'workbench.search.footer.switchWorkspace': 'Cambiar al espacio de trabajo',
	'workbench.search.footer.showAll': 'Mostrar todo',
	'workbench.search.footer.searchAll': 'Buscar en todo',
	'workbench.search.footer.find': 'Buscar',
	'workbench.search.footer.filter': 'Filtrar',
	'workbench.search.footer.back': 'Atrás',
	'workbench.search.footer.close': 'Cerrar',
	'workbench.search.footer.confirm': 'Confirmar',
	'workbench.search.footer.toggle': 'Alternar',
	'workbench.panels.actions.cancel': 'Cancelar',
	'workbench.panels.actions.close': 'Cerrar',
	'workbench.panels.actions.equalize': 'Igualar paneles',
	'workbench.panels.actions.maximize': 'Maximizar / Restaurar',
	'workbench.panels.actions.activateChild': 'Mostrar terminal',
	'workbench.panels.actions.showMainTerminal': 'Mostrar el terminal principal',
	'workbench.panels.actions.selectNextChildTerminal': 'Seleccionar el terminal hijo siguiente',
	'workbench.panels.actions.selectPreviousChildTerminal': 'Seleccionar el terminal hijo anterior',
	'workbench.panels.actions.toggleChildTerminal': 'Alternar el terminal hijo',
	'workbench.panels.actions.focus': 'Enfocar panel',
	'workbench.panels.actions.focusDown': 'Enfocar el panel de abajo',
	'workbench.panels.actions.focusLeft': 'Enfocar el panel de la izquierda',
	'workbench.panels.actions.focusByPosition': 'Enfocar panel por posición',
	'workbench.panels.actions.focusNext': 'Enfocar el panel siguiente',
	'workbench.panels.actions.focusPrevious': 'Enfocar el panel anterior',
	'workbench.panels.actions.focusLast': 'Volver al último panel enfocado',
	'workbench.panels.actions.focusRight': 'Enfocar el panel de la derecha',
	'workbench.panels.actions.focusUp': 'Enfocar el panel de arriba',
	'workbench.panels.actions.focusVisible': 'Enfocar panel visualmente',
	'workbench.panels.actions.move': 'Mover panel',
	'workbench.panels.actions.moveDown': 'Mover el panel hacia abajo',
	'workbench.panels.actions.moveLeft': 'Mover el panel a la izquierda',
	'workbench.panels.actions.moveRight': 'Mover el panel a la derecha',
	'workbench.panels.actions.moveUp': 'Mover el panel hacia arriba',
	'workbench.panels.actions.resize': 'Cambiar el tamaño del panel',
	'workbench.panels.actions.resizeChild': 'Cambiar el tamaño del terminal hijo',
	'workbench.panels.actions.resizeDown': 'Mover el divisor del panel hacia abajo',
	'workbench.panels.actions.resizeLeft': 'Mover el divisor del panel a la izquierda',
	'workbench.panels.actions.resizeRight': 'Mover el divisor del panel a la derecha',
	'workbench.panels.actions.resizeUp': 'Mover el divisor del panel hacia arriba',
	'workbench.panels.actions.more': 'Opciones del panel',
	'workbench.panels.actions.split': 'Dividir panel',
	'workbench.panels.actions.splitAbove': 'Dividir hacia arriba',
	'workbench.panels.actions.splitBelow': 'Dividir hacia abajo',
	'workbench.panels.actions.splitLeft': 'Dividir a la izquierda',
	'workbench.panels.actions.splitRight': 'Dividir a la derecha',
	'workbench.panels.actions.swapVisible': 'Intercambiar panel visualmente',
	'workbench.panels.actions.toggleMaximization': 'Maximizar / Restaurar',
	'workbench.panels.menu.maximize': 'Maximizar',
	'workbench.panels.menu.restore': 'Restaurar',
	'workbench.panels.visualSelection.focusLabel':
		'Elige un panel para enfocarlo. Escribe su etiqueta o pulsa Esc para cancelar.',
	'workbench.panels.visualSelection.focusTarget': 'Enfocar el panel {label}',
	'workbench.panels.visualSelection.start': 'Seleccionar panel visualmente',
	'workbench.panels.visualSelection.swapLabel':
		'Elige un panel para intercambiarlo. Escribe su etiqueta o pulsa Esc para cancelar.',
	'workbench.panels.visualSelection.swapTarget': 'Intercambiar con el panel {label}',
	'workbench.panels.close.lastPanel':
		'Es el último panel de la pestaña, así que la pestaña también se cierra.',
	'workbench.panels.close.tab': 'Pestaña: {tab}',
	'workbench.panels.close.title': '¿Cerrar el panel?',
	'workbench.panels.update.notApplied': 'No se pudo cambiar el panel.',
	'workbench.panels.resize.failed': 'No se pudo cambiar el tamaño del panel.',
	'workbench.panels.resize.outcomeUnknown':
		'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
	'workbench.panels.childTerminals.label': 'Terminales hijo de este panel',
	'workbench.tabs.close.cancelled': 'No se pudo cerrar la pestaña; ha cambiado.',
	'workbench.tabs.close.closing': '{label} · Cerrando',
	'workbench.tabs.close.failed': 'No se pudo cerrar {label}.',
	'workbench.close.warning':
		'{impact, select, running {Termina {running, plural, one {# terminal} other {# terminales}}.} ended {Descarta la salida de {ended, plural, one {# terminal terminado} other {# terminales terminados}}.} mixed {Termina {running, plural, one {# terminal} other {# terminales}} y descarta la salida de {ended, plural, one {# terminado} other {# terminados}}.} other {Termina sus terminales.}}',
	'workbench.close.stopAsking': 'No volver a preguntar',
	'workbench.close.stopAsking.effect':
		'Las pestañas y los paneles se cerrarán al momento. Puedes cambiarlo en Configuración.',
	'workbench.close.stopAsking.notSaved':
		'No se pudo guardar el ajuste. Se volverá a preguntar la próxima vez que cierres.',
	'workbench.tabs.close.description':
		'{names}{more, plural, =0 {} =1 { … y 1 pestaña más} other { … y # pestañas más}}\n{warning}',
	'workbench.tabs.close.notApplied': 'No se pudieron cerrar las pestañas.',
	'workbench.tabs.create.notCreated': 'No se pudo crear la pestaña.',
	'workbench.tabs.create.profileUnavailable':
		'No se pudo crear el terminal; revisa su perfil en Configuración.',
	'workbench.tabs.duplicate.notCreated': 'No se pudieron duplicar las pestañas.',
	'workbench.tabs.update.notApplied': 'No se pudieron cambiar las pestañas.',
	'workbench.tabs.close.setProgress': 'Cerrando pestañas…',
	'workbench.tabs.close.setStopped': 'No se pudieron cerrar todas las pestañas.',
	'workbench.tabs.close.title':
		'{count, plural, =1 {¿Cerrar la pestaña?} other {¿Cerrar # pestañas?}}',
	'workbench.tabs.label': 'Pestañas de terminal',
	'workbench.tabs.mobile.all': 'Pestañas',
	'workbench.tabs.mobile.allLabel': 'Pestañas, {count} abiertas',
	'workbench.tabs.mobile.current': '{name}, pestaña actual; mostrar todas las pestañas',
	'workbench.tabs.titles.commandPrompt': 'Símbolo del sistema',
	'workbench.tabs.titles.loading': 'Cargando…',
	'workbench.tabs.titles.new': 'Nueva pestaña',
	'workbench.tabs.titles.newConversation': 'Nueva conversación',
	'workbench.tabs.titles.position': 'Pestaña {position}',
	'workbench.tabs.titles.terminal': 'Terminal',
	'workbench.tabs.actions.new': 'Nueva pestaña',
	'workbench.tabs.actions.newCurrentDirectory': 'Nueva pestaña en el directorio actual',
	'workbench.tabs.actions.newBelow': 'Nueva pestaña debajo',
	'workbench.tabs.actions.newFile': 'Nuevo archivo',
	'workbench.tabs.actions.newToRight': 'Nueva pestaña a la derecha',
	'workbench.tabs.actions.close': 'Cerrar',
	'workbench.tabs.actions.closeActive': 'Cerrar pestaña…',
	'workbench.tabs.actions.closeBelow': 'Cerrar las pestañas de debajo…',
	'workbench.tabs.actions.closeToRight': 'Cerrar las pestañas de la derecha…',
	'workbench.tabs.actions.duplicate': 'Duplicar',
	'workbench.tabs.actions.duplicateActive': 'Duplicar pestaña',
	'workbench.tabs.actions.select': 'Seleccionar pestaña',
	'workbench.tabs.actions.selectNext': 'Seleccionar la pestaña siguiente',
	'workbench.tabs.actions.selectPrevious': 'Seleccionar la pestaña anterior',
	'workbench.tabs.actions.move': 'Mover pestaña',
	'workbench.tabs.actions.moveBackward': 'Mover la pestaña activa hacia atrás',
	'workbench.tabs.actions.moveForward': 'Mover la pestaña activa hacia delante',
	'workbench.tabs.actions.rename': 'Cambiar nombre de la pestaña',
	'workbench.tabs.actions.moveGroup': 'Mover grupo de pestañas',
	'workbench.tabs.actions.setGroupCollapsed':
		'Establecer el estado contraído del grupo de pestañas',
	'workbench.tabs.actions.pin': 'Anclar',
	'workbench.tabs.actions.moveToGroup': 'Mover pestañas a un grupo',
	'workbench.tabs.actions.updateGroup': 'Actualizar grupo de pestañas',
	'workbench.tabs.actions.newGroup': 'Nuevo grupo',
	'workbench.tabs.actions.newInGroup': 'Nueva pestaña en el grupo',
	'workbench.tabs.actions.ungroup': 'Desagrupar',
	'workbench.tabs.actions.more': 'Más opciones',
	'workbench.tabs.menu.addToGroup':
		'{count, plural, =1 {Añadir a un grupo} other {Añadir las # pestañas seleccionadas a un grupo}}',
	'workbench.tabs.menu.close':
		'{count, plural, =1 {Cerrar} other {Cerrar las # pestañas seleccionadas…}}',
	'workbench.tabs.menu.closeOthers':
		'{count, plural, one {Cerrar # otra pestaña…} other {Cerrar las otras # pestañas…}}',
	'workbench.tabs.menu.newGroup': 'Nuevo grupo…',
	'workbench.tabs.menu.pin':
		'{count, plural, =1 {Anclar} other {Anclar las # pestañas seleccionadas}}',
	'workbench.tabs.menu.removeFromGroup':
		'{count, plural, =1 {Quitar del grupo} other {Quitar las # pestañas seleccionadas de los grupos}}',
	'workbench.tabs.menu.rename': 'Cambiar nombre',
	'workbench.tabs.menu.ungroup':
		'{count, plural, one {Desagrupar y conservar # pestaña} other {Desagrupar y conservar # pestañas}}',
	'workbench.tabs.menu.unpin':
		'{count, plural, =1 {Desanclar} other {Desanclar las # pestañas seleccionadas}}',
	'workbench.tabs.menus.tab': 'Opciones de la pestaña',
	'workbench.tabs.menus.group': 'Opciones del grupo',
	'workbench.tabs.menus.new': 'Menú Nueva pestaña',
	'workbench.tabs.menus.newNoMatch': 'No hay coincidencias.',
	'workbench.tabs.menus.newSearch': 'Buscar',
	'workbench.tabs.profiles.customExecutable': 'Ejecutable personalizado',
	'workbench.tabs.profiles.default': 'Predeterminado',
	'workbench.tabs.profiles.systemShell': 'Shell del sistema',
	'workbench.tabs.agents.heading': 'Agentes',
	'workbench.tabs.groups.collection': 'Grupos de pestañas',
	'workbench.tabs.groups.unnamed': 'Grupo sin nombre',
	'workbench.tabs.groupName.createTitle': 'Nuevo grupo de pestañas',
	'workbench.tabs.groupName.help': 'Déjalo en blanco para crear un grupo sin nombre.',
	'workbench.tabs.groupName.renameTitle': 'Cambiar nombre del grupo de pestañas',
	'workbench.tabs.groups.color': 'Color del grupo',
	'workbench.tabs.groups.colors.grey': 'Gris',
	'workbench.tabs.groups.colors.blue': 'Azul',
	'workbench.tabs.groups.colors.red': 'Rojo',
	'workbench.tabs.groups.colors.yellow': 'Amarillo',
	'workbench.tabs.groups.colors.green': 'Verde',
	'workbench.tabs.groups.colors.pink': 'Rosa',
	'workbench.tabs.groups.colors.purple': 'Morado',
	'workbench.tabs.groups.colors.cyan': 'Cian',
	'workbench.tabs.groups.colors.orange': 'Naranja',
	'workbench.tabs.states.previewUnavailable': 'Vista previa no disponible',
	'workbench.tabs.announcements.closed': 'Se cerró {title}',
	'workbench.tabs.announcements.closedMany':
		'{count, plural, one {Se cerró # pestaña} other {Se cerraron # pestañas}}',
	'workbench.tabs.announcements.dragComplete':
		'{label} se movió a la posición {position} de {count}',
	'workbench.tabs.announcements.tabMoveCanceled': 'Se canceló el movimiento de la pestaña',
	'workbench.tabs.announcements.groupMoveCanceled': 'Se canceló el movimiento del grupo',
	'workbench.tabs.announcements.groupMoved':
		'{direction, select, left {Grupo movido a la izquierda} right {Grupo movido a la derecha} up {Grupo movido hacia arriba} other {Grupo movido hacia abajo}}',
	'workbench.tabs.announcements.movedFirst': 'Pestaña movida a la primera posición',
	'workbench.tabs.announcements.movedLast': 'Pestaña movida a la última posición',
	'workbench.tabs.announcements.movedLeft': 'Pestaña movida a la izquierda',
	'workbench.tabs.announcements.movedRight': 'Pestaña movida a la derecha',
	'workbench.tabs.announcements.movedUp': 'Pestaña movida hacia arriba',
	'workbench.tabs.announcements.movedDown': 'Pestaña movida hacia abajo',
	'workbench.tabs.accessibility.groupContent':
		'{firstTitle}{remaining, plural, =0 {} one { y # pestaña más} other { y # pestañas más}}',
	'workbench.tabs.accessibility.groupTooltip':
		'{hasTitle, select, true {{groupTitle} - {contents}} other {{contents}}}',
	'workbench.tabs.accessibility.groupName':
		'{groupTitle}, {tabCount, plural, one {# pestaña} other {# pestañas}}{tabTitles}{overflow}{state, select, collapsed {, contraído} other {, expandido}}{activity, select, true {, actividad nueva} other {}}',
	'workbench.tabs.accessibility.groupOverflow': ', + {count} más',
	'workbench.tabs.accessibility.groupTabTitle': ', •  {title}',
	'workbench.tabs.accessibility.tabName':
		'{title}{groupKind, select, named {, en el grupo {groupTitle}} unnamed {, en un grupo sin nombre} other {}}{pinned, select, true {, anclada} other {}}{state, select, discarded {, pestaña inactiva} other {}}',
	'workbench.tabs.accessibility.preview': 'vista previa',
	'workbench.tabs.accessibility.unsaved': 'cambios sin guardar',
	'workbench.tabs.announcements.groupMembership':
		'Pestaña {action, select, added {añadida a} other {quitada de}} {groupKind, select, named {el grupo {groupTitle}} other {un grupo sin nombre}}, {contents}',
	'workbench.worktrees.defaultLabel': 'Árbol de trabajo {ordinal}',
	'workbench.worktrees.new': 'Nuevo árbol de trabajo…',
	'workbench.worktrees.form.title': 'Nuevo árbol de trabajo',
	'workbench.worktrees.form.branch': 'Rama',
	'workbench.worktrees.form.branchHelp':
		'Escribe una rama existente para desprotegerla o déjalo en blanco para generar un nombre.',
	'workbench.worktrees.form.branchInvalid': 'Usa un nombre de rama válido.',
	'workbench.worktrees.form.base': 'Base',
	'workbench.worktrees.form.baseDefault': 'Base predeterminada o HEAD',
	'workbench.worktrees.form.baseNamed': '{base} o HEAD',
	'workbench.worktrees.form.baseInvalid': 'Usa una rama, etiqueta o confirmación válida.',
	'workbench.worktrees.form.options': 'Base y ubicación',
	'workbench.worktrees.form.summary': '{base} · {location}',
	'workbench.worktrees.form.path': 'Ubicación',
	'workbench.worktrees.form.pathDefault': 'Ruta absoluta solo para este árbol de trabajo',
	'workbench.worktrees.form.settings': 'Cambiar valores predeterminados',
	'workbench.worktrees.form.repositorySettings': 'Configuración de este repositorio',
	'workbench.worktrees.form.keep': 'Usar como valor predeterminado de este repositorio',
	'workbench.worktrees.form.keepLocation': 'Los nuevos árboles de trabajo irán a {location}',
	'workbench.worktrees.defaultsNotSaved':
		'No se pudo guardar el valor predeterminado de este repositorio.',
	'workbench.worktrees.form.locationUnavailable':
		'Este repositorio no puede usar la ubicación de árboles de trabajo. Cámbiala en Configuración.',
	'workbench.worktrees.form.pathInvalid':
		'Escribe la ruta absoluta completa de la nueva carpeta (hasta 4096 bytes).',
	'workbench.worktrees.form.tooLong': 'Usa como máximo 1024 bytes.',
	'workbench.worktrees.open': 'Abrir árbol de trabajo',
	'workbench.worktrees.menu': 'Árboles de trabajo',
	'workbench.worktrees.openExisting': 'Abrir un árbol de trabajo existente',
	'workbench.worktrees.search': 'Buscar árboles de trabajo',
	'workbench.worktrees.noMatch': 'No hay árboles de trabajo coincidentes',
	'workbench.worktrees.remove': 'Cerrar y quitar árbol de trabajo…',
	'workbench.worktrees.reading': 'Leyendo el repositorio…',
	'workbench.worktrees.noOtherCheckouts': 'No hay otras copias de trabajo',
	'workbench.worktrees.allOpen': 'Todos los demás árboles de trabajo están abiertos',
	'workbench.worktrees.notRepository': 'No está en un repositorio de Git',
	'workbench.worktrees.listingUnavailable': 'Copias de trabajo no disponibles',
	'workbench.worktrees.removeTitle': '¿Quitar el árbol de trabajo?',
	'workbench.worktrees.removeDescription':
		'Orchbee cierra “{workspace}”{terminals, plural, =0 {} one { y su terminal} other { y sus # terminales}} y luego elimina la copia de trabajo de {path}.{kept, select, true { Se conserva la rama {branch}.} other {}}',
	'workbench.worktrees.removeConfirm': 'Quitar',
	'workbench.worktrees.removeAnyway': 'Quitar de todos modos',
	'workbench.worktrees.removeReading': 'Comprobando la copia de trabajo y su rama…',
	'workbench.worktrees.removeUncommitted':
		'{kind, select, changed {La copia de trabajo tiene {changed, plural, one {# archivo modificado, que se perderá} other {# archivos modificados, que se perderán}}.} untracked {La copia de trabajo tiene {untracked, plural, one {# archivo sin seguimiento, que se perderá} other {# archivos sin seguimiento, que se perderán}}.} both {La copia de trabajo tiene {changed, plural, one {# archivo modificado} other {# archivos modificados}} y {untracked, plural, one {# archivo sin seguimiento} other {# archivos sin seguimiento}}, que se perderán.} many {La copia de trabajo tiene muchos archivos sin confirmar, que se perderán.} other {La copia de trabajo tiene cambios sin confirmar, que se perderán.}}',
	'workbench.worktrees.removeDeleteBranch': 'Eliminar también la rama {branch}',
	'workbench.worktrees.removeBranchState':
		'{state, select, merged {Combinada en {target}.} unique {{count, plural, one {# confirmación no está} other {# confirmaciones no están}} en {target} y se perderán si se elimina la rama.} uniqueUntargeted {{count, plural, one {# confirmación solo está} other {# confirmaciones solo están}} en esta rama y se perderán si se elimina.} held {No está combinada en {target}, pero sus confirmaciones también están en otras ramas o etiquetas.} heldUntargeted {Sus confirmaciones también están en otras ramas o etiquetas.} unknown {No está combinada en {target}. Sus confirmaciones pueden perderse si se elimina.} other {Sus confirmaciones pueden perderse si se elimina.}}',
	'workbench.worktrees.branchMoved':
		'Árbol de trabajo quitado. La rama {branch} cambió después de que confirmaras, así que se conservó.',
	'workbench.worktrees.branchFailed':
		'Árbol de trabajo quitado, pero Git no pudo eliminar la rama {branch}.',
	'workbench.worktrees.branchUnknown':
		'Árbol de trabajo quitado. No se sabe si se eliminó la rama {branch}; compruébalo.',
	'workbench.workspaces.creating': 'Creando el espacio de trabajo…',
	'workbench.workspaces.closing': 'Cerrando el espacio de trabajo…',
	'workbench.workspaces.updating': 'Actualizando el espacio de trabajo…',
	'workbench.projects.updating': 'Actualizando el proyecto…',
	'workbench.terminals.starting': 'Iniciando el terminal…',
	'workbench.worktrees.creating': 'Creando el árbol de trabajo…',
	'workbench.worktrees.opening': 'Abriendo el árbol de trabajo…',
	'workbench.worktrees.removing': 'Quitando el árbol de trabajo…',
	'workbench.worktrees.checkingOutFiles': 'Desprotegiendo archivos… {share, number, percent}',
	'workbench.worktrees.deletingFiles': 'Eliminando archivos… {share, number, percent}',
	'workbench.worktrees.outcomeUnknown':
		'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
	'workbench.worktrees.createFailed': 'No se pudo crear el árbol de trabajo.',
	'workbench.worktrees.openFailed': 'No se pudo abrir el árbol de trabajo.',
	'workbench.worktrees.createRefused': 'No se pudo crear el árbol de trabajo. Git: {reason}',
	'workbench.worktrees.openRefused': 'No se pudo abrir el árbol de trabajo. Git: {reason}',
	'workbench.worktrees.failure.checkoutInUse':
		'Otro espacio de trabajo usa esta copia de trabajo. Cierra primero ese espacio de trabajo.',
	'workbench.worktrees.failure.checkoutNotFound':
		'Git ya no muestra esta copia de trabajo como árbol de trabajo.',
	'workbench.worktrees.failure.closeIncomplete':
		'No se pudieron cerrar todos los terminales. Revisa las pestañas ancladas y los grupos de pestañas.',
	'workbench.worktrees.failure.configurationUnavailable':
		'No se pudo leer la configuración de árboles de trabajo. Ejecuta orchbee config check.',
	'workbench.worktrees.failure.denied': 'Esta ventana no puede cambiar árboles de trabajo.',
	'workbench.worktrees.failure.directoryInUse':
		'El directorio de la copia de trabajo está en uso o no se puede eliminar. Cierra los programas que lo usen.',
	'workbench.worktrees.failure.fileInUse':
		'No se pudo quitar el árbol de trabajo: {program} está usando {path}. Ciérralo y vuelve a intentarlo.',
	'workbench.worktrees.failure.fileInUseUnnamed':
		'No se pudo quitar el árbol de trabajo: un programa está usando {path}. Ciérralo y vuelve a intentarlo.',
	'workbench.worktrees.failure.folderUnknown':
		'No se pudo quitar el árbol de trabajo: Git no reconoce este directorio como árbol de trabajo, así que se ha conservado. Aún puedes cerrar el espacio de trabajo.',
	'workbench.worktrees.failure.folderInUse':
		'No se pudo quitar el árbol de trabajo: su directorio está en uso, por ejemplo por un terminal o un editor abierto en él. Ciérralo y vuelve a intentarlo.',
	'workbench.worktrees.failure.dirty':
		'La copia de trabajo tiene cambios o archivos sin seguimiento. Confírmalos, guárdalos provisionalmente o límpialos.',
	'workbench.worktrees.failure.git':
		'No se pudo quitar el árbol de trabajo; Git se detuvo a medias.',
	'workbench.worktrees.failure.gitFailed':
		'Git no pudo quitar la copia de trabajo. Si algún programa usa su directorio, ciérralo.',
	'workbench.worktrees.failure.internal': 'No se pudo completar el cambio del árbol de trabajo.',
	'workbench.worktrees.failure.mainCheckout':
		'La copia de trabajo principal está protegida y no se puede quitar.',
	'workbench.worktrees.failure.notSubmitted':
		'No se pudo contactar con Orchbee. No ha cambiado nada.',
	'workbench.worktrees.failure.sessionStopping':
		'La sesión se está deteniendo. Vuelve a intentarlo cuando se reinicie.',
	'workbench.worktrees.failure.sourceChanged':
		'La copia de trabajo o el espacio de trabajo cambiaron. Compruébalo antes de continuar.',
	'workbench.worktrees.failure.unsupported':
		'Orchbee no admite árboles de trabajo en esta máquina.',
	'workbench.worktrees.failure.workerUnavailable':
		'Orchbee está ocupado o no disponible. Vuelve a intentarlo en breve.',
	'workbench.configuredCommands.category': 'Comandos configurados',
	'workbench.configuredCommands.title': '{command}',
	'workbench.configuredCommands.unnamed': 'Comando configurado {number}',
	'workbench.configuredCommands.key.took': 'Toma {shortcut} de {action}',
	'workbench.configuredCommands.key.yielded': '{shortcut} es tu método abreviado de {action}',
	'workbench.configuredCommands.key.tuiOnly': '{shortcut} solo funciona en la TUI',
	'workbench.configuredCommands.failed': 'No se pudo ejecutar {command}.',
	'workbench.configuredCommands.unknown':
		'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
	'workbench.configuredCommands.refused.busy':
		'No se pudo ejecutar {command}: Orchbee está ocupado.',
	'workbench.configuredCommands.refused.conflict':
		'No se pudo ejecutar {command}: la configuración cambió.',
	'workbench.configuredCommands.refused.denied':
		'No se pudo ejecutar {command}: esta ventana no tiene permiso.',
	'workbench.configuredCommands.refused.invalidIntent':
		'No se pudo ejecutar {command}: su configuración no es válida.',
	'workbench.configuredCommands.refused.notFound': 'No se pudo ejecutar {command}: ha cambiado.',
	'workbench.configuredCommands.refused.sessionMismatch':
		'No se pudo ejecutar {command}: la sesión cambió.',
	'workbench.configuredCommands.refused.sourceExited':
		'No se pudo ejecutar {command}: el terminal de este panel ha salido. Enfoca un panel en ejecución.',
	'workbench.configuredCommands.refused.staleSource':
		'No se pudo ejecutar {command}: antes cambió otra cosa.',
	'workbench.configuredCommands.refused.unavailable':
		'No se pudo ejecutar {command}: Orchbee no está disponible.',
	'workbench.heldRestore.directoryUnavailable':
		'No se pudo iniciar el terminal: su carpeta sigue sin estar disponible.',
	'workbench.heldRestore.agentNotResumed': 'No se pudo reanudar la conversación del agente.',
	'workbench.heldRestore.notStarted': 'No se pudo iniciar el terminal.',
	'workbench.agentResume.promptUnconfirmed':
		'No se pudo reanudar la conversación de {agent}: el shell no estaba en su símbolo del sistema, así que no se escribió nada.',
	'workbench.agentResume.terminalTooOld':
		'No se pudo reanudar la conversación de {agent}: este terminal lo inició una versión anterior de Orchbee, así que no se escribió nada.',
	'workbench.agentStart.notFound': 'No se encontró {product}. {key} elige otro.',
	'workbench.agentStart.notFoundUnbound': 'No se encontró {product}.',
	'workbench.agentStart.exited': '{product} ha salido · consulta su pestaña',
	'workbench.agentStart.unsupportedShell':
		'No se pudo iniciar {product}: Orchbee no puede iniciar agentes en este shell. Ejecútalo tú en él o usa como predeterminado un perfil de inicio de PowerShell, zsh, bash o fish 3.1+.',
	'workbench.agentStart.notAtPrompt':
		'No se escribió nada: el shell no está en un símbolo del sistema vacío. Termina el comando en ejecución o borra la línea y pulsa Enter para obtener un símbolo del sistema nuevo; luego vuelve a intentarlo.',
	'workbench.agentStart.terminalTooOld':
		'No se escribió nada: este terminal lo inició una versión anterior de Orchbee. Abre un terminal nuevo.',
	'workbench.agentStart.notTaken': 'No se pudo iniciar el agente. Revisa su panel.',
	'workbench.agentConfirmation.offer':
		'¿Quieres que Orchbee permita las confirmaciones rutinarias de {agent}?',
	'workbench.agentConfirmation.run': 'Solo este agente',
	'workbench.agentConfirmation.agentType': 'Siempre para {agent}',
	'workbench.agentConfirmation.no': 'No',
	'workbench.agentConfirmation.menu': 'Permitir confirmaciones',
	'workbench.agentConfirmation.off': 'Desactivado',
	'workbench.agentConfirmation.allowedCommand': 'Permitido: {command}',
	'workbench.agentConfirmation.allowedCreate': 'Permitido: crear {path}',
	'workbench.agentConfirmation.allowedEdit': 'Permitido: editar {path}',
	'workbench.agentConfirmation.stopped':
		'Se dejó de permitir: la misma confirmación sigue volviendo.',
	'workbench.agentConfirmation.notChanged': 'No se pudo aplicar el cambio.',
	'workbench.panels.actions.newChildTerminal': 'Nuevo terminal hijo',
	'workbench.panels.actions.newChildTerminalMenu': 'Menú Nuevo terminal hijo',
	'workbench.panels.actions.startAgentInTerminal': 'Iniciar agente en este terminal',
	'workbench.panels.childTerminals.close': 'Cerrar {name}',
	'workbench.panels.childTerminals.collapse': 'Contraer',
	'workbench.panels.childTerminals.closeTitle': '¿Cerrar el terminal hijo {name}?',
	'workbench.panels.childTerminals.closeBusy':
		'Otro terminal de este panel aún se está cerrando. Vuelve a cerrar {name} cuando termine.',
	'workbench.panels.childTerminals.notCreated': 'No se pudo crear el terminal hijo.',
	'workbench.panels.childTerminals.notClosed': 'No se pudo cerrar el terminal hijo.',
	'workbench.panels.childTerminals.overflow': '+{count}',
	'workbench.panels.childTerminals.overflowLabel':
		'{count, plural, one {# terminal más} other {# terminales más}}',
	'workbench.floating.label': 'Ventana flotante',
	'workbench.floating.expand': 'Expandir',
	'workbench.floating.restore': 'Restaurar',
	'workbench.floating.pictureInPicture': 'Imagen en imagen',
	'workbench.floating.close': 'Cerrar ventana flotante',
	'workbench.floating.close.title': '¿Cerrar la ventana flotante?',
	'workbench.floating.closeCount': 'Cerrar ventana flotante ({count} pestañas)',
	'workbench.floating.pipCount': '· {count} pestañas',
	'workbench.floating.restorePip': 'Restaurar {name}',
	'workbench.panels.contents.closeTitle': '¿Cerrar {name}?',
	'workbench.panels.contents.notClosed': 'No se pudo cerrar el contenido.',
	'workbench.contents.move.notApplied': 'No se pudo mover el contenido.',
	'workbench.areas.merge.notApplied': 'No se pudo combinar el área.',
	'workbench.areas.stale': 'El diseño acaba de cambiar, así que no se ha movido nada.',
	'workbench.areas.move.notApplied': 'No se pudo mover el área.',
	'workbench.areas.resize.notApplied': 'No se pudo cambiar el tamaño de las áreas.',
	'workbench.areas.menu': 'Más acciones…',
	'workbench.areas.maximize': 'Maximizar',
	'workbench.areas.restore': 'Restaurar',
	'workbench.areas.maximizeToggle': 'Maximizar o restaurar área',
	'workbench.areas.close': 'Cerrar área',
	'workbench.areas.menu.close': 'Cerrar',
	'workbench.areas.close.title': '¿Cerrar el área?',
	'workbench.areas.relocate': 'Mover área',
	'workbench.areas.mergeAction': 'Combinar área',
	'workbench.areas.mergeInto':
		'{side, select, right {Combinar con el área de la derecha} below {Combinar con el área de abajo} left {Combinar con el área de la izquierda} above {Combinar con el área de arriba} other {Combinar con el diseño}}',
	'workbench.areas.splitResize': 'Cambiar el tamaño de las áreas',
	'workbench.contents.move.menu': 'Mover a',
	'workbench.contents.move.action': 'Mover contenido a…',
	'workbench.contents.move.side':
		'{side, select, right {Derecha} below {Abajo} left {Izquierda} other {Arriba}}',
	'workbench.contents.move.newTab': 'Nueva pestaña',
	'workbench.contents.move.float': 'Ventana flotante',
	'workbench.contents.move.intoTab': 'A una pestaña',
	'workbench.contents.move.workspace': 'Otro espacio de trabajo',
	'workbench.contents.move.layout': 'Diseño',
	'workbench.contents.close.unsavedElsewhere':
		'No se pudo cerrar: un archivo tiene cambios sin guardar en otra ventana. Guárdalos o descártalos allí primero.',
	'workbench.contents.leave.unanswered':
		'Una página web no responde, así que no se pudo salir de ella. No ha cambiado nada.',
	'workbench.areas.pinnedRefused':
		'Una pestaña nueva no puede ir entre pestañas ancladas, así que no se ha movido nada.',
	'workbench.panels.actions.moveToNewTab': 'Mover panel a una pestaña nueva',
	'workbench.panels.actions.moveToTab': 'Mover panel a una pestaña',
	'workbench.floating.moveInto': 'Mover a ventana flotante',
	'workbench.floating.moveOut': 'Sacar de la ventana flotante',
	'workbench.floating.dock.back': 'Acoplar de nuevo en su sitio',
	'workbench.floating.dock.right': 'Acoplar a la derecha',
	'workbench.floating.dock.tabStrip': 'Acoplar a la barra de pestañas',
	'workbench.floating.dock.layout': 'Acoplar ventana flotante',
	'workbench.floating.newTerminal': 'Nuevo terminal en ventana flotante',
	'workbench.workspaces.agents.actions.foldSubAgents':
		'Ocultar {count, plural, one {# subagente} other {# subagentes}} de {agent}',
	'workbench.workspaces.agents.actions.unfoldSubAgents':
		'Mostrar {count, plural, one {# subagente} other {# subagentes}} de {agent}',
	'workbench.workspaces.agents.subAgentSummary':
		'{count, plural, one {# subagente} other {# subagentes}}: {states}',
	'workbench.workspaces.agents.terminalNavigationLabel': '{terminal}, {location}',
	'workbench.sidebar.card.agent': 'Agente',
	'workbench.sidebar.card.agents': 'Agentes',
	'workbench.sidebar.card.autoAllow': 'Permiso automático',
	'workbench.sidebar.card.branch': 'Rama',
	'workbench.sidebar.card.folder': 'Carpeta',
	'workbench.sidebar.card.machine': 'Máquina',
	'workbench.sidebar.card.services': 'Servicios',
	'workbench.sidebar.card.subAgents': 'Subagentes',
	'workbench.sidebar.card.workspaces': 'Espacios de trabajo',
	'workbench.limits.all': '{count, plural, one {Límites de # cuenta} other {Límites de # cuentas}}',
	'workbench.limits.asking': 'Consultando a {agent}…',
	'workbench.limits.asOf': 'datos: {when}',
	'workbench.limits.failed': '{agent} no ha dado datos. Vuelve a intentarlo más tarde.',
	'workbench.limits.hide': 'Ocultar en la barra estrecha',
	'workbench.limits.seeAll': 'Todas las cuentas ({count, number})',
	'workbench.limits.noPlan': 'Esta cuenta no tiene ningún plan con límites.',
	'workbench.limits.openUsage': 'Uso',
	'workbench.limits.outdated':
		'Este {agent} es demasiado antiguo para decirlo. Actualízalo primero.',
	'workbench.limits.pace': 'A este ritmo, se agota: {when}',
	'workbench.limits.pastTime': 'Pasada la línea, puede agotarse antes',
	'workbench.limits.refresh': 'Actualizar ({agent} pregunta una vez, sin gastar tokens)',
	'workbench.limits.resets': 'se restablece: {when}',
	'workbench.limits.ringHalf':
		'{half, select, left {Mitad izquierda del anillo} other {Mitad derecha del anillo}}',
	'workbench.limits.scarce': 'Casi agotado',
	'workbench.limits.share': '{share} usado',
	'workbench.limits.shareAhead': '{share} usado, puede agotarse antes',
	'workbench.limits.shareEstimated':
		'Alrededor del {share} usado, estimado a partir de la última vez que se agotó',
	'workbench.limits.shareScarce': '{share} usado, casi agotado',
	'workbench.limits.show': 'Mostrar en la barra estrecha',
	'workbench.limits.signedOut': '{agent} no tiene ahora la sesión iniciada en esta cuenta.',
	'workbench.limits.time': 'Transcurrido',
	'workbench.limits.timeGone': '{share} del tiempo transcurrido',
	'workbench.limits.tooSoon': 'Actualizado hace un momento. Podrás volver a hacerlo a las {time}.',
	'workbench.limits.untold': 'Aún no se conocen. Pulsa Actualizar para verlos.',
	'workbench.limits.untoldAll': 'Límites aún desconocidos',
	'workbench.limits.untoldHint': 'Pulsa Actualizar para verlos. No gasta tokens.',
	'workbench.limits.justUpdated': 'actualizado ahora mismo',
	'workbench.limits.updated': 'actualizado {when}',
	'workbench.limits.used': '{window}: {share} usado',
	'workbench.sidebar.rowEnd.agent': 'Tipo de agente',
	'workbench.sidebar.rowEnd.agentMachine': 'Máquina del agente',
	'workbench.sidebar.rowEnd.hideAgent': 'Ocultar el tipo de agente en la lista',
	'workbench.sidebar.rowEnd.hideMachine': 'Ocultar la máquina en la lista',
	'workbench.sidebar.rowEnd.hideTime': 'Ocultar el tiempo en la lista',
	'workbench.sidebar.rowEnd.label': 'Mostrar al final de la fila',
	'workbench.sidebar.rowEnd.showAgent': 'Mostrar el tipo de agente en la lista',
	'workbench.sidebar.rowEnd.showMachine': 'Mostrar la máquina en la lista',
	'workbench.sidebar.rowEnd.showTime': 'Mostrar el tiempo en la lista',
	'workbench.sidebar.rowEnd.time': 'Tiempo',
	'workbench.sidebar.rowEnd.workspaceMachine': 'Máquina del espacio de trabajo',
	'workbench.panels.agentView.label': 'Mostrar conversación o terminal',
	'workbench.panels.agentView.conversation': 'Conversación',
	'workbench.panels.agentView.terminal': 'Terminal',
	'workbench.panels.actions.agentView': 'Cambiar entre conversación y terminal',
	'workbench.panels.conversation.locating': 'Buscando la conversación…',
	'workbench.panels.conversation.opening': 'Abriendo la conversación…',
	'workbench.panels.conversation.notStarted': 'Aún no hay conversación.',
	'workbench.panels.conversation.notFound':
		'No se pudo encontrar dónde guarda {agent} esta conversación.',
	'workbench.panels.conversation.sharedDirectory':
		'Hay otro {agent} ejecutándose en la misma carpeta, así que Orchbee no puede saber cuál es la conversación de este.',
	'workbench.panels.conversation.unsupportedAgent':
		'Orchbee no puede mostrar conversaciones de {agent}.',
	'workbench.panels.conversation.noAgent': 'Ahora no se ejecuta ningún agente aquí.',
	'workbench.panels.conversation.unavailable': 'No se pudo leer esta conversación desde la sesión.',
	'workbench.panels.conversation.unreadable': 'No se pudo leer el registro de esta conversación.',
	'workbench.panels.conversation.showFailed': 'No se pudo mostrar esta conversación.',
	'workbench.panels.conversation.loadFailed': 'No se pudo cargar la vista de conversación.',
	'workbench.panels.conversation.retry': 'Reintentar',
	'workbench.panels.conversation.notSendable':
		'Todavía no se pueden enviar mensajes a {agent} desde aquí',
	'workbench.panels.conversation.waiting': '{agent} te está esperando',
	'workbench.panels.conversation.start.busy':
		'Orchbee está ocupado. Vuelve a enviarlo en un momento',
	'workbench.panels.conversation.start.exited':
		'{agent} se detuvo antes de recibir tu mensaje. Mira lo que mostró y vuelve a enviarlo',
	'workbench.panels.conversation.start.exitedBlank':
		'{agent} se detuvo antes de recibir tu mensaje. Vuelve a enviarlo para iniciar el agente de nuevo',
	'workbench.panels.conversation.start.failed':
		'Orchbee no pudo iniciar {agent} en esta carpeta. Comprueba que la carpeta siga existiendo y vuelve a enviar el mensaje',
	'workbench.panels.conversation.start.gone':
		'Esta conversación se ha iniciado o cerrado en otro sitio',
	'workbench.panels.conversation.start.late':
		'{agent} ya tiene tu mensaje, pero Orchbee aún no ha encontrado el registro de esta conversación',
	'workbench.panels.conversation.start.neverRan':
		'{agent} no se inició. Mira lo que mostró el terminal. Si aún no está instalado, instálalo y vuelve a enviar el mensaje, o elige otro agente',
	'workbench.panels.conversation.start.neverRanBlank':
		'{agent} no se inició. Si aún no está instalado, instálalo y vuelve a enviar el mensaje, o elige otro agente',
	'workbench.panels.conversation.start.notSent':
		'Orchbee ha perdido la conexión. Vuelve a enviarlo cuando se recupere',
	'workbench.panels.conversation.start.promptUnconfirmed':
		'{agent} ha tardado demasiado en iniciarse. Vuelve a enviar el mensaje',
	'workbench.panels.conversation.start.terminalTooOld':
		'Todavía se ejecuta en segundo plano un Orchbee antiguo, así que no se pudo iniciar {agent}. Reinicia Orchbee y vuelve a enviar el mensaje',
	'workbench.panels.conversation.start.unavailable':
		'Orchbee no puede iniciar {agent} ahora mismo. Vuelve a enviar el mensaje en un momento',
	'workbench.panels.conversation.start.unknown':
		'Orchbee ha perdido la conexión mientras iniciaba {agent}. Si {agent} no se inicia, vuelve a enviar el mensaje',
	'workbench.panels.conversation.start.unsupportedShell':
		'{agent} no puede iniciarse con tu perfil de inicio predeterminado. En {place}, elige «{button}» en un perfil de PowerShell, zsh, bash o fish 3.1+ y vuelve a enviar el mensaje',
	'workbench.panels.conversation.toTerminal': 'Cambiar a Terminal',
} as const satisfies Readonly<Partial<Record<WorkbenchMessageId, string>>>;
