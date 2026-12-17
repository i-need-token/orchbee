import { codeEditorMessages, fileOverlayMessages, markdownPreviewMessages } from '@orchbee/i18n';

/** Where Action search lists the commands of a file that has a preview, by its kind. */
export const FILE_VIEW_CATEGORIES = {
	html: { id: 'html', title: fileOverlayMessages.htmlCategory },
	markdown: { id: 'markdown', title: markdownPreviewMessages.category },
	svg: { id: 'image-preview', title: codeEditorMessages.imageCategory },
} as const;
