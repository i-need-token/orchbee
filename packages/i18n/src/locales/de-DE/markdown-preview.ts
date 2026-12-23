import type { MarkdownPreviewMessageId } from '../en-US';

export const deDEMarkdownPreviewMessages = {
	'markdownPreview.actions.category': 'Markdown',
	'markdownPreview.actions.openAsPreview': 'Als Vorschau öffnen',
	'markdownPreview.actions.openPreview': 'Vorschau öffnen',
	'markdownPreview.actions.openPreviewToSide': 'Vorschau an der Seite öffnen',
	'markdownPreview.actions.openSourceFile': 'Quelldatei öffnen',
	'markdownPreview.actions.refreshPreview': 'Vorschau aktualisieren',
	'markdownPreview.actions.reopenAsSource': 'Als Quelldatei erneut öffnen',
	'markdownPreview.actions.togglePreview': 'Vorschau umschalten',
	'markdownPreview.actions.togglePreviewLocking': 'Vorschausperre umschalten',
	'markdownPreview.content.copied': 'Kopiert',
	'markdownPreview.content.copyCodeBlock': 'Codeblock kopieren',
	'markdownPreview.content.copyFailed': 'Kopieren fehlgeschlagen',
	'markdownPreview.content.disabled': 'Einige Inhalte in diesem Dokument wurden deaktiviert',
	'markdownPreview.content.frontMatter': 'Front Matter',
	'markdownPreview.content.label': 'Vorschau von {name}',
	'markdownPreview.content.notFound': '{name} wurde nicht gefunden',
	'markdownPreview.content.showAllLines':
		'Alle anzeigen ({count, plural, one {# Zeile} other {# Zeilen}})',
	'markdownPreview.content.showAllRows':
		'Alle anzeigen ({count, plural, one {# Zeile} other {# Zeilen}})',
	'markdownPreview.content.showLess': 'Weniger anzeigen',
	'markdownPreview.find.close': 'Schließen',
	'markdownPreview.find.label': 'Suchen',
	'markdownPreview.find.next': 'Nächste Übereinstimmung',
	'markdownPreview.find.previous': 'Vorherige Übereinstimmung',
	'markdownPreview.menu.copy': 'Kopieren',
	'markdownPreview.menu.copyImage': 'Bild kopieren',
	'markdownPreview.menu.openImage': 'Bild öffnen',
	'markdownPreview.tab.lockedTitle': '[Vorschau] {name}',
	'markdownPreview.tab.title': 'Vorschau {name}',
} as const satisfies Readonly<Partial<Record<MarkdownPreviewMessageId, string>>>;
