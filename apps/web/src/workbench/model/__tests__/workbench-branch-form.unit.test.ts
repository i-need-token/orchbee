import { describe, expect, it } from 'vitest';

import type { WorkbenchRepository } from '../../types/workbench-repositories';
import { branchForm } from '../workbench-branch-form';

type Checkout = WorkbenchRepository['checkouts'][number];

const HOLDER = '/code/mall-worktrees/refunds';

function checkout(path: string, branch: string, workspaceId?: string): Checkout {
	return {
		branch,
		linked: path.includes('-worktrees'),
		missing: false,
		path,
		workspaces: workspaceId === undefined ? [] : [{ workspaceId }],
	};
}

function repository(
	name: string,
	{ branches = [], checkouts = [], stoodIn = true }: Partial<WorkbenchRepository> = {},
): WorkbenchRepository {
	const root = `/code/mall/${name}`;
	return {
		base: 'main',
		branches,
		checkouts: [checkout(root, 'main'), ...checkouts],
		commonDirectory: `${root}/.git`,
		directory: root,
		moreBranches: false,
		name,
		root,
		stoodIn,
	};
}

type Entry = Parameters<typeof branchForm>[0];

function form({
	repositories,
	...entry
}: Partial<Omit<Entry, 'draft' | 'survey'>> & {
	readonly draft?: Partial<Entry['draft']>;
	readonly repositories: readonly WorkbenchRepository[];
}) {
	const { adds, draft, proposed, remembered = [] } = entry;
	return branchForm({
		adds,
		draft: {
			added: [],
			bases: new Map(),
			keepsDefaults: false,
			name: 'refunds',
			path: '',
			ticks: new Map(),
			...draft,
		},
		proposed,
		remembered,
		survey: { groupName: 'mall', repositories, source: '/code/mall', together: true },
	});
}

const create = (names: readonly string[], more: Record<string, unknown> = {}) => ({
	branch: 'refunds',
	kind: 'create',
	repositories: names.map((name) => ({
		directory: `/code/mall/${name}`,
		root: `/code/mall/${name}`,
	})),
	together: true,
	...more,
});

// What a person reads in the form is what Git is then asked for, in every repository at once.
describe('branchForm', () => {
	it('makes the branch in every repository stood in, each from its own base', () => {
		const { opening } = form({
			draft: { bases: new Map([['/code/mall/api/.git', 'develop']]) },
			repositories: [repository('web'), repository('api'), repository('docs', { stoodIn: false })],
		});
		expect(opening).toEqual({
			...create([]),
			repositories: [
				{ directory: '/code/mall/web', root: '/code/mall/web' },
				{ base: 'develop', directory: '/code/mall/api', root: '/code/mall/api' },
			],
		});
	});

	it('starts with the repositories used last with the one stood in', () => {
		const names = [repository('web'), repository('api', { stoodIn: false })];
		const remembered = [names.map(({ commonDirectory }) => ({ commonDirectory }))];
		expect(form({ remembered, repositories: names }).opening).toEqual(create(['web', 'api']));
		expect(form({ repositories: names }).opening).toEqual(create(['web']));
	});

	it('proposes a name that no repository has', () => {
		const taken = { committedAt: 1, local: false, name: 'new-branch', remote: 'origin' };
		const { branch, proposal } = form({
			draft: { name: '' },
			repositories: [repository('web'), repository('api', { branches: [taken] })],
		});
		expect([branch, proposal]).toEqual(['new-branch-2', 'new-branch-2']);
	});

	it('goes to the Workspace that has the branch, or opens its files', () => {
		const has = (workspaceId?: string) => [
			repository('web', { checkouts: [checkout(`${HOLDER}/web`, 'refunds', workspaceId)] }),
			repository('api', { checkouts: [checkout(`${HOLDER}/api`, 'refunds', workspaceId)] }),
		];
		expect(form({ repositories: has('there') }).opening).toEqual({
			kind: 'enter',
			workspaceId: 'there',
		});
		expect(form({ repositories: has() }).opening).toEqual(create(['web', 'api'], { path: HOLDER }));
	});

	it('sends the present repositories too as it adds one to a Workspace', () => {
		const adds = {
			branch: 'refunds',
			folder: HOLDER,
			members: [{ branch: 'refunds', name: 'web', path: `${HOLDER}/web` }],
			workspace: 'refunds',
		};
		const web = repository('web', {
			checkouts: [checkout(`${HOLDER}/web`, 'refunds', 'there')],
		});
		expect(form({ adds, repositories: [web] }).opening).toBeNull();
		expect(form({ adds, repositories: [web, repository('api')] }).opening).toEqual(
			create(['web', 'api'], { path: HOLDER }),
		);
		// Git gives one branch to one worktree, so a repository that has it elsewhere cannot join.
		const elsewhere = repository('api', { checkouts: [checkout('/other/api', 'refunds')] });
		expect(form({ adds, repositories: [web, elsewhere] })).toMatchObject({
			elsewhere: '/other/api',
			opening: null,
		});
	});
});
