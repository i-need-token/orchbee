/**
 * What a person can do with the repositories in reach, mirrored from `worktree_choices` in the Rust
 * Workbench protocol: which branches exist already and what opening each one does, and which
 * worktrees are one piece of work. Both bindings consume
 * `schemas/workbench/v1/worktree-choices-conformance-v1.json`, so the same branch opens alike in
 * every Client.
 */
import { sameDirectorySpelling } from './sameDirectorySpelling';

interface Checkout {
	readonly branch: string | null;
	readonly linked: boolean;
	readonly missing: boolean;
	readonly path: string;
	readonly workspaces: readonly { readonly workspaceId: string }[];
}

/** What the rules read of one repository of a survey. */
export interface WorktreeChoicesRepository {
	readonly branches: readonly {
		readonly committedAt: number;
		readonly local: boolean;
		readonly name: string;
		readonly remote: string | null;
	}[];
	readonly checkouts: readonly Checkout[];
	readonly name: string;
	readonly root: string;
}

/** What opening a branch does. */
type BranchOpening =
	/** Goes to the Workspace that has it. */
	| { readonly kind: 'enter'; readonly workspaceId: string }
	/** Opens its one checkout, which is on disk. */
	| { readonly kind: 'open'; readonly path: string }
	/**
	 * Makes the worktrees still missing, in `folder` beside those already there, and opens them
	 * together. `repositories` are the places in the survey of all of them.
	 */
	| {
			readonly folder: string | null;
			readonly kind: 'create';
			readonly repositories: readonly number[];
	  };

/** One row of the branches that exist already. */
interface BranchChoice {
	/** Null for a checkout on no branch, which is known by its path. */
	readonly branch: string | null;
	/** Its files are on disk, in part at least, and no Workspace has them. */
	readonly onDisk: boolean;
	readonly opening: BranchOpening;
	/** The remote that has the branch, where none of these repositories has it itself. */
	readonly remote: string | null;
	/** The places in the survey of the repositories this row is about. */
	readonly repositories: readonly number[];
}

/** A repository's part in a branch: its checkout, where there is one. */
interface Member {
	readonly checkout: Checkout | null;
	readonly repository: number;
}

/** The same branch in the repositories whose worktrees belong together. */
interface Group {
	readonly branch: string;
	/** The folder that holds them beside each other. */
	readonly folder: string | null;
	readonly members: Member[];
}

/**
 * The branches that exist, each once for the repositories whose worktrees of it belong together.
 * Those on disk that no Workspace has come first, and in each part the newest commit leads.
 */
export function branchChoices(
	repositories: readonly WorktreeChoicesRepository[],
): readonly BranchChoice[] {
	const groups: Group[] = [];
	const choices: BranchChoice[] = [];
	for (const [index, repository] of repositories.entries()) {
		for (const checkout of present(repository)) {
			const { branch } = checkout;
			if (branch === null) {
				if (checkout.workspaces.length === 0) {
					choices.push({
						branch: null,
						onDisk: true,
						opening: { kind: 'open', path: checkout.path },
						remote: null,
						repositories: [index],
					});
				}
				continue;
			}
			const folder = ownPlace(repository, checkout);
			const member = { checkout, repository: index };
			const beside = groups.find(
				(group) =>
					group.branch === branch &&
					sameFolder(group.folder, folder) &&
					group.members.every((other) => other.repository !== index),
			);
			if (beside === undefined) groups.push({ branch, folder, members: [member] });
			else beside.members.push(member);
		}
	}
	for (const [index, repository] of repositories.entries()) {
		for (const { name } of repository.branches) {
			if (present(repository).some((checkout) => checkout.branch === name)) continue;
			const member = { checkout: null, repository: index };
			// It joins the folder that has the branch for others, else the repositories that have no
			// checkout of it either.
			const joined =
				groups.find((group) => group.branch === name && group.folder !== null) ??
				groups.find(
					(group) =>
						group.branch === name && group.members.every((other) => other.checkout === null),
				);
			if (joined === undefined) groups.push({ branch: name, folder: null, members: [member] });
			else joined.members.push(member);
		}
	}
	choices.push(...groups.flatMap((group) => openings(group, repositories)));
	const order = new Map(
		choices.map((choice) => [choice, committedAt(choice, repositories)] as const),
	);
	return choices.sort(
		(left, right) =>
			Number(right.onDisk) - Number(left.onDisk) ||
			(order.get(right) ?? -1) - (order.get(left) ?? -1),
	);
}

/** The Workspace that has a group's worktrees, and apart from it what is still to be opened. */
function openings(
	group: Group,
	repositories: readonly WorktreeChoicesRepository[],
): readonly BranchChoice[] {
	const isOpen = (member: Member): boolean => (member.checkout?.workspaces.length ?? 0) > 0;
	const open = group.members.filter(isOpen);
	const rest = group.members.filter((member) => !isOpen(member));
	const row = (
		members: readonly Member[],
		onDisk: boolean,
		opening: BranchOpening,
	): BranchChoice => ({
		branch: group.branch,
		onDisk,
		opening,
		remote: onlyRemote(members, group.branch, repositories),
		repositories: members.map(({ repository }) => repository),
	});
	const rows: BranchChoice[] = [];
	const there = open[0]?.checkout?.workspaces[0];
	if (there !== undefined) {
		rows.push(row(open, false, { kind: 'enter', workspaceId: there.workspaceId }));
	}
	const [first] = rest;
	if (first === undefined) return rows;
	const onDisk = rest.some(({ checkout }) => checkout !== null);
	const opening: BranchOpening =
		open.length === 0 && rest.length === 1 && first.checkout !== null
			? { kind: 'open', path: first.checkout.path }
			: {
					folder: group.folder,
					kind: 'create',
					repositories: group.members
						.map(({ repository }) => repository)
						.sort((left, right) => left - right),
				};
	rows.push(row(rest, onDisk, opening));
	return rows;
}

function onlyRemote(
	members: readonly Member[],
	name: string,
	repositories: readonly WorktreeChoicesRepository[],
): string | null {
	let remote: string | null = null;
	for (const member of members) {
		const branch = repositories[member.repository]?.branches.find((each) => each.name === name);
		if (branch === undefined || branch.local || member.checkout !== null) return null;
		remote ??= branch.remote;
	}
	return remote;
}

/** When the newest commit of the branch was made among the repositories of `choice`. */
function committedAt(
	choice: BranchChoice,
	repositories: readonly WorktreeChoicesRepository[],
): number {
	const times = choice.repositories.flatMap((index) =>
		(repositories[index]?.branches ?? [])
			.filter(({ name }) => name === choice.branch)
			.map((branch) => branch.committedAt),
	);
	return Math.max(-1, ...times);
}

/** The worktrees that a Workspace has. */
interface WorkspaceWorktrees {
	/** The branch checked out in every one of them. */
	readonly branch: string | null;
	/** The folder they lie in beside each other, where worktrees of more repositories can join them. */
	readonly folder: string | null;
	/** Each by the places in the survey of its repository and, in that, of the checkout. */
	readonly members: readonly (readonly [repository: number, checkout: number])[];
	/** The Workspace's own folder is that one, rather than the only worktree in it. */
	readonly together: boolean;
}

/**
 * The worktrees of a Workspace whose own folder is `directory`: that folder itself, or those of
 * different repositories right below it. A folder that also holds a main checkout was not made for
 * them, so the worktrees in it are not the Workspace's.
 */
export function workspaceWorktrees(
	repositories: readonly WorktreeChoicesRepository[],
	directory: string,
): WorkspaceWorktrees | null {
	const linked = repositories.flatMap((repository, index) =>
		repository.checkouts.flatMap((checkout, place) =>
			checkout.linked && !checkout.missing
				? [{ checkout, member: [index, place] as const, repository }]
				: [],
		),
	);
	const madeForWorktrees = (folder: string): boolean =>
		!repositories.some(({ root }) => sameFolder(holder(root), folder));
	const own = linked.find(({ checkout }) => sameDirectorySpelling(checkout.path, directory));
	if (own !== undefined) {
		const folder = ownPlace(own.repository, own.checkout);
		return {
			branch: own.checkout.branch,
			folder: folder !== null && madeForWorktrees(folder) ? folder : null,
			members: [own.member],
			together: false,
		};
	}
	const beside = linked.filter(({ checkout }) => sameFolder(holder(checkout.path), directory));
	const [first] = beside;
	const once = new Set(beside.map(({ member }) => member[0])).size === beside.length;
	if (first === undefined || !once || !madeForWorktrees(directory)) return null;
	return {
		branch: beside.every(({ checkout }) => checkout.branch === first.checkout.branch)
			? first.checkout.branch
			: null,
		folder: directory,
		members: beside.map(({ member }) => member),
		together: true,
	};
}

/**
 * Whether the worktrees of a new branch share a folder, each named after its repository: where more
 * than one repository is in reach, or `source` is the folder that holds the only one, as it would
 * hold others beside it.
 */
export function worktreesShareFolder(
	repositories: readonly WorktreeChoicesRepository[],
	source: string,
): boolean {
	const [only, ...others] = repositories;
	if (only === undefined) return false;
	if (others.length > 0) return true;
	const places = only.checkouts.map((checkout) =>
		checkout.linked ? ownPlace(only, checkout) : holder(checkout.path),
	);
	return (
		places.some((place) => sameFolder(place, source)) &&
		!only.checkouts.some(({ path }) => isWithin(source, path))
	);
}

/**
 * Whether `source` is in a checkout of one of the repositories or right above one, so that Git is
 * there for whoever stands in it, rather than in reach through others of the Project only.
 */
export function standsInRepository(
	repositories: readonly WorktreeChoicesRepository[],
	source: string,
): boolean {
	return repositories
		.flatMap(present)
		.some(({ path }) => isWithin(source, path) || sameFolder(holder(path), source));
}

function present(repository: WorktreeChoicesRepository): readonly Checkout[] {
	return repository.checkouts.filter(({ missing }) => !missing);
}

/** The folder that holds a worktree named after its repository, as those made together are. */
function ownPlace(repository: WorktreeChoicesRepository, checkout: Checkout): string | null {
	const name = checkout.path
		.split(checkout.path.startsWith('/') ? /\//u : /[\\/]/u)
		.filter((part) => part !== '' && part !== '.')
		.at(-1);
	return checkout.linked && name?.toLowerCase() === repository.name.toLowerCase()
		? holder(checkout.path)
		: null;
}

/** The folder right above `path`; null at a root. */
function holder(path: string): string | null {
	const text = path.replace(/[\\/]+$/u, '');
	const cut = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'));
	if (cut === -1) return null;
	const above = text.slice(0, cut);
	// The root keeps its separator.
	return above === '' || above.endsWith(':') ? text.slice(0, cut + 1) : above;
}

function sameFolder(left: string | null, right: string | null): boolean {
	return left !== null && right !== null && sameDirectorySpelling(left, right);
}

/**
 * Whether `path` is `folder` or lies below it. A dot component may climb out, so a path with one is
 * not inside. Mirrors `directory_spelling_within` in the Rust Workbench protocol.
 */
function isWithin(path: string, folder: string): boolean {
	const posix = path.startsWith('/') || folder.startsWith('/');
	const spelled = (text: string): string =>
		posix ? text : text.replaceAll('\\', '/').replace(/[A-Z]/gu, (letter) => letter.toLowerCase());
	const parent = spelled(folder).replace(/\/+$/u, '');
	if (!spelled(path).startsWith(parent)) return false;
	const rest = spelled(path).slice(parent.length);
	return (
		rest.replace(/\/+$/u, '') === '' ||
		(rest.startsWith('/') && rest.split('/').every((part) => part !== '.' && part !== '..'))
	);
}
