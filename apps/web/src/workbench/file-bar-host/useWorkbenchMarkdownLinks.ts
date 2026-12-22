import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileOverlayMarkdownLinks, FileOverlayMarkdownTarget } from '../../file-overlay';
import {
	filePathKey,
	filePathName,
	filePathParent,
	isFilePathWithin,
	readFileSnapshot,
	type FilePathRules,
	type FileResource,
	type FileSessionRegistry,
	type FileWorkspaceSession,
} from '../../file-session';
import { resolveMarkdownPath } from '../../markdown-preview';

interface UseWorkbenchMarkdownLinksOptions {
	/** Opens an address in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** Shows the Explorer with a file or folder selected: Reveal in Explorer View. */
	readonly revealInExplorer: (resource: FileResource) => void;
	/** The Client's file sessions, which a document's paths are read in. */
	readonly sessions: FileSessionRegistry | null;
	/** The active Workspace, whose overlay shows the document; null outside a Workspace. */
	readonly workspaceId: string | null;
}

interface LocatedFile {
	/** Whether it lies in the folder its path starts from, or below it. */
	readonly beside: boolean;
	readonly resource: FileResource;
	readonly rules: FilePathRules;
}

/** The place a document's path means: from its folder, or a new file's from the Workspace's root. */
async function locateFile(
	session: FileWorkspaceSession,
	document: FileResource | null,
	path: string,
	signal: AbortSignal,
): Promise<LocatedFile | null> {
	const snapshot = await readFileSnapshot(session, signal);
	if (snapshot === null || signal.aborted) return null;
	const { rules } = snapshot;
	const root = snapshot.root.state === 'none' ? null : snapshot.root.path;
	const folder = document === null ? root : filePathParent(document.path, rules);
	const located = resolveMarkdownPath(path, { document: folder, root }, rules);
	if (located === null) return null;
	return {
		beside: folder !== null && isFilePathWithin(located, folder, rules),
		resource: { key: filePathKey(located, rules), path: located },
		rules,
	};
}

/** What stands at the place a link's path means. */
async function followPath(
	session: FileWorkspaceSession,
	document: FileResource | null,
	path: string,
	signal: AbortSignal,
): Promise<FileOverlayMarkdownTarget | null> {
	const located = await locateFile(session, document, path, signal);
	if (located === null) return null;
	const { resource, rules } = located;
	// A dot that starts a name starts no extension.
	const named = filePathName(resource.path, rules).lastIndexOf('.') > 0;
	const paths = named ? [resource.path] : [resource.path, `${resource.path}.md`];
	const stated = await session.tree.stat(paths, signal);
	if (signal.aborted) return null;
	if (stated.kind === 'error') return { kind: 'missing', resource };
	for (const item of stated.value) {
		if (item.kind === 'entry') {
			return {
				kind: item.entry.type === 'directory' ? 'directory' : 'file',
				resource: { key: filePathKey(item.path, rules), path: item.path },
			};
		}
	}
	const outside = stated.value.some(
		(item) => item.kind === 'error' && item.error.code === 'outside-scope',
	);
	return { kind: outside ? 'outside-scope' : 'missing', resource };
}

/**
 * What the Markdown documents of the shown Workspace's overlay name beside themselves: files, read by
 * the file session of the document's tab, of the Workspace's files or its terminal's, from where the
 * document is, and addresses.
 */
export function useWorkbenchMarkdownLinks({
	openExternal,
	revealInExplorer,
	sessions,
	workspaceId,
}: UseWorkbenchMarkdownLinksOptions): FileOverlayMarkdownLinks {
	const read = useMemoizedFn(
		async <Read>(
			terminal: string | null,
			reader: (session: FileWorkspaceSession) => Promise<Read | null>,
		): Promise<Read | null> => {
			if (sessions === null || workspaceId === null) return null;
			const hold = sessions.hold(workspaceId, terminal);
			try {
				return await reader(hold.session);
			} finally {
				hold.release();
			}
		},
	);
	const openAddress = useMemoizedFn((address: string) => openExternal?.(address));
	return React.useMemo(
		() => ({
			follow: (document, path, signal, terminal) =>
				read(terminal, (session) => followPath(session, document, path, signal)),
			locate: (document, path, signal, terminal) =>
				read(terminal, (session) => locateFile(session, document, path, signal)),
			openAddress,
			revealFolder: revealInExplorer,
		}),
		[openAddress, read, revealInExplorer],
	);
}
