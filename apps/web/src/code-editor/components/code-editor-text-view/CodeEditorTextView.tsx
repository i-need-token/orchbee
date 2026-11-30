import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useRef, useSyncExternalStore, type ReactNode } from 'react';

import type { CodeEditorQuickDiffKind } from '../../code-editor-quick-diff';
import type { CodeEditorTextHandle, CodeEditorTextReveal } from '../../code-editor-text-handle';
import type { CodeEditorTextDocument } from '../../CodeEditorTextDocument';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import type { editor } from '../../monaco-entry';
import { CodeEditorDocumentPlaceholder } from '../code-editor-document-placeholder/CodeEditorDocumentPlaceholder';
import styles from './CodeEditorTextView.module.css';
import { useDocumentModel } from './useDocumentModel';
import { useTextEditor, type TextEditorRuntime } from './useTextEditor';

interface CodeEditorTextViewProps {
	readonly document: CodeEditorTextDocument<editor.ITextModel>;
	/** The file's name: the editor's accessible name, and the name a refusal quotes. */
	readonly name: string;
	/**
	 * Receives the editor's handle once it exists, and null as it goes. The owner shows the editor's
	 * menu on the `contextmenu` events the view lets through.
	 */
	readonly onHandle?: ((handle: CodeEditorTextHandle | null) => void) | undefined;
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

/** The documents of a file's versions, which need not have their text yet. */
type CodeEditorTextVersions = Readonly<
	Record<CodeEditorQuickDiffKind, CodeEditorTextDocument<editor.ITextModel> | null>
>;

/**
 * A text tab's content: the file in the text editor, or the placeholder that says why it is not
 * there. The editor stays mounted behind a placeholder, so the next text document reuses it.
 */
export function CodeEditorTextView({
	document,
	name,
	onHandle,
	onRevealed,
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
	const primary = useDocumentModel(versions?.primary ?? null);
	const secondary = useDocumentModel(versions?.secondary ?? null);
	useTextEditor({
		host: hostReference,
		labels: {
			added: intl.formatMessage(codeEditorMessages.quickDiffAdded),
			deleted: intl.formatMessage(codeEditorMessages.quickDiffDeleted),
			modified: intl.formatMessage(codeEditorMessages.quickDiffModified),
		},
		model,
		name,
		onHandle,
		onRevealed,
		readOnly: !document.writable,
		reveal,
		runtime,
		versions: { primary, secondary },
		viewStateKey,
		viewStates,
	});

	return (
		<div className={styles['root']} data-slot='code-editor-text-view'>
			<div className={styles['editor']} hidden={model === null} ref={hostReference} />
			<CodeEditorDocumentPlaceholder document={document} name={name} state={state} />
		</div>
	);
}
