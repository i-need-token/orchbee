// @vitest-environment jsdom

import {
	DesktopWindowUpdateMainMessageSchema,
	DesktopWindowUpdateRendererMessageSchema,
	type DesktopWindowUpdateOffer,
	type DesktopWindowUpdateRendererMessage,
} from '@orchbee/desktop-client-protocol';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { WorkbenchUpdateCheckAction, WorkbenchUpdateCheckAnswer } from '../../../workbench';
import { DesktopClientUpdate } from '../DesktopClientUpdate';
import { DesktopWindowUpdateClient } from '../DesktopWindowUpdateClient';

const DOWNLOADING: DesktopWindowUpdateOffer = {
	kind: 'download',
	progress: { machines: 0, state: 'running', step: 'downloading' },
	version: '1.3.0',
};

/** Update between a Main that this test plays and a Session Server that gives `answers` in turn. */
function harness(answers: readonly WorkbenchUpdateCheckAnswer[]) {
	const { port1, port2 } = new MessageChannel();
	const sent: DesktopWindowUpdateRendererMessage[] = [];
	port2.addEventListener('message', ({ data }) => {
		sent.push(DesktopWindowUpdateRendererMessageSchema.parse(data));
	});
	port2.start();
	const asked: WorkbenchUpdateCheckAction[] = [];
	const remaining = [...answers];
	const windowUpdate = new DesktopWindowUpdateClient(
		port1,
		() => null,
		() => undefined,
	);
	const update = new DesktopClientUpdate({
		ask: (action) => {
			asked.push(action);
			return Promise.resolve(remaining.shift() ?? { kind: 'not-answered' });
		},
		followsAvailable: true,
		ownVersion: '1.2.0',
		unavailable: null,
		windowUpdate,
	});
	const installs: string[] = [];
	update.subscribeInstall((state) => installs.push(state));
	onTestFinished(() => {
		update.dispose();
		windowUpdate.dispose();
		port2.close();
	});
	return {
		asked,
		installs,
		mainHasNotes: (document: string) =>
			port2.postMessage(
				DesktopWindowUpdateMainMessageSchema.parse({
					document,
					type: 'desktop-window-update-notes',
				}),
			),
		mainOffers: (offer: DesktopWindowUpdateOffer) =>
			port2.postMessage(
				DesktopWindowUpdateMainMessageSchema.parse({
					offer,
					type: 'desktop-window-update-offered',
				}),
			),
		sent,
		update,
	};
}

/** Waits past the second between two reads of a run, whose timers this moves on. */
const soon = (check: () => void): Promise<void> => vi.waitFor(check, 3000);

describe('DesktopClientUpdate', () => {
	beforeEach(() => vi.useFakeTimers({ toFake: ['clearTimeout', 'Date', 'setTimeout'] }));
	afterEach(() => vi.useRealTimers());

	it('asks Main for the version the Server knows, then the Server for its download once Main says that it runs, and tells Main how that ended', async () => {
		const { asked, mainOffers, sent, update } = harness([
			{ available: '1.3.0', kind: 'idle' },
			{ available: '1.3.0', kind: 'checking' },
			{
				available: '1.3.0',
				kind: 'downloading',
				receivedBytes: 1,
				totalBytes: 4,
				version: '1.3.0',
			},
			{ available: '1.3.0', kind: 'installing' },
			{ kind: 'installed' },
		]);
		await soon(() => expect(update.getSnapshot()).toEqual({ kind: 'available', version: '1.3.0' }));
		expect(update.getProgress()).toBeNull();

		update.request('1.3.0');
		await soon(() =>
			expect(sent).toEqual([
				{ type: 'desktop-window-update-download-requested', version: '1.3.0' },
			]),
		);
		expect(asked).toEqual(['read']);

		mainOffers(DOWNLOADING);
		await soon(() =>
			expect(update.getProgress()).toEqual({
				kind: 'running',
				machines: 0,
				percent: 25,
				step: 'downloading',
			}),
		);
		expect(asked).toEqual(['read', 'start', 'read']);
		await soon(() =>
			expect(sent).toContainEqual({
				result: 'installed',
				type: 'desktop-window-update-download-ended',
			}),
		);
		// The Server's part is done, which Main has yet to read: neither starts anew.
		mainOffers(DOWNLOADING);
		await vi.advanceTimersByTimeAsync(2000);
		expect(update.getProgress()).toMatchObject({ kind: 'running', step: 'installing' });
		expect(asked.filter((action) => action === 'start')).toHaveLength(1);

		// Main goes on by itself: what it offers now is what shows.
		mainOffers({
			kind: 'window',
			progress: { machines: 0, state: 'running', step: 'switching' },
			version: '1.3.0',
		});
		await soon(() => expect(update.getSnapshot()).toEqual({ kind: 'client', version: '1.3.0' }));
		expect(update.getProgress()).toMatchObject({ kind: 'running', step: 'switching' });
	});

	it('hands on the notes of a version only the Server knows, which come after its offer', async () => {
		const { mainHasNotes, update } = harness([{ available: '1.3.0', kind: 'up-to-date' }]);
		await soon(() => expect(update.getSnapshot()).toEqual({ kind: 'available', version: '1.3.0' }));
		const heard = vi.fn<() => void>();
		update.subscribe(heard);
		mainHasNotes('{"schemaVersion":1}');
		await soon(() => expect(heard).toHaveBeenCalled());
		expect(update.getNotes()).toBe('{"schemaVersion":1}');
	});

	it('goes on with the download Main says runs when the window loads in the middle of it, and says that it failed', async () => {
		const { asked, installs, mainOffers, sent, update } = harness([
			{ available: '1.3.0', kind: 'installing' },
			{ available: '1.3.0', kind: 'installing' },
			{ available: '1.3.0', kind: 'run-failed', phase: 'install' },
		]);
		mainOffers(DOWNLOADING);
		await soon(() =>
			expect(sent).toEqual([
				{ result: 'install-failed', type: 'desktop-window-update-download-ended' },
			]),
		);
		expect(asked.filter((action) => action === 'start')).toHaveLength(1);
		expect(installs).toEqual(['failed']);

		mainOffers({
			kind: 'download',
			progress: { movesItself: false, reason: 'install-failed', state: 'stopped' },
			version: '1.3.0',
		});
		await soon(() =>
			expect(update.getProgress()).toEqual({
				kind: 'stopped',
				movesItself: false,
				reason: 'install-failed',
			}),
		);
		// A press tries the same version again.
		update.request('1.3.0');
		await soon(() =>
			expect(sent.at(-1)).toEqual({
				type: 'desktop-window-update-download-requested',
				version: '1.3.0',
			}),
		);
	});
});
