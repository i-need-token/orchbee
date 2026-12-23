import { codeEditorMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { FileError } from '../../../file-session';
import type { CodeEditorTextOrigin } from '../../CodeEditorTextDocument';
import { CodeEditorPlaceholder } from '../code-editor-placeholder/CodeEditorPlaceholder';

interface CodeEditorErrorPlaceholderProps {
	readonly error: FileError;
	/** Creates a file that was not found; absent where it cannot be created. */
	readonly onCreateFile?: (() => void) | undefined;
	readonly onRetry: () => void;
	/** Shows a directory in the Explorer; absent where the Explorer does not show it. */
	readonly onRevealFolder?: (() => void) | undefined;
	/** What is told by name when it is not found: a version in Git, or a side of a comparison. */
	readonly origin?: CodeEditorTextOrigin | null | undefined;
}

/** How many characters of a commit VS Code shows. */
const SHORT_COMMIT = 7;

/** The words for the versions in Git that a name stands for; any other is a commit's or just Git's. */
const NAMED_VERSIONS: Readonly<Record<string, string>> = { HEAD: 'head', index: 'index' };

/** What the sentence about a missing file or version names: the file, and where it was looked for. */
function missing({ path, version }: CodeEditorTextOrigin) {
	const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
	if (version === null) return { commit: '', name, place: 'disk' };
	const { ref } = version;
	return /^[0-9a-f]+$/u.test(ref)
		? { commit: ref.slice(0, SHORT_COMMIT), name, place: 'commit' }
		: { commit: '', name, place: NAMED_VERSIONS[ref] ?? 'git' };
}

/**
 * VS Code's placeholder for a file that failed to open: a missing file offers Create File, a
 * directory Reveal Folder, and any other failure Try Again, except a file whose terminal has closed,
 * which nothing here can open again. A version in Git and a side of a comparison say which one is
 * missing, and a version whose repository is closed what brings it back, which it then does by itself.
 */
export function CodeEditorErrorPlaceholder({
	error,
	onCreateFile,
	onRetry,
	onRevealFolder,
	origin = null,
}: CodeEditorErrorPlaceholderProps): ReactNode {
	const intl = useOrchbeeIntl();
	const offered = (run: (() => void) | undefined, label: MessageDescriptor) =>
		run === undefined ? [] : [{ label: intl.formatMessage(label), run }];
	if (error.code === 'not-found') {
		return (
			<CodeEditorPlaceholder
				actions={offered(onCreateFile, codeEditorMessages.createFile)}
				message={
					origin === null
						? intl.formatMessage(codeEditorMessages.notFound)
						: intl.formatMessage(codeEditorMessages.sideNotFound, missing(origin))
				}
			/>
		);
	}
	if (error.code === 'repository-closed') {
		return (
			<CodeEditorPlaceholder
				actions={[]}
				message={intl.formatMessage(codeEditorMessages.repositoryClosed, {
					path: origin?.version?.repository,
				})}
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
