import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';

import type { CodeEditorMergeConflictLens } from '../../code-editor-merge-conflicts';
import type { CodeEditorTextHandle, CodeEditorTextReveal } from '../../code-editor-text-handle';
import type { CodeEditorTextDocument } from '../../CodeEditorTextDocument';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import type { editor } from '../../monaco-entry';
import { useVersionModels, type CodeEditorTextVersions } from '../../useVersionModels';
import { CodeEditorDocumentPlaceholder } from '../code-editor-document-placeholder/CodeEditorDocumentPlaceholder';
import styles from './CodeEditorTextView.module.css';
import { useTextEditor, type TextEditorRuntime } from './useTextEditor';

interface CodeEditorTextViewProps {
	/** The lenses above each conflict in the file; pass the same array while they stay the same. */
	readonly conflictLenses?: readonly CodeEditorMergeConflictLens[] | undefined;
	readonly document: CodeEditorTextDocument<editor.ITextModel>;
	/** The file's name: the editor's accessible name, and the name a refusal quotes. */
	readonly name: string;
	/** Keeps a document it could write from edits, as while another window holds it unsaved. */
	readonly readOnly?: boolean | undefined;
	/** Creates the file once it was not found; absent where the view creates none. */
	readonly onCreateFile?: (() => void) | undefined;
	/** Hears a press on a lens, by the line its conflict starts on. */
	readonly onConflictLens?: ((lens: CodeEditorMergeConflictLens, line: number) => void) | undefined;
	/**
	 * Receives the editor's handle once it exists, and null as it goes. The owner shows the editor's
	 * menu on the `contextmenu` events the view lets through.
	 */
	readonly onHandle?: ((handle: CodeEditorTextHandle | null) => void) | undefined;
	/** Shows the path in the Explorer where it turned out a directory; absent where it is not there. */
	readonly onRevealFolder?: (() => void) | undefined;
	/** Hears that the editor took `reveal`, by its serial. */
	readonly onRevealed?: ((serial: number) => void) | undefined;
	/** Ranges to select once the file shows; null or absent for none. */
	readonly reveal?: CodeEditorTextReveal | null | undefined;
	/** Monaco, from what `loadCodeEditor` resolves to. */
	readonly runtime: TextEditorRuntime;
	/** The file's versions that Quick Diff compares its text with; null or absent for none. */
	readonly versions?: CodeEditorTextVersions | null | undefined;
	/** The key the file's view state is kept under. */
	readonly viewStateKey: string;
	readonly viewStates: CodeEditorViewStates<editor.ICodeEditorViewState>;
}

const NO_LENSES: readonly CodeEditorMergeConflictLens[] = [];

/**
 * A text tab's content: the file in the text editor, or the placeholder that says why it is not
 * there. The editor stays mounted behind a placeholder, so the next text document reuses it.
 */
export function CodeEditorTextView({
	conflictLenses = NO_LENSES,
	document,
	name,
	onConflictLens,
	onCreateFile,
	onHandle,
	onRevealed,
	onRevealFolder,
	readOnly,
	reveal = null,
	runtime,
	versions = null,
	viewStateKey,
	viewStates,
}: CodeEditorTextViewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const hostReference = useRef<HTMLDivElement>(null);
	const state = useSyncExternalStore(document.subscribe, document.getState);
	const model = state.kind === 'text' ? state.model : null;
	const versionModels = useVersionModels(versions);
	const conflictLabels = useMemo(
		() => ({
			acceptBoth: intl.formatMessage(codeEditorMessages.mergeConflictLensAcceptBoth),
			acceptCurrent: intl.formatMessage(codeEditorMessages.mergeConflictLensAcceptCurrent),
			acceptIncoming: intl.formatMessage(codeEditorMessages.mergeConflictLensAcceptIncoming),
			compare: intl.formatMessage(codeEditorMessages.mergeConflictLensCompare),
			currentNote: intl.formatMessage(codeEditorMessages.mergeConflictCurrentNote),
			incomingNote: intl.formatMessage(codeEditorMessages.mergeConflictIncomingNote),
		}),
		[intl],
	);
	useTextEditor({
		conflictLabels,
		conflictLenses,
		host: hostReference,
		labels: {
			added: intl.formatMessage(codeEditorMessages.quickDiffAdded),
			deleted: intl.formatMessage(codeEditorMessages.quickDiffDeleted),
			modified: intl.formatMessage(codeEditorMessages.quickDiffModified),
		},
		model,
		name,
		onConflictLens,
		onHandle,
		onRevealed,
		readOnly: readOnly === true || !document.writable,
		reveal,
		runtime,
		versions: versionModels,
		viewStateKey,
		viewStates,
	});

	return (
		<div className={styles['root']} data-slot='code-editor-text-view'>
			<div className={styles['editor']} hidden={model === null} ref={hostReference} />
			<CodeEditorDocumentPlaceholder
				document={document}
				name={name}
				onCreateFile={onCreateFile}
				onRevealFolder={onRevealFolder}
				state={state}
			/>
		</div>
	);
}
