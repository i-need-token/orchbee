import { codeEditorMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { CodeEditorTextDocumentState } from '../../CodeEditorTextDocument';
import { fileSizeText } from '../../fileSizeText';
import { CodeEditorErrorPlaceholder } from '../code-editor-error-placeholder/CodeEditorErrorPlaceholder';
import { CodeEditorPlaceholder } from '../code-editor-placeholder/CodeEditorPlaceholder';

interface CodeEditorDocumentPlaceholderProps {
	/** The document's own recoveries, which the placeholder's buttons run. */
	readonly document: { readonly creatable: boolean; openAnyway(): void; retry(): void };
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
		case 'error':
			return (
				<CodeEditorErrorPlaceholder
					error={state.error}
					onCreateFile={document.creatable ? onCreateFile : undefined}
					onRetry={() => document.retry()}
					onRevealFolder={onRevealFolder}
				/>
			);
	}
}
