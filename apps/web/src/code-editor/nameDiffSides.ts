import type { editor } from './monaco-entry';

/**
 * Names both sides of a diff for a screen reader, as VS Code's diff editor does with its input's name.
 * Monaco clears a side's name whenever it sets the diff's options again, as it does when the sides go
 * inline, so each side takes it back.
 */
export function nameDiffSides(
	diff: Pick<editor.IDiffEditor, 'getModifiedEditor' | 'getOriginalEditor'>,
	name: string,
): () => void {
	const listeners = [diff.getOriginalEditor(), diff.getModifiedEditor()].map((side) => {
		const apply = (): void => {
			if (side.getRawOptions().ariaLabel !== name) side.updateOptions({ ariaLabel: name });
		};
		apply();
		return side.onDidChangeConfiguration(apply);
	});
	return () => {
		for (const listener of listeners) listener.dispose();
	};
}
