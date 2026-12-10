import { describe, expect, it } from 'vitest';

import {
	stopCommand,
	stopScript,
	windowsConsoleLine,
	type StopConsoleRequest,
} from '../older-session-console';

/** A home folder whose name a shell would split and end a quote at. */
const PROGRAM = "/home/o'neil x/.local/share/orchbee/versions/0.1.0-beta.30/orchbee";

function request(overrides: Partial<StopConsoleRequest> = {}): StopConsoleRequest {
	return {
		closeHint: "Press Enter to close this window's console.",
		environment: { HOME: "/home/o'neil x", ORCHBEE_HOME: '/data/orchbee root', PATH: '/usr/bin' },
		platform: 'linux',
		program: PROGRAM,
		sessionArguments: ['--session', 'work'],
		title: 'Orchbee',
		...overrides,
	};
}

/** The words a POSIX shell reads from `line`, for lines of single-quoted and plain words only. */
function shellWords(line: string): string[] {
	const words: string[] = [];
	for (const match of line.matchAll(/(?:'[^']*'|\\'|[^\s'\\]+)+/gu)) {
		words.push(match[0].replaceAll(/'([^']*)'|\\(')/gu, '$1$2'));
	}
	return words;
}

describe('the console that stops a Session too old to join', () => {
	it('names the stored Client to cmd.exe only through the environment', () => {
		const line = windowsConsoleLine('C:\\Windows\\System32\\cmd.exe', 'Orchbee', [
			'--session',
			'work',
		]);
		expect(line).toContain('"!OB_STOP_CLIENT!" --session work server stop || pause');
		expect(windowsConsoleLine('C:\\Windows\\System32\\cmd.exe', 'Orchbee', ['a&b'])).toBeNull();
	});

	it('runs the stop with every word as written and Main’s Session identity', () => {
		const script = stopScript(request(), '/tmp/orchbee-stop-1/stop.sh').split('\n');
		const run = script.find((line) => line.endsWith("'server' 'stop'"));
		expect(run === undefined ? [] : shellWords(run)).toEqual([
			PROGRAM,
			'--session',
			'work',
			'server',
			'stop',
		]);
		expect(script).toContain("export ORCHBEE_HOME='/data/orchbee root'");
		expect(script).toContain('unset ORCHBEE_CONFIG_FILE');
	});

	it('shows a command a person can paste as it stands', () => {
		expect(shellWords(stopCommand(request()))).toEqual([
			'ORCHBEE_HOME=/data/orchbee root',
			PROGRAM,
			'--session',
			'work',
			'server',
			'stop',
		]);
		expect(
			stopCommand(
				request({
					environment: {},
					platform: 'win32',
					program:
						"C:\\Users\\O'Neil\\AppData\\Local\\Orchbee\\versions\\0.1.0-beta.30\\orchbee.exe",
				}),
			),
		).toBe(
			"& 'C:\\Users\\O''Neil\\AppData\\Local\\Orchbee\\versions\\0.1.0-beta.30\\orchbee.exe' --session work server stop",
		);
	});
});
