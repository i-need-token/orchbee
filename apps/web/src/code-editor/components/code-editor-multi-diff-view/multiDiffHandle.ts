import type { CodeEditorMultiDiffHandle } from '../../code-editor-multi-diff-handle';
import type { CodeEditorCommands } from '../../code-editor-text-handle';
import type { MultiDiffController } from './MultiDiffController';

/** The list as one editor, whose commands act on the active file. */
function multiDiffCommands(controller: MultiDiffController): CodeEditorCommands {
	const active = () => controller.activeEditor?.whole ?? null;
	return {
		changeIndentation: () => active()?.changeIndentation() ?? null,
		contains: (node) => {
			// Widgets such as the hover show outside every file's frame.
			if (controller.overflowWidgets?.contains(node) === true) return true;
			for (const { whole } of controller.shownEditors) if (whole.contains(node)) return true;
			return false;
		},
		focus: () => active()?.focus(),
		hasTextFocus: () => active()?.hasTextFocus() === true,
		run: (id) => active()?.run(id),
		searchSeed: () => active()?.searchSeed() ?? null,
		supportedActions: () => active()?.supportedActions() ?? [],
		supports: (id) => active()?.supports(id) === true,
		toggleWordWrap: () => active()?.toggleWordWrap(),
		writable: () => active()?.writable() === true,
	};
}

/** A mounted multi-diff as its view's owner may use it. */
export function multiDiffHandle(controller: MultiDiffController): CodeEditorMultiDiffHandle {
	return {
		activeKey: () => controller.activeKey,
		allCollapsed: () => controller.allCollapsed,
		automaticSideBySide: () => controller.activeEditor?.layout.automaticSideBySide() ?? true,
		collapseAll: () => controller.collapseAll(),
		commands: multiDiffCommands(controller),
		currentKey: () => controller.currentKey,
		expandAll: () => controller.expandAll(),
		focus: () => controller.focus(),
		focusable: () => controller.focusable,
		goToChange: (direction) => controller.goToChange(direction),
		modified: () => controller.activeEditor?.modified ?? null,
		open: (key, { focus }) => controller.open(key, focus),
		resetTemporaryInline: () => {
			for (const { layout } of controller.shownEditors) layout.resetTemporaryInline();
		},
		reveal: (key) => controller.reveal(key),
		subscribe: controller.subscribe,
		temporaryInline: () => controller.activeEditor?.layout.temporaryInline() ?? false,
	};
}
