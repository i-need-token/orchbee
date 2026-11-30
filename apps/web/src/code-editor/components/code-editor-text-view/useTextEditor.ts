import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

import type { CodeEditorTextHandle, CodeEditorTextReveal } from '../../code-editor-text-handle';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import { GIT_COMMIT_LANGUAGE_ID } from '../../git-commit-language';
import type { editor } from '../../monaco-entry';
import { offerEditorContextMenu } from '../../offerEditorContextMenu';
import { textEditorHandle, type TextEditorHandleRuntime } from '../../textEditorHandle';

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
export interface TextEditorRuntime extends TextEditorHandleRuntime {
	readonly editor: Pick<
		typeof editor,
		| 'EndOfLineSequence'
		| 'MouseTargetType'
		| 'OverlayWidgetPositionPreference'
		| 'OverviewRulerLane'
		| 'create'
		| 'setModelLanguage'
	>;
}

interface TextEditorOptions {
	readonly host: RefObject<HTMLDivElement | null>;
	/** The model to show, or null while the view shows a placeholder instead. */
	readonly model: editor.ITextModel | null;
	/** The editor's accessible name. */
	readonly name: string;
	/** Whether the shown document refuses edits, as a version in Git does. */
	readonly readOnly: boolean;
	/** Receives the editor's handle once it exists, and null as it goes. */
	readonly onHandle: ((handle: CodeEditorTextHandle | null) => void) | undefined;
	/** Hears that the editor took a reveal, by its serial. */
	readonly onRevealed: ((serial: number) => void) | undefined;
	/** Ranges to select once the model shows, over the view state it restores. */
	readonly reveal: CodeEditorTextReveal | null;
	readonly runtime: TextEditorRuntime;
	/** The key the shown file's view state is kept under. */
	readonly viewStateKey: string;
	readonly viewStates: CodeEditorViewStates<editor.ICodeEditorViewState>;
}

/**
 * One Monaco editor in `host` for as long as the view is mounted. It moves between models with
 * `setModel`, saving the outgoing file's view state and restoring the incoming one's, and keeps no
 * model of its own: models belong to their documents, which outlive it. Layout effects attach the
 * incoming model in the frame that shows its tab. A commit's message shows VS Code's rulers and opens
 * at its start each time, as VS Code's defaults for its language have it. A right click reaches the
 * view's owner where `offerEditorContextMenu` lets it.
 */
export function useTextEditor({
	host,
	model,
	name,
	onHandle,
	onRevealed,
	readOnly,
	reveal,
	runtime,
	viewStateKey,
	viewStates,
}: TextEditorOptions): void {
	const [instance, setInstance] = useState<editor.IStandaloneCodeEditor | null>(null);
	const saveShownReference = useRef<() => void>(() => undefined);
	const announce = useMemoizedFn((handle: CodeEditorTextHandle | null): void => onHandle?.(handle));
	const revealed = useMemoizedFn((serial: number): void => onRevealed?.(serial));

	useLayoutEffect(() => {
		const element = host.current;
		if (element === null) return undefined;
		const created = runtime.editor.create(element, TEXT_EDITOR_OPTIONS);
		const contextMenu = offerEditorContextMenu(created, runtime.editor);
		setInstance(created);
		announce(textEditorHandle(created, runtime));
		return () => {
			announce(null);
			// The shown file's view state outlives the editor.
			saveShownReference.current();
			contextMenu.dispose();
			created.dispose();
		};
	}, [announce, host, runtime]);

	useLayoutEffect(() => {
		if (instance === null || model === null) return undefined;
		const saveShown = (): void => {
			// An editor without a model, as a disposed one is, has no view state to save.
			const shown = instance.saveViewState();
			if (shown !== null) viewStates.set(viewStateKey, shown);
		};
		// Monaco detaches a model it sees disposed of; a listener added before that saves first.
		const disposal = model.onWillDispose(saveShown);
		instance.setModel(model);
		const isCommitMessage = (): boolean => model.getLanguageId() === GIT_COMMIT_LANGUAGE_ID;
		const showRulers = (): void => {
			instance.updateOptions({ rulers: isCommitMessage() ? COMMIT_MESSAGE_RULERS : NO_RULERS });
		};
		const language = model.onDidChangeLanguage(showRulers);
		showRulers();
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
	}, [instance, model, viewStateKey, viewStates]);

	// After the model's own effect, so the ranges win over the view state it restored.
	useLayoutEffect(() => {
		if (instance === null || model === null || reveal === null) return undefined;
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
			if (reveal.center && first !== undefined) instance.revealRangeInCenter(first);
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
	}, [instance, model, reveal, revealed]);

	useLayoutEffect(() => {
		instance?.updateOptions({ ariaLabel: name, readOnly });
	}, [instance, name, readOnly]);
}
