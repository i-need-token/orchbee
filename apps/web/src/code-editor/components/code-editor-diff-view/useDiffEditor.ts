import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';

import type { CodeEditorDiffHandle } from '../../code-editor-diff-handle';
import { codeEditorCompactness } from '../../code-editor-compactness';
import type { CodeEditorDiffLayout, CodeEditorDiffOptions } from '../../code-editor-diff-options';
import { codeEditorDisplay } from '../../code-editor-display';
import {
	COMPACT_DIFF_PARTS,
	SHOWN_DIFF_PARTS,
	TOP_ROOM,
	type CodeEditorParts,
} from '../../code-editor-parts';
import type { CodeEditorTextReveal } from '../../code-editor-text-handle';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import { DIFF_INLINE_BREAKPOINT, diffEditorLayout } from '../../diff-editor-layout';
import { diffEditorOptions } from '../../diffEditorOptions';
import { DiffEditorSides } from '../../DiffEditorSides';
import { followCodeEditorDisplay } from '../../followCodeEditorDisplay';
import { followCodeEditorLanguage } from '../../followCodeEditorLanguage';
import { followCompactScroll } from '../../followCompactScroll';
import { followDiffDeletedLines } from '../../followDiffDeletedLines';
import { followDiffDifferences, type DiffDifferences } from '../../followDiffDifferences';
import type { editor } from '../../monaco-entry';
import { nameDiffSides } from '../../nameDiffSides';
import { offerEditorContextMenu } from '../../offerEditorContextMenu';
import { onceLaidOut } from '../../onceLaidOut';
import { NO_QUICK_DIFF_VERSIONS, type QuickDiffVersions } from '../../quick-diff-changes';
import type { TextEditorHandleRuntime } from '../../textEditorHandle';
import { diffEditorHandle } from './diffEditorHandle';
import { DiffLineChanges } from './DiffLineChanges';

/**
 * The diff editor over Monaco's defaults: either side read only until its document saves, without
 * Monaco's context menu, and with VS Code's inline breakpoint and computation timeout pinned. Narrower
 * than 900 pixels it shows the inline view, and a diff that takes longer than 5 seconds to compute
 * shows none.
 */
const DIFF_EDITOR_OPTIONS: editor.IStandaloneDiffEditorConstructionOptions = {
	...SHOWN_DIFF_PARTS,
	automaticLayout: true,
	contextmenu: false,
	maxComputationTime: 5000,
	readOnly: true,
	renderSideBySideInlineBreakpoint: DIFF_INLINE_BREAKPOINT,
};

/** The two sides a diff compares. */
interface DiffModels {
	readonly modified: editor.ITextModel;
	readonly original: editor.ITextModel;
}

/** What the hook needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface DiffEditorRuntime extends TextEditorHandleRuntime {
	readonly editor: Pick<
		typeof editor,
		| 'ContentWidgetPositionPreference'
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

interface DiffEditorOptions {
	readonly host: RefObject<HTMLDivElement | null>;
	/** The sides to compare, or null while the view shows a placeholder instead. */
	readonly models: DiffModels | null;
	/** What a screen reader calls the sides. */
	readonly name: string;
	/** Receives the editor's handle once it exists, and null as it goes. */
	readonly onHandle: ((handle: CodeEditorDiffHandle | null) => void) | undefined;
	/** Hears that the editor took a reveal, by its serial. */
	readonly onRevealed: ((serial: number) => void) | undefined;
	readonly options: CodeEditorDiffOptions;
	/** Whether the left side takes edits, as a file compared with another does. */
	readonly originalEditable: boolean;
	/** Whether the right side refuses edits, as a version in Git does. */
	readonly readOnly: boolean;
	/** The first range's first line shows in the middle once the sides show, over their view state. */
	readonly reveal: CodeEditorTextReveal | null;
	readonly runtime: DiffEditorRuntime;
	/** Whether the right side selects the range it reveals. */
	readonly selectsReveal: boolean;
	/** The versions of its file that the right side's text is compared with besides the left side. */
	readonly versions: QuickDiffVersions;
	/** The key the shown diff's view state is kept under. */
	readonly viewStateKey: string;
	readonly viewStates: CodeEditorViewStates<editor.IDiffEditorViewState>;
}

/** The view's editor, with the sides it holds and the right one's changes. */
interface CreatedDiffEditor {
	readonly differences: DiffDifferences;
	readonly instance: editor.IStandaloneDiffEditor;
	readonly layout: CodeEditorDiffLayout;
	readonly lineChanges: DiffLineChanges;
	readonly sides: DiffEditorSides;
}

/** Runs `show` once the diff's right side has a height to center a line in. */
function onceDiffLaidOut(instance: editor.IStandaloneDiffEditor, show: () => void): () => void {
	return onceLaidOut(instance.getModifiedEditor(), () => instance.layout(), show);
}

/**
 * One Monaco diff editor in `host` for as long as the view is mounted, moving between pairs of
 * models and keeping each pair's view state, as `useTextEditor` does for one model. The sides stay
 * held behind a placeholder, until others or the editor's disposal replace them. A right click in
 * either side reaches the view's owner where `offerEditorContextMenu` lets it. Returns the editor,
 * null until it exists.
 */
export function useDiffEditor({
	host,
	models,
	name,
	onHandle,
	onRevealed,
	options: {
		hideUnchangedRegions,
		ignoreTrimWhitespace,
		renderSideBySide,
		showMoves,
		useInlineViewWhenSpaceIsLimited,
	},
	originalEditable,
	readOnly,
	reveal,
	runtime,
	selectsReveal,
	versions: { primary, secondary },
	viewStateKey,
	viewStates,
}: DiffEditorOptions): CreatedDiffEditor | null {
	const [view, setView] = useState<CreatedDiffEditor | null>(null);
	const saveShownReference = useRef<() => void>(() => undefined);
	const restoringReference = useRef<AbortController | null>(null);
	const announce = useMemoizedFn((handle: CodeEditorDiffHandle | null): void => onHandle?.(handle));
	const shownOptions = useMemo(
		(): editor.IDiffEditorOptions => ({
			...diffEditorOptions({
				ignoreTrimWhitespace,
				renderSideBySide,
				showMoves,
				useInlineViewWhenSpaceIsLimited,
			}),
			hideUnchangedRegions: { enabled: hideUnchangedRegions },
		}),
		[
			hideUnchangedRegions,
			ignoreTrimWhitespace,
			renderSideBySide,
			showMoves,
			useInlineViewWhenSpaceIsLimited,
		],
	);
	const createdOptions = useMemoizedFn((): editor.IDiffEditorOptions => shownOptions);
	const layoutOptions = useMemoizedFn(() => ({
		renderSideBySide,
		useInlineViewWhenSpaceIsLimited,
	}));
	const shownParts = useMemoizedFn(
		(): editor.IDiffEditorOptions => ({
			...SHOWN_DIFF_PARTS,
			...TOP_ROOM.shown,
			useInlineViewWhenSpaceIsLimited,
		}),
	);

	useLayoutEffect(() => {
		const element = host.current;
		if (element === null) return undefined;
		const created = runtime.editor.createDiffEditor(element, {
			...DIFF_EDITOR_OPTIONS,
			...createdOptions(),
		});
		const sides = new DiffEditorSides(created);
		const differences = followDiffDifferences(created);
		const deletedLines = followDiffDeletedLines(created, runtime);
		const layout = diffEditorLayout({ instance: created, options: layoutOptions });
		const lineChanges = new DiffLineChanges(runtime.editor.createDiffEditor);
		const { dispose, handle } = diffEditorHandle({
			differences,
			instance: created,
			layout,
			lineChanges,
			runtime,
			settled: () => sides.settled(),
		});
		const sideEditors = [created.getOriginalEditor(), created.getModifiedEditor()];
		const parts: CodeEditorParts = {
			compact: { ...COMPACT_DIFF_PARTS, ...TOP_ROOM.compact },
			shown: shownParts,
		};
		const stopScroll = followCompactScroll(sideEditors);
		const stopDisplay = followCodeEditorDisplay(
			codeEditorDisplay,
			(options) => created.updateOptions(options),
			sideEditors,
			parts,
		);
		const contextMenus = sideEditors.map((side) => offerEditorContextMenu(side, runtime.editor));
		setView({ differences, instance: created, layout, lineChanges, sides });
		announce(handle);
		return () => {
			announce(null);
			// The shown diff's view state outlives the editor, which lets go of its sides.
			saveShownReference.current();
			stopDisplay();
			stopScroll();
			for (const contextMenu of contextMenus) contextMenu.dispose();
			dispose();
			lineChanges.dispose();
			deletedLines.dispose();
			differences.dispose();
			created.dispose();
			sides.release();
		};
	}, [announce, createdOptions, host, layoutOptions, runtime, shownParts]);

	const original = models?.original ?? null;
	const modified = models?.modified ?? null;
	const compares = original !== null && modified !== null;
	useLayoutEffect(() => {
		if (view === null || !compares) return;
		// Monaco takes the width the editor gets as it stops hiding for a resize by the pointer that
		// is still down on its tab, and would keep the sides inline.
		view.instance.layout();
		view.layout.resetTemporaryInline();
	}, [compares, view]);
	const revealsFirstChange = useMemoizedFn((): boolean => reveal === null);
	useLayoutEffect(() => {
		const element = host.current;
		if (element === null || view === null || original === null || modified === null) {
			return undefined;
		}
		const { instance, sides } = view;
		const saveShown = (): void => {
			const shown = instance.saveViewState();
			if (shown !== null) viewStates.set(viewStateKey, shown);
		};
		sides.show({ modified, original }, saveShown);
		const language = followCodeEditorLanguage(
			modified,
			(options) => instance.updateOptions(options),
			instance.getContainerDomNode(),
		);
		const saved = viewStates.get(viewStateKey);
		let shows = true;
		let giveUp = (): void => undefined;
		const restoring = new AbortController();
		restoringReference.current = restoring;
		if (saved !== undefined) {
			instance.restoreViewState(saved);
			// The space a diff gives the lines of one side moves the lines below it, so the view state
			// counts once more when the diff is computed, unless someone has started to use the sides.
			for (const type of ['keydown', 'pointerdown', 'wheel']) {
				element.addEventListener(type, () => restoring.abort(), {
					capture: true,
					passive: true,
					signal: restoring.signal,
				});
			}
			void sides.settled().then((settled) => {
				if (settled !== null && !restoring.signal.aborted) instance.restoreViewState(saved);
				restoring.abort();
			});
		} else if (revealsFirstChange()) {
			// A diff computed once the editor compares others is not theirs to show.
			void sides.settled().then((settled) => {
				if (shows && settled !== null) {
					giveUp = onceDiffLaidOut(instance, () => instance.revealFirstDiff());
				}
			});
		}
		saveShownReference.current = saveShown;
		const stopShowing = viewStates.show(viewStateKey, () =>
			sides.shows({ modified, original }) ? instance.saveViewState() : null,
		);
		return () => {
			shows = false;
			giveUp();
			restoring.abort();
			stopShowing();
			language.dispose();
			saveShownReference.current = () => undefined;
			if (sides.shows({ modified, original })) saveShown();
		};
	}, [host, modified, original, revealsFirstChange, view, viewStateKey, viewStates]);

	// After the sides' own effect, so the changes are of the text the right side shows.
	useLayoutEffect(() => {
		const versions = modified === null ? NO_QUICK_DIFF_VERSIONS : { primary, secondary };
		view?.lineChanges.compare(modified, versions);
	}, [modified, primary, secondary, view]);

	useLayoutEffect(() => {
		// A compact diff keeps its sides inline.
		const node = view?.instance.getContainerDomNode() ?? null;
		const compact = codeEditorCompactness.isCompact(node) ? COMPACT_DIFF_PARTS : null;
		view?.instance.updateOptions({
			...shownOptions,
			useInlineViewWhenSpaceIsLimited:
				compact?.useInlineViewWhenSpaceIsLimited ?? useInlineViewWhenSpaceIsLimited,
			originalEditable,
			readOnly,
		});
	}, [originalEditable, readOnly, shownOptions, useInlineViewWhenSpaceIsLimited, view]);

	useLayoutEffect(
		() => (view === null ? undefined : nameDiffSides(view.instance, name)),
		[name, view],
	);

	const revealed = useMemoizedFn((serial: number): void => onRevealed?.(serial));
	// After the sides' own effect, so the line wins over the view state it restored.
	useLayoutEffect(() => {
		if (view === null || original === null || modified === null || reveal === null) {
			return undefined;
		}
		const { instance } = view;
		restoringReference.current?.abort();
		return onceDiffLaidOut(instance, () => {
			const [first] = reveal.ranges;
			if (first !== undefined) {
				if (selectsReveal) instance.getModifiedEditor().setSelection(first);
				if (reveal.view === 'center-outside') {
					instance.revealLineInCenterIfOutsideViewport(first.startLineNumber);
				} else {
					instance.revealLineInCenter(first.startLineNumber);
				}
			}
			revealed(reveal.serial);
		});
	}, [modified, original, reveal, revealed, selectsReveal, view]);

	return view;
}
