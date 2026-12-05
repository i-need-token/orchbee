import {
	MemoryFileSessionPort,
	type GitLogCommit,
	type GitStatusEntry,
	type GitSummary,
} from '../../../file-session';
import type { DemoSession } from './DemoSession';
import type { DemoWorld, DemoWorldWorkspace } from './demo-world';

const AUTHOR = { email: 'demo@example.com', name: 'Demo' };
/** One commit an hour back from the page's start, newest first. */
const COMMIT_SPACING_MILLISECONDS = 60 * 60 * 1000;

/** A full commit name for a short one, the same each time. */
function fullCommit(short: string): string {
	let state = 0x81_1c_9d_c5;
	let text = short;
	while (text.length < 40) {
		for (const character of text) state = Math.imul(state ^ character.charCodeAt(0), 0x01_00_01_93);
		text += (state >>> 0).toString(16).padStart(8, '0');
	}
	return text.slice(0, 40);
}

/** Linked worktrees share the Git directory of the first checkout of their repository. */
function commonDirectoryOf(world: DemoWorld, workspace: DemoWorldWorkspace): string | null {
	const main = world.workspaces.find(
		(candidate) => candidate.repository.files === workspace.repository.files,
	);
	return main === undefined || main === workspace ? null : `${main.path}/.git`;
}

function summaryOf(world: DemoWorld, workspace: DemoWorldWorkspace, revision: number): GitSummary {
	const { ahead, behind, branch, changed, commits } = workspace.repository;
	const added = [...changed.values()].filter((before) => before === null).length;
	const head = commits[0];
	return {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: [
			{
				busy: null,
				commonDirectory: commonDirectoryOf(world, workspace),
				counts: { index: 0, merge: 0, untracked: added, workingTree: changed.size - added },
				head: {
					branch,
					commit: head === undefined ? null : fullCommit(head.hash),
					detached: false,
					unborn: head === undefined,
				},
				kind: 'root',
				operation: 'none',
				repository: workspace.path,
				revision,
				stale: false,
				submodules: null,
				truncated: false,
				upstream: {
					ahead,
					behind,
					commit: behind === 0 ? null : fullCommit(`${branch}-upstream`),
					name: `origin/${branch}`,
				},
				warm: true,
			},
		],
		repositoriesTruncated: false,
		unsafe: [],
	};
}

function logOf(workspace: DemoWorldWorkspace, startedAt: number): GitLogCommit[] {
	const { ahead, branch, commits } = workspace.repository;
	return commits.map((commit, index): GitLogCommit => {
		const refs: string[] = [];
		if (index === 0) refs.push(`HEAD -> refs/heads/${branch}`);
		if (index === ahead) refs.push(`refs/remotes/origin/${branch}`);
		const next = commits[index + 1];
		const time = startedAt - (index + 1) * COMMIT_SPACING_MILLISECONDS;
		return {
			authorEmail: AUTHOR.email,
			authorName: AUTHOR.name,
			authorTimeMs: time,
			commit: fullCommit(commit.hash),
			commitTimeMs: time,
			message: commit.subject,
			parents: next === undefined ? [] : [fullCommit(next.hash)],
			path: null,
			refs,
			statistics: null,
		};
	});
}

/**
 * The File Bar's view of the simulated machine: each Workspace's checkout as its explorer lists it,
 * and its Git state as Source Control shows it, served from memory and following every edit an
 * Agent makes. Returns the port and how to stop following.
 */
export function createDemoFileSessions(session: DemoSession): {
	readonly port: MemoryFileSessionPort;
	readonly stop: () => void;
} {
	const { world } = session;
	const port = new MemoryFileSessionPort({
		capabilities: ['files', 'files-edit', 'files-history', 'files-search'],
	});
	const startedAt = Date.now();
	const revisions = new Map<DemoWorldWorkspace, number>();
	const publishGit = (workspace: DemoWorldWorkspace): void => {
		const revision = (revisions.get(workspace) ?? 0) + 1;
		revisions.set(workspace, revision);
		const entries = [...workspace.repository.changed].map(
			([path, before]): GitStatusEntry => ({
				original: null,
				path: `${workspace.path}/${path}`,
				submodule: false,
				x: before === null ? '?' : '.',
				y: before === null ? '?' : 'M',
			}),
		);
		port.git.setStatus(workspace.path, revision, entries);
		for (const [path, before] of workspace.repository.changed) {
			if (before === null) continue;
			port.git.setShow(workspace.path, 'HEAD', `${workspace.path}/${path}`, before);
		}
		port.git.setSummary(workspace.workspaceId, summaryOf(world, workspace, revision));
	};
	for (const workspace of world.workspaces) {
		for (const [path, content] of session.files.filesUnder(workspace.path)) {
			port.writeFile(`${workspace.path}/${path}`, content);
		}
		port.setRoot(workspace.workspaceId, workspace.path);
		port.git.setLog(workspace.path, logOf(workspace, startedAt));
		publishGit(workspace);
	}
	const stop = session.subscribeFiles((workspace, path) => {
		const absolute = `${workspace.path}/${path}`;
		port.writeFile(absolute, session.files.read(absolute) ?? '');
		publishGit(workspace);
	});
	return { port, stop };
}
