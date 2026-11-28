import type { ActionScope } from '@orchbee/actions';

import type { FileOverlayOpenFile } from '../../file-overlay';
import {
	filePathKey,
	type FilePathRules,
	type FileSessionRegistry,
	type FileWorkspaceSession,
} from '../../file-session';
import type {
	WorkbenchTerminalFileOpenResult,
	WorkbenchTerminalFileTarget,
} from '../types/workbench-terminal-surface';

/** Where a followed terminal link opens its file. */
export interface TerminalFileLinkContext {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** The Client's file sessions, which state a link's path. */
	readonly sessions: FileSessionRegistry;
	/** The Workspace whose terminal showed the link. */
	readonly workspaceId: string;
}

const CANCELLED: WorkbenchTerminalFileOpenResult = { kind: 'cancelled' };
const COMPLETED: WorkbenchTerminalFileOpenResult = { kind: 'completed' };
/** How long a stated link waits for its session's path rules, which its root stream sends first. */
const RULES_WAIT_MS = 10_000;

function failed(code: string): WorkbenchTerminalFileOpenResult {
	return { code, kind: 'failed', retryable: false };
}

/**
 * A link's path as the Workspace's machine writes it. The terminal writes every link's path with
 * `/`, which a Windows machine's file session refuses, so there each one turns back into `\`.
 */
function machinePath(path: string, rules: FilePathRules): string {
	return rules.separator === '/' ? path : path.replaceAll('/', rules.separator);
}

/** The session's path rules, from its root stream's snapshot; null once the signal or the wait ends. */
function readRules(
	session: FileWorkspaceSession,
	signal: AbortSignal,
): Promise<FilePathRules | null> {
	return new Promise((resolve) => {
		if (signal.aborted) {
			resolve(null);
			return;
		}
		let settled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let unsubscribe: (() => void) | undefined;
		const settle = (rules: FilePathRules | null): void => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal.removeEventListener('abort', abandon);
			unsubscribe?.();
			resolve(rules);
		};
		const abandon = (): void => settle(null);
		timer = setTimeout(abandon, RULES_WAIT_MS);
		signal.addEventListener('abort', abandon, { once: true });
		const stop = session.subscribe((event) => {
			if (event.kind === 'snapshot') settle(event.rules);
		});
		if (settled) stop();
		else unsubscribe = stop;
	});
}

/**
 * Opens the file a followed terminal link names, as VS Code's terminal opens a link to a local file:
 * the path is stated in the Workspace's file session, and a file, or a symbolic link to one, opens in
 * the file overlay as a pinned tab that takes the keys. A missing path, one outside the Workspace's
 * boundary, a folder and anything else open nothing and fail with the File Bar's code for why. The
 * overlay's tabs carry no position yet, so the link's line and column go unused.
 *
 * The Workbench loads this module as its own chunk the first time a link is followed, so the main
 * bundle carries none of it.
 */
export async function openTerminalFileLink(
	{ actionScope, openFile, sessions, workspaceId }: TerminalFileLinkContext,
	target: WorkbenchTerminalFileTarget,
	signal: AbortSignal,
): Promise<WorkbenchTerminalFileOpenResult> {
	const hold = sessions.hold(workspaceId);
	try {
		const rules = await readRules(hold.session, signal);
		if (signal.aborted) return CANCELLED;
		if (rules === null) return failed('timeout');
		const stated = await hold.session.tree.stat([machinePath(target.path, rules)], signal);
		if (signal.aborted) return CANCELLED;
		if (stated.kind === 'error') return failed(stated.error.code);
		const item = stated.value[0];
		if (item === undefined) return failed('failed');
		if (item.kind === 'error') return failed(item.error.code);
		if (item.entry.type === 'directory') return failed('is-directory');
		if (item.entry.type !== 'file') return failed('not-file');
		const result = await openFile(
			{
				focus: true,
				preview: false,
				resource: { key: filePathKey(item.path, rules), path: item.path },
				workspaceId,
			},
			// The terminal's Action turned the click into the open, so it runs the overlay's.
			{ scope: actionScope, source: 'programmatic' },
		).completion;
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
	} finally {
		hold.release();
	}
}
