import type { SettingValues } from '@orchbee/workbench-client-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryUserSettings } from '../../../__tests__/memoryUserSettings';
import { MemoryFileSessionPort, type GitRepositorySummary } from '../../../file-session';
import { ScmAutofetch } from '../ScmAutofetch';

const ROOT = '/work/app';
const OTHER = '/work/app/other';
const PERIOD_MS = 180_000;

/** Lets every queued answer, stream record and due timer land. */
async function settled(): Promise<void> {
	await vi.advanceTimersByTimeAsync(0);
}

function summaryOf(path: string, change: Partial<GitRepositorySummary>): GitRepositorySummary {
	return {
		busy: null,
		commonDirectory: null,
		counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
		head: { branch: 'main', commit: 'a'.repeat(40), detached: false, unborn: false },
		kind: 'root',
		operation: 'none',
		repository: path,
		revision: 1,
		stale: false,
		submodules: null,
		truncated: false,
		upstream: null,
		warm: true,
		...change,
	};
}

/** One window over a Workspace whose autofetch each `follow` starts afresh, as showing it does. */
function windowOver(values: Partial<SettingValues> = {}) {
	const port = new MemoryFileSessionPort();
	port.makeDirectory(ROOT);
	port.setRoot('w', ROOT);
	const session = port.open('w');
	const settings = memoryUserSettings({ values });
	const listeners = new Set<() => void>();
	const state = { focused: true, metered: false };
	const memory = ScmAutofetch.createMemory();
	return {
		/** The repositories fetched in the background, in order. */
		fetched: (): readonly string[] =>
			port.git
				.runs()
				.flatMap(({ mutation }) =>
					mutation.op === 'fetch' && mutation.background && mutation.remote.kind === 'default'
						? [mutation.repository]
						: [],
				),
		follow: (): ScmAutofetch =>
			new ScmAutofetch({
				memory,
				session,
				settings,
				window: {
					isFocused: () => state.focused,
					isMetered: () => state.metered,
					subscribe: (listener) => {
						listeners.add(listener);
						return () => listeners.delete(listener);
					},
				},
			}),
		port,
		settings,
		show: async (...repositories: readonly GitRepositorySummary[]): Promise<void> => {
			port.git.setSummary('w', {
				candidates: [],
				git: { state: 'ok', version: '2.47.1' },
				repositories,
				repositoriesTruncated: false,
				unsafe: [],
			});
			await settled();
		},
		turn: async (change: Partial<typeof state>): Promise<void> => {
			Object.assign(state, change);
			for (const listener of listeners) listener();
			await settled();
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('background fetches', () => {
	it('run at once and three minutes after each ended, while the setting is on', async () => {
		const { fetched, follow, settings, show } = windowOver();
		await show(summaryOf(ROOT, {}), summaryOf(OTHER, {}));
		follow();
		await vi.advanceTimersByTimeAsync(2 * PERIOD_MS);
		expect(fetched()).toEqual([]);

		await settings.set('git.autofetch', true);
		await settled();
		expect(fetched()).toEqual([ROOT, OTHER]);
		await vi.advanceTimersByTimeAsync(PERIOD_MS - 1);
		expect(fetched()).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(1);
		expect(fetched()).toEqual([ROOT, OTHER, ROOT, OTHER]);

		await settings.set('git.autofetch', false);
		await vi.advanceTimersByTimeAsync(2 * PERIOD_MS);
		expect(fetched()).toHaveLength(4);
	});

	it('wait for a focused window, for a change that runs and for an unmetered connection', async () => {
		const { fetched, follow, show, turn } = windowOver({ 'git.autofetch': true });
		await show(summaryOf(ROOT, { busy: 'commit' }));
		await turn({ focused: false });
		follow();
		await settled();
		await turn({ focused: true });
		expect(fetched()).toEqual([]);
		await turn({ focused: false });
		await show(summaryOf(ROOT, {}));
		expect(fetched()).toEqual([]);
		await turn({ metered: true });
		await turn({ focused: true });
		expect(fetched()).toEqual([]);
		await turn({ metered: false });
		expect(fetched()).toEqual([ROOT]);
	});

	it('leave a repository whose remote refused its credential until the setting is turned on again', async () => {
		const { fetched, follow, port, settings, show } = windowOver({ 'git.autofetch': true });
		port.git.handle((mutation) =>
			mutation.op === 'fetch' && mutation.repository === ROOT
				? {
						error: { code: 'git-failed', gitErrorCode: 'authentication-failed' },
						kind: 'error',
					}
				: { kind: 'ok', value: { kind: 'done' } },
		);
		await show(summaryOf(ROOT, {}), summaryOf(OTHER, {}));
		follow();
		await vi.advanceTimersByTimeAsync(PERIOD_MS);
		expect(fetched()).toEqual([ROOT, OTHER, OTHER]);

		await settings.set('git.autofetch', false);
		await settings.set('git.autofetch', true);
		await settled();
		expect(fetched()).toEqual([ROOT, OTHER, OTHER, ROOT, OTHER]);
	});

	it('keep their period for a Workspace shown again', async () => {
		const { fetched, follow, show } = windowOver({ 'git.autofetch': true });
		await show(summaryOf(ROOT, {}));
		const left = follow();
		await settled();
		left.dispose();
		await vi.advanceTimersByTimeAsync(PERIOD_MS / 2);
		follow();
		await vi.advanceTimersByTimeAsync(PERIOD_MS / 2 - 1);
		expect(fetched()).toEqual([ROOT]);
		await vi.advanceTimersByTimeAsync(1);
		expect(fetched()).toEqual([ROOT, ROOT]);
	});
});
