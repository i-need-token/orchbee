import {
	DesktopRelaunchPlaceSchema,
	type DesktopRelaunchPlace,
	type DesktopWindowUpdateMainMessage,
} from '@orchbee/desktop-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import type {
	ServerStartAnswer,
	SessionMoves,
	UpdateRestart,
	UpdateRestartRequest,
} from '../../server-connection';
import {
	DesktopWindowUpdate,
	type DesktopWindowUpdateFocus,
	type DesktopWindowUpdatePort,
} from '../DesktopWindowUpdate';

const ROOT = 'C:\\Programs\\Orchbee\\desktop';
const PLACE = DesktopRelaunchPlaceSchema.parse({
	kind: 'workspace',
	workspaceId: '0123456789abcdef0123456789abcdef',
});
/** A product terminal's identity, as `status server` lists one left on an older Host. */
const TERMINAL = '0123456789abcdef0123456789abcdef';

function fakePort() {
	let receive: ((event: { readonly data: unknown }) => void) | undefined;
	let focused = false;
	const focusListeners = new Set<() => void>();
	const sent: DesktopWindowUpdateMainMessage[] = [];
	const port: DesktopWindowUpdatePort = {
		close: vi.fn<() => void>(),
		on: (_event, listener) => {
			receive = listener;
		},
		postMessage: (message) => sent.push(message),
		start: vi.fn<() => void>(),
	};
	const focus: DesktopWindowUpdateFocus = {
		isFocused: () => focused,
		onFocus: (listener) => {
			focusListeners.add(listener);
			return () => focusListeners.delete(listener);
		},
	};
	return {
		focus,
		gainFocus: () => {
			focused = true;
			for (const listener of focusListeners) listener();
		},
		confirmHostReplacement: () =>
			receive?.({
				data: { confirmed: true, type: 'desktop-window-update-host-replacement-answer' },
			}),
		placeReply: (requestId: string, place: DesktopRelaunchPlace | null) =>
			receive?.({ data: { place, requestId, type: 'desktop-window-update-place' } }),
		port,
		refresh: () => receive?.({ data: { type: 'desktop-window-update-refresh' } }),
		request: (version: string, place: DesktopRelaunchPlace | null = null) =>
			receive?.({ data: { place, type: 'desktop-window-update-requested', version } }),
		sent,
	};
}

/** The request id of the place request a document was sent. */
function requestIdOf(sent: readonly DesktopWindowUpdateMainMessage[]): string {
	const request = sent.find((message) => message.type === 'desktop-window-update-place-requested');
	if (request?.type !== 'desktop-window-update-place-requested') {
		throw new Error('No place request was sent.');
	}
	return request.requestId;
}

/** A window without unsaved edits, which leaves unasked. */
const NOTHING_UNSAVED = { askToLeave: () => Promise.resolve(true), stay: () => undefined };

function stopNothing(): Promise<boolean> {
	return Promise.resolve(false);
}

/** What the new version's Client does where a Session restart is not run: macOS's answer. */
function restartAsBefore(
	_root: string,
	_version: string,
	{ joins }: UpdateRestartRequest,
): Promise<UpdateRestart> {
	return Promise.resolve(joins ? 'not-needed' : 'failed');
}

/** A Session as new as this window, which moves nothing. */
function restartNothing(): Promise<UpdateRestart> {
	return Promise.resolve('not-needed');
}

/** A Session with no terminal on a Terminal Host older than its Worker. */
function noMoves(): Promise<SessionMoves | undefined> {
	return Promise.resolve(null);
}

/** A start answer from a Session that runs `sessionVersion`. */
function runs(sessionVersion: string): ServerStartAnswer {
	return { ...started([]), sessionVersion };
}

function started(negotiatedCapabilities: readonly string[]): ServerStartAnswer {
	return {
		negotiatedCapabilities,
		restore: { kind: 'intact' },
		session: null,
		sessionVersion: null,
	};
}

function create(options: {
	readonly active: string | null;
	readonly askToLeave?: () => Promise<boolean>;
	readonly readSessionMoves?: () => Promise<SessionMoves | undefined>;
	readonly restartForVersion?: (
		root: string,
		version: string,
		request: UpdateRestartRequest,
		onMachines: (pending: number) => void,
	) => Promise<UpdateRestart>;
	readonly restartSession?: (request: UpdateRestartRequest) => Promise<UpdateRestart>;
	readonly startVersionClient?: (root: string, version: string) => Promise<ServerStartAnswer>;
	readonly stopSession?: () => Promise<boolean>;
}) {
	let active = options.active;
	let changed: (() => void) | undefined;
	const onJoinable = vi.fn<(version: string, place: DesktopRelaunchPlace | null) => Promise<void>>(
		() => Promise.resolve(),
	);
	const startVersionClient = vi.fn<(root: string, version: string) => Promise<ServerStartAnswer>>(
		options.startVersionClient ?? (() => Promise.resolve(started([]))),
	);
	const stay = vi.fn<() => void>();
	const update = new DesktopWindowUpdate({
		...NOTHING_UNSAVED,
		askToLeave: options.askToLeave ?? (() => Promise.resolve(true)),
		desktopRoot: ROOT,
		fallbackFrom: null,
		onJoinable,
		ownVersion: '0.2.0',
		readPointer: () => Promise.resolve(active),
		readSessionMoves: options.readSessionMoves ?? noMoves,
		recordEvent: () => undefined,
		restartForVersion: options.restartForVersion ?? restartAsBefore,
		restartSession: options.restartSession ?? restartNothing,
		stay,
		stopSession: options.stopSession ?? stopNothing,
		startVersionClient,
		watchPointer: (_root, onChange) => {
			changed = onChange;
			return () => undefined;
		},
	});
	update.start();
	return {
		movePointer: (version: string | null) => {
			active = version;
			changed?.();
		},
		onJoinable,
		startVersionClient,
		stay,
		update,
	};
}

async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('DesktopWindowUpdate', () => {
	it('offers each document the newer window version, and follows the pointer as it moves', async () => {
		const { movePointer, update } = create({ active: '0.3.0' });
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		expect(document.sent).toEqual([
			{ offer: { kind: 'window', version: '0.3.0' }, type: 'desktop-window-update-offered' },
		]);
		movePointer('0.2.0');
		await settle();
		expect(document.sent.at(-1)).toEqual({ offer: null, type: 'desktop-window-update-offered' });
	});

	it('says the update waits when the new version cannot join this Session', async () => {
		const { onJoinable, startVersionClient, update } = create({
			active: '0.3.0',
			startVersionClient: () => Promise.resolve(started(['agent-input-area'])),
		});
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		document.request('0.3.0');
		await settle();
		expect(startVersionClient).toHaveBeenCalledWith(ROOT, '0.3.0');
		expect(document.sent.at(-1)).toEqual({ type: 'desktop-window-update-waiting' });
		expect(onJoinable).not.toHaveBeenCalled();
	});

	it('switches only when the new version negotiates the compatibility window', async () => {
		const { onJoinable, update } = create({
			active: '0.3.0',
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
		});
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		document.request('0.3.0', PLACE);
		await settle();
		expect(onJoinable).toHaveBeenCalledWith('0.3.0', PLACE);
		expect(document.sent).not.toContainEqual({ type: 'desktop-window-update-waiting' });
	});

	it('switches once the new version restarted a Session it could not join', async () => {
		const restartForVersion = vi.fn<
			(
				root: string,
				version: string,
				request: UpdateRestartRequest,
				onMachines: (pending: number) => void,
			) => Promise<UpdateRestart>
		>(() => Promise.resolve('restarted'));
		const { onJoinable, update } = create({
			active: '0.3.0',
			restartForVersion,
			startVersionClient: () => Promise.resolve(started([])),
		});
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		document.request('0.3.0', PLACE);
		await settle();
		expect(restartForVersion).toHaveBeenCalledWith(
			ROOT,
			'0.3.0',
			{ joins: false, sessionOlder: false },
			expect.any(Function),
		);
		expect(onJoinable).toHaveBeenCalledWith('0.3.0', PLACE);
	});

	it('asks about unsaved edits before it prepares anything, and a cancel says and starts nothing', async () => {
		const { onJoinable, startVersionClient, update } = create({
			active: '0.3.0',
			askToLeave: () => Promise.resolve(false),
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
		});
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		const offered = [...document.sent];
		document.request('0.3.0', PLACE);
		await settle();
		expect(await update.switchIfOffered(() => PLACE)).toBe(false);
		expect(startVersionClient).not.toHaveBeenCalled();
		expect(onJoinable).not.toHaveBeenCalled();
		expect(document.sent).toEqual(offered);
	});

	it('starts no launcher once edits made while it prepared hold the switch', async () => {
		const answers = [true, false];
		const { onJoinable, stay, update } = create({
			active: '0.3.0',
			askToLeave: () => Promise.resolve(answers.shift() ?? false),
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
		});
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		const offered = [...document.sent];
		document.request('0.3.0', PLACE);
		await settle();
		expect(onJoinable).not.toHaveBeenCalled();
		expect(document.sent).toEqual(offered);
		// The window stays, so its next leave asks about the edits the person let go before.
		expect(stay).toHaveBeenCalledOnce();
	});

	it('stops the Session for a new Terminal Host only once unsaved edits let it', async () => {
		let leaves = true;
		const stopSession = vi.fn<() => Promise<boolean>>(() => Promise.resolve(false));
		const { stay, update } = create({
			active: '0.3.0',
			askToLeave: () => Promise.resolve(leaves),
			restartForVersion: () => Promise.resolve('host-required'),
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
			stopSession,
		});
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		const replace = async (): Promise<void> => {
			leaves = true;
			document.request('0.3.0');
			await settle();
		};
		await replace();
		leaves = false;
		document.confirmHostReplacement();
		await settle();
		expect(stopSession).not.toHaveBeenCalled();
		await replace();
		stay.mockClear();
		document.confirmHostReplacement();
		await settle();
		// A stop that failed keeps the window, so its next leave asks again.
		expect([stopSession.mock.calls.length, stay.mock.calls.length]).toEqual([1, 1]);
		expect(document.sent.at(-1)).toEqual({ type: 'desktop-window-update-waiting' });
	});

	it('ignores a request for anything but the current offer, and one made while a check runs', async () => {
		let finish: ((answer: ServerStartAnswer) => void) | undefined;
		const { startVersionClient, update } = create({
			active: '0.3.0',
			startVersionClient: () =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		});
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		document.request('0.2.5');
		document.request('0.3.0');
		document.request('0.3.0');
		await settle();
		expect(startVersionClient).toHaveBeenCalledOnce();
		finish?.(started([]));
		await settle();
		expect(
			document.sent.filter((message) => message.type === 'desktop-window-update-waiting'),
		).toHaveLength(1);
	});

	it('follows a window store that appears after start once a document is served', async () => {
		let active: string | null = null;
		let changed: (() => void) | undefined;
		let watchable = false;
		const update = new DesktopWindowUpdate({
			...NOTHING_UNSAVED,
			desktopRoot: ROOT,
			fallbackFrom: null,
			onJoinable: () => Promise.resolve(),
			ownVersion: '0.2.0',
			readPointer: () => Promise.resolve(active),
			readSessionMoves: noMoves,
			recordEvent: () => undefined,
			restartForVersion: restartAsBefore,
			restartSession: restartNothing,
			stopSession: stopNothing,
			startVersionClient: () => Promise.resolve(started([])),
			watchPointer: (_root, onChange) => {
				if (!watchable) return null;
				changed = onChange;
				return () => undefined;
			},
		});
		update.start();
		await settle();
		watchable = true;
		const document = fakePort();
		update.serve(document.port, document.focus);
		active = '0.3.0';
		changed?.();
		await settle();
		expect(document.sent.at(-1)).toEqual({
			offer: { kind: 'window', version: '0.3.0' },
			type: 'desktop-window-update-offered',
		});
	});

	it('offers nothing and checks nothing outside a version folder', async () => {
		const readPointer = vi.fn<(root: string) => Promise<string | null>>(() =>
			Promise.resolve('0.3.0'),
		);
		const update = new DesktopWindowUpdate({
			...NOTHING_UNSAVED,
			desktopRoot: null,
			fallbackFrom: null,
			onJoinable: () => Promise.resolve(),
			ownVersion: '0.2.0',
			readPointer,
			readSessionMoves: noMoves,
			recordEvent: () => undefined,
			restartForVersion: restartAsBefore,
			restartSession: restartNothing,
			stopSession: stopNothing,
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
			watchPointer: () => () => undefined,
		});
		update.start();
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		document.request('0.3.0');
		await settle();
		expect(readPointer).not.toHaveBeenCalled();
		expect(document.sent).toEqual([{ offer: null, type: 'desktop-window-update-offered' }]);
	});

	it('tells the asking document when launching the newer window fails or rejects', async () => {
		for (const onJoinable of [
			() => Promise.resolve(false),
			() => Promise.reject(new Error('spawn-enoent')),
		]) {
			const update = new DesktopWindowUpdate({
				...NOTHING_UNSAVED,
				desktopRoot: ROOT,
				fallbackFrom: null,
				onJoinable,
				ownVersion: '0.2.0',
				readPointer: () => Promise.resolve('0.3.0'),
				readSessionMoves: noMoves,
				recordEvent: () => undefined,
				restartForVersion: restartAsBefore,
				restartSession: restartNothing,
				stopSession: stopNothing,
				startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
				watchPointer: () => () => undefined,
			});
			update.start();
			await settle();
			const document = fakePort();
			update.serve(document.port, document.focus);
			document.request('0.3.0', PLACE);
			await settle();
			expect(document.sent.at(-1)).toEqual({ type: 'desktop-window-update-failed' });
		}
	});

	it('refreshes the pointer from disk when a document reports an update check settled', async () => {
		let active: string | null = '0.2.0';
		const update = new DesktopWindowUpdate({
			...NOTHING_UNSAVED,
			desktopRoot: ROOT,
			fallbackFrom: null,
			onJoinable: () => Promise.resolve(),
			ownVersion: '0.2.0',
			readPointer: () => Promise.resolve(active),
			readSessionMoves: noMoves,
			recordEvent: () => undefined,
			restartForVersion: restartAsBefore,
			restartSession: restartNothing,
			stopSession: stopNothing,
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
			// Simulates OS `fs.watch` coalescing or missing the pointer rename.
			watchPointer: () => () => undefined,
		});
		update.start();
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		expect(document.sent).toEqual([{ offer: null, type: 'desktop-window-update-offered' }]);

		active = '0.3.0';
		document.refresh();
		await settle();
		expect(document.sent.at(-1)).toEqual({
			offer: { kind: 'window', version: '0.3.0' },
			type: 'desktop-window-update-offered',
		});
	});

	it('switches on switchIfOffered after refreshing from disk, and stays when not joinable or not offered', async () => {
		let active: string | null = '0.2.0';
		let joinable = false;
		let launcherStarts = true;
		const onJoinable = vi.fn<
			(version: string, place: DesktopRelaunchPlace | null) => Promise<boolean>
		>(() => Promise.resolve(launcherStarts));
		const update = new DesktopWindowUpdate({
			...NOTHING_UNSAVED,
			desktopRoot: ROOT,
			fallbackFrom: '0.2.5',
			onJoinable,
			ownVersion: '0.2.0',
			readPointer: () => Promise.resolve(active),
			readSessionMoves: noMoves,
			recordEvent: () => undefined,
			restartForVersion: restartAsBefore,
			restartSession: restartNothing,
			stopSession: stopNothing,
			startVersionClient: () =>
				Promise.resolve(started(joinable ? ['compatibility-window'] : ['agent-input-area'])),
			watchPointer: () => () => undefined,
		});
		update.start();
		await settle();

		// Up-to-date pointer: does not switch.
		expect(await update.switchIfOffered()).toBe(false);
		expect(onJoinable).not.toHaveBeenCalled();

		// Fallback version: never offered or switched to.
		active = '0.2.5';
		expect(await update.switchIfOffered()).toBe(false);
		expect(onJoinable).not.toHaveBeenCalled();

		// Newer version on disk before fs.watch fires, but Session lacks compatibility-window: stays.
		active = '0.3.0';
		expect(await update.switchIfOffered()).toBe(false);
		expect(onJoinable).not.toHaveBeenCalled();

		// Joinable, but launcher failed to start: reports false so caller focuses existing window.
		joinable = true;
		launcherStarts = false;
		expect(await update.switchIfOffered(() => PLACE)).toBe(false);
		expect(onJoinable).toHaveBeenCalledWith('0.3.0', PLACE);

		// Joinable and launcher starts: reports true.
		launcherStarts = true;
		expect(await update.switchIfOffered(() => PLACE)).toBe(true);
		expect(onJoinable).toHaveBeenLastCalledWith('0.3.0', PLACE);
	});

	it('asks the focused document for its place and resolves with the place it answers with', async () => {
		const { update } = create({ active: '0.2.0' });
		const elsewhere = fakePort();
		const focused = fakePort();
		update.serve(elsewhere.port, elsewhere.focus);
		update.serve(focused.port, focused.focus);
		focused.gainFocus();
		const asked = update.askPlace();
		focused.placeReply(requestIdOf(focused.sent), PLACE);
		expect(await asked).toEqual(PLACE);
		expect(elsewhere.sent.map((message) => message.type)).not.toContain(
			'desktop-window-update-place-requested',
		);
	});

	it('resolves with no place when the asked document does not reply within a second', async () => {
		vi.useFakeTimers();
		try {
			const { update } = create({ active: '0.2.0' });
			const document = fakePort();
			update.serve(document.port, document.focus);
			document.gainFocus();
			const asked = update.askPlace();
			await vi.advanceTimersByTimeAsync(1_000);
			expect(await asked).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('resolves with no place when the reply names another request', async () => {
		const { update } = create({ active: '0.2.0' });
		const document = fakePort();
		update.serve(document.port, document.focus);
		document.gainFocus();
		const asked = update.askPlace();
		document.placeReply('another-request', PLACE);
		expect(await asked).toBeNull();
	});

	it('names the terminals left once moves ended at its version, with no Update and no restart for them', async () => {
		const restartSession = vi.fn<(request: UpdateRestartRequest) => Promise<UpdateRestart>>(() =>
			Promise.resolve('restarted'),
		);
		const restartForVersion = vi.fn<typeof restartAsBefore>(restartAsBefore);
		const { update } = create({
			active: '0.2.0',
			readSessionMoves: () =>
				Promise.resolve({ kind: 'ended', terminalIds: [TERMINAL], version: '0.1.0' }),
			restartForVersion,
			restartSession,
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await update.moveSession(runs('0.2.0'));
		await settle();
		const left = {
			offer: {
				hostVersion: '0.1.0',
				kind: 'terminals-left',
				terminalIds: [TERMINAL],
				version: '0.2.0',
			},
			type: 'desktop-window-update-offered',
		};
		expect(document.sent.at(-1)).toEqual(left);
		// Another document's connect keeps them instead of withdrawing and naming them again.
		const sent = document.sent.length;
		await update.moveSession(runs('0.2.0'));
		await settle();
		expect(document.sent).toHaveLength(sent);
		// A request naming the version, as Update would send, restarts nothing: the loop this ends.
		document.request('0.2.0');
		await settle();
		expect(restartSession).not.toHaveBeenCalled();
		expect(restartForVersion).not.toHaveBeenCalled();
		expect(document.sent.at(-1)).toEqual(left);
	});

	it('withdraws the terminals left once moves run again, and reads again after the page restarted them', async () => {
		vi.useFakeTimers();
		try {
			const reads: (SessionMoves | undefined)[] = [
				{ kind: 'ended', terminalIds: [TERMINAL], version: '0.1.0' },
				{ kind: 'running' },
				undefined,
				{ kind: 'ended', terminalIds: [TERMINAL], version: '0.1.0' },
				null,
			];
			let next = 0;
			const readSessionMoves = vi.fn<() => Promise<SessionMoves | undefined>>(() =>
				Promise.resolve(next < reads.length ? reads[next++] : null),
			);
			const { update } = create({ active: null, readSessionMoves });
			const document = fakePort();
			update.serve(document.port, document.focus);
			await update.moveSession(runs('0.2.0'));
			await vi.advanceTimersByTimeAsync(0);
			expect(document.sent.at(-1)).toMatchObject({ offer: { kind: 'terminals-left' } });
			await update.moveSession(runs('0.2.0'));
			await vi.advanceTimersByTimeAsync(60_000);
			expect(document.sent.at(-2)).toEqual({ offer: null, type: 'desktop-window-update-offered' });
			expect(document.sent.at(-1)).toMatchObject({ offer: { kind: 'terminals-left' } });
			document.refresh();
			await vi.advanceTimersByTimeAsync(0);
			expect(document.sent.at(-1)).toEqual({ offer: null, type: 'desktop-window-update-offered' });
			expect(readSessionMoves).toHaveBeenCalledTimes(5);
		} finally {
			vi.useRealTimers();
		}
	});

	it('offers no move once a connect finds the Session newer, whatever the earlier move answers late', async () => {
		let answer: ((restart: UpdateRestart) => void) | undefined;
		const restartSession = vi.fn<(request: UpdateRestartRequest) => Promise<UpdateRestart>>(
			() =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		);
		const { update } = create({ active: null, restartSession });
		const document = fakePort();
		update.serve(document.port, document.focus);
		void update.moveSession(runs('0.1.0'));
		await settle();
		expect(document.sent.at(-1)).toMatchObject({ offer: { kind: 'session', state: 'updating' } });
		// Another Client moved the Session onto a newer version, which this window joined.
		void update.moveSession(runs('0.3.0'));
		answer?.({ kind: 'refused', reason: 'other' });
		await settle();
		expect(document.sent.at(-1)).toEqual({ offer: null, type: 'desktop-window-update-offered' });
		// So no Update is offered that would move the Session back.
		document.request('0.2.0');
		await settle();
		expect(restartSession).toHaveBeenCalledTimes(1);
	});
});
