import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
	WorkbenchUpdateCheckAction,
	WorkbenchUpdateCheckAnswer,
	WorkbenchUpdateDownloadResult,
	WorkbenchUpdateOffer,
} from '../../types/workbench-client-update';
import { WorkbenchUpdateCheckModel } from '../WorkbenchUpdateCheckModel';

type AnswerKind = Exclude<WorkbenchUpdateCheckAnswer['kind'], 'downloading' | 'run-failed'>;

/**
 * A Session Server that answers each exchange from `answers` in turn, a bare kind standing for its
 * answer, and a host offer.
 */
function harness(
	answers: readonly (AnswerKind | WorkbenchUpdateCheckAnswer)[],
	unavailable: 'development' | 'installation' | 'session' | null = null,
	followsAvailable = false,
) {
	const asked: WorkbenchUpdateCheckAction[] = [];
	const downloads: WorkbenchUpdateDownloadResult[] = [];
	const remaining = answers.map((answer) =>
		typeof answer === 'string' ? { kind: answer } : answer,
	);
	let offer: WorkbenchUpdateOffer | null = null;
	const offerListeners = new Set<() => void>();
	const model = new WorkbenchUpdateCheckModel({
		ask: (action) => {
			asked.push(action);
			return Promise.resolve(remaining.shift() ?? { kind: 'not-answered' });
		},
		followsAvailable,
		offer: {
			getSnapshot: () => offer,
			subscribe: (listener) => {
				offerListeners.add(listener);
				return () => offerListeners.delete(listener);
			},
		},
		onDownloadEnded: (result) => downloads.push(result),
		unavailable,
	});
	return {
		asked,
		downloads,
		model,
		offer: (version: string) => {
			offer = { kind: 'client', version };
			for (const listener of offerListeners) listener();
		},
		status: () => model.getSnapshot().kind,
	};
}

describe('WorkbenchUpdateCheckModel', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('reads a run this window started about once a second while shown, through every stage, and shows its result', async () => {
		const check = harness([
			'idle',
			'checking',
			{ kind: 'downloading', receivedBytes: 1, totalBytes: 4, version: '1.3.0' },
			'installing',
			'up-to-date',
		]);
		check.model.show();
		await vi.advanceTimersByTimeAsync(0);
		check.model.start();
		expect(check.status()).toBe('checking');
		await vi.advanceTimersByTimeAsync(1000);
		expect(check.model.getSnapshot()).toEqual({
			kind: 'downloading',
			percent: 25,
			version: '1.3.0',
		});
		// A press while a run is under way joins it.
		check.model.start();
		await vi.advanceTimersByTimeAsync(2000);
		expect(check.asked).toEqual(['read', 'check', 'read', 'read', 'read']);
		expect(check.status()).toBe('up-to-date');
	});

	it('stays under way after an install until the offer arrives, and never claims Up to date', async () => {
		const offered = harness(['checking', 'installed']);
		offered.model.show();
		offered.model.start();
		await vi.advanceTimersByTimeAsync(1000);
		expect(['idle', 'up-to-date', 'failed']).not.toContain(offered.status());
		offered.offer('1.3.0');
		expect(offered.status()).toBe('idle');

		const unoffered = harness(['checking', 'installed']);
		unoffered.model.show();
		unoffered.model.start();
		await vi.advanceTimersByTimeAsync(14_000);
		expect(['idle', 'up-to-date', 'failed']).not.toContain(unoffered.status());
		await vi.advanceTimersByTimeAsync(2000);
		expect(unoffered.status()).toBe('idle');
		// The wait for the offer reads nothing more.
		expect(unoffered.asked).toEqual(['read', 'check']);
	});

	it('fails a started check in the phase its run ended in, or its check when it ran nothing or lost its answer, but shows nothing for a background run', async () => {
		for (const [answer, phase] of [
			['idle', 'check'],
			['not-answered', 'check'],
			[{ kind: 'run-failed', phase: 'download' }, 'download'],
			[{ kind: 'run-failed', phase: 'install' }, 'install'],
		] as const) {
			const started = harness([answer]);
			started.model.start();
			await vi.advanceTimersByTimeAsync(0);
			expect(started.model.getSnapshot()).toEqual({ kind: 'failed', phase });
		}
		const background = harness(['checking', { kind: 'run-failed', phase: 'check' }]);
		background.model.show();
		await vi.advanceTimersByTimeAsync(0);
		expect(background.status()).toBe('checking');
		await vi.advanceTimersByTimeAsync(1000);
		expect(background.status()).toBe('idle');
	});

	it('clears a finished result when shown again, and treats an unavailable job as the installation', async () => {
		const check = harness(['up-to-date', 'idle', 'unavailable']);
		check.model.start();
		await vi.advanceTimersByTimeAsync(0);
		expect(check.status()).toBe('up-to-date');
		check.model.show()();
		expect(check.status()).toBe('idle');
		await vi.advanceTimersByTimeAsync(0);
		check.model.show();
		await vi.advanceTimersByTimeAsync(0);
		expect(check.model.getSnapshot()).toEqual({ kind: 'unavailable', reason: 'installation' });
	});

	it('never asks when the check cannot run in this window, and fails a download it is told to follow', async () => {
		const check = harness(['checking'], 'session', true);
		check.model.show();
		check.model.start();
		check.model.download();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(check.asked).toEqual([]);
		expect(check.downloads).toEqual(['download-failed']);
		expect(check.model.getSnapshot()).toEqual({ kind: 'unavailable', reason: 'session' });
	});

	it('learns the version nothing has downloaded with no surface shown, and keeps it when an answer is lost', async () => {
		const check = harness(
			[
				'idle',
				{ available: '1.3.0', kind: 'idle' },
				'not-answered',
				{ available: '1.3.0', kind: 'checking' },
				'up-to-date',
			],
			null,
			true,
		);
		await vi.advanceTimersByTimeAsync(0);
		expect(check.model.getAvailable()).toBeNull();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(check.model.getAvailable()).toBe('1.3.0');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(check.model.getAvailable()).toBe('1.3.0');
		// The Session's own run shows nothing, and ends with nothing left to download.
		await vi.advanceTimersByTimeAsync(60_000);
		expect(check.status()).toBe('idle');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(check.model.getAvailable()).toBeNull();
	});

	it('follows a download Update asked for to its end though no surface shows it, and tells the host how it ended instead of showing it', async () => {
		for (const [last, result] of [
			['installed', 'installed'],
			['up-to-date', 'up-to-date'],
			[{ kind: 'run-failed', phase: 'check' }, 'check-failed'],
			[{ kind: 'run-failed', phase: 'install' }, 'install-failed'],
			// The job knows of no such run, as once its Server started anew.
			['idle', 'download-failed'],
		] as const) {
			const check = harness([
				'checking',
				{ kind: 'downloading', receivedBytes: 1, totalBytes: 4, version: '1.3.0' },
				'installing',
				last,
			]);
			check.model.download();
			// A window that hears twice that the download runs follows it once.
			check.model.download();
			await vi.advanceTimersByTimeAsync(1000);
			expect(check.model.getSnapshot()).toMatchObject({ kind: 'downloading', percent: 25 });
			expect(check.downloads).toEqual([]);
			await vi.advanceTimersByTimeAsync(2000);
			expect(check.asked).toEqual(['start', 'read', 'read', 'read']);
			expect(check.downloads).toEqual([result]);
			expect(check.status()).toBe('idle');
		}
	});

	it('goes on with a followed download through lost answers, and gives it up once they stay lost', async () => {
		const recovered = harness(['checking', 'not-answered', 'not-answered', 'installed']);
		recovered.model.download();
		await vi.advanceTimersByTimeAsync(3000);
		expect(recovered.downloads).toEqual(['installed']);

		const lost = harness(['checking']);
		lost.model.download();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(lost.downloads).toEqual([]);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(lost.downloads).toEqual(['download-failed']);
	});
});
