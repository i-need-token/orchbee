import {
	memoryCommitName,
	type GitComparedChange,
	type GitLogCommit,
	type GitWorktree,
	type MemoryGitHistory,
} from '../../../file-session';
import type { DemoSession } from './DemoSession';
import type { DemoWorldRepository, DemoWorldWorkspace } from './demo-world';
import { diffDemoLines } from './diffDemoLines';

/** The Workspaces that stand in a checkout of one's repository, with itself, the main one first. */
export function demoCheckoutsOf(
	session: DemoSession,
	workspace: DemoWorldWorkspace,
): DemoWorldWorkspace[] {
	const directoryOf = ({ path, repository }: DemoWorldWorkspace): string =>
		repository.commonDirectory ?? `${path}/.git`;
	return session.world.workspaces.filter(
		(candidate) => directoryOf(candidate) === directoryOf(workspace),
	);
}

/** How many files a checkout has in each group of its changes. */
export function demoChangeCounts({
	changed,
}: DemoWorldRepository): NonNullable<GitWorktree['changes']> {
	const untracked = [...changed.values()].filter((before) => before === null).length;
	return { index: 0, merge: 0, untracked, workingTree: changed.size - untracked };
}

/** What a checkout changed since its last commit in the files Git follows. */
function uncommittedChanges(
	session: DemoSession,
	{ path: folder, repository }: DemoWorldWorkspace,
): GitComparedChange[] {
	return [...repository.changed].flatMap(([file, before]): GitComparedChange[] => {
		if (before === null) return [];
		const path = `${folder}/${file}`;
		const now = session.files.read(path);
		const signs = diffDemoLines(before, now ?? '').map(({ sign }) => sign);
		return [
			{
				deletions: signs.filter((sign) => sign === '-').length,
				insertions: signs.filter((sign) => sign === '+').length,
				original: null,
				path,
				type: now === null ? 'deleted' : 'modified',
			},
		];
	});
}

/**
 * What a graph reads of a Workspace's checkout: the repository's history when the Session started,
 * and what its checkouts did since, as their logs tell it. `log` reads the log of a checkout.
 */
export function createDemoGitHistory(
	session: DemoSession,
	workspace: DemoWorldWorkspace,
	startedAt: number,
	log: (checkout: DemoWorldWorkspace) => readonly GitLogCommit[],
): MemoryGitHistory {
	const { path: folder, repository } = workspace;
	const started = repository.history(folder, startedAt);
	const commits = new Map(started.commits.map((commit) => [memoryCommitName(commit.name), commit]));
	const refs = new Map((started.refs ?? []).map((ref) => [ref.name, ref]));
	const checkouts = demoCheckoutsOf(session, workspace);
	for (const checkout of checkouts) {
		const { ahead, branch, commits: logged } = checkout.repository;
		for (const [index, { commit, commitTimeMs, message, ...said }] of log(checkout).entries()) {
			const changes = logged[index]?.changes?.map((change) => ({
				...change,
				path: `${folder}/${change.path}`,
			}));
			commits.set(commit, {
				changes,
				parents: said.parents,
				...commits.get(commit),
				authorEmail: said.authorEmail,
				authorName: said.authorName,
				commitTimeMs,
				message,
				name: commit,
			});
		}
		const [here, pushed] = [logged[0], logged[ahead]];
		const [name, upstream] = [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`];
		if (here !== undefined) {
			refs.set(name, { commit: here.hash, name, upstream, worktree: checkout.path });
		}
		if (pushed !== undefined) refs.set(upstream, { commit: pushed.hash, name: upstream });
	}
	const head = `refs/heads/${repository.branch}`;
	const reflog = log(workspace).map(({ commit, commitTimeMs, message }) => ({
		commit,
		message: `commit: ${message}`,
		timeMs: commitTimeMs,
	}));
	return {
		...started,
		commits: [...commits.values()],
		head,
		reflogs: { HEAD: reflog, [head]: reflog },
		refs: [...refs.values()],
		uncommitted: uncommittedChanges(session, workspace),
		// A linked worktree has only ever been on the branch it was made for.
		visited:
			repository.commonDirectory === null ? started.visited : [{ name: head, timeMs: startedAt }],
		worktrees: checkouts.map(({ path, repository: checkout }) => ({
			bare: false,
			branch: `refs/heads/${checkout.branch}`,
			changes: demoChangeCounts(checkout),
			commit: checkout.commits[0]?.hash ?? null,
			locked: false,
			path,
			prunable: false,
		})),
	};
}
