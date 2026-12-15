import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useMemo, useState, type RefObject } from 'react';

import { codeEditorCompactness } from '../../../../code-editor-compactness';
import type { CodeEditorDiffOptions } from '../../../../code-editor-diff-options';
import { codeEditorDisplay } from '../../../../code-editor-display';
import {
	COMPACT_DIFF_PARTS,
	SHOWN_DIFF_PARTS,
	type CodeEditorParts,
} from '../../../../code-editor-parts';
import {
	DIFF_INLINE_BREAKPOINT,
	diffEditorLayout,
	showsSideBySide,
} from '../../../../diff-editor-layout';
import { diffEditorOptions } from '../../../../diffEditorOptions';
import { diffTextHandles } from '../../../../diffTextHandles';
import { followCodeEditorDisplay } from '../../../../followCodeEditorDisplay';
import { followCodeEditorLanguage } from '../../../../followCodeEditorLanguage';
import { followDiffDeletedLines } from '../../../../followDiffDeletedLines';
import { followDiffDifferences, type DiffDifferences } from '../../../../followDiffDifferences';
import type { editor } from '../../../../monaco-entry';
import { nameDiffSides } from '../../../../nameDiffSides';
import { offerEditorContextMenu } from '../../../../offerEditorContextMenu';
import type { TextEditorHandleRuntime } from '../../../../textEditorHandle';
import type { MultiDiffController, MultiDiffSlotEditor } from '../../MultiDiffController';

/**
 * A file's diff editor as VS Code's multi-diff configures it, over the diff view's settings:
 * unchanged regions folded, nothing to scroll past the last line, and no scrollbars or overview
 * ruler, because the list scrolls and the editor follows. Widgets such as the hover escape the
 * file's frame. The right side is read only until its file takes edits, and Monaco's context menu
 * never shows.
 */
const ITEM_DIFF_EDITOR_OPTIONS = {
	...SHOWN_DIFF_PARTS,
	contextmenu: false,
	// The item's own divider resizes the sides, as Monaco keeps where its own is to itself.
	enableSplitViewResizing: false,
	fixedOverflowWidgets: true,
	hideUnchangedRegions: { enabled: true },
	maxComputationTime: 5000,
	overviewRulerBorder: false,
	readOnly: true,
	renderOverviewRuler: false,
	renderSideBySideInlineBreakpoint: DIFF_INLINE_BREAKPOINT,
	scrollBeyondLastLine: false,
	scrollbar: {
		handleMouseWheel: false,
		horizontal: 'hidden',
		// Monaco's own sizes, whose room the hidden scrollbars keep.
		horizontalScrollbarSize: 12,
		useShadows: false,
		vertical: 'hidden',
		verticalScrollbarSize: 14,
	},
} satisfies editor.IStandaloneDiffEditorConstructionOptions;

/**
 * Where the cursor moves that Monaco reveals come from: the keys, the pointer, an undo, a jump and a
 * command such as Find. An edit of other text moves the cursor along unseen.
 */
const REVEALED_MOVES: ReadonlySet<string> = new Set([
	'api',
	'code.jump',
	'keyboard',
	'modelChange',
	'mouse',
]);

/** VS Code's default share of the left side. */
const DEFAULT_SPLIT_RATIO = 0.5;

/** Where a change stands among the modified side's lines: its first line, and the one after it. */
function modifiedLines({ modifiedEndLineNumber, modifiedStartLineNumber }: editor.ILineChange): {
	readonly end: number;
	readonly start: number;
} {
	// Monaco tells lines that only went by the line above them.
	return modifiedEndLineNumber === 0
		? { end: modifiedStartLineNumber + 1, start: modifiedStartLineNumber + 1 }
		: { end: modifiedEndLineNumber + 1, start: modifiedStartLineNumber };
}

/**
 * VS Code's way between the changes of a multi-diff's file: one past the cursor's line, as
 * `goToDiff` finds it, or the file's first or last.
 */
function goToChange(
	instance: editor.IStandaloneDiffEditor,
	change: Parameters<MultiDiffSlotEditor['goTo']>[0],
): 'gone' | 'none' {
	const modified = instance.getModifiedEditor();
	const changes = (instance.getLineChanges() ?? []).map(modifiedLines);
	const line = modified.getPosition()?.lineNumber ?? 1;
	const last = changes.at(-1);
	if (last === undefined) return 'none';
	switch (change) {
		case 'first':
			instance.revealFirstDiff();
			return 'gone';
		case 'last':
			modified.setPosition({ column: 1, lineNumber: last.start });
			modified.revealLineInCenter(last.start);
			return 'gone';
		case 'next':
			if (!changes.some(({ start }) => start > line)) return 'none';
			break;
		case 'previous':
			if (!changes.some(({ end }) => end <= line)) return 'none';
			break;
	}
	instance.goToDiff(change);
	return 'gone';
}

/** What the pool's editors need of Monaco, from what `loadCodeEditor` resolves to. */
export interface MultiDiffEditorRuntime extends TextEditorHandleRuntime {
	readonly editor: Pick<
		typeof editor,
		| 'ContentWidgetPositionPreference'
		| 'CursorChangeReason'
		| 'EditorOption'
		| 'EndOfLineSequence'
		| 'MouseTargetType'
		| 'OverlayWidgetPositionPreference'
		| 'OverviewRulerLane'
		| 'colorizeModelLine'
		| 'createDiffEditor'
		| 'setModelLanguage'
	>;
}

interface MultiDiffItemEditorOptions {
	readonly controller: MultiDiffController;
	/** The shown file's key, or null while the slot shows no file. */
	readonly fileKey: string | null;
	readonly host: RefObject<HTMLDivElement | null>;
	/** What a screen reader calls the sides. */
	readonly name: string;
	readonly options: CodeEditorDiffOptions;
	/** Whether the right side refuses edits, as a version in Git does. */
	readonly readOnly: boolean;
	readonly runtime: MultiDiffEditorRuntime;
	/** The sides to compare, or null while the file is collapsed or shows a placeholder. */
	readonly sides: {
		readonly modified: editor.ITextModel;
		readonly original: editor.ITextModel;
	} | null;
	readonly slot: number;
	/** The left side's share of the width; VS Code's half without one. */
	readonly splitRatio: number | undefined;
}

/** The slot's diff editor, with what its sides differ in and its handles. */
interface MultiDiffItemEditor {
	readonly differences: DiffDifferences;
	readonly handles: ReturnType<typeof diffTextHandles>;
	readonly instance: editor.IStandaloneDiffEditor;
}

/**
 * The slot's diff editor, created when the slot first shows a diff and kept while the view is
 * mounted, as the pool's share. It shows each file's diff from the controller's view models,
 * measures the diff once it is computed, so a file counts its estimated height until then, and takes
 * its size and its offsets from the controller while the list scrolls through the file. It tells the
 * controller how far the diff overflows sideways, and hands a file's selections back as the file leaves
 * it. A right click in either side reaches the view's owner where `offerEditorContextMenu` lets it.
 * Returns the editor, and where its right side starts while the sides show beside each other.
 */
export function useMultiDiffItemEditor({
	controller,
	fileKey,
	host,
	name,
	options: { ignoreTrimWhitespace, renderSideBySide, showMoves, useInlineViewWhenSpaceIsLimited },
	readOnly,
	runtime,
	sides,
	slot,
	splitRatio,
}: MultiDiffItemEditorOptions): {
	readonly editor: MultiDiffItemEditor | null;
	readonly splitStart: number | null;
} {
	const [created, setCreated] = useState<MultiDiffItemEditor | null>(null);
	const [splitStart, setSplitStart] = useState<number | null>(null);
	const instance = created?.instance ?? null;
	const wanted = sides !== null;
	// Monaco takes a ratio it is not given again as its default.
	const split = useMemoizedFn((): editor.IDiffEditorOptions => {
		return { splitViewDefaultRatio: splitRatio ?? DEFAULT_SPLIT_RATIO };
	});
	const shownOptions = useMemo(
		() =>
			diffEditorOptions({
				ignoreTrimWhitespace,
				renderSideBySide,
				showMoves,
				useInlineViewWhenSpaceIsLimited,
			}),
		[ignoreTrimWhitespace, renderSideBySide, showMoves, useInlineViewWhenSpaceIsLimited],
	);
	const createdOptions = useMemoizedFn((): editor.IDiffEditorOptions => shownOptions);
	const layoutOptions = useMemoizedFn(() => ({
		renderSideBySide,
		useInlineViewWhenSpaceIsLimited,
	}));
	const shownParts = useMemoizedFn(
		(): editor.IDiffEditorOptions => ({
			...SHOWN_DIFF_PARTS,
			renderOverviewRuler: ITEM_DIFF_EDITOR_OPTIONS.renderOverviewRuler,
			scrollbar: ITEM_DIFF_EDITOR_OPTIONS.scrollbar,
			useInlineViewWhenSpaceIsLimited,
		}),
	);

	useLayoutEffect(() => {
		const element = host.current;
		if (!wanted || instance !== null || element === null) return;
		const overflowWidgetsDomNode = controller.overflowWidgets;
		const next = runtime.editor.createDiffEditor(element, {
			...ITEM_DIFF_EDITOR_OPTIONS,
			...createdOptions(),
			...split(),
			...(overflowWidgetsDomNode === null ? null : { overflowWidgetsDomNode }),
		});
		setCreated({
			differences: followDiffDifferences(next),
			handles: diffTextHandles({ instance: next, lineChanges: null, runtime }),
			instance: next,
		});
	}, [controller, createdOptions, host, instance, runtime, split, wanted]);

	useLayoutEffect(() => {
		if (created === null) return undefined;
		const { differences, handles, instance: shown } = created;
		const sideEditors = [shown.getOriginalEditor(), shown.getModifiedEditor()];
		const parts: CodeEditorParts = { compact: COMPACT_DIFF_PARTS, shown: shownParts };
		const stopDisplay = followCodeEditorDisplay(
			codeEditorDisplay,
			(options) => shown.updateOptions({ ...split(), ...options }),
			sideEditors,
			parts,
		);
		const contextMenus = sideEditors.map((side) => offerEditorContextMenu(side, runtime.editor));
		const deletedLines = followDiffDeletedLines(shown, runtime);
		return () => {
			stopDisplay();
			for (const contextMenu of contextMenus) contextMenu.dispose();
			deletedLines.dispose();
			handles.dispose();
			differences.dispose();
			controller.models.release(shown);
			shown.dispose();
		};
	}, [controller, created, runtime, shownParts, split]);

	useLayoutEffect(() => {
		// A compact diff keeps its sides inline.
		const node = instance?.getContainerDomNode() ?? null;
		const compact = codeEditorCompactness.isCompact(node) ? COMPACT_DIFF_PARTS : null;
		instance?.updateOptions({
			...shownOptions,
			splitViewDefaultRatio: splitRatio ?? DEFAULT_SPLIT_RATIO,
			useInlineViewWhenSpaceIsLimited:
				compact?.useInlineViewWhenSpaceIsLimited ?? useInlineViewWhenSpaceIsLimited,
		});
	}, [instance, shownOptions, splitRatio, useInlineViewWhenSpaceIsLimited]);

	useLayoutEffect(
		() => (instance === null ? undefined : nameDiffSides(instance, name)),
		[instance, name],
	);

	useLayoutEffect(() => {
		if (instance === null) return undefined;
		const modifiedSide = instance.getModifiedEditor();
		const measure = (): void => {
			setSplitStart(
				showsSideBySide(instance)
					? controller.viewportWidth - modifiedSide.getLayoutInfo().width
					: null,
			);
		};
		const listener = modifiedSide.onDidLayoutChange(measure);
		measure();
		return () => listener.dispose();
	}, [controller, instance]);

	const original = sides?.original ?? null;
	const modified = sides?.modified ?? null;
	useLayoutEffect(() => {
		if (created === null || fileKey === null || original === null || modified === null) {
			return undefined;
		}
		const { handles, instance: diff } = created;
		const shownEditor = diff.getModifiedEditor();
		const originalEditor = diff.getOriginalEditor();
		let current = true;
		// Until the diff is computed, the editor shows every line, and scrolls only as it is told.
		let computed = false;
		let placing = false;
		// The side whose cursor moved while the editor took its place, as an edit that moves it grows it.
		let movedSide: editor.ICodeEditor | null = null;
		const measure = (): void => {
			if (computed) controller.setContentHeight(fileKey, shownEditor.getContentHeight());
		};
		const overflowOf = (side: editor.ICodeEditor): number =>
			side.getContentWidth() - side.getLayoutInfo().contentWidth;
		// As in VS Code's multi-diff, the side that overflows further takes the shared offset, and the
		// diff editor scrolls the other side with it.
		const leadingSide = (): editor.ICodeEditor =>
			overflowOf(shownEditor) > overflowOf(originalEditor) ? shownEditor : originalEditor;
		const measureOverflow = (): void => {
			controller.setOverflow(slot, Math.max(overflowOf(shownEditor), overflowOf(originalEditor)));
		};
		diff.updateOptions({ ...split(), readOnly });
		const listeners = [
			followCodeEditorLanguage(
				modified,
				(shown) => diff.updateOptions({ ...split(), ...shown }),
				diff.getContainerDomNode(),
			),
			shownEditor.onDidContentSizeChange(measure),
			shownEditor.onDidScrollChange((event) => {
				if (computed && !placing && event.scrollTopChanged) {
					controller.followInnerScroll(fileKey, event.scrollTop);
				}
			}),
		];
		for (const side of [shownEditor, originalEditor]) {
			listeners.push(
				side.onDidFocusEditorWidget(() => controller.focused(fileKey)),
				side.onDidContentSizeChange(measureOverflow),
				side.onDidLayoutChange(measureOverflow),
				side.onDidScrollChange((event) => {
					if (placing || !event.scrollLeftChanged) return;
					// The width that let it scroll counts before the offset it scrolled to.
					measureOverflow();
					controller.scrollLeftTo(leadingSide().getScrollLeft());
				}),
			);
		}
		void controller.models.show(fileKey, { modified, original }, diff).then(() => {
			if (!current) return;
			computed = true;
			measure();
			controller.computed(fileKey);
		});
		const kept = controller.selectionsOf(fileKey);
		if (kept !== undefined) shownEditor.setSelections(kept);
		const followCursor = (side: editor.ICodeEditor): void => {
			const position = side.getPosition();
			const row = position === null ? null : side.getScrolledVisiblePosition(position);
			if (row === null) return;
			controller.followCursor(fileKey, {
				height: row.height,
				top: side.getScrollTop() + row.top,
			});
		};
		const { RecoverFromMarkers } = runtime.editor.CursorChangeReason;
		for (const side of [shownEditor, originalEditor]) {
			listeners.push(
				side.onDidChangeCursorPosition(({ reason, source }) => {
					if (!computed || !REVEALED_MOVES.has(source) || reason === RecoverFromMarkers) return;
					if (placing) movedSide = side;
					else followCursor(side);
				}),
			);
		}
		measureOverflow();
		controller.setSlotEditor(slot, {
			focus: () => shownEditor.focus(),
			goTo: (change) => (computed ? goToChange(diff, change) : 'uncomputed'),
			key: fileKey,
			layout: diffEditorLayout({ instance: diff, options: layoutOptions, repeated: split }),
			modified: handles.modified,
			place: ({ height, scrollLeft, scrollTop, width }) => {
				placing = true;
				diff.layout({ height, width });
				originalEditor.setScrollTop(scrollTop);
				leadingSide().setScrollLeft(scrollLeft);
				placing = false;
				if (movedSide === null) return;
				const side = movedSide;
				movedSide = null;
				followCursor(side);
			},
			selections: () => shownEditor.getSelections(),
			whole: handles.whole,
		});
		return () => {
			current = false;
			for (const listener of listeners) listener.dispose();
			// The file takes its selections along before its diff leaves the editor.
			controller.setSlotEditor(slot, null);
			controller.setOverflow(slot, 0);
			controller.models.release(diff);
		};
	}, [
		controller,
		created,
		fileKey,
		layoutOptions,
		modified,
		original,
		readOnly,
		runtime,
		slot,
		split,
	]);

	return { editor: created, splitStart };
}
