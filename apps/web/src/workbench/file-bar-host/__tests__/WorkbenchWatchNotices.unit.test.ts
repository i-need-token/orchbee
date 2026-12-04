import { createOrchbeeIntl, fileBarMessages } from '@orchbee/i18n';
import { describe, expect, it, vi } from 'vitest';

import {
	MemoryFileSessionPort,
	type FilePathRules,
	type FileRecordStorage,
} from '../../../file-session';
import { WorkbenchNotificationQueue } from '../../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import { WorkbenchWatchNotices, type WorkbenchWatchAnswers } from '../WorkbenchWatchNotices';

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const WINDOWS: FilePathRules = { caseSensitive: false, os: 'windows', separator: '\\' };

const intl = createOrchbeeIntl('en-US');
const DEGRADED = intl.formatMessage(fileBarMessages.watchDegraded);
const DONT_SHOW_AGAIN = intl.formatMessage(fileBarMessages.watchDontShowAgain);
const RELOAD = intl.formatMessage(fileBarMessages.watchReload);
const STOPPED = intl.formatMessage(fileBarMessages.watchStopped);

/** Lets every queued answer and stream record land. */
const settled = (): Promise<void> =>
	new Promise((resolve) => {
		setTimeout(resolve, 0);
	});

function memoryStorage(): FileRecordStorage {
	const values = new Map<string, string>();
	return {
		getItem: (key) => values.get(key) ?? null,
		scopeOf: () => ({ machine: 'local', session: 'default' }),
		setItem: (key, value) => {
			values.set(key, value);
		},
	};
}

/** A machine and a window's run over it; `storage` is the device's, which other runs may share. */
function run(storage = memoryStorage(), rules?: FilePathRules) {
	const port = new MemoryFileSessionPort({ rules });
	const queue = new WorkbenchNotificationQueue();
	const answers: WorkbenchWatchAnswers = new Map();
	const show = (workspaceId: string) => {
		const session = port.open(workspaceId);
		const notices = new WorkbenchWatchNotices({
			answers,
			intl: () => intl,
			notifications: queue,
			session,
			storage,
		});
		return { notices, session };
	};
	return {
		answer: async (label: string | null) => {
			const card = queue.getSnapshot()[0];
			if (card === undefined) throw new Error('no card shows');
			if (label === null) queue.dismiss(card.id);
			else queue.choose(card.id, card.buttons.indexOf(label));
			await settled();
		},
		cards: () => queue.getSnapshot().map(({ buttons, message }) => [message, ...buttons]),
		show,
		watch: async (workspaceId: string, state: 'degraded' | 'full' | 'stopped') => {
			port.setWatch(workspaceId, state);
			await settled();
		},
	};
}

describe('WorkbenchWatchNotices', () => {
	it('warns of the limit once for each Workspace until Reload, which watches again', async () => {
		const { answer, cards, show, watch } = run();
		await watch(A, 'degraded');
		const first = show(A);
		await settled();
		expect(cards()).toEqual([[DEGRADED, RELOAD, DONT_SHOW_AGAIN]]);

		await answer(null);
		await watch(A, 'full');
		await watch(A, 'degraded');
		expect(cards()).toEqual([]);
		first.notices.dispose();
		show(A);
		await settled();
		expect(cards()).toEqual([]);

		await watch(B, 'degraded');
		const other = show(B);
		const rewatch = vi.spyOn(other.session.tree, 'rewatch');
		await settled();
		expect(cards()).toEqual([[DEGRADED, RELOAD, DONT_SHOW_AGAIN]]);
		await answer(RELOAD);
		expect(rewatch).toHaveBeenCalledOnce();
		expect(cards()).toEqual([]);
		await watch(B, 'degraded');
		expect(cards()).toEqual([[DEGRADED, RELOAD, DONT_SHOW_AGAIN]]);
	});

	it('keeps Don’t Show Again for the Workspace on the device', async () => {
		const storage = memoryStorage();
		const before = run(storage);
		await before.watch(A, 'degraded');
		before.show(A);
		await settled();
		await before.answer(DONT_SHOW_AGAIN);

		const after = run(storage);
		await after.watch(A, 'degraded');
		after.show(A);
		await settled();
		expect(after.cards()).toEqual([]);
		// What stopped is told all the same.
		await after.watch(A, 'stopped');
		expect(after.cards()).toEqual([[STOPPED, RELOAD]]);
		await after.answer(null);
		await after.watch(B, 'degraded');
		after.show(B);
		await settled();
		expect(after.cards()).toEqual([[DEGRADED, RELOAD, DONT_SHOW_AGAIN]]);
	});

	it('warns of what stopped on every machine, and of the limit on Linux alone', async () => {
		const { answer, cards, show, watch } = run(memoryStorage(), WINDOWS);
		await watch(A, 'degraded');
		show(A);
		await settled();
		expect(cards()).toEqual([]);
		await watch(A, 'stopped');
		expect(cards()).toEqual([[STOPPED, RELOAD]]);

		// Dismissed, it is told again only once files were watched in between.
		await answer(null);
		await watch(A, 'stopped');
		expect(cards()).toEqual([]);
		await watch(A, 'full');
		await watch(A, 'stopped');
		expect(cards()).toEqual([[STOPPED, RELOAD]]);
	});

	it('withdraws a warning that no longer holds, and shows it again after a Reload that failed', async () => {
		const { answer, cards, show, watch } = run();
		const { notices, session } = show(A);
		await watch(A, 'stopped');
		expect(cards()).toEqual([[STOPPED, RELOAD]]);
		await watch(A, 'full');
		expect(cards()).toEqual([]);

		await watch(A, 'stopped');
		vi.spyOn(session.tree, 'rewatch').mockResolvedValue({
			error: { code: 'timeout' },
			kind: 'error',
		});
		await answer(RELOAD);
		expect(cards()).toEqual([[STOPPED, RELOAD]]);
		notices.dispose();
		expect(cards()).toEqual([]);
	});
});
