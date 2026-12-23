import type { MarkdownPreviewMessageId } from '../en-US';

export const frFRMarkdownPreviewMessages = {
	'markdownPreview.actions.category': 'Markdown',
	'markdownPreview.actions.openAsPreview': 'Ouvrir en tant qu’aperçu',
	'markdownPreview.actions.openPreview': 'Ouvrir l’aperçu',
	'markdownPreview.actions.openPreviewToSide': 'Ouvrir l’aperçu sur le côté',
	'markdownPreview.actions.openSourceFile': 'Ouvrir le fichier source',
	'markdownPreview.actions.refreshPreview': 'Actualiser l’aperçu',
	'markdownPreview.actions.reopenAsSource': 'Rouvrir en tant que fichier source',
	'markdownPreview.actions.togglePreview': 'Afficher/masquer l’aperçu',
	'markdownPreview.actions.togglePreviewLocking': 'Activer/désactiver le verrouillage de l’aperçu',
	'markdownPreview.content.copied': 'Copié',
	'markdownPreview.content.copyCodeBlock': 'Copier le bloc de code',
	'markdownPreview.content.copyFailed': 'Impossible de copier',
	'markdownPreview.content.disabled': 'Du contenu a été désactivé dans ce document',
	'markdownPreview.content.frontMatter': 'Métadonnées d’en-tête',
	'markdownPreview.content.label': 'Aperçu de {name}',
	'markdownPreview.content.notFound': '{name} est introuvable',
	'markdownPreview.content.showAllLines':
		'Tout afficher ({count, plural, one {# ligne} other {# lignes}})',
	'markdownPreview.content.showAllRows':
		'Tout afficher ({count, plural, one {# ligne} other {# lignes}})',
	'markdownPreview.content.showLess': 'Afficher moins',
	'markdownPreview.find.close': 'Fermer',
	'markdownPreview.find.label': 'Rechercher',
	'markdownPreview.find.next': 'Correspondance suivante',
	'markdownPreview.find.previous': 'Correspondance précédente',
	'markdownPreview.menu.copy': 'Copier',
	'markdownPreview.menu.copyImage': 'Copier l’image',
	'markdownPreview.menu.openImage': 'Ouvrir l’image',
	'markdownPreview.tab.lockedTitle': '[Aperçu] {name}',
	'markdownPreview.tab.title': 'Aperçu {name}',
} as const satisfies Readonly<Partial<Record<MarkdownPreviewMessageId, string>>>;
