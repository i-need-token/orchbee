import type { CodeEditorDiffOptions } from './code-editor-diff-options';
import type { editor } from './monaco-entry';

/** Monaco's options for how a diff shows, but for the unchanged lines between its changes. */
export function diffEditorOptions({
	ignoreTrimWhitespace,
	renderSideBySide,
	showMoves,
	useInlineViewWhenSpaceIsLimited,
}: Omit<CodeEditorDiffOptions, 'hideUnchangedRegions'>): editor.IDiffEditorBaseOptions {
	return {
		experimental: { showMoves },
		ignoreTrimWhitespace,
		renderSideBySide,
		useInlineViewWhenSpaceIsLimited,
	};
}
