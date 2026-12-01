import { useRef, useSyncExternalStore, type ReactNode } from 'react';

import type { CodeEditorTextHandle } from '../../code-editor-text-handle';
import type { CodeEditorTextDocument } from '../../CodeEditorTextDocument';
import type { editor } from '../../monaco-entry';
import { CodeEditorDocumentPlaceholder } from '../code-editor-document-placeholder/CodeEditorDocumentPlaceholder';
import styles from './CodeEditorOutputView.module.css';
import { useOutputEditor, type OutputEditorRuntime } from './useOutputEditor';

interface CodeEditorOutputViewProps {
	readonly document: CodeEditorTextDocument<editor.ITextModel>;
	/** What the output is called, the editor's accessible name. */
	readonly name: string;
	/**
	 * Receives the editor's handle once it exists, and null as it goes. The owner shows the editor's
	 * menu on the `contextmenu` events the view lets through.
	 */
	readonly onHandle: (handle: CodeEditorTextHandle | null) => void;
	/** Monaco, from what `loadCodeEditor` resolves to. */
	readonly runtime: OutputEditorRuntime;
}

/** A log as VS Code's Output panel shows one, or the placeholder that says why it cannot be read. */
export function CodeEditorOutputView({
	document,
	name,
	onHandle,
	runtime,
}: CodeEditorOutputViewProps): ReactNode {
	const hostReference = useRef<HTMLDivElement>(null);
	const state = useSyncExternalStore(document.subscribe, document.getState);
	const model = state.kind === 'text' ? state.model : null;
	useOutputEditor({ host: hostReference, model, name, onHandle, runtime });
	return (
		<div className={styles['root']} data-slot='code-editor-output-view'>
			<div className={styles['editor']} hidden={model === null} ref={hostReference} />
			<CodeEditorDocumentPlaceholder document={document} name={name} state={state} />
		</div>
	);
}
