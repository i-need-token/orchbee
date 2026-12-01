import type { editor } from './monaco-entry';

const PLAIN_TEXT_LANGUAGE_ID = 'plaintext';

/**
 * Shows `node` where an editor's text starts while that text is empty plain text that takes edits, in
 * the editor's font, as VS Code's empty editor hint shows, until the function returned runs.
 */
export function showInEmptyText(
	instance: editor.ICodeEditor,
	{
		ContentWidgetPositionPreference,
		EditorOption,
	}: Pick<typeof editor, 'ContentWidgetPositionPreference' | 'EditorOption'>,
	node: HTMLElement,
): () => void {
	const widget: editor.IContentWidget = {
		getDomNode: () => node,
		getId: () => 'orchbee.empty-text',
		getPosition: () => ({
			position: { column: 1, lineNumber: 1 },
			preference: [ContentWidgetPositionPreference.EXACT],
		}),
	};
	let shown = false;
	const follow = (): void => {
		const model = instance.getModel();
		const shows =
			model !== null &&
			model.getValueLength() === 0 &&
			model.getLanguageId() === PLAIN_TEXT_LANGUAGE_ID &&
			!instance.getOption(EditorOption.readOnly);
		if (shows === shown) return;
		shown = shows;
		if (shows) instance.addContentWidget(widget);
		else instance.removeContentWidget(widget);
	};
	instance.applyFontInfo(node);
	const listeners = [
		instance.onDidChangeModel(follow),
		instance.onDidChangeModelContent(follow),
		instance.onDidChangeModelLanguage(follow),
		instance.onDidChangeConfiguration((event) => {
			if (event.hasChanged(EditorOption.fontInfo)) instance.applyFontInfo(node);
			if (event.hasChanged(EditorOption.readOnly)) follow();
		}),
	];
	follow();
	return () => {
		for (const listener of listeners) listener.dispose();
		if (shown) instance.removeContentWidget(widget);
	};
}
