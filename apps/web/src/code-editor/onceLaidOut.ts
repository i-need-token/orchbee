import type { editor } from './monaco-entry';

/**
 * Runs `show` once an editor has a height to show a place in: at once, or as it stops hiding. `layout`
 * measures its box first, which the commit may have resized, as leaving picture-in-picture does, before
 * the editor's own observer does. Returns what gives up on that.
 */
export function onceLaidOut(
	instance: editor.ICodeEditor,
	layout: () => void,
	show: () => void,
): () => void {
	layout();
	if (instance.getLayoutInfo().height > 0) {
		show();
		return () => undefined;
	}
	// An editor that just stopped hiding has no height until its next layout.
	const listener = instance.onDidLayoutChange((info) => {
		if (info.height <= 0) return;
		listener.dispose();
		show();
	});
	return () => listener.dispose();
}
