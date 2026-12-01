import type { ActionScope } from '@orchbee/actions';

import type { CodeEditorFileLink } from '../../code-editor';
import type { FileOverlayOpenFile } from '../../file-overlay';
import { filePathKey, readFilePathRules, type FileSessionRegistry } from '../../file-session';
import { markdownLinkRange, resolveMarkdownPath } from '../../markdown-preview';

/** Where a followed link opens its file. */
export interface FileLinkContext {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** The Client's file sessions, which state a link's path. */
	readonly sessions: FileSessionRegistry;
	/** The Workspace whose overlay shows the text. */
	readonly workspaceId: string;
}

/**
 * Opens the file that a followed link in a text names, as VS Code opens a `file:` address: as a
 * preview with the keys, at the lines its fragment names. A person's press opens a file outside the
 * Workspace's root too, and what cannot open says why in its tab. A path that is no absolute path on
 * the Workspace's machine opens nothing.
 */
export async function openFileLink(
	{ actionScope, openFile, sessions, workspaceId }: FileLinkContext,
	{ fragment, path }: CodeEditorFileLink,
	signal: AbortSignal,
): Promise<void> {
	const hold = sessions.hold(workspaceId);
	try {
		const rules = await readFilePathRules(hold.session, signal);
		if (rules === null || signal.aborted) return;
		const windows = rules.os === 'windows';
		const folders = { document: null, root: windows ? null : '/' };
		const located = resolveMarkdownPath(windows ? path.slice(1) : path, folders, rules);
		if (located === null) return;
		const stated = await hold.session.tree.stat([located], signal);
		if (signal.aborted) return;
		const item = stated.kind === 'ok' ? stated.value[0] : undefined;
		const outside = item?.kind === 'error' && item.error.code === 'outside-scope';
		const resource = item?.path ?? located;
		await openFile(
			{
				focus: true,
				grant: outside ? 'quick-open' : undefined,
				preview: true,
				resource: { key: filePathKey(resource, rules), path: resource },
				selection: markdownLinkRange(fragment) ?? undefined,
				workspaceId,
			},
			{ scope: actionScope, source: 'pointer' },
		).completion;
	} finally {
		hold.release();
	}
}
