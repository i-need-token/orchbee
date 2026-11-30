import type { editor } from './monaco-entry';

/**
 * Lets a right click reach the view's owner, as a `contextmenu` event, only where VS Code shows its
 * editor menu: on the text, or from the keys. The editor takes the keys first and the cursor moves
 * to the click unless it lands in a selection. A field in a widget such as Find keeps the native
 * menu, and nothing shows elsewhere, as on the scrollbar or in the gutter. An editor inside one of
 * this editor's widgets, which `nested` tells, decides about its own clicks.
 */
export function offerEditorContextMenu(
	instance: editor.ICodeEditor,
	{ MouseTargetType }: Pick<typeof editor, 'MouseTargetType'>,
	nested: (target: Node) => boolean = () => false,
): { dispose(): void } {
	return instance.onContextMenu(({ event, target }) => {
		if (nested(event.target)) return;
		if (target.type === MouseTargetType.OVERLAY_WIDGET) {
			event.stopPropagation();
			return;
		}
		if (
			target.type !== MouseTargetType.CONTENT_TEXT &&
			target.type !== MouseTargetType.CONTENT_EMPTY &&
			target.type !== MouseTargetType.TEXTAREA
		) {
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		instance.focus();
		const selection = instance.getSelection();
		if (target.position !== null && selection?.containsPosition(target.position) === false) {
			instance.setPosition(target.position);
		}
	});
}
