import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { compareProductVersions } from '../product-version';
import { storedVersionClient } from './window-update-offer';

/**
 * The variables that choose a Session's data root, configuration, runtime and environment. The
 * console's `server stop` has each as Main has it, set or unset, so it stops the Session the window
 * shows; Windows passes Main's whole environment on.
 */
const IDENTITY_VARIABLES = [
	'ORCHBEE_CHECKOUT_NAME',
	'ORCHBEE_CONFIG_FILE',
	'ORCHBEE_ENVIRONMENT',
	'ORCHBEE_ENVIRONMENT_STEM',
	'ORCHBEE_HOME',
	'ORCHBEE_INSTALL_DIR',
	'ORCHBEE_RUNTIME_BASE',
	'ORCHBEE_RUNTIME_SCOPE',
	'ORCHBEE_SESSION',
	'ORCHBEE_TEST',
] as const;

/**
 * The first release whose `server stop` asks for the Session's name itself, by system; every
 * Windows release does. An earlier one requires `--confirm`, which a console never adds.
 */
const FIRST_ASKING_RELEASE: Readonly<Partial<Record<NodeJS.Platform, string>>> = {
	darwin: '0.1.0-beta.14',
	linux: '0.1.0-beta.25',
};

/**
 * Linux terminal programs in the order tried, each with the arguments before the one program it
 * runs in a new window: the freedesktop launcher, Debian's alternative, then desktops' own.
 */
const LINUX_TERMINALS: readonly (readonly [string, ...string[]])[] = [
	['xdg-terminal-exec'],
	['x-terminal-emulator', '-e'],
	['gnome-terminal', '--'],
	['ptyxis', '--'],
	['kgx', '--'],
	['konsole', '-e'],
	['xfce4-terminal', '-x'],
	['mate-terminal', '-x'],
	['tilix', '-e'],
	['alacritty', '-e'],
	['kitty'],
	['wezterm', 'start', '--'],
	['foot'],
	['xterm', '-e'],
];

/** An opener still running this long has started; one the system refuses ends sooner. */
const OPENER_GRACE_MILLISECONDS = 1_500;

/**
 * Names the stored Client to the console's own `cmd.exe`, which expands it only after reading its
 * line, so no character of the path reads as syntax.
 */
const PROGRAM_VARIABLE = 'OB_STOP_CLIENT';

/** A word `cmd.exe` reads as written, as `--session` and a Session name are. */
const PLAIN_WORD = /^[A-Za-z0-9._-]+$/u;

/** A path or title `cmd.exe` reads as written inside quotes. */
const PLAIN_QUOTED = /^[^"%!^\p{Cc}]+$/u;

/** A word a POSIX shell reads as written. */
const PLAIN_SHELL_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/u;

/** What opening the console did: a window opened, or none could, and the command a person runs. */
export type StopConsole =
	| { readonly kind: 'command'; readonly command: string }
	| { readonly kind: 'opened' };

export interface StopConsoleRequest {
	/** What a console on macOS or Linux shows once `server stop` refused, before it closes. */
	readonly closeHint: string;
	/** Main's environment, which the Client the window runs has too. */
	readonly environment: NodeJS.ProcessEnv;
	readonly platform: NodeJS.Platform;
	/** The release store's Client of the Session's version. */
	readonly program: string;
	/** What names the window's Session to a process Main starts for it. */
	readonly sessionArguments: readonly string[];
	/** The console window's title on Windows. */
	readonly title: string;
}

/**
 * The release store's Client of Session version `version`, for the window store `desktopRoot`,
 * when the store holds one whose `server stop` asks for the Session's name; null otherwise.
 */
export async function locateStopClient(input: {
	readonly clientName: string;
	readonly desktopRoot: string;
	readonly platform: NodeJS.Platform;
	readonly version: string;
}): Promise<string | null> {
	const first = FIRST_ASKING_RELEASE[input.platform];
	if (first !== undefined && compareProductVersions(input.version, first) < 0) return null;
	const program = storedVersionClient(input.desktopRoot, input.version, input.clientName);
	if (program === null) return null;
	const stored = await stat(program).then(
		(entry) => entry.isFile(),
		() => false,
	);
	return stored ? program : null;
}

/**
 * Opens a window where the Client `program` runs `server stop` for the window's Session, which
 * asks the person for the Session's name: a console through `cmd.exe` on Windows, Terminal on
 * macOS, and the first terminal program found on Linux. A refused stop keeps the window open until
 * the person closes it, so its words stay readable. Where no window opens, the answer is the
 * command that stops the Session, as a person types it in a terminal.
 */
export async function openStopConsole(request: StopConsoleRequest): Promise<StopConsole> {
	const opened = await (
		request.platform === 'win32' ? openWindowsConsole(request) : openPosixConsole(request)
	).catch(() => false);
	return opened ? { kind: 'opened' } : { command: stopCommand(request), kind: 'command' };
}

/**
 * The line a `cmd.exe` without delayed expansion runs to open the console: `start` gives a new
 * `cmd.exe` its own console, where the Client the environment names runs `server stop` and a
 * refused stop pauses. Null when an argument or the title would not read as written.
 *
 * @internal Exported for the console quoting test.
 */
export function windowsConsoleLine(
	shell: string,
	title: string,
	sessionArguments: readonly string[],
): string | null {
	if (
		!PLAIN_QUOTED.test(shell) ||
		!PLAIN_QUOTED.test(title) ||
		!sessionArguments.every((argument) => PLAIN_WORD.test(argument))
	) {
		return null;
	}
	const stop = [`"!${PROGRAM_VARIABLE}!"`, ...sessionArguments, 'server', 'stop'].join(' ');
	return `start "${title}" "${shell}" /d /v:on /s /c "${stop} || pause"`;
}

/**
 * The script a macOS or Linux terminal runs, at `script`: it removes itself, gives the identity
 * variables Main's values, runs `server stop`, and after a refusal waits for a line, saying
 * `closeHint`.
 *
 * @internal Exported for the console quoting test.
 */
export function stopScript(request: StopConsoleRequest, script: string): string {
	const { closeHint, environment, program, sessionArguments } = request;
	const lines = [
		'#!/bin/sh',
		`rm -f -- ${shellQuote(script)}`,
		`rmdir -- ${shellQuote(path.posix.dirname(script))} 2>/dev/null`,
	];
	const home = environment['HOME'];
	if (home !== undefined) lines.push(`export HOME=${shellQuote(home)}`);
	for (const name of IDENTITY_VARIABLES) {
		const value = environment[name];
		lines.push(value === undefined ? `unset ${name}` : `export ${name}=${shellQuote(value)}`);
	}
	lines.push(
		[program, ...sessionArguments, 'server', 'stop'].map(shellQuote).join(' '),
		'status=$?',
		`[ "$status" -eq 0 ] || { printf '\\n%s' ${shellQuote(closeHint)}; read -r _; }`,
		'exit "$status"',
		'',
	);
	return lines.join('\n');
}

/**
 * The command that stops the window's Session as a person types it: in PowerShell on Windows and a
 * POSIX shell elsewhere, with the identity variables Main sets.
 *
 * @internal Exported for the console quoting test.
 */
export function stopCommand(request: StopConsoleRequest): string {
	const { environment, platform, program, sessionArguments } = request;
	const words = [...sessionArguments, 'server', 'stop'];
	if (platform === 'win32') {
		const assignments = IDENTITY_VARIABLES.flatMap((name) => {
			const value = environment[name];
			return value === undefined ? [] : [`$env:${name} = ${powerShellQuote(value)};`];
		});
		return [...assignments, '&', powerShellQuote(program), ...words.map(powerShellWord)].join(' ');
	}
	const assignments = IDENTITY_VARIABLES.flatMap((name) => {
		const value = environment[name];
		return value === undefined ? [] : [`${name}=${shellWord(value)}`];
	});
	return [...assignments, shellWord(program), ...words.map(shellWord)].join(' ');
}

/**
 * Starts a `cmd.exe` with no console of its own whose `start` opens the console; the stored
 * Client's path reaches that console's `cmd.exe` through the environment.
 */
function openWindowsConsole(request: StopConsoleRequest): Promise<boolean> {
	const shell = path.win32.join(
		request.environment['SystemRoot'] ?? 'C:\\Windows',
		'System32',
		'cmd.exe',
	);
	const line = windowsConsoleLine(shell, request.title, request.sessionArguments);
	if (line === null) return Promise.resolve(false);
	return startOpener(shell, ['/d', '/v:off', '/s', '/c', `"${line}"`], {
		env: { ...request.environment, [PROGRAM_VARIABLE]: request.program },
		windowsVerbatimArguments: true,
	});
}

/** Writes the stop script into a private folder and has Terminal, or a Linux terminal, run it. */
async function openPosixConsole(request: StopConsoleRequest): Promise<boolean> {
	if (request.platform !== 'darwin' && request.platform !== 'linux') return false;
	const folder = await mkdtemp(path.join(os.tmpdir(), 'orchbee-stop-'));
	const script = path.join(folder, request.platform === 'darwin' ? 'stop.command' : 'stop.sh');
	let opened = false;
	try {
		await writeFile(script, stopScript(request, script), { mode: 0o700 });
		opened =
			request.platform === 'darwin'
				? await startOpener('/usr/bin/open', ['-a', 'Terminal', script], {
						env: request.environment,
					})
				: await openLinuxTerminal(request.environment, script);
	} finally {
		if (!opened) await rm(folder, { force: true, recursive: true });
	}
	return opened;
}

/** Runs `script` in the first terminal program on the search path that starts. */
async function openLinuxTerminal(environment: NodeJS.ProcessEnv, script: string): Promise<boolean> {
	for (const [name, ...leading] of LINUX_TERMINALS) {
		const terminal = await findProgram(name, environment['PATH']);
		if (terminal === null) continue;
		if (await startOpener(terminal, [...leading, script], { env: environment })) return true;
	}
	return false;
}

/** The first executable file `name` in the absolute folders of `searchPath`. */
async function findProgram(name: string, searchPath: string | undefined): Promise<string | null> {
	for (const folder of (searchPath ?? '').split(':')) {
		if (!path.posix.isAbsolute(folder)) continue;
		const candidate = path.posix.join(folder, name);
		const runnable = await access(candidate, constants.X_OK)
			.then(() => stat(candidate))
			.then((entry) => entry.isFile())
			.catch(() => false);
		if (runnable) return candidate;
	}
	return null;
}

/**
 * Starts `file` in its own session or process group, outliving Main; resolves whether it started:
 * one that ends at once must end with status 0, and one still running after the grace has.
 */
function startOpener(
	file: string,
	argumentsList: readonly string[],
	options: { readonly env: NodeJS.ProcessEnv; readonly windowsVerbatimArguments?: boolean },
): Promise<boolean> {
	return new Promise((resolve) => {
		const child = spawn(file, argumentsList, {
			cwd: os.homedir(),
			detached: true,
			env: options.env,
			stdio: 'ignore',
			windowsVerbatimArguments: options.windowsVerbatimArguments ?? false,
		});
		child.unref();
		const grace = setTimeout(() => resolve(true), OPENER_GRACE_MILLISECONDS);
		child.once('error', () => {
			clearTimeout(grace);
			resolve(false);
		});
		child.once('exit', (code) => {
			clearTimeout(grace);
			resolve(code === 0);
		});
	});
}

function shellQuote(value: string): string {
	return `'${value.replaceAll("'", "'\\''")}'`;
}

function shellWord(value: string): string {
	return PLAIN_SHELL_WORD.test(value) ? value : shellQuote(value);
}

function powerShellQuote(value: string): string {
	return `'${value.replaceAll("'", "''")}'`;
}

function powerShellWord(value: string): string {
	return PLAIN_WORD.test(value) ? value : powerShellQuote(value);
}
