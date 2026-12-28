import type { ReleaseNotesMessageId } from '../en-US';

export const ptBRReleaseNotesMessages = {
	'releaseNotes.about.description': 'O que cada versão adicionou, melhorou e corrigiu.',
	'releaseNotes.about.open': 'Ver',
	'releaseNotes.close': 'Fechar',
	'releaseNotes.kind.fixed': 'Corrigido',
	'releaseNotes.kind.improved': 'Melhorado',
	'releaseNotes.kind.new': 'Novo',
	'releaseNotes.title': 'Novidades',
	'releaseNotes.unreadable': 'Não foi possível carregar as novidades.',
	'releaseNotes.updated': 'Atualizado para {version}',
	'releaseNotes.version.running': 'Versão atual',
	'releaseNotes.version.waiting': 'Nova versão',
	'releaseNotes.viewAll': 'Ver tudo',
} as const satisfies Readonly<Partial<Record<ReleaseNotesMessageId, string>>>;
