import type { FileTimelineMessageId } from '../en-US';

export const ptPTFileTimelineMessages = {
	'fileTimeline.actions.compareSelected': 'Comparar selecionados',
	'fileTimeline.actions.compareWithFile': 'Comparar com o ficheiro',
	'fileTimeline.actions.compareWithPrevious': 'Comparar com o anterior',
	'fileTimeline.actions.compareWithSelected': 'Comparar com o selecionado',
	'fileTimeline.actions.deleteEntry': 'Eliminar',
	'fileTimeline.actions.filter': 'Filtrar linha cronológica',
	'fileTimeline.actions.findEntry': 'Histórico local: localizar entrada a restaurar…',
	'fileTimeline.actions.findEntryCommand': 'Localizar entrada a restaurar',
	'fileTimeline.actions.more': 'Mais ações…',
	'fileTimeline.actions.pin': 'Afixar linha cronológica atual',
	'fileTimeline.actions.pinWorkspace': 'Afixar linha cronológica do espaço de trabalho',
	'fileTimeline.actions.refresh': 'Atualizar',
	'fileTimeline.actions.rename': 'Mudar o nome',
	'fileTimeline.actions.restore': 'Restaurar conteúdo',
	'fileTimeline.actions.reveal':
		'{system, select, windows {Mostrar no Explorador de Ficheiros} macos {Mostrar no Finder} other {Abrir pasta que o contém}}',
	'fileTimeline.actions.selectForCompare': 'Selecionar para comparar',
	'fileTimeline.actions.showContents': 'Mostrar conteúdo',
	'fileTimeline.actions.unpin': 'Desafixar linha cronológica atual',
	'fileTimeline.compare.entries':
		'{leftName} ({leftLabel} • {leftDate}) ↔ {rightName} ({rightLabel} • {rightDate})',
	'fileTimeline.compare.file': '{name} ({label} • {date}) ↔ {name}',
	'fileTimeline.compare.selected': '{leftName} ({left}) ↔ {rightName} ({right})',
	'fileTimeline.entry.contents': '{name} ({label} • {date})',
	'fileTimeline.entry.moved': 'Ficheiro movido',
	'fileTimeline.entry.renamed': 'Nome do ficheiro alterado',
	'fileTimeline.entry.restored': 'Ficheiro restaurado',
	'fileTimeline.entry.saved': 'Ficheiro guardado',
	'fileTimeline.findEntry.entry': 'Selecionar a entrada do histórico local a abrir',
	'fileTimeline.findEntry.file': 'Selecionar o ficheiro cujo histórico local será mostrado',
	'fileTimeline.item.renameInput':
		'Escrever o nome do item da linha cronológica. Premir Enter para confirmar ou Escape para cancelar.',
	'fileTimeline.message.allFiltered':
		'Todas as origens da linha cronológica foram excluídas pelo filtro.',
	'fileTimeline.message.loading': 'A carregar a linha cronológica de {name}…',
	'fileTimeline.message.loadingWorkspace': 'A carregar a linha cronológica do espaço de trabalho…',
	'fileTimeline.message.noFiltered':
		'Não foram fornecidas informações filtradas da linha cronológica.',
	'fileTimeline.message.noInformation': 'Não foram fornecidas informações da linha cronológica.',
	'fileTimeline.message.noLocalHistory':
		'O histórico local vai registar as alterações recentes à medida que forem guardadas, a menos que o ficheiro tenha sido excluído ou seja demasiado grande.',
	'fileTimeline.message.noTarget':
		'O editor ativo não pode fornecer informações da linha cronológica.',
	'fileTimeline.message.withoutSourceControl':
		'{message} O Controlo de Código-Fonte não foi configurado.',
	'fileTimeline.more.load': 'Carregar mais',
	'fileTimeline.more.loading': 'A carregar…',
	'fileTimeline.question.cancel': 'Cancelar',
	'fileTimeline.question.delete': 'Eliminar',
	'fileTimeline.question.deleteDetail': 'Esta ação é irreversível!',
	'fileTimeline.question.deleteEntries': 'Eliminar {count} entradas do histórico local?',
	'fileTimeline.question.deleteEntry':
		'Eliminar a entrada do histórico local de “{name}” de {date}?',
	'fileTimeline.question.restore': 'Restaurar o conteúdo de “{name}”?',
	'fileTimeline.question.restoreConfirm': 'Restaurar',
	'fileTimeline.question.restoreDetail':
		'Restaurar vai descartar todas as alterações não guardadas.',
	'fileTimeline.restore.failed': 'Não foi possível restaurar “{name}” ({reason})',
	'fileTimeline.section.label': 'Secção {name}',
	'fileTimeline.section.pinned': '{name} (afixado)',
	'fileTimeline.section.title': 'Linha cronológica',
	'fileTimeline.section.workspace': 'Espaço de trabalho',
	'fileTimeline.sources.localHistory': 'Histórico local',
	'fileTimeline.time.ago':
		'{unit, select, now {agora} second {{count, plural, one {há # seg.} other {há # seg.}}} minute {{count, plural, one {há # min} other {há # min}}} hour {{count, plural, one {há # h} other {há # h}}} day {{count, plural, one {há # dia} other {há # dias}}} week {{count, plural, one {há # sem.} other {há # sem.}}} month {{count, plural, one {há # mês} other {há # meses}}} other {{count, plural, one {há # ano} other {há # anos}}}}',
	'fileTimeline.time.full':
		'{unit, select, now {agora} second {{count, plural, one {# segundo} other {# segundos}}} minute {{count, plural, one {# minuto} other {# minutos}}} hour {{count, plural, one {# hora} other {# horas}}} day {{count, plural, one {# dia} other {# dias}}} week {{count, plural, one {# semana} other {# semanas}}} month {{count, plural, one {# mês} other {# meses}}} other {{count, plural, one {# ano} other {# anos}}}}',
	'fileTimeline.time.fullAgo':
		'{unit, select, now {agora} second {{count, plural, one {há # segundo} other {há # segundos}}} minute {{count, plural, one {há # minuto} other {há # minutos}}} hour {{count, plural, one {há # hora} other {há # horas}}} day {{count, plural, one {há # dia} other {há # dias}}} week {{count, plural, one {há # semana} other {há # semanas}}} month {{count, plural, one {há # mês} other {há # meses}}} other {{count, plural, one {há # ano} other {há # anos}}}}',
	'fileTimeline.time.future': 'daqui a {time}',
	'fileTimeline.time.short':
		'{unit, select, now {agora} second {{count, plural, one {# seg.} other {# seg.}}} minute {{count, plural, one {# min} other {# min}}} hour {{count, plural, one {# h} other {# h}}} day {{count, plural, one {# dia} other {# dias}}} week {{count, plural, one {# sem.} other {# sem.}}} month {{count, plural, one {# mês} other {# meses}}} other {{count, plural, one {# ano} other {# anos}}}}',
} as const satisfies Readonly<Partial<Record<FileTimelineMessageId, string>>>;
