import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { codeEditorFileLinks, type CodeEditorFileLink } from '../../code-editor';
import type { FileOverlayOpenFile } from '../../file-overlay';
import type { FileSessionRegistry } from '../../file-session';
import { openFileLink } from './openFileLink';

interface UseWorkbenchFileLinksOptions {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** The Client's file sessions, which state a link's path; without them no link opens a file. */
	readonly sessions: FileSessionRegistry | null;
	/**
	 * The terminal, by its Presentation, whose files the shown tab shows, among which its links name
	 * theirs; null for the Workspace's own.
	 */
	readonly shownTerminal: () => string | null;
	/** The active Workspace, whose overlay shows the text; null outside a Workspace. */
	readonly workspaceId: string | null;
}

/**
 * Opens the files that links in the overlay's text name, as previews with the keys; only the latest one
 * followed counts.
 */
export function useWorkbenchFileLinks({
	actionScope,
	openFile,
	sessions,
	shownTerminal,
	workspaceId,
}: UseWorkbenchFileLinksOptions): void {
	const looking = React.useRef<AbortController | null>(null);
	const follow = useMemoizedFn((link: CodeEditorFileLink) => {
		looking.current?.abort();
		if (sessions === null || workspaceId === null) return;
		const controller = new AbortController();
		looking.current = controller;
		void openFileLink(
			{
				actionScope,
				focus: true,
				openFile,
				preview: true,
				sessions,
				source: 'pointer',
				terminal: shownTerminal(),
				workspaceId,
			},
			link,
			controller.signal,
		);
	});
	React.useEffect(() => {
		const stop = codeEditorFileLinks.offer(follow);
		return () => {
			stop();
			looking.current?.abort();
		};
	}, [follow]);
}
