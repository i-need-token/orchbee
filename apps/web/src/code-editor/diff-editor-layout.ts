import type { CodeEditorDiffLayout, CodeEditorDiffOptions } from './code-editor-diff-options';
import type { editor } from './monaco-entry';

/** A diff this narrow shows inline while its width chooses, VS Code's default breakpoint. */
export const DIFF_INLINE_BREAKPOINT = 900;

interface DiffEditorLayoutOptions {
	readonly instance: editor.IStandaloneDiffEditor;
	/** How the diff shows now. */
	readonly options: () => Pick<
		CodeEditorDiffOptions,
		'renderSideBySide' | 'useInlineViewWhenSpaceIsLimited'
	>;
	/** What every change of the editor's options must repeat, since Monaco does not keep it. */
	readonly repeated?: (() => editor.IDiffEditorOptions) | undefined;
}

/** Whether a diff editor shows its sides beside each other, which Monaco tells only by its class. */
export function showsSideBySide(instance: editor.IStandaloneDiffEditor): boolean {
	return (
		instance
			.getContainerDomNode()
			.querySelector('.monaco-diff-editor')
			?.classList.contains('side-by-side') === true
	);
}

/** A diff editor's layout while its width chooses. Monaco tells it only by what the editor shows. */
export function diffEditorLayout({
	instance,
	options,
	repeated,
}: DiffEditorLayoutOptions): CodeEditorDiffLayout {
	const automaticSideBySide = (): boolean =>
		instance.getContainerDomNode().clientWidth > DIFF_INLINE_BREAKPOINT;
	const temporaryInline = (): boolean => {
		const { renderSideBySide, useInlineViewWhenSpaceIsLimited } = options();
		return (
			renderSideBySide &&
			useInlineViewWhenSpaceIsLimited &&
			automaticSideBySide() &&
			!showsSideBySide(instance)
		);
	};
	return {
		automaticSideBySide,
		resetTemporaryInline: () => {
			if (!temporaryInline()) return;
			// A changed breakpoint makes Monaco choose by the width again.
			for (const breakpoint of [DIFF_INLINE_BREAKPOINT - 1, DIFF_INLINE_BREAKPOINT]) {
				instance.updateOptions({ ...repeated?.(), renderSideBySideInlineBreakpoint: breakpoint });
			}
		},
		temporaryInline,
	};
}
