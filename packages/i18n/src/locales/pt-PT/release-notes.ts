import type { ReleaseNotesMessageId } from '../en-US';

export const ptPTReleaseNotesMessages = {
	'releaseNotes.about.description': 'O que esta versão adicionou, melhorou e corrigiu.',
	'releaseNotes.about.open': 'Ver',
	'releaseNotes.close': 'Fechar',
	'releaseNotes.kind.fixed': 'Corrigido',
	'releaseNotes.kind.improved': 'Melhorado',
	'releaseNotes.kind.new': 'Novo',
	'releaseNotes.title': 'Novidades',
	'releaseNotes.unreadable': 'Não foi possível carregar as novidades.',
	'releaseNotes.updated': 'Atualizado para a versão {version}',
	'releaseNotes.version.running': 'Versão atual',
	'releaseNotes.version.waiting': 'Nova versão',
} as const satisfies Readonly<Partial<Record<ReleaseNotesMessageId, string>>>;
