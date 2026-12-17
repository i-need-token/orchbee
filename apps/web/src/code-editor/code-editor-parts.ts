import type { editor } from './monaco-entry';

/**
 * What an editor shows around its text, and what it leaves out while compact. An editor's language
 * decides its line numbers unless `shown` does.
 */
export interface CodeEditorParts {
	readonly compact: editor.IDiffEditorOptions;
	readonly shown: () => editor.IDiffEditorOptions;
}

/**
 * The page's scrollbars, as `--ob-ref-size-scrollbar-track` and `--ob-ref-size-scrollbar-thumb` size
 * them: a thumb centered in its track, which `CodeEditorWidgets.module.css` rounds. Monaco takes a
 * thumb's size only as it creates an editor.
 */
const SHOWN_SCROLLBARS = {
	horizontal: 'auto',
	horizontalScrollbarSize: 12,
	horizontalSliderSize: 6,
	vertical: 'auto',
	verticalScrollbarSize: 12,
	verticalSliderSize: 6,
} satisfies editor.IEditorScrollbarOptions;

/**
 * Monaco's defaults for what a compact editor leaves out, but for the scrollbars, which are the page's,
 * and the folding controls, which Monaco shows only while the pointer is over the line numbers, where
 * nobody finds them.
 */
export const SHOWN_EDITOR_PARTS = {
	lineDecorationsWidth: 10,
	overviewRulerLanes: 3,
	renderLineHighlight: 'line',
	scrollbar: SHOWN_SCROLLBARS,
	showFoldingControls: 'always',
} satisfies editor.IEditorOptions;

/**
 * What a compact editor leaves out: what frames its text or steers through it, the lines that stick
 * above it and the highlight of the cursor's line. A little room stays at its start, as far as
 * `--ob-ref-space-3`, which keeps its text off the edge of its small view. The scrollbars only hide,
 * keeping their size, since one that changes size has Monaco lay out and draw the whole editor again.
 */
export const COMPACT_EDITOR_PARTS = {
	lineDecorationsWidth: 12,
	lineNumbers: 'off',
	minimap: { enabled: false },
	overviewRulerLanes: 0,
	renderLineHighlight: 'none',
	scrollbar: { horizontal: 'hidden', vertical: 'hidden' },
	showFoldingControls: 'never',
	stickyScroll: { enabled: false },
} satisfies editor.IEditorOptions;

/** Monaco's defaults for what a compact diff leaves out besides an editor's. */
export const SHOWN_DIFF_PARTS = {
	...SHOWN_EDITOR_PARTS,
	renderGutterMenu: true,
	renderOverviewRuler: true,
} satisfies editor.IDiffEditorOptions;

/**
 * What a compact diff leaves out besides an editor's: its overview and gutter buttons, with the sides
 * inline, where the original side keeps only a sliver of its margin. The lane before the text holds
 * the sign of an added or removed line, which picture-in-picture stands at the lane's end, so that
 * with the sliver it keeps off the edge of the small view as an editor's text does.
 */
export const COMPACT_DIFF_PARTS = {
	...COMPACT_EDITOR_PARTS,
	lineDecorationsWidth: 22,
	renderGutterMenu: false,
	renderOverviewRuler: false,
	useInlineViewWhenSpaceIsLimited: true,
} satisfies editor.IDiffEditorOptions;

/**
 * The room above the first line of an editor that fills its view from the top: Monaco's none while
 * shown, and while compact `--ob-ref-space-2`, which keeps the line off the edge of the small view.
 */
export const TOP_ROOM = {
	compact: { padding: { top: 8 } },
	shown: { padding: { top: 0 } },
} satisfies Record<'compact' | 'shown', editor.IEditorOptions>;

/** A file's text editor. */
export const TEXT_EDITOR_PARTS: CodeEditorParts = {
	compact: { ...COMPACT_EDITOR_PARTS, ...TOP_ROOM.compact },
	shown: () => ({ ...SHOWN_EDITOR_PARTS, ...TOP_ROOM.shown }),
};
