import type { ActionScope } from '@orchbee/actions';

import type { FileOverlayOpenFile } from '../../file-overlay';
import {
	filePathChild,
	filePathKey,
	filePathParent,
	readFileSnapshot,
	type FilePathRules,
	type FileSessionRegistry,
	type FileStatItem,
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

/** Whether the terminal wrote the path from where it stands: no root, drive or home starts it. */
function isRelativeLinkPath(path: string): boolean {
	return !path.startsWith('/') && !path.startsWith('~') && !/^[A-Za-z]:\//u.test(path);
}

/**
 * A link's path as the Workspace's machine writes it. The terminal writes every link's path with
 * `/`, which a Windows machine's file session refuses, so there each one turns back into `\`.
 */
function machinePath(path: string, rules: FilePathRules): string {
	return rules.separator === '/' ? path : path.replaceAll('/', rules.separator);
}

/** Where `names` lead from `folder`, each `..` to the folder above it, in the machine's spelling. */
function descend(folder: string, names: readonly string[], rules: FilePathRules): string {
	let path = folder;
	for (const name of names) {
		if (name === '..') path = filePathParent(path, rules) ?? path;
		else if (name !== '' && name !== '.') path = filePathChild(path, name, rules);
	}
	return path;
}

/**
 * The files a relative link may name, in the order VS Code's terminal tries them: from the terminal's
 * directory; from there without the `../` the link starts with; and that from the Workspace's root,
 * VS Code's workspace folder.
 */
function relativeLinkPaths(
	path: string,
	terminal: string | null,
	root: string | null,
	rules: FilePathRules,
): readonly string[] {
	const names = path.split('/');
	const climbed = names.findIndex((name) => name !== '..');
	const below = climbed < 0 ? [] : names.slice(climbed);
	const paths: string[] = [];
	if (terminal !== null) {
		paths.push(descend(terminal, names, rules));
		if (climbed > 0) paths.push(descend(terminal, below, rules));
	}
	if (root !== null) paths.push(descend(root, below, rules));
	const seen = new Set<string>();
	return paths.filter((candidate) => {
		const key = filePathKey(candidate, rules);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/**
 * Why no path opened: the first that is there but no file, or that the session refused, such as one
 * outside the Workspace's boundary; otherwise none exists.
 */
function missedCode(items: readonly FileStatItem[]): string {
	for (const item of items) {
		if (item.kind === 'entry') return item.entry.type === 'directory' ? 'is-directory' : 'not-file';
		if (item.error.code !== 'not-found') return item.error.code;
	}
	return 'not-found';
}

/**
 * Opens the file a followed terminal link names, as VS Code's terminal opens a link to a local file:
 * in the file overlay as a pinned tab that takes the keys, with the cursor at the line and column the
 * link names. A relative path names its file from where the terminal stands, the directory its shell
 * reported or else its process's, and then as VS Code also tries it, without the `../` it starts
 * with and from the Workspace's root. The first of those that is a file, or a symbolic link to one,
 * opens; without one, the link fails with the File Bar's code for why, `not-found` where none exists.
 *
 * The Workbench loads this module as its own chunk the first time a link is followed, so the main
 * bundle carries none of it.
 */
export async function openTerminalFileLink(
	{ actionScope, openFile, sessions, terminalDirectory, workspaceId }: TerminalFileLinkContext,
	target: WorkbenchTerminalFileTarget,
	signal: AbortSignal,
): Promise<WorkbenchTerminalFileOpenResult> {
	const relative = isRelativeLinkPath(target.path);
	// The Server reads where the terminal stands while the session sends its root.
	const standing = relative ? terminalDirectory().catch(() => null) : Promise.resolve(null);
	const hold = sessions.hold(workspaceId);
	try {
		const snapshot = await readFileSnapshot(hold.session, signal);
		if (signal.aborted) return CANCELLED;
		if (snapshot === null) return failed('timeout');
		const { root, rules } = snapshot;
		const paths = relative
			? relativeLinkPaths(
					target.path,
					await standing,
					root.state === 'present' ? root.path : null,
					rules,
				)
			: [machinePath(target.path, rules)];
		if (signal.aborted) return CANCELLED;
		if (paths.length === 0) return failed('not-found');
		const stated = await hold.session.tree.stat(paths, signal);
		if (signal.aborted) return CANCELLED;
		if (stated.kind === 'error') return failed(stated.error.code);
		const item = stated.value.find(
			(candidate) => candidate.kind === 'entry' && candidate.entry.type === 'file',
		);
		if (item === undefined) return failed(missedCode(stated.value));
		const line = target.line;
		const column = target.column ?? 1;
		const result = await openFile(
			{
				focus: true,
				preview: false,
				resource: { key: filePathKey(item.path, rules), path: item.path },
				selection:
					line === undefined
						? undefined
						: {
								endColumn: column,
								endLineNumber: line,
								startColumn: column,
								startLineNumber: line,
							},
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
