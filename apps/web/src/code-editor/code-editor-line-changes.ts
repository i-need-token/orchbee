import type { CodeEditorQuickDiffKind } from './code-editor-quick-diff';
import type { CodeEditorLineChange } from './line-change-edits';

/** How the text an editor shows differs from its file's versions in Git, by whole lines. */
export interface CodeEditorLineChanges {
	/**
	 * The changes against one version in order, once they are computed for both texts as they stand;
	 * null without the version.
	 */
	against(kind: CodeEditorQuickDiffKind): Promise<readonly CodeEditorLineChange[] | null>;
	/** Calls `listener` whenever `against` may answer differently, until the function returned runs. */
	readonly subscribe: (listener: () => void) => () => void;
}
