import {
	filePathChild,
	filePathKey,
	filePathParent,
	type FilePathRules,
	type FileWorkspaceSession,
} from '../../file-session';

/** Whether the path starts from where the terminal stands: no root, drive or home starts it. */
export function isRelativeLinkPath(path: string): boolean {
	return !/^(?:[/~\\]|[A-Za-z]:[/\\])/u.test(path);
}

/**
 * A link's path as the machine of its files writes it. A Windows machine's file session refuses
 * `/`, so there each one turns back into `\`.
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
 * directory; from there without the `../` the link starts with; and that from the root of the files
 * the link names, VS Code's workspace folder.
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

/** Whether the session may ask for its machine's home folder, which its picker tells an editor. */
export function mayTellHome(session: FileWorkspaceSession): boolean {
	return session.capabilities.has('files-edit');
}

/**
 * The home folder of the machine whose files the session reads, as Quick Open asks for it; null
 * where the session cannot tell.
 */
export async function machineHome(
	session: FileWorkspaceSession,
	signal: AbortSignal,
): Promise<string | null> {
	if (!mayTellHome(session)) return null;
	const opened = await session.pickers.open(signal);
	if (opened.kind === 'error') return null;
	opened.value.close();
	return opened.value.home;
}

/** Where the places a terminal link names start, on the machine of the files it names. */
export interface TerminalLinkStart {
	/** That machine's home folder, which a leading `~` stands for; null where it cannot be told. */
	readonly home: () => Promise<string | null>;
	/** The root of those files; null where they have none. */
	readonly root: string | null;
	readonly rules: FilePathRules;
	/** Where the terminal stands, which a relative path starts from; null without an answer. */
	readonly standing: Promise<string | null>;
}

/**
 * The places a terminal link's path may name, in the order following it tries them, at most three:
 * a relative path from where the terminal stands, and then as VS Code also tries it, without the
 * `../` it starts with and from the root of the files; a leading `~` from the home folder; and any
 * other path as it is. Null where the home folder a `~` stands for cannot be told. The terminal
 * writes every link's path with `/`; an Agent names a file as its machine does, on Windows with `\`.
 */
export async function terminalLinkPaths(
	written: string,
	start: TerminalLinkStart,
): Promise<readonly string[] | null> {
	const path = start.rules.separator === '\\' ? written.replaceAll('\\', '/') : written;
	if (isRelativeLinkPath(path)) {
		return relativeLinkPaths(path, await start.standing, start.root, start.rules);
	}
	if (path === '~' || path.startsWith('~/')) {
		const home = await start.home();
		return home === null ? null : [descend(home, path.slice(2).split('/'), start.rules)];
	}
	return [machinePath(path, start.rules)];
}
