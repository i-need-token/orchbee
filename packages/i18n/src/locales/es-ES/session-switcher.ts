import type { SessionSwitcherMessageId } from '../en-US';

export const esESSessionSwitcherMessages = {
	'session.switcher.action': 'Cambiar de sesión…',
	'session.switcher.cancel': 'Cancelar',
	'session.switcher.close': 'Cerrar',
	'session.switcher.create.failed': 'No se pudo crear la sesión.',
	'session.switcher.defaultLabel': 'Predeterminada',
	'session.switcher.delete': 'Eliminar sesión…',
	'session.switcher.delete.failed': 'No se pudo eliminar {session}.',
	'session.switcher.delete.kept': 'Se conservan las carpetas de los proyectos.',
	'session.switcher.delete.machines':
		'Sus terminales en otras máquinas siguen en ejecución hasta que se recuperen allí o esa máquina se reinicie:',
	'session.switcher.delete.running': 'No se pudo eliminar {session}. Detenla primero.',
	'session.switcher.delete.submit': 'Eliminar',
	'session.switcher.delete.title': '¿Eliminar la sesión?',
	'session.switcher.delete.what':
		'Se eliminarán su configuración de agentes, sus máquinas guardadas y sus espacios de trabajo.',
	'session.switcher.deleteRunning': 'Detenla primero para eliminarla',
	'session.switcher.label.tooLong': 'Usa como máximo 64 caracteres.',
	'session.switcher.machine':
		'{terminals, plural, one {{machine}: # terminal} other {{machine}: # terminales}}',
	'session.switcher.machineUnreachable':
		'{terminals, plural, one {{machine}: # terminal, no se puede contactar} other {{machine}: # terminales, no se puede contactar}}',
	'session.switcher.moreActions': 'Más acciones',
	'session.switcher.new': 'Nueva sesión…',
	'session.switcher.new.addLabel': 'Añadir un nombre para mostrar',
	'session.switcher.new.copyHelp':
		'Copia su configuración de agentes y sus máquinas guardadas, no sus proyectos, espacios de trabajo ni terminales.',
	'session.switcher.new.copyOf': 'Copia de «{session}»',
	'session.switcher.new.defaults': 'Valores predeterminados',
	'session.switcher.new.from': 'Punto de partida',
	'session.switcher.new.label': 'Nombre para mostrar (opcional)',
	'session.switcher.new.labelHelp': 'Se muestra en el selector, en cualquier idioma.',
	'session.switcher.new.name': 'Nombre',
	'session.switcher.new.name.characters':
		'Usa solo letras, dígitos, ., _ y -. Un nombre para mostrar admite cualquier texto.',
	'session.switcher.new.name.dot': 'No puede empezar ni terminar con un punto.',
	'session.switcher.new.name.required': 'Escribe un nombre.',
	'session.switcher.new.name.reserved': '{name} es un nombre reservado en Windows; elige otro.',
	'session.switcher.new.name.taken': 'Ya existe una sesión llamada {name}.',
	'session.switcher.new.name.tooLong': 'Usa como máximo 64 caracteres.',
	'session.switcher.new.nameHelp':
		'De 1 a 64 letras, dígitos, ., _ y -; no se puede cambiar una vez creada.',
	'session.switcher.new.submit': 'Crear',
	'session.switcher.new.title': 'Nueva sesión',
	'session.switcher.noMatch': 'No hay sesiones que coincidan',
	'session.switcher.rename': 'Cambiar nombre…',
	'session.switcher.creating': 'Creando sesión…',
	'session.switcher.renaming': 'Cambiando el nombre de la sesión…',
	'session.switcher.deleting': 'Eliminando sesión…',
	'session.switcher.stopping': 'Deteniendo sesión…',
	'session.switcher.rename.failed': 'No se pudo cambiar el nombre de la sesión.',
	'session.switcher.rename.help':
		'Déjalo vacío para mostrar {shown}; los comandos siguen usando {name}.',
	'session.switcher.rename.submit': 'Cambiar nombre',
	'session.switcher.rename.title': 'Cambiar nombre de la sesión',
	'session.switcher.search': 'Buscar sesiones',
	'session.switcher.state.starting': 'Iniciando…',
	'session.switcher.state.stopped': 'Detenida',
	'session.switcher.state.stopping': 'Deteniendo…',
	'session.switcher.stop': 'Detener sesión…',
	'session.switcher.stop.failed': 'No se pudo detener {session}.',
	'session.switcher.stop.here':
		'{terminals, plural, one {Este equipo: # terminal} other {Este equipo: # terminales}}',
	'session.switcher.stop.kept':
		'Se conservan el diseño y los directorios de trabajo; el contenido de la pantalla y el trabajo en curso de los agentes, no.',
	'session.switcher.stop.none': 'No se detendrá ninguno de sus terminales.',
	'session.switcher.stop.submit': 'Detener',
	'session.switcher.stop.terminals':
		'{terminals, plural, =0 {No tiene terminales en ejecución.} one {Se detendrá # terminal.} other {Se detendrán # terminales.}}',
	'session.switcher.stop.title': '¿Detener la sesión?',
	'session.switcher.stop.unreachable':
		'Los terminales de una máquina con la que no se puede contactar siguen en ejecución hasta que esta sesión vuelva a iniciarse, se recuperen en esa máquina o esta se reinicie.',
	'session.switcher.stopped.body':
		'Iníciala para abrir sus espacios de trabajo y terminales tal como estaban.',
	'session.switcher.stopped.start': 'Iniciar',
	'session.switcher.stopped.title': 'Esta sesión está detenida',
	'session.switcher.trigger.name': 'Cambiar de sesión (actual: {session})',
	'session.switcher.unknown': 'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
} as const satisfies Readonly<Partial<Record<SessionSwitcherMessageId, string>>>;
