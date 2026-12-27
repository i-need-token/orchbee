import type { ActionResult, ActionScope } from '@orchbee/actions';

import type { FileOverlayOpenFile } from '../../file-overlay';
import {
	filePathKey,
	readFileSnapshot,
	type FileSessionRegistry,
	type FileWorkspaceSession,
} from '../../file-session';
import type {
	WorkbenchTerminalFileOpenResult,
	WorkbenchTerminalFileTarget,
} from '../types/workbench-terminal-surface';
import { findLinkFile } from './findLinkFile';
import { isRelativeLinkPath, machineHome, terminalLinkPaths } from './terminal-link-paths';

/** Where a followed terminal link opens its file. */
export interface TerminalFileLinkContext {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** The Client's file sessions, which state a link's path and grant one past the boundary. */
	readonly sessions: FileSessionRegistry;
	/**
	 * The terminal, by its Presentation, whose own files the link names, where it runs on another
	 * machine than its Workspace's; null where the link names the Workspace's.
	 */
	readonly terminal: string | null;
	/** Where the terminal that showed the link stands now; null without an answer. */
	readonly terminalDirectory: () => Promise<string | null>;
	/** The Workspace whose terminal showed the link. */
	readonly workspaceId: string;
}

/** The largest file read for the line of a passage before it opens; a larger one opens at its start. */
const SEARCHED_BYTES = 2 * 1024 * 1024;
/** How long that read may keep the file from opening. */
const SEARCHED_MS = 2_000;

const CANCELLED: WorkbenchTerminalFileOpenResult = { kind: 'cancelled' };
const COMPLETED: WorkbenchTerminalFileOpenResult = { kind: 'completed' };

function failed(code: string): WorkbenchTerminalFileOpenResult {
	return { code, kind: 'failed', retryable: false };
}

/** What following the link came to, as the overlay's open Action ended. */
function openOutcome(result: ActionResult<void>): WorkbenchTerminalFileOpenResult {
	switch (result.kind) {
		case 'completed':
		case 'unchanged':
			return COMPLETED;
		case 'cancelled':
			return CANCELLED;
		case 'blocked':
			return failed(result.code);
		case 'failed':
			return failed(result.failure.code);
		case 'unsupported':
			return failed('unsupported');
	}
}

/** The line the target names, or the one the first passage that stands in the file once is on. */
async function lineOf(
	{ line, passages = [] }: WorkbenchTerminalFileTarget,
	path: string,
	{ content }: FileWorkspaceSession,
	signal: AbortSignal,
): Promise<number | undefined> {
	if (line !== undefined || passages.length === 0) return line;
	const read = await content
		.read(
			{ limit: SEARCHED_BYTES, mode: 'text', path },
			AbortSignal.any([signal, AbortSignal.timeout(SEARCHED_MS)]),
		)
		.catch(() => null);
	if (read?.kind !== 'ok' || read.value.kind !== 'text') return undefined;
	const text = read.value.text.replaceAll('\r\n', '\n');
	for (const passage of passages) {
		const at = text.indexOf(passage.text);
		if (at === -1 || text.includes(passage.text, at + 1)) continue;
		return text.slice(0, at).split('\n').length + passage.line;
	}
	return undefined;
}

/**
 * Opens the file a followed terminal link names, as VS Code's terminal opens a link to a local file:
 * in the file overlay as a pinned tab that takes the keys, with the cursor at the line and column the
 * link names, or where a passage it names stands, wherever on the machine the file lies: the
 * Workspace's, or the one that runs the terminal where that is another, whose files the terminal's
 * own session reads, rooted where it stands. A relative path names its file from where the terminal stands, the directory its shell
 * reported or else its process's, and then as VS Code also tries it, without the `../` it starts with
 * and from the root of those files. A leading `~` stands for the home folder of that machine, as
 * Quick Open takes it. A folder ends the lookup without opening a tab. A missing
 * path reports `not-found` where none exists.
 *
 * The Workbench loads this module as its own chunk the first time a link is followed, so the main
 * bundle carries none of it.
 */
export async function openTerminalFileLink(
	{
		actionScope,
		openFile,
		sessions,
		terminal,
		terminalDirectory,
		workspaceId,
	}: TerminalFileLinkContext,
	target: WorkbenchTerminalFileTarget,
	signal: AbortSignal,
): Promise<WorkbenchTerminalFileOpenResult> {
	const relative = isRelativeLinkPath(target.path);
	// The Server reads where the terminal stands while the session sends its root.
	const standing = relative ? terminalDirectory().catch(() => null) : Promise.resolve(null);
	const hold = sessions.hold(workspaceId, terminal);
	// The file past the boundary that the lookup granted, which it holds until the open is done.
	let lookedUp: string | null = null;
	try {
		const snapshot = await readFileSnapshot(hold.session, signal);
		if (signal.aborted) return CANCELLED;
		if (snapshot === null) return failed('timeout');
		const { root, rules } = snapshot;
		const paths = await terminalLinkPaths(target.path, {
			home: () => machineHome(hold.session, signal),
			root: root.state === 'present' ? root.path : null,
			rules,
			standing,
		});
		if (signal.aborted) return CANCELLED;
		if (paths === null) return failed('unsupported');
		if (paths.length === 0) return failed('not-found');
		const found = await findLinkFile(hold.session, paths, signal);
		if (found.kind === 'missed') return signal.aborted ? CANCELLED : failed(found.code);
		if (found.granted) lookedUp = found.path;
		if (signal.aborted) return CANCELLED;
		const line = await lineOf(target, found.path, hold.session, signal);
		if (signal.aborted) return CANCELLED;
		const column = target.column ?? 1;
		const opened = openFile(
			{
				focus: true,
				// The tab's document takes the file by the link's grant, as the lookup did.
				grant: found.granted ? 'terminal-link' : undefined,
				preview: false,
				resource: { key: filePathKey(found.path, rules), path: found.path },
				selection:
					line === undefined
						? undefined
						: {
								endColumn: column,
								endLineNumber: line,
								startColumn: column,
								startLineNumber: line,
							},
				terminal,
				workspaceId,
			},
			// The terminal's Action turned the click into the open, so it runs the overlay's.
			{ scope: actionScope, source: 'programmatic' },
		);
		return openOutcome(await opened.completion);
	} finally {
		// The tab's document holds a grant of its own, so the lookup's ends with the open.
		if (lookedUp !== null) hold.session.grants.ungrant([lookedUp]);
		hold.release();
	}
}
