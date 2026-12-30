import { workbenchTabMessages, type IntlShape } from '@orchbee/i18n';

/**
 * What Windows programs such as cmd put before an elevated console's title, in the display
 * language's own wording; only `en-US` and `zh-CN` are known, `zh-CN` with either colon.
 */
const ELEVATION_PREFIXES = ['Administrator: ', '管理员: ', '管理员：'] as const;

/** One of these, alone or before a space, is a program's sign of activity rather than its title. */
const ACTIVITY_MARK = /^(?:[⠀-⣿]|[·✢✳✶✻✽◐◓◑◒])(?:\s|$)/u;

/**
 * omp's brand and the mark of its run state. The marks are those the Server's `omp.toml` screen
 * manifest reads: `>` idle, `!` waiting, and `:` or a spinner frame working.
 */
const OMP_MARK = /^π(?:$|\s*[⠀-⣿○◔◑◕●|/\\:>!-](?=\s|$))/u;

/**
 * One character of private use, box drawing, block elements, geometric shapes or symbols for legacy
 * computing; a shape that shows as an emoji is none.
 */
const ORNAMENT =
	/^[\u2500-\u25FC\u25FF\uE000-\uF8FF\u{1FB00}-\u{1FBFF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}](?!\uFE0F)\uFE0E?/u;

const ABSOLUTE_DRIVE_PATH = /^[A-Za-z]:[\\/]/u;

const EXECUTABLE_EXTENSIONS: ReadonlySet<string> = new Set(['exe', 'com', 'bat', 'cmd']);

/**
 * Names a terminal by the title its program set, as the TUI's chrome does. A console host titles a
 * window with the absolute path of its launched program until that program sets a title, and cmd
 * extends it to `<path> - <command>` while it runs one. That path is launch identity rather than a
 * task, so the program's name replaces it and the command stays. `agent` is the Agent observed in the
 * terminal, by its reported label. Null means nothing is left.
 */
export function nameServerTerminalTitle(
	title: string,
	intl: IntlShape,
	agent?: string | null,
): string | null {
	const stripped = stripTerminalTitle(title);
	return stripped === null ? null : nameServerPublishedTitle(stripped, intl, agent);
}

/**
 * Names a terminal by a title the Server published, which it has already stripped, cleaned of
 * control characters and bounded: only what the terminal's Agent writes around its session's name is
 * left to strip, and the console host's launch path is named, as {@link nameServerTerminalTitle}
 * names it.
 */
export function nameServerPublishedTitle(
	published: string,
	intl: IntlShape,
	agent?: string | null,
): string | null {
	const title = stripAgentTitle(published, agent);
	if (title === null) return null;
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
 * its elevation prefix and activity mark, or null when nothing is left or a console host's launch
 * path names only the program, which is launch identity rather than a task.
 */
export function readServerTerminalTask(title: string, agent?: string | null): string | null {
	const stripped = stripTerminalTitle(title);
	return stripped === null ? null : readServerPublishedTask(stripped, agent);
}

/** What a title the Server published, already stripped, names for its Agent, by the same rule. */
export function readServerPublishedTask(published: string, agent?: string | null): string | null {
	const title = stripAgentTitle(published, agent);
	if (title === null || consoleProgramPath(title)) return null;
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

/** Drops one elevation prefix, then one activity mark. */
function stripTerminalTitle(title: string): string | null {
	const prefix = ELEVATION_PREFIXES.find((candidate) => title.startsWith(candidate));
	const unprefixed = (prefix === undefined ? title : title.slice(prefix.length)).trim();
	const [mark] = unprefixed;
	const stripped =
		mark !== undefined && ACTIVITY_MARK.test(unprefixed)
			? unprefixed.slice(mark.length).trim()
			: unprefixed;
	return stripped.length === 0 ? null : stripped;
}

/**
 * What a stripped title names in a terminal whose Agent reports as `agent`, by the TUI's rule. omp
 * titles its terminal `π <mark> <name>`, where the mark shows its run state and turns while it works,
 * or `π: <name>` with that animation off, and the name may begin with one ornament that few fonts
 * draw. For omp the session's name alone is left, the same in every state. Every other title stays as
 * it is, since `π` may be a real title there. Null means nothing is left. A name may itself begin like
 * a mark or an ornament, so this runs once on a title.
 */
function stripAgentTitle(title: string, agent: string | null | undefined): string | null {
	if (agent !== 'omp') return title;
	const name = title.replace(OMP_MARK, '').trimStart().replace(ORNAMENT, '').trimStart();
	return name.length === 0 ? null : name;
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
