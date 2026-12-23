import type { MarkdownPreviewMessageId } from '../en-US';

export const ptBRMarkdownPreviewMessages = {
	'markdownPreview.actions.category': 'Markdown',
	'markdownPreview.actions.openAsPreview': 'Abrir como Visualização',
	'markdownPreview.actions.openPreview': 'Abrir Visualização',
	'markdownPreview.actions.openPreviewToSide': 'Abrir Visualização ao Lado',
	'markdownPreview.actions.openSourceFile': 'Abrir Arquivo de Origem',
	'markdownPreview.actions.refreshPreview': 'Atualizar Visualização',
	'markdownPreview.actions.reopenAsSource': 'Reabrir como arquivo de origem',
	'markdownPreview.actions.togglePreview': 'Alternar Visualização',
	'markdownPreview.actions.togglePreviewLocking': 'Alternar Bloqueio da Visualização',
	'markdownPreview.content.copied': 'Copiado',
	'markdownPreview.content.copyCodeBlock': 'Copiar bloco de código',
	'markdownPreview.content.copyFailed': 'Não foi possível copiar',
	'markdownPreview.content.disabled': 'Parte do conteúdo deste documento foi desabilitada',
	'markdownPreview.content.frontMatter': 'Front matter',
	'markdownPreview.content.label': 'Visualização de {name}',
	'markdownPreview.content.notFound': 'Não foi possível encontrar {name}',
	'markdownPreview.content.showAllLines':
		'Mostrar tudo ({count, plural, one {# linha} other {# linhas}})',
	'markdownPreview.content.showAllRows':
		'Mostrar tudo ({count, plural, one {# linha} other {# linhas}})',
	'markdownPreview.content.showLess': 'Mostrar menos',
	'markdownPreview.find.close': 'Fechar',
	'markdownPreview.find.label': 'Localizar',
	'markdownPreview.find.next': 'Próxima Correspondência',
	'markdownPreview.find.previous': 'Correspondência Anterior',
	'markdownPreview.menu.copy': 'Copiar',
	'markdownPreview.menu.copyImage': 'Copiar Imagem',
	'markdownPreview.menu.openImage': 'Abrir Imagem',
	'markdownPreview.tab.lockedTitle': '[Visualização] {name}',
	'markdownPreview.tab.title': 'Visualizar {name}',
} as const satisfies Readonly<Partial<Record<MarkdownPreviewMessageId, string>>>;
