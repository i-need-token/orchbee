import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type {
	CodeEditorTextDocumentState,
	CodeEditorTextOrigin,
} from '../../CodeEditorTextDocument';
import { fileSizeText } from '../../file-size-text';
import { CodeEditorErrorPlaceholder } from '../code-editor-error-placeholder/CodeEditorErrorPlaceholder';
import { CodeEditorPlaceholder } from '../code-editor-placeholder/CodeEditorPlaceholder';

interface CodeEditorDocumentPlaceholderProps {
	/** Whether the document is a side of a comparison, so that a missing file is told by its name. */
	readonly compared?: boolean | undefined;
	/** The document's own recoveries, which the placeholder's buttons run, and where it comes from. */
	readonly document: {
		readonly creatable: boolean;
		readonly origin: CodeEditorTextOrigin | null;
		openAnyway(): void;
		retry(): void;
	};
	/** The file's name, which a refusal quotes. */
	readonly name: string;
	/** Creates a file that was not found; absent where the view creates none. */
	readonly onCreateFile?: (() => void) | undefined;
	/** Shows a directory in the Explorer; absent where the Explorer does not show it. */
	readonly onRevealFolder?: (() => void) | undefined;
	readonly state: CodeEditorTextDocumentState<unknown>;
}

/**
 * VS Code's placeholder for a document the text editor refuses or failed to read, or nothing while
 * it loads and once it shows.
 */
export function CodeEditorDocumentPlaceholder({
	compared = false,
	document,
	name,
	onCreateFile,
	onRevealFolder,
	state,
}: CodeEditorDocumentPlaceholderProps): ReactNode {
	const intl = useOrchbeeIntl();
	const openAnyway = {
		label: intl.formatMessage(codeEditorMessages.openAnyway),
		run: () => document.openAnyway(),
	};
	switch (state.kind) {
		case 'loading':
		case 'text':
			return null;
		case 'binary':
			return (
				<CodeEditorPlaceholder
					actions={[openAnyway]}
					message={intl.formatMessage(codeEditorMessages.binary)}
				/>
			);
		case 'too-large':
			return state.lifted ? (
				<CodeEditorPlaceholder
					actions={[]}
					message={intl.formatMessage(codeEditorMessages.unreadable, { name })}
				/>
			) : (
				<CodeEditorPlaceholder
					actions={[openAnyway]}
					message={
						state.size === null
							? intl.formatMessage(codeEditorMessages.tooLarge)
							: intl.formatMessage(codeEditorMessages.tooLargeSize, {
									size: fileSizeText(intl, state.size),
								})
					}
				/>
			);
		case 'error': {
			const { origin } = document;
			return (
				<CodeEditorErrorPlaceholder
					error={state.error}
					onCreateFile={document.creatable ? onCreateFile : undefined}
					onRetry={() => document.retry()}
					onRevealFolder={onRevealFolder}
					// VS Code's sentence speaks of the one file an editor shows.
					origin={compared || (origin?.version ?? null) !== null ? origin : null}
				/>
			);
		}
	}
}
