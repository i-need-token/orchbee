import { useRef, useSyncExternalStore, type ReactNode } from 'react';

import type { CodeEditorDiffHandle } from '../../code-editor-diff-handle';
import type { CodeEditorDiffOptions } from '../../code-editor-diff-options';
import type { CodeEditorTextReveal } from '../../code-editor-text-handle';
import type { CodeEditorTextDocument } from '../../CodeEditorTextDocument';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import type { editor } from '../../monaco-entry';
import { useVersionModels, type CodeEditorTextVersions } from '../../useVersionModels';
import { CodeEditorDocumentPlaceholder } from '../code-editor-document-placeholder/CodeEditorDocumentPlaceholder';
import { DiffWhitespaceHint } from '../diff-whitespace-hint/DiffWhitespaceHint';
import styles from './CodeEditorDiffView.module.css';
import { useDiffEditor, type DiffEditorRuntime } from './useDiffEditor';

interface CodeEditorDiffViewProps {
	/** The right side, such as the working tree's file, which a text tab of that file shares. */
	readonly modified: CodeEditorTextDocument<editor.ITextModel>;
	/** The file's name, which a refusal quotes and a screen reader calls both sides. */
	readonly name: string;
	/** Keeps both sides from edits they could take, as while another window holds the file unsaved. */
	readonly readOnly?: boolean | undefined;
	/**
	 * Receives the editor's handle once it exists, and null as it goes. The owner shows the editor's
	 * menu on the `contextmenu` events the view lets through.
	 */
	readonly onHandle?: ((handle: CodeEditorDiffHandle | null) => void) | undefined;
	/** Hears that the diff took `reveal`, by its serial. */
	readonly onRevealed?: ((serial: number) => void) | undefined;
	/** Asks for diffs that count the space at the ends of lines as well. */
	readonly onShowWhitespace: () => void;
	readonly options: CodeEditorDiffOptions;
	/** The left side, such as the file at `HEAD` or in the index, or a file compared with another. */
	readonly original: CodeEditorTextDocument<editor.ITextModel>;
	/** The first range's first line shows in the middle once both sides show; null or absent for none. */
	readonly reveal?: CodeEditorTextReveal | null | undefined;
	/** Monaco, from what `loadCodeEditor` resolves to. */
	readonly runtime: DiffEditorRuntime;
	/** Whether the right side selects `reveal`'s first range as well, as a text editor does. */
	readonly selectsReveal?: boolean | undefined;
	/** Its file's versions that the right side is compared with as well; null or absent for none. */
	readonly versions?: CodeEditorTextVersions | null | undefined;
	/** The key the diff's view state is kept under. */
	readonly viewStateKey: string;
	readonly viewStates: CodeEditorViewStates<editor.IDiffEditorViewState>;
}

/**
 * A diff tab's content: both sides in the diff editor once both read as text, or the placeholder
 * of the side that did not, left first. The editor stays mounted behind a placeholder, so the next
 * diff reuses it.
 */
export function CodeEditorDiffView({
	modified,
	name,
	onHandle,
	onRevealed,
	onShowWhitespace,
	options,
	original,
	readOnly,
	reveal = null,
	runtime,
	selectsReveal = false,
	versions = null,
	viewStateKey,
	viewStates,
}: CodeEditorDiffViewProps): ReactNode {
	const hostReference = useRef<HTMLDivElement>(null);
	const originalState = useSyncExternalStore(original.subscribe, original.getState);
	const modifiedState = useSyncExternalStore(modified.subscribe, modified.getState);
	const models =
		originalState.kind === 'text' && modifiedState.kind === 'text'
			? { modified: modifiedState.model, original: originalState.model }
			: null;
	const versionModels = useVersionModels(versions);
	const view = useDiffEditor({
		host: hostReference,
		models,
		name,
		onHandle,
		onRevealed,
		options,
		originalEditable: readOnly !== true && original.writable,
		readOnly: readOnly === true || !modified.writable,
		reveal,
		runtime,
		selectsReveal,
		versions: versionModels,
		viewStateKey,
		viewStates,
	});
	const refusing =
		originalState.kind === 'loading' || originalState.kind === 'text'
			? { document: modified, state: modifiedState }
			: { document: original, state: originalState };

	return (
		<div className={styles['root']} data-slot='code-editor-diff-view'>
			<div className={styles['editor']} hidden={models === null} ref={hostReference} />
			{view === null ? null : (
				<DiffWhitespaceHint
					differences={view.differences}
					instance={view.instance}
					runtime={runtime}
					onShow={onShowWhitespace}
				/>
			)}
			<CodeEditorDocumentPlaceholder
				compared
				document={refusing.document}
				name={name}
				state={refusing.state}
			/>
		</div>
	);
}
