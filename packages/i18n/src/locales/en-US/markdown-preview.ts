export const enUSMarkdownPreviewMessages = {
	'markdownPreview.actions.category': 'Markdown',
	'markdownPreview.actions.openAsPreview': 'Open as Preview',
	'markdownPreview.actions.openPreview': 'Open Preview',
	'markdownPreview.actions.openPreviewToSide': 'Open Preview to the Side',
	'markdownPreview.actions.openSourceFile': 'Open Source File',
	'markdownPreview.actions.refreshPreview': 'Refresh Preview',
	'markdownPreview.actions.reopenAsSource': 'Reopen as source file',
	'markdownPreview.actions.togglePreview': 'Toggle Preview',
	'markdownPreview.actions.togglePreviewLocking': 'Toggle Preview Locking',
	'markdownPreview.content.copyCodeBlock': 'Copy code block',
	'markdownPreview.content.disabled': 'Some content has been disabled in this document',
	'markdownPreview.content.frontMatter': 'Frontmatter',
	'markdownPreview.content.label': 'Preview of {name}',
	'markdownPreview.content.notFound': '{name} cannot be found',
	'markdownPreview.menu.copy': 'Copy',
	'markdownPreview.menu.copyImage': 'Copy Image',
	'markdownPreview.menu.openImage': 'Open Image',
	'markdownPreview.tab.lockedTitle': '[Preview] {name}',
	'markdownPreview.tab.title': 'Preview {name}',
} as const;

export type MarkdownPreviewMessageId = keyof typeof enUSMarkdownPreviewMessages;
