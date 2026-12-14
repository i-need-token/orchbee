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

/**
 * The file a link opens, with whether the link's grant admits it past the Workspace's boundary; or
 * the File Bar's code for why no path is one.
 */
type LinkFile =
	| { readonly granted: boolean; readonly kind: 'file'; readonly path: string }
	| { readonly code: string; readonly kind: 'missed' };

/**
 * The first of `paths` that is a file, or a symbolic link to one, in their order. A path past the
 * Workspace's boundary is looked up only now, by the grant the click on the link gives, as a pick in
 * Quick Open gives one: a folder or a missing path is granted nothing, and the file found stays
 * granted for the caller to release. A folder resolves the link too. Stop there so that a fallback
 * with the same name cannot open a different file. No grant or preview belongs to a folder.
 */
async function findLinkFile(
	session: FileWorkspaceSession,
	paths: readonly string[],
	signal: AbortSignal,
): Promise<LinkFile> {
	const stated = await session.tree.stat(paths, signal);
	if (stated.kind === 'error') return { code: stated.error.code, kind: 'missed' };
	let missed: string | null = null;
	for (const item of stated.value) {
		if (signal.aborted) break;
		if (item.kind === 'entry') {
			if (item.entry.type === 'file') return { granted: false, kind: 'file', path: item.path };
			if (item.entry.type === 'directory') return { code: 'is-directory', kind: 'missed' };
			missed ??= 'not-file';
		} else if (item.error.code === 'is-directory') {
			return { code: 'is-directory', kind: 'missed' };
		} else if (item.error.code === 'outside-scope') {
			const granted = await session.grants.grant(item.path, 'terminal-link', signal);
			if (granted.kind === 'ok') {
				if (granted.value?.type === 'file') return { granted: true, kind: 'file', path: item.path };
				// A device or a pipe: the machine grants what is no folder, but no tab shows it.
				session.grants.ungrant([item.path]);
				missed ??= 'not-file';
			} else if (granted.error.code === 'is-directory') {
				return { code: 'is-directory', kind: 'missed' };
			} else if (granted.error.code !== 'not-found') {
				missed ??= granted.error.code;
			}
		} else if (item.error.code !== 'not-found') {
			missed ??= item.error.code;
		}
	}
	return { code: missed ?? 'not-found', kind: 'missed' };
}

/**
 * Opens the file a followed terminal link names, as VS Code's terminal opens a link to a local file:
 * in the file overlay as a pinned tab that takes the keys, with the cursor at the line and column the
 * link names, wherever on the machine the file lies: the Workspace's, or the one that runs the
 * terminal where that is another, whose files the terminal's own session reads, rooted where it
 * stands. A relative path names its file from where the terminal stands, the directory its shell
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
		const line = target.line;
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
