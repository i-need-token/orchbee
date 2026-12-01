import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

import { codeEditorDisplay } from '../../code-editor-display';
import type { CodeEditorMergeConflictLens } from '../../code-editor-merge-conflicts';
import type { CodeEditorTextHandle, CodeEditorTextReveal } from '../../code-editor-text-handle';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import { followCodeEditorDisplay } from '../../followCodeEditorDisplay';
import { GIT_COMMIT_LANGUAGE_ID } from '../../git-commit-language';
import type { editor } from '../../monaco-entry';
import { offerEditorContextMenu } from '../../offerEditorContextMenu';
import { NO_QUICK_DIFF_VERSIONS, type QuickDiffVersions } from '../../quick-diff-changes';
import { SEARCH_RESULT_LANGUAGE_ID } from '../../search-result-language';
import { textEditorHandle } from '../../textEditorHandle';
import { followWordWrap } from '../../word-wrap';
import {
	MergeConflictsController,
	type MergeConflictLabels,
	type MergeConflictsRuntime,
} from './MergeConflictsController';
import type { QuickDiffMarkLabels } from './quick-diff-decorations';
import { QuickDiffController, type QuickDiffRuntime } from './QuickDiffController';
import { quickDiffTextHandle } from './quickDiffTextHandle';
import { SearchResultsController } from './SearchResultsController';

/**
 * The text editor over Monaco's defaults: read only until its document saves, without word-based
 * suggestions, and without Monaco's context menu, whose command palette and actions bypass
 * Orchbee's keyboard shortcuts; the view's owner shows its own. It starts without a model, so Monaco
 * creates no empty one of its own.
 */
const TEXT_EDITOR_OPTIONS: editor.IStandaloneEditorConstructionOptions = {
	automaticLayout: true,
	contextmenu: false,
	model: null,
	readOnly: true,
	wordBasedSuggestions: 'off',
};

/** Where VS Code rules a commit message: the ends of its subject and of its other lines. */
const COMMIT_MESSAGE_RULERS: number[] = [50, 72];
const NO_RULERS: number[] = [];

/** What the hook needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface TextEditorRuntime {
	readonly editor: MergeConflictsRuntime['editor'] &
		Pick<typeof editor, 'create'> &
		QuickDiffRuntime['editor'];
	readonly languages: MergeConflictsRuntime['languages'] & QuickDiffRuntime['languages'];
}

interface TextEditorOptions {
	/** What the marks of merge conflicts and the lenses above them say. */
	readonly conflictLabels: MergeConflictLabels;
	/** The lenses above each conflict. */
	readonly conflictLenses: readonly CodeEditorMergeConflictLens[];
	readonly host: RefObject<HTMLDivElement | null>;
	/** What Quick Diff's marks say on hover. */
	readonly labels: QuickDiffMarkLabels;
	/** The model to show, or null while the view shows a placeholder instead. */
	readonly model: editor.ITextModel | null;
	/** The editor's accessible name. */
	readonly name: string;
	/** Whether the shown document refuses edits, as a version in Git does. */
	readonly readOnly: boolean;
	/** Hears a press on a lens, by the line its conflict starts on. */
	readonly onConflictLens: ((lens: CodeEditorMergeConflictLens, line: number) => void) | undefined;
	/** Receives the editor's handle once it exists, and null as it goes. */
	readonly onHandle: ((handle: CodeEditorTextHandle | null) => void) | undefined;
	/** Hears that the editor took a reveal, by its serial. */
	readonly onRevealed: ((serial: number) => void) | undefined;
	/** Ranges to select once the model shows, over the view state it restores. */
	readonly reveal: CodeEditorTextReveal | null;
	readonly runtime: TextEditorRuntime;
	/** The versions of the model's text that Quick Diff compares it with. */
	readonly versions: QuickDiffVersions;
	/** The key the shown file's view state is kept under. */
	readonly viewStateKey: string;
	readonly viewStates: CodeEditorViewStates<editor.ICodeEditorViewState>;
}

/** The view's editor, with its merge conflicts and its Quick Diff. */
interface CreatedTextEditor {
	readonly conflicts: MergeConflictsController;
	readonly instance: editor.IStandaloneCodeEditor;
	readonly quickDiff: QuickDiffController;
}

/**
 * One Monaco editor in `host` for as long as the view is mounted. It moves between models with
 * `setModel`, saving the outgoing file's view state and restoring the incoming one's, and keeps no
 * model of its own: models belong to their documents, which outlive it. Layout effects attach the
 * incoming model in the frame that shows its tab. A commit's message shows VS Code's rulers and opens
 * at its start each time, and a search editor's results show no line numbers, as VS Code's defaults
 * for their languages have it. A right click reaches the view's owner where `offerEditorContextMenu`
 * lets it.
 */
export function useTextEditor({
	conflictLabels,
	conflictLenses,
	host,
	labels: { added, deleted, modified },
	model,
	name,
	onConflictLens,
	onHandle,
	onRevealed,
	readOnly,
	reveal,
	runtime,
	versions: { primary, secondary },
	viewStateKey,
	viewStates,
}: TextEditorOptions): void {
	const [view, setView] = useState<CreatedTextEditor | null>(null);
	const saveShownReference = useRef<() => void>(() => undefined);
	const announce = useMemoizedFn((handle: CodeEditorTextHandle | null): void => onHandle?.(handle));
	const revealed = useMemoizedFn((serial: number): void => onRevealed?.(serial));
	const pressed = useMemoizedFn((lens: CodeEditorMergeConflictLens, line: number): void =>
		onConflictLens?.(lens, line),
	);

	useLayoutEffect(() => {
		const element = host.current;
		if (element === null) return undefined;
		const created = runtime.editor.create(element, TEXT_EDITOR_OPTIONS);
		const stopDisplay = followCodeEditorDisplay(
			codeEditorDisplay,
			(options) => created.updateOptions(options),
			[created],
		);
		const wordWrap = followWordWrap(created);
		const conflicts = new MergeConflictsController(created, runtime, pressed);
		const quickDiff = new QuickDiffController(created, runtime);
		const contextMenu = offerEditorContextMenu(created, runtime.editor, (target) =>
			quickDiff.peekEditorContains(target),
		);
		setView({ conflicts, instance: created, quickDiff });
		const outer = {
			...textEditorHandle(created, runtime),
			mergeConflicts: conflicts,
			searchResults: new SearchResultsController(created),
		};
		announce(quickDiffTextHandle(outer, quickDiff));
		return () => {
			announce(null);
			// The shown file's view state outlives the editor.
			saveShownReference.current();
			stopDisplay();
			wordWrap.dispose();
			contextMenu.dispose();
			conflicts.dispose();
			quickDiff.dispose();
			created.dispose();
		};
	}, [announce, host, pressed, runtime]);

	useLayoutEffect(() => {
		if (view === null || model === null) return undefined;
		const { instance } = view;
		const saveShown = (): void => {
			// An editor without a model, as a disposed one is, has no view state to save.
			const shown = instance.saveViewState();
			if (shown !== null) viewStates.set(viewStateKey, shown);
		};
		// Monaco detaches a model it sees disposed of; a listener added before that saves first.
		const disposal = model.onWillDispose(saveShown);
		instance.setModel(model);
		const isCommitMessage = (): boolean => model.getLanguageId() === GIT_COMMIT_LANGUAGE_ID;
		const showLanguageOptions = (): void => {
			instance.updateOptions({
				lineNumbers: model.getLanguageId() === SEARCH_RESULT_LANGUAGE_ID ? 'off' : 'on',
				rulers: isCommitMessage() ? COMMIT_MESSAGE_RULERS : NO_RULERS,
			});
		};
		const language = model.onDidChangeLanguage(showLanguageOptions);
		showLanguageOptions();
		const saved = isCommitMessage() ? undefined : viewStates.get(viewStateKey);
		if (saved !== undefined) instance.restoreViewState(saved);
		saveShownReference.current = saveShown;
		const stopShowing = viewStates.show(viewStateKey, () => instance.saveViewState());
		return () => {
			saveShownReference.current = () => undefined;
			stopShowing();
			disposal.dispose();
			language.dispose();
			saveShown();
		};
	}, [model, view, viewStateKey, viewStates]);

	useLayoutEffect(() => {
		view?.conflicts.offer(conflictLabels, conflictLenses);
	}, [conflictLabels, conflictLenses, view]);

	// After the model's own effect, so Quick Diff compares the model the editor shows.
	useLayoutEffect(() => {
		view?.quickDiff.compare(model === null ? NO_QUICK_DIFF_VERSIONS : { primary, secondary });
	}, [model, primary, secondary, view]);

	useLayoutEffect(() => {
		view?.quickDiff.relabel({ added, deleted, modified });
	}, [added, deleted, modified, view]);

	// After the model's own effect, so the ranges win over the view state it restored.
	useLayoutEffect(() => {
		if (view === null || model === null || reveal === null) return undefined;
		const { instance } = view;
		const apply = (): void => {
			instance.setSelections(
				reveal.ranges.map((range) => ({
					positionColumn: range.endColumn,
					positionLineNumber: range.endLineNumber,
					selectionStartColumn: range.startColumn,
					selectionStartLineNumber: range.startLineNumber,
				})),
			);
			const [first] = reveal.ranges;
			if (first !== undefined) {
				if (reveal.view === 'center') instance.revealRangeInCenter(first);
				if (reveal.view === 'center-outside') instance.revealRangeInCenterIfOutsideViewport(first);
			}
			revealed(reveal.serial);
		};
		// The commit may have resized the box, as leaving picture-in-picture does, before the editor's
		// own observer measures it.
		instance.layout();
		if (instance.getLayoutInfo().height > 0) {
			apply();
			return undefined;
		}
		// An editor that just stopped hiding has no height to center in until its next layout.
		const layout = instance.onDidLayoutChange((info) => {
			if (info.height <= 0) return;
			layout.dispose();
			apply();
		});
		return () => layout.dispose();
	}, [model, reveal, revealed, view]);

	useLayoutEffect(() => {
		view?.instance.updateOptions({ ariaLabel: name, readOnly });
	}, [name, readOnly, view]);
}
