import type { FileTimelineMessageId } from '../en-US';

export const esESFileTimelineMessages = {
	'fileTimeline.actions.compareSelected': 'Comparar seleccionados',
	'fileTimeline.actions.compareWithFile': 'Comparar con archivo',
	'fileTimeline.actions.compareWithPrevious': 'Comparar con el anterior',
	'fileTimeline.actions.compareWithSelected': 'Comparar con seleccionado',
	'fileTimeline.actions.deleteEntry': 'Eliminar',
	'fileTimeline.actions.filter': 'Filtrar escala de tiempo',
	'fileTimeline.actions.findEntry': 'Historial local: buscar entrada para restaurar…',
	'fileTimeline.actions.findEntryCommand': 'Buscar entrada para restaurar',
	'fileTimeline.actions.more': 'Más acciones…',
	'fileTimeline.actions.pin': 'Anclar la escala de tiempo actual',
	'fileTimeline.actions.pinWorkspace': 'Anclar la escala de tiempo del espacio de trabajo',
	'fileTimeline.actions.refresh': 'Actualizar',
	'fileTimeline.actions.rename': 'Cambiar nombre',
	'fileTimeline.actions.restore': 'Restaurar contenido',
	'fileTimeline.actions.reveal':
		'{system, select, windows {Mostrar en el Explorador de archivos} macos {Mostrar en Finder} other {Abrir carpeta contenedora}}',
	'fileTimeline.actions.selectForCompare': 'Seleccionar para comparar',
	'fileTimeline.actions.showContents': 'Mostrar contenido',
	'fileTimeline.actions.unpin': 'Desanclar la escala de tiempo actual',
	'fileTimeline.compare.entries':
		'{leftName} ({leftLabel} • {leftDate}) ↔ {rightName} ({rightLabel} • {rightDate})',
	'fileTimeline.compare.file': '{name} ({label} • {date}) ↔ {name}',
	'fileTimeline.compare.selected': '{leftName} ({left}) ↔ {rightName} ({right})',
	'fileTimeline.entry.contents': '{name} ({label} • {date})',
	'fileTimeline.entry.moved': 'Archivo movido',
	'fileTimeline.entry.renamed': 'Archivo con nombre cambiado',
	'fileTimeline.entry.restored': 'Archivo restaurado',
	'fileTimeline.entry.saved': 'Archivo guardado',
	'fileTimeline.findEntry.entry': 'Selecciona la entrada del historial local que quieres abrir',
	'fileTimeline.findEntry.file': 'Selecciona el archivo cuyo historial local quieres ver',
	'fileTimeline.item.renameInput':
		'Escribe el nombre del elemento de la escala de tiempo. Pulsa Enter para confirmar o Esc para cancelar.',
	'fileTimeline.message.allFiltered': 'Se han filtrado todos los orígenes de la escala de tiempo.',
	'fileTimeline.message.loading': 'Cargando la escala de tiempo de {name}…',
	'fileTimeline.message.loadingWorkspace': 'Cargando la escala de tiempo del espacio de trabajo…',
	'fileTimeline.message.noFiltered':
		'No se ha proporcionado información filtrada de la escala de tiempo.',
	'fileTimeline.message.noInformation':
		'No se ha proporcionado información de la escala de tiempo.',
	'fileTimeline.message.noLocalHistory':
		'El historial local registrará los cambios recientes a medida que los guardes, salvo que el archivo esté excluido o sea demasiado grande.',
	'fileTimeline.message.noTarget':
		'El editor activo no puede proporcionar información de la escala de tiempo.',
	'fileTimeline.message.withoutSourceControl':
		'{message} No se ha configurado el control de código fuente.',
	'fileTimeline.more.load': 'Cargar más',
	'fileTimeline.more.loading': 'Cargando…',
	'fileTimeline.question.cancel': 'Cancelar',
	'fileTimeline.question.delete': 'Eliminar',
	'fileTimeline.question.deleteDetail': '¡Esta acción es irreversible!',
	'fileTimeline.question.deleteEntries': '¿Quieres eliminar {count} entradas del historial local?',
	'fileTimeline.question.deleteEntry':
		'¿Quieres eliminar la entrada del historial local de «{name}» del {date}?',
	'fileTimeline.question.restore': '¿Quieres restaurar el contenido de «{name}»?',
	'fileTimeline.question.restoreConfirm': 'Restaurar',
	'fileTimeline.question.restoreDetail': 'Al restaurar se descartarán los cambios no guardados.',
	'fileTimeline.restore.failed': 'No se puede restaurar «{name}» ({reason})',
	'fileTimeline.section.label': 'Sección {name}',
	'fileTimeline.section.pinned': '{name} (anclada)',
	'fileTimeline.section.title': 'Escala de tiempo',
	'fileTimeline.section.workspace': 'Espacio de trabajo',
	'fileTimeline.sources.localHistory': 'Historial local',
	'fileTimeline.time.ago':
		'{unit, select, now {ahora} second {{count, plural, one {hace # s} other {hace # s}}} minute {{count, plural, one {hace # min} other {hace # min}}} hour {{count, plural, one {hace # h} other {hace # h}}} day {{count, plural, one {hace # día} other {hace # días}}} week {{count, plural, one {hace # sem.} other {hace # sem.}}} month {{count, plural, one {hace # mes} other {hace # meses}}} other {{count, plural, one {hace # año} other {hace # años}}}}',
	'fileTimeline.time.full':
		'{unit, select, now {ahora} second {{count, plural, one {# segundo} other {# segundos}}} minute {{count, plural, one {# minuto} other {# minutos}}} hour {{count, plural, one {# hora} other {# horas}}} day {{count, plural, one {# día} other {# días}}} week {{count, plural, one {# semana} other {# semanas}}} month {{count, plural, one {# mes} other {# meses}}} other {{count, plural, one {# año} other {# años}}}}',
	'fileTimeline.time.fullAgo':
		'{unit, select, now {ahora} second {{count, plural, one {hace # segundo} other {hace # segundos}}} minute {{count, plural, one {hace # minuto} other {hace # minutos}}} hour {{count, plural, one {hace # hora} other {hace # horas}}} day {{count, plural, one {hace # día} other {hace # días}}} week {{count, plural, one {hace # semana} other {hace # semanas}}} month {{count, plural, one {hace # mes} other {hace # meses}}} other {{count, plural, one {hace # año} other {hace # años}}}}',
	'fileTimeline.time.future': 'dentro de {time}',
	'fileTimeline.time.short':
		'{unit, select, now {ahora} second {{count, plural, one {# s} other {# s}}} minute {{count, plural, one {# min} other {# min}}} hour {{count, plural, one {# h} other {# h}}} day {{count, plural, one {# d} other {# d}}} week {{count, plural, one {# sem.} other {# sem.}}} month {{count, plural, one {# mes} other {# meses}}} other {{count, plural, one {# año} other {# años}}}}',
} as const satisfies Readonly<Partial<Record<FileTimelineMessageId, string>>>;
