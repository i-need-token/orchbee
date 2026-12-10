import type { DesktopWindowUpdateMainMessage } from '@orchbee/desktop-client-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerStartAnswer } from '../../server-connection';
import { OlderSessionStop, type OlderSessionStopOptions } from '../OlderSessionStop';

const PROGRAM = '/home/you/.local/share/orchbee/versions/0.1.0-beta.30/orchbee';

/** A start refused because the Session, which runs `sessionVersion`, is too old to join. */
function refused(sessionVersion: string | null): ServerStartAnswer {
	return {
		negotiatedCapabilities: [],
		restore: {
			kind: 'refused',
			refusal: { desktopVersion: '0.2.0', reason: 'session-too-old', sessionVersion },
		},
		session: null,
		sessionVersion: null,
	};
}

const JOINED: ServerStartAnswer = {
	negotiatedCapabilities: [],
	restore: { kind: 'intact' },
	session: null,
	sessionVersion: '0.2.0',
};

/** A store that holds only the Client of 0.1.0-beta.30, and a Session that stops once `ended`. */
function create(overrides: Partial<OlderSessionStopOptions> = {}) {
	const told: DesktopWindowUpdateMainMessage[] = [];
	let ended = false;
	const openConsole = vi.fn<OlderSessionStopOptions['openConsole']>(
		overrides.openConsole ?? (() => Promise.resolve({ kind: 'opened' })),
	);
	const stop = new OlderSessionStop({
		locateClient: (version) => Promise.resolve(version === '0.1.0-beta.30' ? PROGRAM : null),
		readEnded: () => Promise.resolve(ended),
		recordEvent: () => undefined,
		tell: (message) => told.push(message),
		...overrides,
		openConsole,
	});
	return {
		end: () => {
			ended = true;
		},
		openConsole,
		stop,
		told,
	};
}

describe('OlderSessionStop', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('offers the restart only for a Session too old to join whose Orchbee the store holds', async () => {
		const { openConsole, stop, told } = create();
		for (const answer of [refused('0.1.0-beta.9'), refused(null), JOINED]) {
			await stop.follow(answer);
			await stop.request();
		}
		expect(told).toEqual([]);
		expect(openConsole).not.toHaveBeenCalled();
		await stop.follow(refused('0.1.0-beta.30'));
		expect(told).toEqual([
			{ stop: { state: 'offered' }, type: 'desktop-window-update-older-session' },
		]);
	});

	it('opens the console and has every document load again once the Session stopped', async () => {
		const { end, openConsole, stop, told } = create();
		await stop.follow(refused('0.1.0-beta.30'));
		const request = stop.request();
		await vi.advanceTimersByTimeAsync(4_000);
		expect(openConsole).toHaveBeenCalledWith(PROGRAM);
		expect(told.at(-1)).toEqual({
			stop: { state: 'opened' },
			type: 'desktop-window-update-older-session',
		});
		end();
		await vi.advanceTimersByTimeAsync(2_000);
		await request;
		expect(told.at(-1)).toEqual({ type: 'desktop-window-update-reload' });
	});

	it('shows the command where no console opened, and still follows the stop', async () => {
		const { end, stop, told } = create({
			openConsole: () => Promise.resolve({ command: `${PROGRAM} server stop`, kind: 'command' }),
		});
		await stop.follow(refused('0.1.0-beta.30'));
		const request = stop.request();
		await vi.advanceTimersByTimeAsync(0);
		expect(told.at(-1)).toEqual({
			stop: { command: `${PROGRAM} server stop`, state: 'command' },
			type: 'desktop-window-update-older-session',
		});
		end();
		await vi.advanceTimersByTimeAsync(2_000);
		await request;
		expect(told.at(-1)).toEqual({ type: 'desktop-window-update-reload' });
	});

	it('offers the restart again once the wait ends, and a later start ends it at once', async () => {
		const { stop, told } = create();
		await stop.follow(refused('0.1.0-beta.30'));
		const unanswered = stop.request();
		await vi.advanceTimersByTimeAsync(15 * 60_000);
		await unanswered;
		expect(told.at(-1)).toEqual({
			stop: { state: 'offered' },
			type: 'desktop-window-update-older-session',
		});
		const superseded = stop.request();
		await vi.advanceTimersByTimeAsync(0);
		const before = told.length;
		await stop.follow(JOINED);
		await vi.advanceTimersByTimeAsync(15 * 60_000);
		await superseded;
		expect(told).toHaveLength(before);
	});
});
