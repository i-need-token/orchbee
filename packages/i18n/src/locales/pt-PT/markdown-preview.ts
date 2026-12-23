import type { MarkdownPreviewMessageId } from '../en-US';

export const ptPTMarkdownPreviewMessages = {
	'markdownPreview.actions.category': 'Markdown',
	'markdownPreview.actions.openAsPreview': 'Abrir como pré-visualização',
	'markdownPreview.actions.openPreview': 'Abrir pré-visualização',
	'markdownPreview.actions.openPreviewToSide': 'Abrir pré-visualização ao lado',
	'markdownPreview.actions.openSourceFile': 'Abrir ficheiro de origem',
	'markdownPreview.actions.refreshPreview': 'Atualizar pré-visualização',
	'markdownPreview.actions.reopenAsSource': 'Reabrir como ficheiro de origem',
	'markdownPreview.actions.togglePreview': 'Alternar pré-visualização',
	'markdownPreview.actions.togglePreviewLocking': 'Alternar bloqueio da pré-visualização',
	'markdownPreview.content.copied': 'Copiado',
	'markdownPreview.content.copyCodeBlock': 'Copiar bloco de código',
	'markdownPreview.content.copyFailed': 'Não foi possível copiar',
	'markdownPreview.content.disabled': 'Algum conteúdo deste documento foi desativado',
	'markdownPreview.content.frontMatter': 'Frontmatter',
	'markdownPreview.content.label': 'Pré-visualização de {name}',
	'markdownPreview.content.notFound': 'Não é possível encontrar {name}',
	'markdownPreview.content.showAllLines':
		'Mostrar tudo ({count, plural, one {# linha} other {# linhas}})',
	'markdownPreview.content.showAllRows':
		'Mostrar tudo ({count, plural, one {# linha} other {# linhas}})',
	'markdownPreview.content.showLess': 'Mostrar menos',
	'markdownPreview.find.close': 'Fechar',
	'markdownPreview.find.label': 'Localizar',
	'markdownPreview.find.next': 'Correspondência seguinte',
	'markdownPreview.find.previous': 'Correspondência anterior',
	'markdownPreview.menu.copy': 'Copiar',
	'markdownPreview.menu.copyImage': 'Copiar imagem',
	'markdownPreview.menu.openImage': 'Abrir imagem',
	'markdownPreview.tab.lockedTitle': '[Pré-visualização] {name}',
	'markdownPreview.tab.title': 'Pré-visualização de {name}',
} as const satisfies Readonly<Partial<Record<MarkdownPreviewMessageId, string>>>;
