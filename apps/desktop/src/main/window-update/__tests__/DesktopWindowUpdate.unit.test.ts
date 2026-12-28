import {
	DesktopRelaunchPlaceSchema,
	type DesktopRelaunchPlace,
	type DesktopUpdateDownloadResult,
	type DesktopWindowUpdateMainMessage,
	type DesktopWindowUpdateOffer,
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
		downloadEnded: (result: DesktopUpdateDownloadResult) =>
			receive?.({ data: { result, type: 'desktop-window-update-download-ended' } }),
		placeReply: (requestId: string, place: DesktopRelaunchPlace | null) =>
			receive?.({ data: { place, requestId, type: 'desktop-window-update-place' } }),
		port,
		refresh: () => receive?.({ data: { type: 'desktop-window-update-refresh' } }),
		request: (version: string, place: DesktopRelaunchPlace | null = null) =>
			receive?.({ data: { place, type: 'desktop-window-update-requested', version } }),
		requestDownload: (version: string) =>
			receive?.({ data: { type: 'desktop-window-update-download-requested', version } }),
		sent,
	};
}

/** What Update offered a document, in order. */
function offersOf(
	sent: readonly DesktopWindowUpdateMainMessage[],
): readonly (DesktopWindowUpdateOffer | null)[] {
	return sent.flatMap((message) =>
		message.type === 'desktop-window-update-offered' ? [message.offer] : [],
	);
}

/** The offer of an update under way, at `step`. */
function runningOffer(
	kind: 'download' | 'install' | 'window',
	step: 'downloading' | 'installing' | 'switching',
	version = '0.3.0',
) {
	return { kind, progress: { machines: 0, state: 'running', step }, version };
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
		installedOnOpening: null,
		notes: null,
		ready: null,
		...overrides,
	};
}

/** A window on 0.2.0 without unsaved edits, whose Session needs nothing. */
function options(overrides: Partial<DesktopWindowUpdateOptions> = {}): DesktopWindowUpdateOptions {
	return {
		askToLeave: () => Promise.resolve(true),
		desktopRoot: ROOT,
		failed: null,
		holdsEdits: () => false,
		leaveUnasked: () => Promise.resolve(true),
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

/**
 * A started window whose store reads `store` until `setStore` changes it, as a watch reports, at once
 * unless `reported` says otherwise.
 */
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
		setStore: (next: Partial<WindowStoreReading>, reported = true) => {
			reading = storeOf(next);
			if (reported) changed?.();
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

	it('offers a version whose window did not open, and switches to it again only on a press', async () => {
		const { onJoinable, restartForVersion, update } = create({
			failed: '0.3.0',
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
			store: { activeRuntime: '0.3.0', activeWindow: '0.3.0' },
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		// A connect tries a waiting switch again, but not this one.
		await update.moveSession(runs('0.2.0'));
		await settle();
		expect(offersOf(document.sent).at(-1)).toEqual({
			kind: 'window',
			progress: { movesItself: false, reason: 'launch-failed', state: 'stopped' },
			version: '0.3.0',
		});
		expect(onJoinable).not.toHaveBeenCalled();

		document.request('0.3.0', PLACE);
		await settle();
		expect(restartForVersion).toHaveBeenCalledOnce();
		expect(onJoinable).toHaveBeenCalledWith('0.3.0', PLACE);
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

	it('keeps Update in sight from the press until the window left, for a document loaded meanwhile too', async () => {
		let report: ((pending: number) => void) | undefined;
		let restarted: (() => void) | undefined;
		const harness = create({
			installReady: () => {
				harness.setStore({ activeRuntime: '0.3.0', activeWindow: '0.3.0' });
				return Promise.resolve(true);
			},
			onJoinable: () => Promise.resolve(true),
			restartForVersion: (_root, _version, _request, onMachines) =>
				new Promise((resolve) => {
					report = onMachines;
					restarted = () => resolve('restarted');
				}),
			store: { ready: '0.3.0' },
		});
		const document = fakePort();
		harness.update.serve(document.port, document.focus);
		await settle();
		document.request('0.3.0');
		await settle();
		report?.(2);
		const loaded = fakePort();
		harness.update.serve(loaded.port, loaded.focus);
		expect(offersOf(loaded.sent)).toEqual([
			{
				...runningOffer('window', 'switching'),
				progress: { machines: 2, state: 'running', step: 'switching' },
			},
		]);
		report?.(0);
		restarted?.();
		await settle();
		loaded.placeReply(requestIdOf(loaded.sent), null);
		await settle();
		expect(harness.onJoinable).toHaveBeenCalledOnce();
		expect(offersOf(document.sent)).toEqual([
			null,
			{ kind: 'install', version: '0.3.0' },
			runningOffer('install', 'installing'),
			runningOffer('window', 'switching'),
			{
				...runningOffer('window', 'switching'),
				progress: { machines: 2, state: 'running', step: 'switching' },
			},
			runningOffer('window', 'switching'),
		]);
	});

	it('offers why a pressed update stopped, until a press tries it again', async () => {
		const answers: UpdateRestart[] = [
			{ kind: 'refused', reason: 'clients' },
			{ kind: 'refused', reason: 'busy' },
		];
		const { update } = create({
			restartForVersion: () => Promise.resolve(answers.shift() ?? 'restarted'),
			startVersionClient: () => Promise.resolve(runs('0.1.0')),
			store: { activeRuntime: '0.3.0', activeWindow: '0.3.0' },
		});
		const document = fakePort();
		update.serve(document.port, document.focus);
		await settle();
		const stopped = (reason: string) => ({
			kind: 'window',
			progress: { movesItself: true, reason, state: 'stopped' },
			version: '0.3.0',
		});
		// A switch the window made by itself shows once it has to wait.
		expect(offersOf(document.sent)).toEqual([null, stopped('clients')]);
		document.request('0.3.0');
		await settle();
		expect(offersOf(document.sent).slice(2)).toEqual([
			runningOffer('window', 'switching'),
			stopped('busy'),
		]);
	});

	it('goes on with a version the person had downloaded once the store names it, and says why one was not', async () => {
		const harness = create({
			installReady: () => {
				harness.setStore({ activeRuntime: '0.3.0', activeWindow: '0.3.0' });
				return Promise.resolve(true);
			},
			onJoinable: () => Promise.resolve(true),
			startVersionClient: () => Promise.resolve(started(['compatibility-window'])),
		});
		const document = fakePort();
		harness.update.serve(document.port, document.focus);
		await settle();
		document.requestDownload('0.3.0');
		await settle();
		document.downloadEnded('download-failed');
		await settle();
		expect(offersOf(document.sent)).toEqual([
			null,
			runningOffer('download', 'downloading'),
			{
				kind: 'download',
				progress: { movesItself: false, reason: 'download-failed', state: 'stopped' },
				version: '0.3.0',
			},
		]);
		document.requestDownload('0.3.0');
		await settle();
		// An older version that another run left ready is not what the person asked for.
		harness.setStore({ ready: '0.2.5' });
		await settle();
		expect(harness.installReady).not.toHaveBeenCalled();
		harness.setStore({ ready: '0.3.0' });
		await settle();
		document.placeReply(requestIdOf(document.sent), null);
		document.downloadEnded('installed');
		await settle();
		expect(harness.installReady).toHaveBeenCalledWith('0.2.0', '0.3.0');
		expect(harness.onJoinable).toHaveBeenCalledWith('0.3.0', null);
		expect(offersOf(document.sent).at(-1)).toEqual(runningOffer('window', 'switching'));
	});

	it('goes on with a press made while the window moves the Session by itself', async () => {
		let moved: ((restart: UpdateRestart) => void) | undefined;
		const harness = create({
			restartSession: () =>
				new Promise((resolve) => {
					moved = resolve;
				}),
			store: { ready: '0.3.0' },
		});
		const document = fakePort();
		harness.update.serve(document.port, document.focus);
		await settle();
		void harness.update.moveSession(runs('0.1.0'));
		await settle();
		document.request('0.3.0');
		expect(offersOf(document.sent).at(-1)).toEqual(runningOffer('install', 'installing'));
		expect(harness.installReady).not.toHaveBeenCalled();
		moved?.('restarted');
		await settle();
		expect(harness.installReady).toHaveBeenCalledWith('0.2.0', '0.3.0');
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

		// A damaged version leaves the store: Update stays with why, and a press downloads it again.
		const damaged = create({
			installReady: () => {
				damaged.setStore({}, false);
				return Promise.resolve(false);
			},
			store: { ready: '0.3.0' },
		});
		const shown = fakePort();
		damaged.update.serve(shown.port, shown.focus);
		await settle();
		shown.request('0.3.0');
		await settle();
		// The watch reports the change after the install answered.
		damaged.setStore({});
		await settle();
		expect(offersOf(shown.sent).at(-1)).toEqual({
			kind: 'download',
			progress: { movesItself: false, reason: 'install-failed', state: 'stopped' },
			version: '0.3.0',
		});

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
			expect(document.sent).toContainEqual({
				sessionStopped: false,
				type: 'desktop-window-update-failed',
			});
			expect(offersOf(document.sent).at(-1)).toEqual({
				kind: 'window',
				progress: { movesItself: false, reason: 'launch-failed', state: 'stopped' },
				version: '0.3.0',
			});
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

	it("hands every document the store's release notes, also those that come after the offer or for a version it does not offer", async () => {
		const { setStore, update } = create({ store: { ready: '0.3.0' } });
		await settle();
		const first = fakePort();
		update.serve(first.port, first.focus);
		const notesOf = (document: ReturnType<typeof fakePort>) =>
			document.sent.flatMap((message) =>
				message.type === 'desktop-window-update-notes' ? [message.document] : [],
			);
		expect(notesOf(first)).toEqual([]);
		setStore({ notes: '{"for":"0.3.0"}', ready: '0.3.0' });
		await settle();
		setStore({ notes: '{"for":"0.3.0"}' });
		await settle();
		expect(notesOf(first)).toEqual(['{"for":"0.3.0"}']);
		const second = fakePort();
		update.serve(second.port, second.focus);
		expect(notesOf(second)).toEqual(['{"for":"0.3.0"}']);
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
				failed: '0.2.5',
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

		// The version whose window did not open: never switched to without a press.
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

	it('names the terminals left, and the version the Session runs, with no Update and no restart for them', async () => {
		const restartSession = vi.fn<DesktopWindowUpdateOptions['restartSession']>(() =>
			Promise.resolve('restarted'),
		);
		const { restartForVersion, update } = create({
			readSessionMoves: () =>
				Promise.resolve({ kind: 'left', terminalIds: [TERMINAL], version: '0.1.0' }),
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

	it('withdraws the terminals left by itself once their moves go on, and at once after the page restarted them', async () => {
		await withFakeTimers(async () => {
			const reads: (SessionMoves | undefined)[] = [
				{ kind: 'left', terminalIds: [TERMINAL], version: '0.1.0' },
				{ kind: 'running' },
				undefined,
				{ kind: 'left', terminalIds: [TERMINAL], version: '0.1.0' },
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
			await vi.advanceTimersByTimeAsync(60_000);
			expect(document.sent.at(-1)).toEqual({ offer: null, type: 'desktop-window-update-offered' });
			await vi.advanceTimersByTimeAsync(50_000);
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
