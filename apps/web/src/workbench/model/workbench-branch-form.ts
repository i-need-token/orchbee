import {
	sameDirectorySpelling,
	workspaceWorktrees,
	worktreePathExample,
	worktreesShareFolder,
} from '@orchbee/workbench-client-protocol';

import type {
	WorkbenchRepository,
	WorkbenchRepositoryCheckout,
	WorkbenchRepositorySurvey,
} from '../types/workbench-repositories';
import type {
	WorkbenchRepositoryAddition,
	WorkbenchWorktreeFormDraft,
} from '../types/workbench-worktree-form';
import type { WorkbenchBranchOpening } from '../types/workbench-worktrees';

/** Repositories that a person used together, known by the folders of their Git databases. */
type RepositorySet = readonly { readonly commonDirectory: string }[];

/** What the form was opened with and what the person has entered since. */
interface BranchFormEntry {
	/** The Workspace that takes one more repository; absent for a new branch. */
	readonly adds: WorkbenchRepositoryAddition | undefined;
	readonly draft: WorkbenchWorktreeFormDraft;
	/** The name that a blank field takes where it is free; absent for the form's own. */
	readonly proposed: string | undefined;
	/** The repositories used together before, the latest first. */
	readonly remembered: readonly RepositorySet[];
	/** Null while it is being read, and where nothing can be made. */
	readonly survey: WorkbenchRepositorySurvey | null;
}

/** A repository as the form lists it. */
export interface BranchFormRepository {
	/** It has the branch already, so no new one starts there. */
	readonly hasBranch: boolean;
	/** The Workspace has its worktree, which stays. */
	readonly included: boolean;
	readonly repository: WorkbenchRepository;
	readonly ticked: boolean;
}

/** What the form shows and would do now. */
export interface BranchForm {
	/** The branch that submitting opens or makes. */
	readonly branch: string;
	/** Where the branch is checked out, which keeps it from the worktrees that it is wanted with. */
	readonly elsewhere: string | null;
	/** Every ticked repository has the branch. */
	readonly exists: boolean;
	/** Where the files are, or go beside others; null where the location rule decides. */
	readonly folder: string | null;
	/** Null while there is nothing to submit. */
	readonly opening: WorkbenchBranchOpening | null;
	/** The name that a blank field takes. */
	readonly proposal: string;
	readonly repositories: readonly BranchFormRepository[];
	/** The worktrees lie in a folder that they share. */
	readonly shared: boolean;
}

const PROPOSED_BRANCH = 'new-branch';

/** What a person types as a branch's name: a space, which no branch may have, becomes a dash. */
function branchNameOf(text: string): string {
	return text.trim().replaceAll(/\s+/gu, '-');
}

/** `name`, or the first of `name-2`, `name-3` and so on, that none of the repositories has. */
function freeName(name: string, repositories: readonly WorkbenchRepository[]): string {
	const taken = new Set(
		repositories.flatMap(({ branches, checkouts }) =>
			[...branches.map((branch) => branch.name), ...checkouts.map(({ branch }) => branch)].map(
				(each) => each?.toLowerCase(),
			),
		),
	);
	let free = name;
	for (let count = 2; taken.has(free.toLowerCase()); count += 1) free = `${name}-${count}`;
	return free;
}

function checkoutOf(
	{ checkouts }: WorkbenchRepository,
	branch: string,
): WorkbenchRepositoryCheckout | undefined {
	return checkouts.find((checkout) => !checkout.missing && checkout.branch === branch);
}

function isMember(
	{ checkouts }: WorkbenchRepository,
	{ members }: WorkbenchRepositoryAddition,
): boolean {
	return checkouts.some(({ path }) =>
		members.some((member) => sameDirectorySpelling(member.path, path)),
	);
}

/** The repositories that the person stands in, or the first where they stand in none. */
function startingRepositories(
	repositories: readonly WorkbenchRepository[],
): readonly WorkbenchRepository[] {
	const stoodIn = repositories.filter((repository) => repository.stoodIn);
	return stoodIn.length > 0 ? stoodIn : repositories.slice(0, 1);
}

/** The repositories used together last with one that the person stands in. */
export function usedTogetherLast<Known extends RepositorySet>(
	repositories: readonly WorkbenchRepository[],
	remembered: readonly Known[],
): Known | undefined {
	const start = new Set(
		startingRepositories(repositories).map(({ commonDirectory }) => commonDirectory),
	);
	return remembered.find((set) => set.some(({ commonDirectory }) => start.has(commonDirectory)));
}

/**
 * The repositories ticked until the person changes that: those used together last, or else those
 * they stand in. A repository to add is ticked where it is the only one.
 */
function firstTicks(
	repositories: readonly WorkbenchRepository[],
	{ adds, remembered }: BranchFormEntry,
): ReadonlySet<string> {
	let first: RepositorySet;
	if (adds === undefined) {
		first = usedTogetherLast(repositories, remembered) ?? startingRepositories(repositories);
	} else {
		const others = repositories.filter((repository) => !isMember(repository, adds));
		first = others.length === 1 ? others : [];
	}
	return new Set(first.map(({ commonDirectory }) => commonDirectory));
}

/** Goes to the Workspace that has the checkout, or opens it. */
function asItIs({
	path,
	workspaces: [there],
}: WorkbenchRepositoryCheckout): WorkbenchBranchOpening {
	return there === undefined
		? { kind: 'open', path }
		: { kind: 'enter', workspaceId: there.workspaceId };
}

/** What the New Branch form, or Add a Repository, shows for what the person has entered so far. */
export function branchForm(entry: BranchFormEntry): BranchForm {
	const { adds, draft, proposed, survey } = entry;
	const found = survey?.repositories ?? [];
	const known = new Set(found.map(({ commonDirectory }) => commonDirectory));
	const added = draft.added.filter(({ commonDirectory }) => !known.has(commonDirectory));
	const all = [...found, ...added];
	const proposal = adds?.branch ?? freeName(proposed ?? PROPOSED_BRANCH, all);
	const named = branchNameOf(draft.name);
	const branch = adds !== undefined || named === '' ? proposal : named;
	const first = firstTicks(all, entry);
	const repositories = all.map((repository): BranchFormRepository => {
		const { branches, commonDirectory } = repository;
		const included = adds !== undefined && isMember(repository, adds);
		return {
			hasBranch:
				checkoutOf(repository, branch) !== undefined ||
				branches.some(({ name }) => name === branch),
			included,
			repository,
			ticked: included || (draft.ticks.get(commonDirectory) ?? first.has(commonDirectory)),
		};
	});
	const ticked = repositories.filter((each) => each.ticked);
	const unused = new Set(
		repositories.flatMap((each) =>
			each.ticked ? [] : added.filter((one) => one === each.repository),
		),
	);
	// A repository that the person added and then left out changes nothing for the others.
	const shared =
		survey !== null &&
		survey.together &&
		worktreesShareFolder(
			all.filter((repository) => !unused.has(repository)),
			survey.source,
		);
	const form = {
		branch,
		elsewhere: null,
		exists: ticked.length > 0 && ticked.every(({ hasBranch }) => hasBranch),
		folder: null,
		opening: null,
		proposal,
		repositories,
		shared,
	};
	const create = (path: string | null): WorkbenchBranchOpening => ({
		branch,
		kind: 'create',
		...(path === null ? {} : { path }),
		repositories: ticked.map(({ hasBranch, repository }) => {
			const base = draft.bases.get(repository.commonDirectory) ?? '';
			return {
				...(hasBranch || base === '' ? {} : { base }),
				directory: repository.directory,
				root: repository.root,
			};
		}),
		together: shared,
	});
	const placed = ticked.flatMap(({ included, repository }) => {
		const checkout = checkoutOf(repository, branch);
		return checkout === undefined || included
			? []
			: [{ checkout, folder: workspaceWorktrees(all, checkout.path)?.folder ?? null }];
	});
	if (adds !== undefined) {
		const { folder } = adds;
		const away = placed.find(
			(one) => one.folder === null || !sameDirectorySpelling(one.folder, folder),
		);
		if (away !== undefined) return { ...form, elsewhere: away.checkout.path, folder };
		return ticked.every(({ included }) => included)
			? { ...form, folder }
			: { ...form, folder, opening: create(folder) };
	}
	const [checkedOut] = placed;
	if (ticked.length === 0) return form;
	if (checkedOut === undefined) {
		return { ...form, opening: create(draft.path === '' ? null : draft.path) };
	}
	if (ticked.length === 1) {
		const { checkout } = checkedOut;
		return { ...form, folder: checkout.path, opening: asItIs(checkout) };
	}
	const folder = placed.find((one) => one.folder !== null)?.folder ?? null;
	const away = placed.find(
		(one) => folder === null || one.folder === null || !sameDirectorySpelling(one.folder, folder),
	);
	if (away !== undefined) {
		const { checkout } = away;
		return {
			...form,
			elsewhere: checkout.path,
			folder: checkout.path,
			opening: asItIs(checkout),
		};
	}
	// A Workspace that has all of them is gone to, and otherwise the folder takes those it lacks.
	const there =
		placed.length === ticked.length
			? checkedOut.checkout.workspaces.find(({ workspaceId }) =>
					placed.every(({ checkout }) =>
						checkout.workspaces.some((other) => other.workspaceId === workspaceId),
					),
				)
			: undefined;
	return {
		...form,
		folder,
		opening:
			there === undefined ? create(folder) : { kind: 'enter', workspaceId: there.workspaceId },
	};
}

/** The location rules of the settings, as `worktrees.path` writes them; null where they are unknown. */
interface LocationRules {
	readonly general: string | null;
	/** The repository's own; absent without one. */
	readonly own: (root: string) => string | undefined;
}

/**
 * Where the worktrees go that the form would make, as the Session places them; `branch` is null while
 * the name is not valid, and its place in the path then stays open. Null where the rule gives no
 * folder, and while no repository is ticked or known.
 */
export function branchFormLocation(
	{ folder, repositories, shared }: BranchForm,
	branch: string | null,
	groupName: string | null,
	{ general, own }: LocationRules,
): string | null {
	if (folder !== null) return folder;
	const ticked = repositories.filter((each) => each.ticked);
	const root = ticked[0]?.repository.root;
	if (root === undefined) return null;
	// One alone goes where its own rule puts it, also among several.
	const alone = ticked.length === 1 ? own(root) : undefined;
	if (alone !== undefined) return worktreePathExample(alone, root, branch);
	return general === null
		? null
		: worktreePathExample(general, root, branch, shared ? (groupName ?? undefined) : undefined);
}
