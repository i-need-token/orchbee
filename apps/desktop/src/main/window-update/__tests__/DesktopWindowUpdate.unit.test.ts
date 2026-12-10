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
	type DesktopWindowUpdateOptions,
	type DesktopWindowUpdatePort,
} from '../DesktopWindowUpdate';
import type { WindowStoreReading } from '../window-update-offer';

const ROOT = 'C:\\Programs\\Orchbee\\desktop';
const PLACE = DesktopRelaunchPlaceSchema.parse({
	kind: 'workspace',
	workspaceId: '0123456789abcdef0123456789abcdef',
});
/** A product terminal's identity, as `status server` lists one left on an older Host. */
const TERMINAL = '0123456789abcdef0123456789abcdef';

type RestartForVersion = DesktopWindowUpdateOptions['restartForVersion'];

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
		answerHostReplacement: (confirmed: boolean) =>
			receive?.({ data: { confirmed, type: 'desktop-window-update-host-replacement-answer' } }),
		placeReply: (requestId: string, place: DesktopRelaunchPlace | null) =>
			receive?.({ data: { place, requestId, type: 'desktop-window-update-place' } }),
		port,
		refresh: () => receive?.({ data: { type: 'desktop-window-update-refresh' } }),
		request: (version: string, place: DesktopRelaunchPlace | null = null) =>
			receive?.({ data: { place, type: 'desktop-window-update-requested', version } }),
		sent,
	};
}

/** The request id of the latest place request a document was sent. */
function requestIdOf(sent: readonly DesktopWindowUpdateMainMessage[]): string {
	const request = [...sent]
		.reverse()
		.find((message) => message.type === 'desktop-window-update-place-requested');
	if (request?.type !== 'desktop-window-update-place-requested') {
		throw new Error('No place request was sent.');
	}
	return request.requestId;
}

/** What the new version's Client does where a Session restart is not run: macOS's answer. */
function restartAsBefore(
	_root: string,
	_version: string,
	{ joins }: UpdateRestartRequest,
): Promise<UpdateRestart> {
	return Promise.resolve(joins ? 'not-needed' : 'failed');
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

/** The store as this window, on 0.2.0, reads it: nothing newer, unless named. */
function storeOf(overrides: Partial<WindowStoreReading> = {}): WindowStoreReading {
	return {
		activeRuntime: '0.2.0',
		activeWindow: '0.2.0',
		held: [],
		holdsOwn: true,
		ready: null,
		...overrides,
	};
}

/** A window on 0.2.0 without unsaved edits, whose Session needs nothing. */
function options(overrides: Partial<DesktopWindowUpdateOptions> = {}): DesktopWindowUpdateOptions {
	return {
		askToLeave: () => Promise.resolve(true),
		desktopRoot: ROOT,
		fallbackFrom: null,
		holdsEdits: () => false,
		installReady: () => Promise.resolve(false),
		olderSessionStop: {
			locateClient: () => Promise.resolve(null),
			openConsole: () => Promise.resolve({ kind: 'opened' }),
			readEnded: () => Promise.resolve(false),
		},
		onJoinable: () => Promise.resolve(),
		ownVersion: '0.2.0',
		readSessionMoves: noMoves,
		readSessionVersion: () => Promise.resolve(undefined),
		readStore: () => Promise.resolve(storeOf()),
		recordEvent: () => undefined,
		restartForVersion: restartAsBefore,
		restartSession: () => Promise.resolve('not-needed'),
		startVersionClient: () => Promise.resolve(started([])),
		stay: () => undefined,
		stopSession: () => Promise.resolve(false),
		watchStore: () => () => undefined,
		...overrides,
	};
}

/** A started window whose store reads `store` until `setStore` changes it, as a watch reports. */
function create(
	overrides: Partial<DesktopWindowUpdateOptions> & {
		readonly store?: Partial<WindowStoreReading>;
	} = {},
) {
	const { store, ...rest } = overrides;
	let reading = storeOf(store);
	let changed: (() => void) | undefined;
	const askToLeave = vi.fn<() => Promise<boolean>>(
		rest.askToLeave ?? (() => Promise.resolve(true)),
	);
	const installReady = vi.fn<DesktopWindowUpdateOptions['installReady']>(
		rest.installReady ?? (() => Promise.resolve(false)),
	);
	const onJoinable = vi.fn<DesktopWindowUpdateOptions['onJoinable']>(
		rest.onJoinable ?? (() => Promise.resolve()),
	);
	const restartForVersion = vi.fn<RestartForVersion>(rest.restartForVersion ?? restartAsBefore);
	const startVersionClient = vi.fn<DesktopWindowUpdateOptions['startVersionClient']>(
		rest.startVersionClient ?? (() => Promise.resolve(started([]))),
	);
	const stopSession = vi.fn<() => Promise<boolean>>(
		rest.stopSession ?? (() => Promise.resolve(false)),
	);
	const stay = vi.fn<() => void>();
	const update = new DesktopWindowUpdate(
		options({
			...rest,
			askToLeave,
			installReady,
			onJoinable,
			readStore: () => Promise.resolve(reading),
			restartForVersion,
			startVersionClient,
			stay,
			stopSession,
			watchStore: (_root, onChange) => {
				changed = onChange;
				return () => undefined;
			},
		}),
	);
	update.start();
	return {
		askToLeave,
		installReady,
		onJoinable,
		restartForVersion,
		setStore: (next: Partial<WindowStoreReading>) => {
			reading = storeOf(next);
			changed?.();
		},
		startVersionClient,
		stay,
		stopSession,
		update,
	};
}

async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 0));
}

async function withFakeTimers(test: () => Promise<void>): Promise<void> {
	vi.useFakeTimers();
	try {
		await test();
	} finally {
		vi.useRealTimers();
	}
}

describe('DesktopWindowUpdate', () => {
	it('switches by itself once the store names a newer window version that joins the Session', async () => {
		const { onJoinable, restartForVersion, setStore, update } = create({
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		setStore({ activeRuntime: '0.3.0', activeWindow: '0.3.0' });
		await settle();
		// A switch the window makes by itself offers no Update while it runs.
		expect(document.sent).not.toContainEqual({
			offer: { kind: 'window', version: '0.3.0' },
			type: 'desktop-window-update-offered',
		});
		document.placeReply(requestIdOf(document.sent), PLACE);
		await settle();
		expect(onJoinable).toHaveBeenCalledWith('0.3.0', PLACE);
		// Joined as it runs, the Session needs nothing before the switch.
		expect(restartForVersion).not.toHaveBeenCalled();
	});

	it('holds a switch nobody asked for while the page holds unsaved edits, and tries again later', async () => {
		await withFakeTimers(async () => {
			let edits = true;
			const { onJoinable, startVersionClient } = create({
				holdsEdits: () => edits,
				startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
				store: { activeRuntime: '0.3.0', activeWindow: '0.3.0' },
			});
			await vi.advanceTimersByTimeAsync(0);
			expect(startVersionClient).not.toHaveBeenCalled();
			edits = false;
			await vi.advanceTimersByTimeAsync(15_000);
			expect(onJoinable).toHaveBeenCalledWith('0.3.0', null);
		});
	});

	it('says why a switch waits on the Session restart, which a Server of 0.1.0-beta.30 leaves to Update, and tries it again after a reconnect', async () => {
		const { onJoinable, restartForVersion, setStore, update } = create({
			restartForVersion: () => Promise.resolve({ kind: 'refused', reason: 'clients' }),
			startVersionClient: () => Promise.resolve(runs('0.1.0-beta.30')),
			store: { activeRuntime: '0.3.0', activeWindow: '0.3.0' },
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		expect(restartForVersion).toHaveBeenCalledWith(
			ROOT,
			'0.3.0',
			{ joins: false, sessionOlder: false },
			expect.any(Function),
		);
		expect(document.sent).toContainEqual({
			movesItself: false,
			reason: 'clients',
			type: 'desktop-window-update-waiting',
		});
		setStore({ activeRuntime: '0.3.0', activeWindow: '0.3.0' });
		await settle();
		expect(restartForVersion).toHaveBeenCalledOnce();
		await update.moveSession(runs('0.2.0'));
		await settle();
		expect(restartForVersion).toHaveBeenCalledTimes(2);
		expect(onJoinable).not.toHaveBeenCalled();
	});

	it('offers the staged ready version, and a click installs it through the active Client, after which the window switches', async () => {
		const harness = create({
			installReady: () => {
				harness.setStore({ activeRuntime: '0.3.0', activeWindow: '0.3.0' });
				return Promise.resolve(true);
			},
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
			store: { ready: '0.3.0' },
		});
		const { askToLeave, installReady, onJoinable, update } = harness;
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		expect(document.sent.at(-1)).toEqual({
			offer: { kind: 'install', version: '0.3.0' },
			type: 'desktop-window-update-offered',
		});
		document.request('0.3.0');
		await settle();
		expect(installReady).toHaveBeenCalledWith('0.2.0', '0.3.0');
		expect(document.sent).toContainEqual({
			state: 'installing',
			type: 'desktop-window-update-install',
		});
		expect(document.sent).toContainEqual({
			state: 'installed',
			type: 'desktop-window-update-install',
		});
		document.placeReply(requestIdOf(document.sent), PLACE);
		await settle();
		// The switch the click asked for asks about unsaved edits first.
		expect(askToLeave).toHaveBeenCalled();
		expect(onJoinable).toHaveBeenCalledWith('0.3.0', PLACE);
	});

	it('says a failed install and switches nowhere, and a cancelled switch starts nothing', async () => {
		const failed = create({ store: { ready: '0.3.0' } });
		const document = fakePort();
		failed.update.serve(document.port, document.focus);
		await settle();
		document.request('0.3.0');
		await settle();
		expect(document.sent.at(-1)).toEqual({
			state: 'failed',
			type: 'desktop-window-update-install',
		});
		expect(failed.startVersionClient).not.toHaveBeenCalled();

		const cancelled = create({
			askToLeave: () => Promise.resolve(false),
			installReady: () => {
				cancelled.setStore({ activeRuntime: '0.3.0', activeWindow: '0.3.0' });
				return Promise.resolve(true);
			},
			store: { ready: '0.3.0' },
		});
		const asking = fakePort();
		cancelled.update.serve(asking.port, asking.focus);
		await settle();
		asking.request('0.3.0');
		await settle();
		expect(cancelled.startVersionClient).not.toHaveBeenCalled();
		expect(cancelled.onJoinable).not.toHaveBeenCalled();
		// The window stays, so its next leave asks about the edits again.
		expect(cancelled.stay).toHaveBeenCalled();
	});

	it('ignores a request for anything but the current offer, and one made while a click runs', async () => {
		let finish: ((installed: boolean) => void) | undefined;
		const { installReady, update } = create({
			installReady: () =>
				new Promise((resolve) => {
					finish = resolve;
				}),
			store: { ready: '0.3.0' },
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		document.request('0.2.5');
		document.request('0.3.0');
		document.request('0.3.0');
		await settle();
		expect(installReady).toHaveBeenCalledOnce();
		finish?.(false);
		await settle();
	});

	it('never offers or switches to a held version', async () => {
		const { startVersionClient, update } = create({
			store: {
				activeRuntime: '0.2.0',
				activeWindow: '0.3.0',
				held: ['0.3.0', '0.4.0'],
				ready: '0.4.0',
			},
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		expect(document.sent).toEqual([{ offer: null, type: 'desktop-window-update-offered' }]);
		expect(startVersionClient).not.toHaveBeenCalled();
	});

	it('moves an older Session onto its own version, after a connect or a refused start, only while the store neither holds it back nor names a newer one', async () => {
		const tooOld: ServerStartAnswer = {
			...started([]),
			restore: {
				kind: 'refused',
				refusal: { desktopVersion: '0.2.0', reason: 'session-too-old', sessionVersion: '0.1.0' },
			},
		};
		for (const store of [
			{ activeRuntime: '0.1.0', activeWindow: '0.1.0', held: ['0.2.0'] },
			{ activeRuntime: '0.3.0', activeWindow: '0.3.0' },
		]) {
			const restartSession = vi.fn<DesktopWindowUpdateOptions['restartSession']>(() =>
				Promise.resolve('restarted'),
			);
			const { update } = create({
				restartForVersion: () => Promise.resolve({ kind: 'refused', reason: 'clients' }),
				restartSession,
				store,
			});
			await settle();
			await update.moveSession(runs('0.1.0'));
			await settle();
			await expect(update.recoverRefusedStart(tooOld)).resolves.toBe('refused');
			expect(restartSession).not.toHaveBeenCalled();
		}
		const restartSession = vi.fn<DesktopWindowUpdateOptions['restartSession']>(() =>
			Promise.resolve('restarted'),
		);
		const { update } = create({ restartSession });
		await settle();
		await update.moveSession(runs('0.1.0'));
		expect(restartSession).toHaveBeenCalledOnce();
		await expect(update.recoverRefusedStart(tooOld)).resolves.toBe('again');
		expect(restartSession).toHaveBeenCalledTimes(2);
	});

	it('decides again once the person confirms restarting every terminal, and stops the Session only while that still holds', async () => {
		for (const [second, stops] of [
			['not-needed', 0],
			['host-required', 1],
		] as const) {
			const answers: UpdateRestart[] = ['host-required', second];
			const { onJoinable, stopSession, update } = create({
				restartForVersion: () => Promise.resolve(answers.shift() ?? 'host-required'),
				stopSession: () => Promise.resolve(true),
				store: { activeRuntime: '0.3.0', activeWindow: '0.3.0' },
			});
			const document = fakePort();
			update.serve(document.port, document.focus);
			await settle();
			expect(document.sent).toContainEqual({ type: 'desktop-window-update-host-replacement' });
			document.answerHostReplacement(true);
			await settle();
			expect(stopSession).toHaveBeenCalledTimes(stops);
			expect(onJoinable).toHaveBeenCalledWith('0.3.0', null);
		}
	});

	it('stops nothing for a confirmed Host replacement once unsaved edits hold the window', async () => {
		let leaves = true;
		const { stay, stopSession, update } = create({
			askToLeave: () => Promise.resolve(leaves),
			restartForVersion: () => Promise.resolve('host-required'),
			stopSession: () => Promise.resolve(true),
			store: { activeRuntime: '0.3.0', activeWindow: '0.3.0' },
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		leaves = false;
		document.answerHostReplacement(true);
		await settle();
		expect(stopSession).not.toHaveBeenCalled();
		expect(stay).toHaveBeenCalled();
	});

	it('withdraws an open Host replacement question once the Session runs the version, then switches by itself', async () => {
		await withFakeTimers(async () => {
			let sessionVersion = '0.2.0';
			const answers: UpdateRestart[] = ['host-required', 'not-needed'];
			const { onJoinable, stopSession, update } = create({
				readSessionVersion: () => Promise.resolve(sessionVersion),
				restartForVersion: () => Promise.resolve(answers.shift() ?? 'host-required'),
				store: { activeRuntime: '0.3.0', activeWindow: '0.3.0' },
			});
			const document = fakePort();
			update.serve(document.port, document.focus);
			await vi.advanceTimersByTimeAsync(0);
			expect(document.sent).toContainEqual({ type: 'desktop-window-update-host-replacement' });
			await vi.advanceTimersByTimeAsync(10_000);
			const withdrawn = { type: 'desktop-window-update-host-replacement-withdrawn' };
			expect(document.sent).not.toContainEqual(withdrawn);
			sessionVersion = '0.3.0';
			await vi.advanceTimersByTimeAsync(10_000);
			expect(document.sent).toContainEqual(withdrawn);
			await vi.advanceTimersByTimeAsync(1_000);
			expect(onJoinable).toHaveBeenCalledWith('0.3.0', null);
			expect(stopSession).not.toHaveBeenCalled();
		});
	});

	it('words a Session move that waits by its reason, which a Server after 0.1.0-beta.30 ends by itself', async () => {
		const { update } = create({
			restartSession: () => Promise.resolve({ kind: 'refused', reason: 'busy' }),
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		await update.moveSession(runs('0.1.0'));
		await settle();
		expect(document.sent.at(-1)).toEqual({
			offer: {
				kind: 'session',
				movesItself: true,
				sessionVersion: '0.1.0',
				state: 'busy',
				version: '0.2.0',
			},
			type: 'desktop-window-update-offered',
		});
	});

	it('watches the store again after its watch failed, waiting longer after each failure', async () => {
		await withFakeTimers(async () => {
			const failures: (() => void)[] = [];
			const watchStore = vi.fn<DesktopWindowUpdateOptions['watchStore']>(
				(_root, _onChange, onError) => {
					failures.push(onError);
					return () => undefined;
				},
			);
			const update = new DesktopWindowUpdate(options({ watchStore }));
			update.start();
			failures.at(-1)?.();
			await vi.advanceTimersByTimeAsync(1_999);
			expect(watchStore).toHaveBeenCalledOnce();
			await vi.advanceTimersByTimeAsync(1);
			expect(watchStore).toHaveBeenCalledTimes(2);
			failures.at(-1)?.();
			await vi.advanceTimersByTimeAsync(3_999);
			expect(watchStore).toHaveBeenCalledTimes(2);
			await vi.advanceTimersByTimeAsync(1);
			expect(watchStore).toHaveBeenCalledTimes(3);
			update.dispose();
		});
	});

	it('reads the moves off older Hosts every two seconds for three minutes, then every fifteen, up to twelve minutes', async () => {
		await withFakeTimers(async () => {
			const readSessionMoves = vi.fn<() => Promise<SessionMoves | undefined>>(() =>
				Promise.resolve({ kind: 'running' }),
			);
			const { update } = create({ readSessionMoves });
			await update.moveSession(runs('0.2.0'));
			await vi.advanceTimersByTimeAsync(10_000);
			expect(readSessionMoves).toHaveBeenCalledTimes(6);
			await vi.advanceTimersByTimeAsync(190_000);
			const slow = readSessionMoves.mock.calls.length;
			await vi.advanceTimersByTimeAsync(15_000);
			expect(readSessionMoves).toHaveBeenCalledTimes(slow + 1);
			await vi.advanceTimersByTimeAsync(600_000);
			const ended = readSessionMoves.mock.calls.length;
			await vi.advanceTimersByTimeAsync(60_000);
			expect(readSessionMoves).toHaveBeenCalledTimes(ended);
		});
	});

	it('follows a window store that appears after start once a document is served', async () => {
		let reading = storeOf();
		let changed: (() => void) | undefined;
		let watchable = false;
		const update = new DesktopWindowUpdate(
			options({
				readStore: () => Promise.resolve(reading),
				watchStore: (_root, onChange) => {
					if (!watchable) return null;
					changed = onChange;
					return () => undefined;
				},
			}),
		);
		update.start();
		await settle();
		watchable = true;
		const document = fakePort();
		update.serve(document.port, document.focus);
		reading = storeOf({ ready: '0.3.0' });
		changed?.();
		await settle();
		expect(document.sent.at(-1)).toEqual({
			offer: { kind: 'install', version: '0.3.0' },
			type: 'desktop-window-update-offered',
		});
		update.dispose();
	});

	it('offers nothing and checks nothing outside a version folder', async () => {
		const readStore = vi.fn<DesktopWindowUpdateOptions['readStore']>(() =>
			Promise.resolve(storeOf({ activeWindow: '0.3.0', ready: '0.4.0' })),
		);
		const update = new DesktopWindowUpdate(options({ desktopRoot: null, readStore }));
		update.start();
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		document.request('0.3.0');
		await settle();
		expect(readStore).not.toHaveBeenCalled();
		expect(document.sent).toEqual([{ offer: null, type: 'desktop-window-update-offered' }]);
	});

	it('tells every document when launching the newer window fails or rejects', async () => {
		for (const onJoinable of [
			() => Promise.resolve(false),
			() => Promise.reject(new Error('spawn-enoent')),
		]) {
			const update = new DesktopWindowUpdate(
				options({
					onJoinable,
					readStore: () =>
						Promise.resolve(storeOf({ activeRuntime: '0.3.0', activeWindow: '0.3.0' })),
					startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
				}),
			);
			const document = fakePort();
			update.serve(document.port, document.focus);
			await settle();
			document.placeReply(requestIdOf(document.sent), null);
			await settle();
			// Update offers the switch that failed, which a press tries again.
			expect(document.sent.slice(-2)).toEqual([
				{ sessionStopped: false, type: 'desktop-window-update-failed' },
				{ offer: { kind: 'window', version: '0.3.0' }, type: 'desktop-window-update-offered' },
			]);
		}
	});

	it('refreshes the store from disk when a document reports an update check settled', async () => {
		let reading = storeOf();
		// The watch never fires, as when the system coalesces or misses a rename.
		const update = new DesktopWindowUpdate(options({ readStore: () => Promise.resolve(reading) }));
		update.start();
		await settle();
		const document = fakePort();
		update.serve(document.port, document.focus);
		expect(document.sent).toEqual([{ offer: null, type: 'desktop-window-update-offered' }]);

		reading = storeOf({ ready: '0.3.0' });
		document.refresh();
		await settle();
		expect(document.sent.at(-1)).toEqual({
			offer: { kind: 'install', version: '0.3.0' },
			type: 'desktop-window-update-offered',
		});
	});

	it('switches on switchIfOffered after refreshing from disk, and stays when not joinable or not offered', async () => {
		let reading = storeOf();
		let joinable = false;
		let launcherStarts = true;
		const onJoinable = vi.fn<DesktopWindowUpdateOptions['onJoinable']>(() =>
			Promise.resolve(launcherStarts),
		);
		const update = new DesktopWindowUpdate(
			options({
				fallbackFrom: '0.2.5',
				onJoinable,
				readStore: () => Promise.resolve(reading),
				startVersionClient: () =>
					Promise.resolve(started(joinable ? ['compatibility-window'] : ['agent-input-area'])),
			}),
		);
		update.start();
		await settle();

		// Nothing newer: does not switch.
		expect(await update.switchIfOffered()).toBe(false);

		// The version a fallback start came back from: never switched to.
		reading = storeOf({ activeRuntime: '0.2.5', activeWindow: '0.2.5' });
		expect(await update.switchIfOffered()).toBe(false);
		expect(onJoinable).not.toHaveBeenCalled();

		// Newer on disk before the watch fires, but it cannot join and the Session did not restart:
		// the switch the read began by itself answers, and stays.
		reading = storeOf({ activeRuntime: '0.3.0', activeWindow: '0.3.0' });
		expect(await update.switchIfOffered()).toBe(false);
		expect(onJoinable).not.toHaveBeenCalled();

		// Joinable, but the launcher failed to start: false, so the caller focuses this window.
		joinable = true;
		launcherStarts = false;
		expect(await update.switchIfOffered(() => PLACE)).toBe(false);
		expect(onJoinable).toHaveBeenCalledWith('0.3.0', PLACE);

		// Joinable, and the launcher starts.
		launcherStarts = true;
		expect(await update.switchIfOffered(() => PLACE)).toBe(true);
		expect(onJoinable).toHaveBeenLastCalledWith('0.3.0', PLACE);
	});

	it('asks the focused document for its place and resolves with the place it answers with', async () => {
		const { update } = create();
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
		await withFakeTimers(async () => {
			const { update } = create();
			const document = fakePort();
			update.serve(document.port, document.focus);
			document.gainFocus();
			const asked = update.askPlace();
			await vi.advanceTimersByTimeAsync(1_000);
			expect(await asked).toBeNull();
		});
	});

	it('resolves with no place when the reply names another request', async () => {
		const { update } = create();
		const document = fakePort();
		update.serve(document.port, document.focus);
		document.gainFocus();
		const asked = update.askPlace();
		document.placeReply('another-request', PLACE);
		expect(await asked).toBeNull();
	});

	it('names the terminals left, and the version the Session runs, once moves ended, with no Update and no restart for them', async () => {
		const restartSession = vi.fn<DesktopWindowUpdateOptions['restartSession']>(() =>
			Promise.resolve('restarted'),
		);
		const { restartForVersion, update } = create({
			readSessionMoves: () =>
				Promise.resolve({ kind: 'ended', terminalIds: [TERMINAL], version: '0.1.0' }),
			restartSession,
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await update.moveSession(runs('0.3.0'));
		await settle();
		const left = {
			offer: {
				hostVersion: '0.1.0',
				kind: 'terminals-left',
				terminalIds: [TERMINAL],
				version: '0.3.0',
			},
			type: 'desktop-window-update-offered',
		};
		expect(document.sent.at(-1)).toEqual(left);
		// Another document's connect keeps them instead of withdrawing and naming them again.
		const sent = document.sent.length;
		await update.moveSession(runs('0.3.0'));
		await settle();
		expect(document.sent).toHaveLength(sent);
		// A request naming the version, as Update would send, restarts nothing: the loop this ends.
		document.request('0.3.0');
		await settle();
		expect(restartSession).not.toHaveBeenCalled();
		expect(restartForVersion).not.toHaveBeenCalled();
		expect(document.sent.at(-1)).toEqual(left);
	});

	it('withdraws the terminals left once moves run again, and reads again after the page restarted them', async () => {
		await withFakeTimers(async () => {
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
			const { update } = create({ readSessionMoves });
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
		});
	});

	it('offers no move once a connect finds the Session newer, whatever the earlier move answers late', async () => {
		let answer: ((restart: UpdateRestart) => void) | undefined;
		const restartSession = vi.fn<DesktopWindowUpdateOptions['restartSession']>(
			() =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		);
		const { update } = create({ restartSession });
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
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
