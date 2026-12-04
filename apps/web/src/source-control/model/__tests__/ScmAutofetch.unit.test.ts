import { createOrchbeeIntl } from '@orchbee/i18n';
import type { SettingValues } from '@orchbee/workbench-client-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryUserSettings } from '../../../__tests__/memoryUserSettings';
import {
	MemoryFileSessionPort,
	type FileRecordStorage,
	type GitRepositorySummary,
} from '../../../file-session';
import type { SourceControlNotifications } from '../../types/source-control-ports';
import { ScmAutofetch } from '../ScmAutofetch';
import { scmRemoteOperationsOf } from '../scmRemoteOperationsOf';

const ROOT = '/work/app';
const OTHER = '/work/app/other';
const PERIOD_MS = 180_000;

/** The question's card, which the test answers with a button's label or closes. */
interface Question {
	readonly answer: (label?: string) => void;
	readonly buttons: readonly string[];
}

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
	const stored = new Map<string, string>();
	const storage: FileRecordStorage = {
		getItem: (key) => stored.get(key) ?? null,
		scopeOf: () => ({ machine: 'local', session: 'default' }),
		setItem: (key, value) => void stored.set(key, value),
	};
	const questions: Question[] = [];
	const notify: SourceControlNotifications['notify'] = ({ buttons = [], signal }) =>
		new Promise((resolve) => {
			const close = (outcome: Parameters<typeof resolve>[0]): void => {
				const index = questions.indexOf(question);
				if (index !== -1) questions.splice(index, 1);
				resolve(outcome);
			};
			const question: Question = {
				answer: (label) =>
					close(
						label === undefined
							? { kind: 'dismissed' }
							: { index: buttons.indexOf(label), kind: 'chosen' },
					),
				buttons,
			};
			signal?.addEventListener('abort', () => close({ kind: 'dismissed' }), { once: true });
			questions.push(question);
		});
	const listeners = new Set<() => void>();
	const state = { focused: true, metered: false };
	const intl = createOrchbeeIntl('en-US');
	let memory = ScmAutofetch.createMemory();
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
				intl: () => intl,
				memory,
				notifications: { notify },
				session,
				settings,
				storage,
				window: {
					isFocused: () => state.focused,
					isMetered: () => state.metered,
					subscribe: (listener) => {
						listeners.add(listener);
						return () => listeners.delete(listener);
					},
				},
			}),
		/** An operation on a repository's remote that the person ran ended well. */
		operated: async (repository: string): Promise<void> => {
			scmRemoteOperationsOf(session.git).ran(repository);
			await settled();
		},
		port,
		questions,
		/** Starts the next run of the window, which remembers only what was stored. */
		restart: (): void => {
			memory = ScmAutofetch.createMemory();
		},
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

describe('the autofetch question', () => {
	it('follows the first operation on a remote that ended well, and Yes turns the setting on', async () => {
		const { fetched, follow, operated, questions, show } = windowOver();
		await show(summaryOf(ROOT, {}));
		follow();
		await settled();
		expect(questions).toEqual([]);
		await operated(ROOT);
		expect(questions[0]?.buttons).toEqual(['Yes', 'No', 'Ask Me Later']);
		questions[0]?.answer('Yes');
		await settled();
		expect(fetched()).toEqual([ROOT]);
	});

	it.each(['Yes', 'No', undefined])('shows no more once answered with %s', async (answer) => {
		const { follow, operated, questions, restart, settings, show } = windowOver();
		await show(summaryOf(ROOT, {}), summaryOf(OTHER, {}));
		follow();
		await operated(ROOT);
		questions[0]?.answer(answer);
		await settled();
		await settings.set('git.autofetch', false);
		await operated(OTHER);
		restart();
		follow();
		await operated(ROOT);
		expect(questions).toEqual([]);
	});

	it('leaves Ask Me Later to another repository or to the next run', async () => {
		const { follow, operated, questions, restart, show } = windowOver();
		await show(summaryOf(ROOT, {}), summaryOf(OTHER, {}));
		const left = follow();
		await operated(ROOT);
		questions[0]?.answer('Ask Me Later');
		await operated(ROOT);
		expect(questions).toEqual([]);
		await operated(OTHER);
		questions[0]?.answer('Ask Me Later');
		await settled();
		left.dispose();
		restart();
		follow();
		await operated(ROOT);
		expect(questions).toHaveLength(1);
	});

	it('goes with the Workspace left, whose next operation asks again', async () => {
		const { follow, operated, questions, show } = windowOver();
		await show(summaryOf(ROOT, {}));
		const left = follow();
		await operated(ROOT);
		expect(questions).toHaveLength(1);
		left.dispose();
		await settled();
		expect(questions).toEqual([]);
		follow();
		await operated(ROOT);
		expect(questions).toHaveLength(1);
	});
});
