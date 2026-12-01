import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

import type { CodeEditorDiffHandle } from '../../code-editor-diff-handle';
import type { CodeEditorTextReveal } from '../../code-editor-text-handle';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import { DiffEditorSides } from '../../DiffEditorSides';
import type { editor } from '../../monaco-entry';
import { offerEditorContextMenu } from '../../offerEditorContextMenu';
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
	automaticLayout: true,
	contextmenu: false,
	maxComputationTime: 5000,
	readOnly: true,
	renderSideBySideInlineBreakpoint: 900,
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
		| 'EndOfLineSequence'
		| 'MouseTargetType'
		| 'OverlayWidgetPositionPreference'
		| 'OverviewRulerLane'
		| 'createDiffEditor'
		| 'setModelLanguage'
	>;
}

interface DiffEditorOptions {
	readonly host: RefObject<HTMLDivElement | null>;
	/** The sides to compare, or null while the view shows a placeholder instead. */
	readonly models: DiffModels | null;
	/** Receives the editor's handle once it exists, and null as it goes. */
	readonly onHandle: ((handle: CodeEditorDiffHandle | null) => void) | undefined;
	/** Hears that the editor took a reveal, by its serial. */
	readonly onRevealed: ((serial: number) => void) | undefined;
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
	readonly instance: editor.IStandaloneDiffEditor;
	readonly lineChanges: DiffLineChanges;
	readonly sides: DiffEditorSides;
}

/** Runs `show` once the editor has a height to center a line in. Returns what gives up on that. */
function onceLaidOut(instance: editor.IStandaloneDiffEditor, show: () => void): () => void {
	// The commit may have resized the box, as leaving picture-in-picture does, before the editor's
	// own observer measures it.
	instance.layout();
	const shown = instance.getModifiedEditor();
	if (shown.getLayoutInfo().height > 0) {
		show();
		return () => undefined;
	}
	// An editor that just stopped hiding has no height until its next layout.
	const layout = shown.onDidLayoutChange((info) => {
		if (info.height <= 0) return;
		layout.dispose();
		show();
	});
	return () => layout.dispose();
}

/**
 * One Monaco diff editor in `host` for as long as the view is mounted, moving between pairs of
 * models and keeping each pair's view state, as `useTextEditor` does for one model. The sides stay
 * held behind a placeholder, until others or the editor's disposal replace them. A right click in
 * either side reaches the view's owner where `offerEditorContextMenu` lets it.
 */
export function useDiffEditor({
	host,
	models,
	onHandle,
	onRevealed,
	originalEditable,
	readOnly,
	reveal,
	runtime,
	selectsReveal,
	versions: { primary, secondary },
	viewStateKey,
	viewStates,
}: DiffEditorOptions): void {
	const [view, setView] = useState<CreatedDiffEditor | null>(null);
	const saveShownReference = useRef<() => void>(() => undefined);
	const announce = useMemoizedFn((handle: CodeEditorDiffHandle | null): void => onHandle?.(handle));

	useLayoutEffect(() => {
		const element = host.current;
		if (element === null) return undefined;
		const created = runtime.editor.createDiffEditor(element, DIFF_EDITOR_OPTIONS);
		const sides = new DiffEditorSides(created);
		const lineChanges = new DiffLineChanges(runtime.editor.createDiffEditor);
		const { dispose, handle } = diffEditorHandle(created, runtime, {
			lineChanges,
			settled: () => sides.settled(),
		});
		const contextMenus = [created.getOriginalEditor(), created.getModifiedEditor()].map((side) =>
			offerEditorContextMenu(side, runtime.editor),
		);
		setView({ instance: created, lineChanges, sides });
		announce(handle);
		return () => {
			announce(null);
			// The shown diff's view state outlives the editor, which lets go of its sides.
			saveShownReference.current();
			for (const contextMenu of contextMenus) contextMenu.dispose();
			dispose();
			lineChanges.dispose();
			created.dispose();
			sides.release();
		};
	}, [announce, host, runtime]);

	const original = models?.original ?? null;
	const modified = models?.modified ?? null;
	const revealsFirstChange = useMemoizedFn((): boolean => reveal === null);
	useLayoutEffect(() => {
		if (view === null || original === null || modified === null) return undefined;
		const { instance, sides } = view;
		const saveShown = (): void => {
			const shown = instance.saveViewState();
			if (shown !== null) viewStates.set(viewStateKey, shown);
		};
		sides.show({ modified, original }, saveShown);
		const saved = viewStates.get(viewStateKey);
		let shows = true;
		let giveUp = (): void => undefined;
		if (saved !== undefined) instance.restoreViewState(saved);
		else if (revealsFirstChange()) {
			// A diff computed once the editor compares others is not theirs to show.
			void sides.settled().then((settled) => {
				if (shows && settled !== null) {
					giveUp = onceLaidOut(instance, () => instance.revealFirstDiff());
				}
			});
		}
		saveShownReference.current = saveShown;
		return () => {
			shows = false;
			giveUp();
			saveShownReference.current = () => undefined;
			if (sides.shows({ modified, original })) saveShown();
		};
	}, [modified, original, revealsFirstChange, view, viewStateKey, viewStates]);

	// After the sides' own effect, so the changes are of the text the right side shows.
	useLayoutEffect(() => {
		const versions = modified === null ? NO_QUICK_DIFF_VERSIONS : { primary, secondary };
		view?.lineChanges.compare(modified, versions);
	}, [modified, primary, secondary, view]);

	useLayoutEffect(() => {
		view?.instance.updateOptions({ originalEditable, readOnly });
	}, [originalEditable, readOnly, view]);

	const revealed = useMemoizedFn((serial: number): void => onRevealed?.(serial));
	// After the sides' own effect, so the line wins over the view state it restored.
	useLayoutEffect(() => {
		if (view === null || original === null || modified === null || reveal === null) {
			return undefined;
		}
		const { instance } = view;
		return onceLaidOut(instance, () => {
			const [first] = reveal.ranges;
			if (first !== undefined) {
				if (selectsReveal) instance.getModifiedEditor().setSelection(first);
				instance.revealLineInCenter(first.startLineNumber);
			}
			revealed(reveal.serial);
		});
	}, [modified, original, reveal, revealed, selectsReveal, view]);
}
