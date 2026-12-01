import type { FileOverlayState } from '../../file-overlay';
import {
	filePathChild,
	filePathParent,
	readFileSnapshot,
	type FileResult,
	type FileWorkspaceSession,
} from '../../file-session';
import { isValidFileName } from './save-as-paths';

/** What a file is saved under for the first time. */
interface UntitledSaveName {
	readonly name: string;
	/** The name as its language would have it. */
	readonly suggest: (name: string) => string;
	/** The words of its first line, which name it where a file can be named so. */
	readonly words: string | undefined;
}

/**
 * Where Save As of a new file or a search editor starts, as VS Code suggests a path for one: its name,
 * in the folder of the file whose tab was active last, else in the Workspace's folder, else in the
 * home directory of the Workspace's machine.
 */
export async function untitledSavePath(
	session: FileWorkspaceSession,
	tabs: FileOverlayState['tabs'],
	{ name, suggest, words }: UntitledSaveName,
	signal: AbortSignal,
): Promise<FileResult<string>> {
	const snapshot = await readFileSnapshot(session, signal);
	if (signal.aborted) return { error: { code: 'cancelled' }, kind: 'error' };
	if (snapshot === null) return { error: { code: 'failed' }, kind: 'error' };
	const { root, rules } = snapshot;
	let folder: string | null = null;
	for (const id of tabs.recent) {
		const input = tabs.tabs.find((tab) => tab.id === id)?.input;
		// A diff's file is its right side, as VS Code's history takes an editor's primary side.
		const file = input?.kind === 'change' ? input.right : input;
		if (file?.kind !== 'file' && file?.kind !== 'search-file') continue;
		folder = filePathParent(file.resource.path, rules);
		break;
	}
	if (folder === null && root.state !== 'none') folder = root.path;
	if (folder === null) {
		const opened = await session.pickers.open(signal);
		if (opened.kind === 'error') return opened;
		folder = opened.value.home;
		opened.value.close();
	}
	const named = words !== undefined && isValidFileName(words, rules.os) ? words : name;
	return { kind: 'ok', value: filePathChild(folder, suggest(named), rules) };
}
