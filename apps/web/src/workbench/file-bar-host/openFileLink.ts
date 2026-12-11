import type { ActionInvocationSource, ActionScope } from '@orchbee/actions';

import type { CodeEditorFileLink } from '../../code-editor';
import type { FileOverlayOpenFile } from '../../file-overlay';
import { filePathKey, readFilePathRules, type FileSessionRegistry } from '../../file-session';
import { markdownLinkRange, resolveMarkdownPath } from '../../markdown-preview';

/** Where and how a link opens its file. */
export interface FileLinkContext {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** Whether the file takes the keys. */
	readonly focus: boolean;
	/** The tab whose text holds the link, where the file opens as it reads its own; none outside one. */
	readonly from?: string | undefined;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** Whether it opens as a preview. */
	readonly preview: boolean;
	/** The Client's file sessions, which state a link's path. */
	readonly sessions: FileSessionRegistry;
	readonly source: ActionInvocationSource;
	/**
	 * The terminal, by its Presentation, whose files the link names, those of the machine that runs
	 * it; null for the Workspace's.
	 */
	readonly terminal: string | null;
	/** The Workspace whose overlay shows the text. */
	readonly workspaceId: string;
}

/**
 * Opens the file that a link names, as VS Code opens a `file:` address, at the lines its fragment
 * names, and answers whether it did. What a person follows or chooses opens outside the root of the
 * files it names too, and what cannot open says why in its tab. A path that is no absolute path on
 * the machine of those files opens nothing.
 */
export async function openFileLink(
	{
		actionScope,
		focus,
		from,
		openFile,
		preview,
		sessions,
		source,
		terminal,
		workspaceId,
	}: FileLinkContext,
	{ fragment, path }: CodeEditorFileLink,
	signal: AbortSignal,
): Promise<boolean> {
	const hold = sessions.hold(workspaceId, terminal);
	try {
		const rules = await readFilePathRules(hold.session, signal);
		if (rules === null || signal.aborted) return false;
		const windows = rules.os === 'windows';
		const folders = { document: null, root: windows ? null : '/' };
		const located = resolveMarkdownPath(windows ? path.slice(1) : path, folders, rules);
		if (located === null) return false;
		const stated = await hold.session.tree.stat([located], signal);
		if (signal.aborted) return false;
		const item = stated.kind === 'ok' ? stated.value[0] : undefined;
		const outside = item?.kind === 'error' && item.error.code === 'outside-scope';
		const resource = item?.path ?? located;
		await openFile(
			{
				focus,
				from,
				grant: outside ? 'quick-open' : undefined,
				preview,
				resource: { key: filePathKey(resource, rules), path: resource },
				selection: markdownLinkRange(fragment) ?? undefined,
				terminal,
				workspaceId,
			},
			{ scope: actionScope, source },
		).completion;
		return true;
	} finally {
		hold.release();
	}
}
