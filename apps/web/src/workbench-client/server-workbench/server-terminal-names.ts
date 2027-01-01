import { workbenchTabMessages, type IntlShape } from '@orchbee/i18n';

/**
 * What Windows programs such as cmd put before an elevated console's title, in the display
 * language's own wording; only `en-US` and `zh-CN` are known, `zh-CN` with either colon.
 */
const ELEVATION_PREFIXES = ['Administrator: ', '管理员: ', '管理员：'] as const;

/**
 * What programs put in front of a steady title, each alone or before a space: a mark they animate
 * while they work; omp's `π` with its run state, as in `π > task`, `π ⠙ task` and `π: task`, and the
 * same `π` in Pi's `π - task`; an icon that only the terminal's own font can draw.
 */
const LEADING_MARKS = [
	/^[⠀-⣿·✢✳✶✻✽◐◓◑◒](?=\s|$)/u,
	/^π\s*[⠀-⣿>!:\-\\|/○◔◑◕●](?=\s|$)/u,
	/^\p{Co}(?=\s|$)/u,
] as const;

const ABSOLUTE_DRIVE_PATH = /^[A-Za-z]:[\\/]/u;

const EXECUTABLE_EXTENSIONS: ReadonlySet<string> = new Set(['exe', 'com', 'bat', 'cmd']);

/**
 * What a shell titles its terminal with at its prompt, to say where it stands: `MINGW64:/c/code` in
 * Git Bash, `name@host: ~/code` in the Bash of most Linux systems.
 */
const SHELL_PLACE = /^(?:MSYS|MINGW32|MINGW64|UCRT64|CLANG64|CLANGARM64|[^\s@:]+@[^\s@:]+): ?[~/]/u;

/**
 * Names a terminal by the title its program set, as the TUI's chrome does. A console host titles a
 * window with the absolute path of its launched program until that program sets a title, and cmd
 * extends it to `<path> - <command>` while it runs one. That path is launch identity rather than a
 * task, so the program's name replaces it and the command stays. Null means nothing is left.
 */
export function nameServerTerminalTitle(title: string, intl: IntlShape): string | null {
	const stripped = stripTerminalTitle(title);
	return stripped === null ? null : nameServerPublishedTitle(stripped, intl);
}

/**
 * Names a terminal by a title the Server published, which it has already stripped, cleaned of
 * control characters and bounded: only the console host's launch path is named, as
 * {@link nameServerTerminalTitle} names it.
 */
export function nameServerPublishedTitle(title: string, intl: IntlShape): string {
	const program = nameConsoleProgram(title, intl);
	if (program !== null) return program;
	for (const separator of title.matchAll(/ - /gu)) {
		const name = nameConsoleProgram(title.slice(0, separator.index), intl);
		if (name === null) continue;
		const command = title.slice(separator.index + separator[0].length).trim();
		return command.length === 0 ? name : `${name} - ${command}`;
	}
	return title;
}

/**
 * What a terminal's title names for its Agent, as the TUI's Agent rows read it: the title without
 * its elevation prefix and leading marks, or null when nothing is left, when a console host's launch
 * path names only the program, which is launch identity rather than a task, or when the shell's own
 * title still stands there because the Agent set none.
 */
export function readServerTerminalTask(title: string): string | null {
	const stripped = stripTerminalTitle(title);
	return stripped === null ? null : readServerPublishedTask(stripped);
}

/** What a title the Server published, already stripped, names for its Agent, by the same rule. */
export function readServerPublishedTask(title: string): string | null {
	if (consoleProgramPath(title) || SHELL_PLACE.test(title)) return null;
	for (const separator of title.matchAll(/ - /gu)) {
		if (consoleProgramPath(title.slice(0, separator.index))) return null;
	}
	return title;
}

/**
 * Names the program at a path written with either separator by one rule on every platform: a known
 * shell by its product, anything else by its file name without a Windows executable extension.
 */
export function nameServerTerminalProgram(path: string, intl: IntlShape): string | null {
	const name = fileName(path);
	const file = executableStem(name) ?? name;
	return file.trim().length === 0 ? null : (shellName(file, intl) ?? file);
}

/** Drops one elevation prefix, then one of each leading mark. */
function stripTerminalTitle(title: string): string | null {
	const prefix = ELEVATION_PREFIXES.find((candidate) => title.startsWith(candidate));
	let stripped = (prefix === undefined ? title : title.slice(prefix.length)).trim();
	for (const mark of LEADING_MARKS) stripped = stripped.replace(mark, '').trimStart();
	return stripped.length === 0 ? null : stripped;
}

/** A console default title is an absolute drive or UNC path to a Windows executable. */
function consoleProgramPath(title: string): boolean {
	const absolute = ABSOLUTE_DRIVE_PATH.test(title) || title.startsWith('\\\\');
	return absolute && executableStem(fileName(title)) !== null;
}

function nameConsoleProgram(title: string, intl: IntlShape): string | null {
	return consoleProgramPath(title) ? nameServerTerminalProgram(title, intl) : null;
}

/**
 * Shells are named by product, which stays untranslated except for the name Windows gives cmd.
 * Matching ignores ASCII case, as Windows file names do, so every platform applies one rule.
 */
function shellName(file: string, intl: IntlShape): string | null {
	switch (asciiLowercase(file)) {
		case 'pwsh':
			return 'PowerShell';
		case 'powershell':
			return 'Windows PowerShell';
		case 'cmd':
			return intl.formatMessage(workbenchTabMessages.commandPromptTitle);
		case 'bash':
			return 'Bash';
		case 'zsh':
			return 'Zsh';
		default:
			return null;
	}
}

function fileName(path: string): string {
	return path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1);
}

function executableStem(name: string): string | null {
	const dot = name.lastIndexOf('.');
	return dot > 0 && EXECUTABLE_EXTENSIONS.has(asciiLowercase(name.slice(dot + 1)))
		? name.slice(0, dot)
		: null;
}

function asciiLowercase(value: string): string {
	return value.replaceAll(/[A-Z]/gu, (letter) => letter.toLowerCase());
}
