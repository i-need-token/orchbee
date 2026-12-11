import { codeEditorMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { FileError } from '../../../file-session';
import { CodeEditorPlaceholder } from '../code-editor-placeholder/CodeEditorPlaceholder';

interface CodeEditorErrorPlaceholderProps {
	readonly error: FileError;
	/** Creates a file that was not found; absent where it cannot be created. */
	readonly onCreateFile?: (() => void) | undefined;
	readonly onRetry: () => void;
	/** Shows a directory in the Explorer; absent where the Explorer does not show it. */
	readonly onRevealFolder?: (() => void) | undefined;
}

/**
 * VS Code's placeholder for a file that failed to open: a missing file offers Create File, a
 * directory Reveal Folder, and any other failure Try Again, except a file whose terminal has closed,
 * which nothing here can open again.
 */
export function CodeEditorErrorPlaceholder({
	error,
	onCreateFile,
	onRetry,
	onRevealFolder,
}: CodeEditorErrorPlaceholderProps): ReactNode {
	const intl = useOrchbeeIntl();
	const offered = (run: (() => void) | undefined, label: MessageDescriptor) =>
		run === undefined ? [] : [{ label: intl.formatMessage(label), run }];
	if (error.code === 'not-found') {
		return (
			<CodeEditorPlaceholder
				actions={offered(onCreateFile, codeEditorMessages.createFile)}
				message={intl.formatMessage(codeEditorMessages.notFound)}
			/>
		);
	}
	if (error.code === 'terminal-closed') {
		return (
			<CodeEditorPlaceholder
				actions={[]}
				message={intl.formatMessage(codeEditorMessages.terminalClosed)}
			/>
		);
	}
	if (error.code === 'is-directory') {
		return (
			<CodeEditorPlaceholder
				actions={offered(onRevealFolder, codeEditorMessages.revealFolder)}
				message={intl.formatMessage(codeEditorMessages.directory)}
			/>
		);
	}
	return (
		<CodeEditorPlaceholder
			actions={[{ label: intl.formatMessage(codeEditorMessages.retry), run: onRetry }]}
			message={intl.formatMessage(codeEditorMessages.failed)}
		/>
	);
}
