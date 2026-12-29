import { createOrchbeeIntl } from '@orchbee/i18n';
import { describe, expect, it, vi } from 'vitest';

import {
	FileSessionRegistry,
	MemoryFileSessionPort,
	type FileCapability,
	type FileRootEvent,
	type FileSessionPort,
	type FileWorkspaceSession,
	type GitLogCommit,
	type GitRepositorySummary,
	type GitSummaryEvent,
} from '../../file-session';
import { FileBarPlaces, type FileBarPlace } from '../FileBarPlaces';

const HOME = 'local';
const AWAY = 'away';

/** Where a Workspace's files are, or a terminal stands. */
interface Ground {
	readonly folder: string;
	readonly machine: string;
}

/**
 * The files of Workspaces and terminals on several machines. A session follows its Workspace to
 * another one: each of its streams gets a gap and starts again there, the root's first.
 */
class Fleet implements FileSessionPort {
	readonly capabilities: ReadonlySet<FileCapability> = new Set([
		'files',
		'files-history',
		'files-terminal',
	]);
	readonly session = null;
	readonly #grounds = new Map<string, Ground>();
	readonly #listeners = new Set<() => void>();
	readonly #machines = new Map<string, MemoryFileSessionPort>();
	/** What starts the streams of each Workspace or terminal again. */
	readonly #restarts = new Map<string, Set<() => void>>();
	readonly #terminals = new Set<string>();

	machine(name: string): MemoryFileSessionPort {
		const machine =
			this.#machines.get(name) ??
			new MemoryFileSessionPort({
				answering: 'manual',
				capabilities: ['files', 'files-history'],
				machine: name,
			});
		this.#machines.set(name, machine);
		return machine;
	}

	/** Puts a Workspace's files somewhere, or a terminal, whose folder no one but its machine tells. */
	place(id: string, ground: Ground, kind: 'terminal' | 'workspace' = 'workspace'): void {
		const moved = (this.#grounds.get(id)?.machine ?? ground.machine) !== ground.machine;
		this.#grounds.set(id, ground);
		if (kind === 'terminal') this.#terminals.add(id);
		const machine = this.machine(ground.machine);
		machine.makeDirectory(ground.folder);
		machine.setRoot(id, ground.folder);
		if (moved) for (const restart of this.#restarts.get(id) ?? []) restart();
		for (const listener of this.#listeners) listener();
	}

	/** How many streams of a Workspace or terminal are followed on the machine it is on. */
	followed(id: string): number {
		return this.#restarts.get(id)?.size ?? 0;
	}

	/** Has every machine give the answers asked for by now. */
	flush(): void {
		for (const machine of this.#machines.values()) machine.flush();
	}

	folderOf(id: string): string | null {
		return this.#terminals.has(id) ? null : (this.#grounds.get(id)?.folder ?? null);
	}

	has(id: string): boolean {
		return this.#grounds.has(id);
	}

	machineOf(id: string): string {
		return this.#grounds.get(id)?.machine ?? HOME;
	}

	subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}

	open(workspaceId: string, terminal: string | null): FileWorkspaceSession {
		const id = terminal ?? workspaceId;
		const sessions = new Map<string, FileWorkspaceSession>();
		const now = (): FileWorkspaceSession => {
			const name = this.machineOf(id);
			const session = sessions.get(name) ?? this.machine(name).open(id);
			sessions.set(name, session);
			return session;
		};
		const root = this.#following<FileRootEvent>(id, { kind: 'gap' }, (listener) =>
			now().subscribe(listener),
		);
		const summary = this.#following<GitSummaryEvent>(id, { kind: 'gap' }, (listener) =>
			now().git.subscribe(listener),
		);
		const machineOf = (): string => this.machineOf(id);
		return {
			...now(),
			git: new Proxy(now().git, {
				get: (_git, name) =>
					name === 'subscribe' ? summary : (Reflect.get(now().git, name) as unknown),
			}),
			get machine() {
				return machineOf();
			},
			subscribe: root,
			terminal,
			workspaceId,
		};
	}

	#following<Event>(
		id: string,
		gap: Event,
		follow: (listener: (event: Event) => void) => () => void,
	): (listener: (event: Event) => void) => () => void {
		const restarts = this.#restarts.get(id) ?? new Set();
		this.#restarts.set(id, restarts);
		return (listener) => {
			let unfollow = follow(listener);
			const restart = (): void => {
				unfollow();
				listener(gap);
				unfollow = follow(listener);
			};
			restarts.add(restart);
			return () => {
				restarts.delete(restart);
				unfollow();
			};
		};
	}
}

function repositorySummary(repository: string, commit: string): GitRepositorySummary {
	return {
		busy: null,
		commonDirectory: null,
		counts: { index: 0, merge: 0, untracked: 0, workingTree: 2 },
		head: { branch: 'main', commit, detached: false, unborn: false },
		kind: 'root',
		operation: 'none',
		repository,
		revision: 1,
		stale: false,
		submodules: null,
		truncated: false,
		upstream: null,
		warm: true,
	};
}

/**
 * Gives a machine a repository with two changes and some commits, each of which names what it is of,
 * and has the session of `id` list it.
 */
function commitTo(
	machine: MemoryFileSessionPort,
	id: string,
	folder: string,
	name: string,
	count = 3,
): void {
	const hash = (index: number): string => `${index}`.repeat(40);
	const commits = Array.from({ length: count }, (_, index) => count - index).map(
		(index): GitLogCommit => ({
			authorEmail: 'someone@example.invalid',
			authorName: 'Someone',
			authorTimeMs: index,
			commit: hash(index),
			commitTimeMs: index,
			message: `${name} ${index}`,
			parents: index === 1 ? [] : [hash(index - 1)],
			path: null,
			refs: index === count ? ['HEAD -> refs/heads/main'] : [],
			statistics: null,
		}),
	);
	machine.git.setLog(folder, commits);
	machine.git.setRefs(
		folder,
		[
			{
				commit: hash(count),
				details: null,
				name: 'main',
				tracking: null,
				type: 'head',
				upstream: null,
			},
		],
		[],
	);
	machine.git.setStatus(
		folder,
		1,
		['one', 'two'].map((file) => ({
			original: null,
			path: `${folder}/${name} ${file}`,
			submodule: false,
			x: '.',
			y: 'M',
		})),
	);
	machine.git.setSummary(id, {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: [repositorySummary(folder, hash(count))],
		repositoriesTruncated: false,
		unsafe: [],
	});
}

/** The names a place's rows show of its changes and its commits. */
function rowsOf(place: FileBarPlace | null): readonly string[] {
	if (place === null) return [];
	const { graph, model } = place.sourceControl;
	const rows: string[] = [];
	for (let index = 0; index < model.changes.rowCount; index += 1) {
		const { element } = model.changes.rowAt(index);
		if (element.kind === 'resource') rows.push(element.resource.path);
	}
	for (let index = 0; index < graph.tree.rowCount; index += 1) {
		const { element } = graph.tree.rowAt(index);
		if (element.kind === 'entry') rows.push(element.entry.commit?.message ?? '');
	}
	return rows;
}

/** The File Bar over a fleet: it shows one place at a time, whose views follow it while they show. */
function fileBar(fleet: Fleet) {
	const places = new FileBarPlaces({
		intl: createOrchbeeIntl('en-US'),
		sessions: new FileSessionRegistry(fleet),
		settings: undefined,
		storage: undefined,
	});
	/** Every row that showed since the last switch. */
	const seen = new Set<string>();
	let shown: readonly [string, string | null] | null = null;
	let views: { readonly place: FileBarPlace; readonly rest: () => void } | null = null;
	const place = (): FileBarPlace | null => (shown === null ? null : places.placeOf(...shown));
	const follow = (): void => {
		const now = place();
		if (now !== views?.place) {
			views?.rest();
			views = null;
		}
		if (now !== null && views === null) {
			const { graph, model } = now.sourceControl;
			const rests = [model.wake(), graph.wake(() => undefined)];
			views = { place: now, rest: () => rests.forEach((rest) => rest()) };
		}
		for (const row of rowsOf(place())) seen.add(row);
	};
	places.subscribe(follow);
	return {
		place,
		places,
		/** Shows a Workspace's files, or a terminal's, and gives the rows of its first frame. */
		show: (workspaceId: string, terminal: string | null = null): readonly string[] => {
			views?.rest();
			views = null;
			seen.clear();
			shown = [workspaceId, terminal];
			const rows = rowsOf(place());
			follow();
			places.show(workspaceId, terminal, true);
			follow();
			return rows;
		},
		/** Has the machines answer until nothing is left to ask, and gives every row shown meanwhile. */
		settle: async (): Promise<readonly string[]> => {
			for (let turn = 0; turn < 50; turn += 1) {
				await Promise.resolve();
				follow();
				fleet.flush();
				follow();
			}
			return [...seen];
		},
	};
}

const ONE = ['/one/one one', '/one/one two', 'one 3', 'one 2', 'one 1'];
const TWO = ['/two/two one', '/two/two two', 'two 3', 'two 2', 'two 1'];

/** Two Workspaces of a machine, each in a repository of its own. */
function twoWorkspaces(): Fleet {
	const fleet = new Fleet();
	fleet.place('w1', { folder: '/one', machine: HOME });
	fleet.place('w2', { folder: '/two', machine: HOME });
	commitTo(fleet.machine(HOME), 'w1', '/one', 'one');
	commitTo(fleet.machine(HOME), 'w2', '/two', 'two');
	return fleet;
}

describe('what the File Bar showed last', () => {
	it('is there as the place shows again, and stays the same rows where nothing changed', async () => {
		const fleet = twoWorkspaces();
		const bar = fileBar(fleet);
		bar.show('w1');
		await bar.settle();
		expect(rowsOf(bar.place())).toEqual(ONE);

		expect(bar.show('w2')).toEqual([]);
		expect(await bar.settle()).toEqual(TWO);
		// A place that does not show is remembered, not followed.
		expect(fleet.followed('w1')).toBe(0);

		expect(bar.show('w1')).toEqual(ONE);
		const relisted = vi.fn<() => void>();
		const { graph, model } = bar.place()?.sourceControl ?? {};
		for (const tree of [graph?.tree, model?.changes]) {
			tree?.subscribe(({ kind }) => {
				if (kind === 'rows') relisted();
			});
		}
		expect(await bar.settle()).toEqual(ONE);
		expect(relisted).not.toHaveBeenCalled();
	});

	it('takes in place what changed meanwhile, beside rows that stay the same', async () => {
		const fleet = twoWorkspaces();
		const bar = fileBar(fleet);
		const lastCommits = (): readonly unknown[] => {
			const tree = bar.place()?.sourceControl.graph.tree;
			const count = tree?.rowCount ?? 0;
			return [count - 2, count - 1].map((index) => tree?.rowAt(index).element);
		};
		bar.show('w1');
		await bar.settle();
		const before = lastCommits();
		bar.show('w2');
		await bar.settle();
		commitTo(fleet.machine(HOME), 'w1', '/one', 'one', 4);

		expect(bar.show('w1')).toEqual(ONE);
		await bar.settle();
		expect(rowsOf(bar.place())).toEqual([...ONE.slice(0, 2), 'one 4', ...ONE.slice(2)]);
		const after = lastCommits();
		expect(after.map((row, index) => row === before[index])).toEqual([true, true]);
	});

	it.each([
		{ ground: { folder: '/one', machine: AWAY }, where: 'on another machine' },
		{ ground: { folder: '/three', machine: HOME }, where: 'in another folder' },
	])('never shows for files that are $where since', async ({ ground }) => {
		const fleet = twoWorkspaces();
		const bar = fileBar(fleet);
		bar.show('w1');
		await bar.settle();
		bar.show('w2');
		await bar.settle();
		commitTo(fleet.machine(ground.machine), 'w1', ground.folder, 'new');
		fleet.place('w1', ground);

		expect(bar.show('w1')).toEqual([]);
		const shown = await bar.settle();
		expect(shown).toHaveLength(5);
		expect(shown.every((row) => row.includes('new '))).toBe(true);
	});

	it('goes as the files move to another machine below the views', async () => {
		const fleet = twoWorkspaces();
		const bar = fileBar(fleet);
		bar.show('w1');
		await bar.settle();
		commitTo(fleet.machine(AWAY), 'w1', '/one', 'new');
		fleet.place('w1', { folder: '/one', machine: AWAY });

		expect(rowsOf(bar.place())).toEqual([]);
		await bar.settle();
		expect(rowsOf(bar.place())).toEqual([
			'/one/new one',
			'/one/new two',
			'new 3',
			'new 2',
			'new 1',
		]);
	});

	it('waits for a terminal to say that it stands where it did', async () => {
		const fleet = twoWorkspaces();
		fleet.place('t1', { folder: '/one', machine: HOME }, 'terminal');
		commitTo(fleet.machine(HOME), 't1', '/one', 'one');
		const bar = fileBar(fleet);
		bar.show('w1', 't1');
		await bar.settle();
		const before = bar.place();
		bar.show('w2');
		await bar.settle();

		expect(bar.show('w1', 't1')).toEqual([]);
		await bar.settle();
		expect(bar.place()).toBe(before);
		expect(rowsOf(before)).toEqual(ONE);

		bar.show('w2');
		await bar.settle();
		commitTo(fleet.machine(HOME), 't1', '/three', 'new');
		fleet.place('t1', { folder: '/three', machine: HOME }, 'terminal');
		expect(bar.show('w1', 't1')).toEqual([]);
		const shown = await bar.settle();
		expect(shown).toHaveLength(5);
		expect(shown.every((row) => row.includes('new '))).toBe(true);
	});

	it('lets the places shown longest ago go', async () => {
		const fleet = new Fleet();
		const ids = Array.from({ length: 40 }, (_, index) => `w${index}`);
		for (const id of ids) {
			fleet.place(id, { folder: `/${id}`, machine: HOME });
			commitTo(fleet.machine(HOME), id, `/${id}`, id);
		}
		const bar = fileBar(fleet);
		for (const id of ids) {
			bar.show(id);
			await bar.settle();
		}
		const remembered = ids.map((id) => rowsOf(bar.places.placeOf(id, null)).length > 0);
		expect(remembered.at(-2)).toBe(true);
		expect(remembered[0]).toBe(false);
		// None between those that stay went before an older one.
		expect(remembered.indexOf(true)).toBe(remembered.lastIndexOf(false) + 1);
		expect(fleet.machine(HOME).openWorkspaces()).toHaveLength(
			remembered.filter((each) => each).length,
		);
	});
});
