import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useMemo, useState, type RefObject } from 'react';

import type { CodeEditorDiffOptions } from '../../../../code-editor-diff-options';
import { codeEditorDisplay } from '../../../../code-editor-display';
import {
	DIFF_INLINE_BREAKPOINT,
	diffEditorLayout,
	showsSideBySide,
} from '../../../../diff-editor-layout';
import { diffEditorOptions } from '../../../../diffEditorOptions';
import { followCodeEditorDisplay } from '../../../../followCodeEditorDisplay';
import { followCodeEditorLanguage } from '../../../../followCodeEditorLanguage';
import { followDiffDifferences, type DiffDifferences } from '../../../../followDiffDifferences';
import type { editor } from '../../../../monaco-entry';
import { textEditorSearchSeed } from '../../../../textEditorSearchSeed';
import { followDiffWordWrap } from '../../../../word-wrap';
import type { MultiDiffController, MultiDiffSlotEditor } from '../../MultiDiffController';

/**
 * A file's diff editor as VS Code's multi-diff configures it, over the diff view's settings:
 * unchanged regions folded, nothing to scroll past the last line, and no scrollbars or overview
 * ruler, because the list scrolls and the editor follows. Widgets such as the hover escape the
 * file's frame.
 */
const ITEM_DIFF_EDITOR_OPTIONS: editor.IStandaloneDiffEditorConstructionOptions = {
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
		useShadows: false,
		vertical: 'hidden',
	},
};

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

interface MultiDiffItemEditorOptions {
	readonly controller: MultiDiffController;
	/** The editor's height, what the file's frame leaves below its header. */
	readonly editorHeight: number;
	/** The shown file's key, or null while the slot shows no file. */
	readonly fileKey: string | null;
	readonly host: RefObject<HTMLDivElement | null>;
	readonly options: CodeEditorDiffOptions;
	readonly runtime: { readonly editor: Pick<typeof editor, 'createDiffEditor'> };
	/** The sides to compare, or null while the file is collapsed or shows a placeholder. */
	readonly sides: {
		readonly modified: editor.ITextModel;
		readonly original: editor.ITextModel;
	} | null;
	readonly slot: number;
	/** The left side's share of the width; VS Code's half without one. */
	readonly splitRatio: number | undefined;
	readonly width: number;
}

/** The slot's diff editor, with what its sides differ in. */
interface MultiDiffItemEditor {
	readonly differences: DiffDifferences;
	readonly instance: editor.IStandaloneDiffEditor;
}

/**
 * The slot's diff editor, created when the slot first shows a diff and kept while the view is
 * mounted, as the pool's share. It shows each file's diff from the controller's view models,
 * measures the diff once it is computed, so a file counts its estimated height until then, and
 * scrolls as the controller says while the list scrolls through the file. It tells the controller how
 * far the diff overflows sideways, and hands a file's selections back as the file leaves it. Returns
 * it, and where its right side starts while the sides show beside each other.
 */
export function useMultiDiffItemEditor({
	controller,
	editorHeight,
	fileKey,
	host,
	options: { ignoreTrimWhitespace, renderSideBySide, showMoves, useInlineViewWhenSpaceIsLimited },
	runtime,
	sides,
	slot,
	splitRatio,
	width,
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
		setCreated({ differences: followDiffDifferences(next), instance: next });
	}, [controller, createdOptions, host, instance, runtime, split, wanted]);

	useLayoutEffect(() => {
		if (created === null) return undefined;
		const { differences, instance: shown } = created;
		const stopDisplay = followCodeEditorDisplay(
			codeEditorDisplay,
			(options) => shown.updateOptions({ ...split(), ...options }),
			[shown.getOriginalEditor(), shown.getModifiedEditor()],
		);
		return () => {
			stopDisplay();
			differences.dispose();
			controller.models.release(shown);
			shown.dispose();
		};
	}, [controller, created, split]);

	useLayoutEffect(() => {
		instance?.updateOptions({
			...shownOptions,
			splitViewDefaultRatio: splitRatio ?? DEFAULT_SPLIT_RATIO,
		});
	}, [instance, shownOptions, splitRatio]);

	useLayoutEffect(() => {
		if (instance !== null) instance.layout({ height: Math.max(0, editorHeight), width });
	}, [editorHeight, instance, width]);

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
		if (instance === null || fileKey === null || original === null || modified === null) {
			return undefined;
		}
		const shownEditor = instance.getModifiedEditor();
		const originalEditor = instance.getOriginalEditor();
		let current = true;
		// Until the diff is computed, the editor shows every line, and scrolls only as it is told.
		let computed = false;
		let applying = false;
		const measure = (): void => {
			if (computed) controller.setContentHeight(fileKey, shownEditor.getContentHeight());
		};
		const overflowOf = (side: editor.ICodeEditor): number =>
			side.getContentWidth() - side.getLayoutInfo().contentWidth;
		// As in VS Code's multi-diff, the side that overflows further takes the shared offset, and the
		// diff editor scrolls the other side with it.
		const leadingSide = (): editor.ICodeEditor =>
			overflowOf(shownEditor) > overflowOf(originalEditor) ? shownEditor : originalEditor;
		const wordWrap = followDiffWordWrap(instance);
		const measureOverflow = (): void => {
			controller.setOverflow(slot, Math.max(overflowOf(shownEditor), overflowOf(originalEditor)));
		};
		const listeners = [
			wordWrap,
			followCodeEditorLanguage(modified, (shown) =>
				instance.updateOptions({ ...split(), ...shown }),
			),
			shownEditor.onDidContentSizeChange(measure),
			shownEditor.onDidScrollChange((event) => {
				if (computed && !applying && event.scrollTopChanged) {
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
					if (applying || !event.scrollLeftChanged) return;
					// The width that let it scroll counts before the offset it scrolled to.
					measureOverflow();
					controller.scrollLeftTo(leadingSide().getScrollLeft());
				}),
			);
		}
		void controller.models.show(fileKey, { modified, original }, instance).then(() => {
			if (!current) return;
			computed = true;
			measure();
			controller.computed(fileKey);
		});
		const kept = controller.selectionsOf(fileKey);
		if (kept !== undefined) shownEditor.setSelections(kept);
		measureOverflow();
		controller.setSlotEditor(slot, {
			focus: () => shownEditor.focus(),
			goTo: (change) => (computed ? goToChange(instance, change) : 'uncomputed'),
			key: fileKey,
			layout: diffEditorLayout({ instance, options: layoutOptions, repeated: split }),
			run: (id) => {
				const side = originalEditor.hasTextFocus() ? originalEditor : shownEditor;
				side.focus();
				side.trigger('orchbee', id, null);
			},
			scrollTo: (scrollTop, scrollLeft) => {
				applying = true;
				originalEditor.setScrollTop(scrollTop);
				leadingSide().setScrollLeft(scrollLeft);
				applying = false;
			},
			searchSeed: () =>
				textEditorSearchSeed(originalEditor.hasTextFocus() ? originalEditor : shownEditor),
			selections: () => shownEditor.getSelections(),
			toggleWordWrap: () =>
				wordWrap.toggle(originalEditor.hasTextFocus() ? originalEditor : shownEditor),
		});
		return () => {
			current = false;
			for (const listener of listeners) listener.dispose();
			// The file takes its selections along before its diff leaves the editor.
			controller.setSlotEditor(slot, null);
			controller.setOverflow(slot, 0);
			controller.models.release(instance);
		};
	}, [controller, fileKey, instance, layoutOptions, modified, original, slot, split]);

	return { editor: created, splitStart };
}
