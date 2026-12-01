import type { editor } from './monaco-entry';

/**
 * Shows `node` at an editor's bottom right, clear of its scrollbars and minimap, while the editor
 * shows a model, until the function returned runs. `id` tells it from what else stands there.
 */
export function showInEditorCorner(
	instance: editor.ICodeEditor,
	{ OverlayWidgetPositionPreference }: Pick<typeof editor, 'OverlayWidgetPositionPreference'>,
	id: string,
	node: HTMLElement,
): () => void {
	const widget: editor.IOverlayWidget = {
		getDomNode: () => node,
		getId: () => id,
		getPosition: () => ({
			preference: OverlayWidgetPositionPreference.BOTTOM_RIGHT_CORNER,
		}),
	};
	instance.addOverlayWidget(widget);
	return () => instance.removeOverlayWidget(widget);
}
