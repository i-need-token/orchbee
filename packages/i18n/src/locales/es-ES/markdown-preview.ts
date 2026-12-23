import type { MarkdownPreviewMessageId } from '../en-US';

export const esESMarkdownPreviewMessages = {
	'markdownPreview.actions.category': 'Markdown',
	'markdownPreview.actions.openAsPreview': 'Abrir como vista previa',
	'markdownPreview.actions.openPreview': 'Abrir vista previa',
	'markdownPreview.actions.openPreviewToSide': 'Abrir vista previa en el lateral',
	'markdownPreview.actions.openSourceFile': 'Abrir archivo de origen',
	'markdownPreview.actions.refreshPreview': 'Actualizar vista previa',
	'markdownPreview.actions.reopenAsSource': 'Volver a abrir como archivo de origen',
	'markdownPreview.actions.togglePreview': 'Alternar vista previa',
	'markdownPreview.actions.togglePreviewLocking': 'Alternar bloqueo de vista previa',
	'markdownPreview.content.copied': 'Copiado',
	'markdownPreview.content.copyCodeBlock': 'Copiar bloque de código',
	'markdownPreview.content.copyFailed': 'No se pudo copiar',
	'markdownPreview.content.disabled': 'Se ha deshabilitado parte del contenido de este documento',
	'markdownPreview.content.frontMatter': 'Front matter',
	'markdownPreview.content.label': 'Vista previa de {name}',
	'markdownPreview.content.notFound': 'No se encuentra {name}',
	'markdownPreview.content.showAllLines':
		'Mostrar todo ({count, plural, one {# línea} other {# líneas}})',
	'markdownPreview.content.showAllRows':
		'Mostrar todo ({count, plural, one {# fila} other {# filas}})',
	'markdownPreview.content.showLess': 'Mostrar menos',
	'markdownPreview.find.close': 'Cerrar',
	'markdownPreview.find.label': 'Buscar',
	'markdownPreview.find.next': 'Coincidencia siguiente',
	'markdownPreview.find.previous': 'Coincidencia anterior',
	'markdownPreview.menu.copy': 'Copiar',
	'markdownPreview.menu.copyImage': 'Copiar imagen',
	'markdownPreview.menu.openImage': 'Abrir imagen',
	'markdownPreview.tab.lockedTitle': '[Vista previa] {name}',
	'markdownPreview.tab.title': 'Vista previa de {name}',
} as const satisfies Readonly<Partial<Record<MarkdownPreviewMessageId, string>>>;
