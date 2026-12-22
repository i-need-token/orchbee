import { createOrchbeeIntl } from '@orchbee/i18n';
import type { SettingValues } from '@orchbee/workbench-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import { memoryUserSettings } from '../../../__tests__/memoryUserSettings';
import {
	MemoryFileSessionPort,
	type FilePathRules,
	type FileRecordStorage,
	type GitRepositorySummary,
	type GitSummary,
} from '../../../file-session';
import type { UserSettingsControl } from '../../../user-settings';
import type {
	SourceControlNotifications,
	SourceControlQuickInput,
	SourceControlTextFiles,
} from '../../types/source-control-ports';
import { ScmDiscoveryNotices } from '../ScmDiscoveryNotices';

const ROOT = '/work/app';
const PARENT = '/work';
const WINDOWS_ROOT = 'C:\\work';
const WINDOWS: FilePathRules = { caseSensitive: false, os: 'windows', separator: '\\' };

/** Lets every queued answer and stream record land. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** A card as the window shows it, which the test answers with a button's label or dismisses. */
interface Card {
	readonly answer: (label?: string) => void;
	readonly buttons: readonly string[];
	readonly message: string;
	readonly severity: string;
}

/** The window's notification cards and quick pick as Source Control sees them. */
function windowSurfaces() {
	const cards: Card[] = [];
	const notifications: SourceControlNotifications = {
		notify: ({ buttons = [], message, severity, signal }) =>
			new Promise((resolve) => {
				const card: Card = {
					answer: (label) => {
						const index = label === undefined ? -1 : buttons.indexOf(label);
						close(index === -1 ? { kind: 'dismissed' } : { index, kind: 'chosen' });
					},
					buttons,
					message,
					severity,
				};
				const close = (outcome: Awaited<ReturnType<SourceControlNotifications['notify']>>) => {
					const index = cards.indexOf(card);
					if (index === -1) return;
					cards.splice(index, 1);
					resolve(outcome);
				};
				if (signal?.aborted === true) return resolve({ kind: 'dismissed' });
				signal?.addEventListener('abort', () => close({ kind: 'dismissed' }), { once: true });
				cards.push(card);
			}),
		showChanges: () => undefined,
		showGitOutput: () => undefined,
	};
	const picks: { readonly labels: readonly string[]; readonly accept: (label: string) => void }[] =
		[];
	const quickInput: SourceControlQuickInput = {
		input: () => Promise.resolve({ kind: 'cancelled' }),
		pick: ({ entries }) =>
			new Promise((resolve) => {
				const items = entries.flatMap((entry) => (entry.kind === 'item' ? [entry] : []));
				picks.push({
					accept: (label) => {
						const item = items.find((each) => each.label === label);
						resolve(
							item === undefined ? { kind: 'cancelled' } : { kind: 'accepted', value: item.value },
						);
					},
					labels: items.map((item) => item.label),
				});
			}),
		pickMany: () => Promise.resolve({ kind: 'cancelled' }),
	};
	return { cards, notifications, picks, quickInput };
}

function summary(change: Partial<GitSummary>, ...repositories: Partial<GitRepositorySummary>[]) {
	return {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: repositories.map((repository) => ({
			busy: null,
			commonDirectory: null,
			counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
			head: { branch: 'main', commit: 'a'.repeat(40), detached: false, unborn: false },
			kind: 'root',
			operation: 'none',
			repository: ROOT,
			revision: 1,
			stale: false,
			submodules: null,
			truncated: false,
			upstream: null,
			warm: true,
			...repository,
		})),
		repositoriesTruncated: false,
		unsafe: [],
		...change,
	} satisfies GitSummary;
}

/** Settings whose file arrives only when the test says, as over a slow link. */
function lateSettings(values: Partial<SettingValues>) {
	const file = memoryUserSettings({ values });
	const listeners = new Set<() => void>();
	let arrived = false;
	const control: UserSettingsControl = {
		...file,
		getSnapshot: () => (arrived ? file.getSnapshot() : { ...file.getSnapshot(), snapshot: null }),
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
	const arrive = (): void => {
		arrived = true;
		for (const listener of listeners) listener();
	};
	return { arrive, control };
}

/**
 * One window over a Workspace at `/work/app`, or `C:\work` on Windows, whose notices each `follow`
 * starts afresh, and whose terminals stand in `folders`.
 */
function windowOver(
	settings: UserSettingsControl = memoryUserSettings(),
	{
		folders = [],
		rules,
		storage,
	}: {
		readonly folders?: readonly string[];
		readonly rules?: FilePathRules;
		readonly storage?: FileRecordStorage;
	} = {},
) {
	const port = new MemoryFileSessionPort({ rules });
	const root = rules === WINDOWS ? WINDOWS_ROOT : ROOT;
	port.makeDirectory(root);
	port.setRoot('w', root);
	const session = port.open('w');
	const consent = vi.spyOn(session.grants, 'consentRepository');
	const surfaces = windowSurfaces();
	const intl = createOrchbeeIntl('en-US');
	const memory = ScmDiscoveryNotices.createMemory();
	const opened = vi.fn<(target: string) => void>();
	const textFiles: SourceControlTextFiles = {
		appendLines: () => Promise.resolve({ kind: 'ok', value: true }),
	};
	const follow = (): ScmDiscoveryNotices =>
		new ScmDiscoveryNotices({
			intl: () => intl,
			memory,
			notifications: surfaces.notifications,
			openExternal: () => opened,
			quickInput: surfaces.quickInput,
			session,
			settings,
			storage,
			terminalFolders: () => Promise.resolve(folders),
			textFiles,
		});
	return { ...surfaces, consent, follow, opened, port, session };
}

describe('the parent repository question', () => {
	it('asks once in the run, and Yes opens what the pick names', async () => {
		const { cards, consent, follow, picks, port } = windowOver();
		port.git.setSummary('w', summary({ candidates: [PARENT] }));
		follow();
		await vi.waitFor(() => expect(cards).toHaveLength(1));
		expect(cards[0]?.buttons).toEqual(['Yes', 'Always', 'Never']);

		cards[0]?.answer('Yes');
		await vi.waitFor(() => expect(picks[0]?.labels).toEqual(['work']));
		picks[0]?.accept('work');
		await vi.waitFor(() => expect(consent).toHaveBeenCalledWith(PARENT, expect.anything()));

		port.git.setSummary('w', summary({ candidates: [PARENT], unsafe: [] }));
		follow();
		await settled();
		expect(cards).toEqual([]);
	});

	it('withdraws an unanswered question when the Workspace is left, and asks again on return', async () => {
		const { cards, follow, port } = windowOver();
		port.git.setSummary('w', summary({ candidates: [PARENT] }));
		const left = follow();
		await vi.waitFor(() => expect(cards).toHaveLength(1));

		left.dispose();
		expect(cards).toEqual([]);
		follow();

		await vi.waitFor(() => expect(cards).toHaveLength(1));
	});

	it('opens later candidates without asking once Always answered', async () => {
		const settings = memoryUserSettings();
		const { cards, consent, follow, port } = windowOver(settings);
		port.git.setSummary('w', summary({ candidates: [PARENT] }));
		follow();
		await vi.waitFor(() => expect(cards).toHaveLength(1));

		cards[0]?.answer('Always');
		await vi.waitFor(() => expect(consent).toHaveBeenCalledWith(PARENT, expect.anything()));
		await vi.waitFor(() =>
			expect(settings.getSnapshot().snapshot?.values['git.open_repository_in_parent_folders']).toBe(
				'always',
			),
		);
		port.makeDirectory('/other');
		port.git.setSummary('w', summary({ candidates: ['/other'] }));

		await vi.waitFor(() => expect(consent).toHaveBeenCalledWith('/other', expect.anything()));
		expect(cards).toEqual([]);
	});

	it.each([
		['a file’s, where a terminal stands inside', '/side/repo', '/side/repo/src', false],
		['a file’s, which a terminal above lists', '/side/repo', '/side', false],
		['a file’s, far below a terminal', '/side/repo', '/', true],
		['the parent, where a terminal stands at its top', PARENT, PARENT, false],
		['the parent, where a terminal stands inside as well', PARENT, '/work/tools', true],
	])('is asked about %s: %s with a terminal in %s', async (_, candidate, folder, asked) => {
		const { cards, follow, port } = windowOver(undefined, { folders: [folder] });
		port.git.setSummary('w', summary({ candidates: [candidate] }));
		follow();
		await settled();
		expect(cards).toHaveLength(asked ? 1 : 0);
	});

	it('leaves out what another Source Control of the Workspace showed, and holds nothing back for it', async () => {
		const { cards, follow, picks, port } = windowOver();
		port.git.setSummary('w', summary({}, { repository: '/other' }));
		const terminals = follow();
		await settled();
		terminals.dispose();

		port.git.setSummary('w', summary({ candidates: ['/other'], unsafe: ['/shared'] }, {}));
		follow();
		await vi.waitFor(() => expect(cards.map(({ severity }) => severity)).toEqual(['error']));
		cards[0]?.answer();

		port.git.setSummary('w', summary({ candidates: ['/other', '/stranger'] }, { revision: 2 }));
		await vi.waitFor(() => expect(cards).toHaveLength(1));
		cards[0]?.answer('Yes');
		await vi.waitFor(() => expect(picks[0]?.labels).toEqual(['stranger']));
	});
});

describe('the unsafe repositories’ error', () => {
	it('tells of new ones beside an open repository once, and marks safe what its pick names', async () => {
		const { cards, follow, picks, port, session } = windowOver();
		const run = vi.spyOn(session.git, 'run');
		port.git.setSummary('w', summary({ unsafe: ['/shared'] }));
		follow();
		await settled();
		expect(cards).toEqual([]);

		port.git.setSummary('w', summary({ unsafe: ['/shared'] }, {}));
		await vi.waitFor(() => expect(cards).toHaveLength(1));
		expect(cards[0]).toMatchObject({
			buttons: ['Manage Unsafe Repositories', 'Learn More'],
			severity: 'error',
		});
		cards[0]?.answer('Manage Unsafe Repositories');
		await vi.waitFor(() => expect(picks[0]?.labels).toEqual(['shared']));
		picks[0]?.accept('shared');
		await vi.waitFor(() =>
			expect(run).toHaveBeenCalledWith(
				expect.anything(),
				{ op: 'mark-safe', path: '/shared' },
				expect.anything(),
			),
		);

		port.git.setSummary('w', summary({ unsafe: ['/shared'] }, { revision: 2 }));
		await settled();
		expect(cards).toEqual([]);
	});
});

describe('the too-many-changes warning', () => {
	it('warns once for each repository, and Don’t Show Again ends it for the others', async () => {
		const settings = memoryUserSettings();
		const { cards, follow, port } = windowOver(settings);
		follow();
		port.git.setSummary('w', summary({}, { truncated: true }));
		await vi.waitFor(() => expect(cards).toHaveLength(1));
		expect(cards[0]).toMatchObject({
			buttons: ['OK', 'Don’t Show Again'],
			message: `The Git repository at “${ROOT}” has too many active changes, only a subset of Git features will be enabled.`,
			severity: 'warning',
		});

		port.git.setSummary('w', summary({}, { revision: 2, truncated: true }));
		cards[0]?.answer('Don’t Show Again');
		await vi.waitFor(() =>
			expect(settings.getSnapshot().snapshot?.values['git.ignore_limit_warning']).toBe(true),
		);
		port.git.setSummary(
			'w',
			summary({}, { truncated: true }, { repository: '/b', truncated: true }),
		);

		await settled();
		expect(cards).toEqual([]);
	});
});

describe('the missing-Git warning', () => {
	it('waits for the settings file, so a Don’t Show Again it holds stands', async () => {
		const settings = lateSettings({ 'git.ignore_missing_git_warning': true });
		const { cards, follow, port } = windowOver(settings.control);
		port.makeDirectory(`${ROOT}/.git`);
		port.git.setSummary('w', summary({ git: { state: 'missing', version: null } }));
		follow();
		await settled();

		settings.arrive();

		await settled();
		expect(cards).toEqual([]);
	});

	it('warns only when the root is a Git repository, offering its machine’s download', async () => {
		const { cards, follow, opened, port } = windowOver();
		port.git.setSummary('w', summary({ git: { state: 'missing', version: null } }));
		const away = follow();
		await settled();
		expect(cards).toEqual([]);
		away.dispose();

		port.makeDirectory(`${ROOT}/.git`);
		follow();
		await vi.waitFor(() => expect(cards).toHaveLength(1));
		expect(cards[0]).toMatchObject({
			buttons: ['Download Git', 'Don’t Show Again'],
			message: 'Git not found. Install it to use Source Control.',
		});
		cards[0]?.answer('Download Git');

		await vi.waitFor(() =>
			expect(opened).toHaveBeenCalledWith('https://git-scm.com/download/linux'),
		);
	});
});

describe('the old Git warnings', () => {
	it('tell of a Windows Git with known issues once in the run, and never after Don’t Show Again', async () => {
		const stored = new Map<string, string>();
		const storage: FileRecordStorage = {
			getItem: (key) => stored.get(key) ?? null,
			scopeOf: () => ({ machine: 'local', session: 'default' }),
			setItem: (key, value) => void stored.set(key, value),
		};
		const old = summary({ git: { state: 'ok', version: '2.26.2.windows.1' } });
		const { cards, follow, opened, port } = windowOver(undefined, { rules: WINDOWS, storage });
		port.git.setSummary('w', old);
		follow();
		await vi.waitFor(() => expect(cards).toHaveLength(1));
		expect(cards[0]).toMatchObject({
			buttons: ['Update Git', 'Don’t Show Again'],
			message:
				'There are known issues with the installed Git “2.26.2.windows.1”. Please update to Git >= 2.27 for the git features to work correctly.',
		});
		cards[0]?.answer('Update Git');
		await vi.waitFor(() => expect(opened).toHaveBeenCalledWith('https://git-scm.com/download/win'));
		follow();
		await settled();
		expect(cards).toEqual([]);

		const next = windowOver(undefined, { rules: WINDOWS, storage });
		next.port.git.setSummary('w', old);
		next.follow();
		await vi.waitFor(() => expect(next.cards).toHaveLength(1));
		next.cards[0]?.answer('Don’t Show Again');
		await settled();

		const last = windowOver(undefined, { rules: WINDOWS, storage });
		last.port.git.setSummary('w', old);
		last.follow();
		await settled();
		expect(last.cards).toEqual([]);
	});

	it.each([
		[
			'1.8.3.1',
			undefined,
			'You seem to have git “1.8.3.1” installed. Orchbee works best with git >= 2.',
		],
		['2.26.2', undefined, undefined],
		['2.27.0.windows.1', WINDOWS, undefined],
	])('for Git %s', async (version, rules, message) => {
		const { cards, follow, port } = windowOver(undefined, rules === undefined ? {} : { rules });
		const state = message === undefined ? 'ok' : 'too-old';
		port.git.setSummary('w', summary({ git: { state, version } }));
		follow();
		await settled();
		expect(cards.map((card) => card.message)).toEqual(message === undefined ? [] : [message]);
	});
});
