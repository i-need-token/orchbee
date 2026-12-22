import type { FileTimelineMessageId } from '../en-US';

export const ptBRFileTimelineMessages = {
	'fileTimeline.actions.compareSelected': 'Comparar Selecionados',
	'fileTimeline.actions.compareWithFile': 'Comparar com Arquivo',
	'fileTimeline.actions.compareWithPrevious': 'Comparar com Anterior',
	'fileTimeline.actions.compareWithSelected': 'Comparar com Selecionado',
	'fileTimeline.actions.deleteEntry': 'Excluir',
	'fileTimeline.actions.filter': 'Filtrar Linha do Tempo',
	'fileTimeline.actions.findEntry': 'Histórico Local: Localizar Entrada para Restaurar…',
	'fileTimeline.actions.findEntryCommand': 'Localizar Entrada para Restaurar',
	'fileTimeline.actions.more': 'Mais Ações…',
	'fileTimeline.actions.pin': 'Fixar Linha do Tempo Atual',
	'fileTimeline.actions.pinWorkspace': 'Fixar Linha do Tempo do Espaço de Trabalho',
	'fileTimeline.actions.refresh': 'Atualizar',
	'fileTimeline.actions.rename': 'Renomear',
	'fileTimeline.actions.restore': 'Restaurar Conteúdo',
	'fileTimeline.actions.reveal':
		'{system, select, windows {Revelar no Explorador de Arquivos} macos {Revelar no Finder} other {Abrir Pasta que Contém}}',
	'fileTimeline.actions.selectForCompare': 'Selecionar para Comparar',
	'fileTimeline.actions.showContents': 'Mostrar Conteúdo',
	'fileTimeline.actions.unpin': 'Desafixar Linha do Tempo Atual',
	'fileTimeline.compare.entries':
		'{leftName} ({leftLabel} • {leftDate}) ↔ {rightName} ({rightLabel} • {rightDate})',
	'fileTimeline.compare.file': '{name} ({label} • {date}) ↔ {name}',
	'fileTimeline.compare.selected': '{leftName} ({left}) ↔ {rightName} ({right})',
	'fileTimeline.entry.contents': '{name} ({label} • {date})',
	'fileTimeline.entry.moved': 'Arquivo Movido',
	'fileTimeline.entry.renamed': 'Arquivo Renomeado',
	'fileTimeline.entry.restored': 'Arquivo Restaurado',
	'fileTimeline.entry.saved': 'Arquivo Salvo',
	'fileTimeline.findEntry.entry': 'Selecione a entrada do histórico local que deseja abrir',
	'fileTimeline.findEntry.file': 'Selecione o arquivo cujo histórico local deseja mostrar',
	'fileTimeline.item.renameInput':
		'Digite o nome do item da linha do tempo. Pressione Enter para confirmar ou Escape para cancelar.',
	'fileTimeline.message.allFiltered': 'Todas as fontes da linha do tempo foram filtradas.',
	'fileTimeline.message.loading': 'Carregando a linha do tempo de {name}…',
	'fileTimeline.message.loadingWorkspace': 'Carregando a linha do tempo do espaço de trabalho…',
	'fileTimeline.message.noFiltered': 'Nenhuma informação filtrada da linha do tempo foi fornecida.',
	'fileTimeline.message.noInformation': 'Nenhuma informação da linha do tempo foi fornecida.',
	'fileTimeline.message.noLocalHistory':
		'O Histórico Local acompanhará as alterações recentes à medida que você as salvar, a menos que o arquivo tenha sido excluído das configurações ou seja grande demais.',
	'fileTimeline.message.noTarget':
		'O editor ativo não pode fornecer informações da linha do tempo.',
	'fileTimeline.message.withoutSourceControl':
		'{message} O Controle do Código-Fonte não foi configurado.',
	'fileTimeline.more.load': 'Carregar mais',
	'fileTimeline.more.loading': 'Carregando…',
	'fileTimeline.question.cancel': 'Cancelar',
	'fileTimeline.question.delete': 'Excluir',
	'fileTimeline.question.deleteDetail': 'Esta ação é irreversível!',
	'fileTimeline.question.deleteEntries': 'Deseja excluir {count} entradas do histórico local?',
	'fileTimeline.question.deleteEntry':
		'Deseja excluir a entrada do histórico local de “{name}” de {date}?',
	'fileTimeline.question.restore': 'Deseja restaurar o conteúdo de “{name}”?',
	'fileTimeline.question.restoreConfirm': 'Restaurar',
	'fileTimeline.question.restoreDetail': 'A restauração descartará todas as alterações não salvas.',
	'fileTimeline.restore.failed': 'Não foi possível restaurar “{name}” ({reason})',
	'fileTimeline.section.label': 'Seção {name}',
	'fileTimeline.section.pinned': '{name} (fixado)',
	'fileTimeline.section.title': 'Linha do Tempo',
	'fileTimeline.section.workspace': 'Espaço de trabalho',
	'fileTimeline.sources.localHistory': 'Histórico Local',
	'fileTimeline.time.ago':
		'{unit, select, now {agora} second {{count, plural, one {há # s} other {há # s}}} minute {{count, plural, one {há # min} other {há # min}}} hour {{count, plural, one {há # h} other {há # h}}} day {{count, plural, one {há # dia} other {há # dias}}} week {{count, plural, one {há # sem.} other {há # sem.}}} month {{count, plural, one {há # mês} other {há # meses}}} other {{count, plural, one {há # ano} other {há # anos}}}}',
	'fileTimeline.time.full':
		'{unit, select, now {agora} second {{count, plural, one {# segundo} other {# segundos}}} minute {{count, plural, one {# minuto} other {# minutos}}} hour {{count, plural, one {# hora} other {# horas}}} day {{count, plural, one {# dia} other {# dias}}} week {{count, plural, one {# semana} other {# semanas}}} month {{count, plural, one {# mês} other {# meses}}} other {{count, plural, one {# ano} other {# anos}}}}',
	'fileTimeline.time.fullAgo':
		'{unit, select, now {agora} second {{count, plural, one {há # segundo} other {há # segundos}}} minute {{count, plural, one {há # minuto} other {há # minutos}}} hour {{count, plural, one {há # hora} other {há # horas}}} day {{count, plural, one {há # dia} other {há # dias}}} week {{count, plural, one {há # semana} other {há # semanas}}} month {{count, plural, one {há # mês} other {há # meses}}} other {{count, plural, one {há # ano} other {há # anos}}}}',
	'fileTimeline.time.future': 'em {time}',
	'fileTimeline.time.short':
		'{unit, select, now {agora} second {{count, plural, one {# s} other {# s}}} minute {{count, plural, one {# min} other {# min}}} hour {{count, plural, one {# h} other {# h}}} day {{count, plural, one {# dia} other {# dias}}} week {{count, plural, one {# sem.} other {# sem.}}} month {{count, plural, one {# mês} other {# meses}}} other {{count, plural, one {# ano} other {# anos}}}}',
} as const satisfies Readonly<Partial<Record<FileTimelineMessageId, string>>>;
