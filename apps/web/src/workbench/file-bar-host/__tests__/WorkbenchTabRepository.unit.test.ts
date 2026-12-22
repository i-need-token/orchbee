import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
	FileResource,
	FileSessionRegistry,
	FileWorkspaceSession,
} from '../../../file-session';
import type { StandingTerminal } from '../standingTerminals';
import { WorkbenchTabRepositories } from '../WorkbenchTabRepositories';
import type { WorkbenchTabRepositoryPlace } from '../WorkbenchTabRepository';

const HERE = 'this-computer';
const REPOSITORY = '/work/other';

/** One Workspace whose sessions, its own and its terminals', each show the repositories given. */
function workspaceWith(own: readonly string[] | null) {
	const machines = new Map<string, string>([['workspace', HERE]]);
	/** By session: the repositories it shows; null until its machine answers. */
	const shown = new Map<string, readonly string[] | null>([['workspace', own]]);
	const standing: StandingTerminal[] = [];
	const listeners = new Set<() => void>();
	const open = new Map<string, number>();
	const publish = (): void => {
		for (const listener of listeners) listener();
	};
	const listen = (listener: () => void): (() => void) => {
		listeners.add(listener);
		return () => listeners.delete(listener);
	};
	const sessions = {
		capabilities: new Set(['files-terminal']),
		has: (id: string) => machines.has(id),
		hold: (workspaceId: string, terminal: string | null) => {
			const id = terminal ?? workspaceId;
			open.set(id, (open.get(id) ?? 0) + 1);
			return {
				release: () => open.set(id, (open.get(id) ?? 0) - 1),
				session: { terminal, workspaceId } as FileWorkspaceSession,
			};
		},
		subscribe: listen,
	} as unknown as FileSessionRegistry;
	const changesOf = ({ terminal, workspaceId }: FileWorkspaceSession) => {
		const id = terminal ?? workspaceId;
		return {
			around: ({ path }: FileResource) => {
				const known = shown.get(id);
				if (known === undefined || known === null) return undefined;
				const holds = (repository: string): boolean => path.startsWith(`${repository}/`);
				const repository = known.find(holds);
				if (repository !== undefined) return { repository, shown: true };
				// The Workspace's own session reads the file, and finds the repository around it.
				return terminal === null && holds(REPOSITORY)
					? { repository: REPOSITORY, shown: false }
					: null;
			},
			group: () => (shown.get(id)?.includes(REPOSITORY) ? [{ readBy: id }] : null),
			shows: (repository: string) => shown.get(id)?.includes(repository) ?? null,
			subscribe: listen,
		} as unknown as ReturnType<WorkbenchTabRepositoryPlace['changesOf']>;
	};
	const repositories = new WorkbenchTabRepositories({
		changesOf,
		machineOf: (id) => machines.get(id) ?? HERE,
		sessions,
		terminalsOn: (_workspace, machine) =>
			Promise.resolve(
				standing.filter(({ terminal }) => machines.has(terminal) && machine === HERE),
			),
		workspaceId: 'workspace',
	});
	return {
		addTerminal: (terminal: string, folder: string, repositoriesShown: readonly string[]) => {
			machines.set(terminal, HERE);
			shown.set(terminal, repositoriesShown);
			standing.push({ folder, terminal });
			publish();
		},
		closeTerminal: (terminal: string) => {
			machines.delete(terminal);
			publish();
		},
		follow: (terminal: string | null) => repositories.follow(terminal),
		/** Shows the tab of the repository's changes, opened through `terminal`. */
		list: (terminal?: string) => {
			const list = repositories.of({
				input: {
					group: 'workingTree',
					kind: 'multi-diff',
					repository: REPOSITORY,
					reveal: null,
					title: 'Changes',
				},
				machine: undefined,
				terminal,
			});
			if (list === null) throw new Error('The tab lists a repository.');
			const leave = list.subscribe(() => undefined);
			return {
				gone: () => list.reader().gone,
				leave,
				readBy: () => list.group(REPOSITORY, 'workingTree')?.[0],
			};
		},
		/** Shows the tab of a file, which names no terminal. */
		show: (path: string) => {
			const git = repositories.git({
				input: { kind: 'file', resource: { key: path, path } },
				machine: undefined,
				terminal: undefined,
			});
			if (git === null) throw new Error('The tab shows a file.');
			const leave = git.subscribe(() => undefined);
			return { leave, readBy: () => git.reader().terminal };
		},
		openSessions: () => [...open].filter(([, holds]) => holds > 0).map(([id]) => id),
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(60_000);

describe('the changes a tab lists', () => {
	it('come from their repository whichever terminal is in front', async () => {
		const workspace = workspaceWith(['/work/main']);
		workspace.addTerminal('in-main', '/work/main', ['/work/main']);
		workspace.addTerminal('in-other', REPOSITORY, [REPOSITORY]);
		workspace.follow('in-other');
		const opened = workspace.list('in-other');
		expect(opened.readBy()).toEqual({ readBy: 'in-other' });
		workspace.follow('in-main');
		await settle();
		expect(opened.readBy()).toEqual({ readBy: 'in-other' });
		expect(opened.gone()).toBe(false);
		opened.leave();
		await settle();
		expect(workspace.openSessions()).toEqual([]);
	});

	it('come from a terminal in the repository when the tab names none', async () => {
		const workspace = workspaceWith(['/work/main']);
		workspace.addTerminal('elsewhere', '/work/third', ['/work/third']);
		workspace.addTerminal('in-other', `${REPOSITORY}/src`, [REPOSITORY]);
		const restored = workspace.list();
		await settle();
		expect(restored.readBy()).toEqual({ readBy: 'in-other' });
		expect(workspace.openSessions()).toEqual(['in-other']);
	});

	it('say the repository is gone once nothing shows it, until a terminal does', async () => {
		const workspace = workspaceWith(['/work/main']);
		workspace.addTerminal('in-other', REPOSITORY, [REPOSITORY]);
		workspace.addTerminal('beside', REPOSITORY, [REPOSITORY]);
		const opened = workspace.list('in-other');
		workspace.closeTerminal('in-other');
		await settle();
		expect(opened.readBy()).toEqual({ readBy: 'beside' });
		workspace.closeTerminal('beside');
		expect(opened.gone()).toBe(false);
		await settle();
		expect(opened.gone()).toBe(true);
		workspace.addTerminal('back', REPOSITORY, [REPOSITORY]);
		workspace.follow('back');
		expect(opened.gone()).toBe(false);
		expect(opened.readBy()).toEqual({ readBy: 'back' });
	});

	it('are not gone while the machine that holds them does not answer', async () => {
		const workspace = workspaceWith(null);
		const opened = workspace.list();
		await settle();
		expect(opened.readBy()).toBeUndefined();
		expect(opened.gone()).toBe(false);
	});
});

describe("the Git of a file's tab", () => {
	it('goes through a session that shows the innermost repository around the file', async () => {
		const worktree = '/work/main/worktrees/fix';
		const workspace = workspaceWith(['/work/main']);
		workspace.addTerminal('in-main', '/work/main/src', ['/work/main']);
		workspace.addTerminal('in-other', REPOSITORY, [REPOSITORY]);
		workspace.addTerminal('in-worktree', `${worktree}/src`, [worktree]);
		const inMain = workspace.show('/work/main/src/file.ts');
		const inOther = workspace.show(`${REPOSITORY}/file.ts`);
		const inWorktree = workspace.show(`${worktree}/file.ts`);
		await settle();
		expect(inMain.readBy()).toBeNull();
		expect(inOther.readBy()).toBe('in-other');
		expect(inWorktree.readBy()).toBe('in-worktree');
		inOther.leave();
		inWorktree.leave();
		await settle();
		expect(workspace.openSessions()).toEqual(['workspace']);
	});
});
