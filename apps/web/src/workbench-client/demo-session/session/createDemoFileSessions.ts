import {
	MemoryFileSessionPort,
	memoryCommitName,
	type GitLogCommit,
	type GitStatusEntry,
	type GitSummary,
} from '../../../file-session';
import { createDemoGitHistory, demoChangeCounts, demoCheckoutsOf } from './demo-git-history';
import type { DemoSession } from './DemoSession';
import type { DemoWorldWorkspace } from './demo-world';

const AUTHOR = { email: 'demo@example.com', name: 'Demo' };
/** The commits a checkout starts with, one an hour back from the page's start, newest first. */
const COMMIT_SPACING_MILLISECONDS = 60 * 60 * 1000;

function summaryOf(workspace: DemoWorldWorkspace, revision: number): GitSummary {
	const { ahead, behind, branch, commits } = workspace.repository;
	const head = commits[0];
	return {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: [
			{
				busy: null,
				commonDirectory: workspace.repository.commonDirectory,
				counts: demoChangeCounts(workspace.repository),
				head: {
					branch,
					commit: head === undefined ? null : memoryCommitName(head.hash),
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
					commit: behind === 0 ? null : memoryCommitName(`${branch}-upstream`),
					name: `origin/${branch}`,
				},
				warm: true,
			},
		],
		repositoriesTruncated: false,
		unsafe: [],
	};
}

/** A checkout's log; `times` holds when each commit was made. */
function logOf(workspace: DemoWorldWorkspace, times: ReadonlyMap<string, number>): GitLogCommit[] {
	const { ahead, branch, commits } = workspace.repository;
	return commits.map((commit, index): GitLogCommit => {
		const refs: string[] = [];
		if (index === 0) refs.push(`HEAD -> refs/heads/${branch}`);
		if (index === ahead) refs.push(`refs/remotes/origin/${branch}`);
		const next = commits[index + 1];
		const time = times.get(commit.hash) ?? 0;
		return {
			authorEmail: AUTHOR.email,
			authorName: AUTHOR.name,
			authorTimeMs: time,
			commit: memoryCommitName(commit.hash),
			commitTimeMs: time,
			message: commit.subject,
			parents: next === undefined ? [] : [memoryCommitName(next.hash)],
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
	const port = new MemoryFileSessionPort({
		capabilities: ['files', 'files-edit', 'files-graph', 'files-history', 'files-search'],
	});
	const startedAt = Date.now();
	/** When each commit was made, by its short name. */
	const times = new Map<string, number>();
	const log = (workspace: DemoWorldWorkspace): GitLogCommit[] => logOf(workspace, times);
	const revisions = new Map<DemoWorldWorkspace, number>();
	const learnTimes = ({ repository: { commits } }: DemoWorldWorkspace): void => {
		// Only a commit made while the Session runs says what it changed, and it was made just now.
		const made = commits.findIndex(({ changes }) => changes === undefined);
		for (const [index, { hash }] of commits.entries()) {
			if (times.has(hash)) continue;
			const back = (index - made + 1) * COMMIT_SPACING_MILLISECONDS;
			times.set(hash, index < made ? Date.now() : startedAt - back);
		}
	};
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
			// Nothing is staged, so the index holds what `HEAD` does: a change compares it with the file.
			for (const ref of ['HEAD', 'index']) {
				port.git.setShow(workspace.path, ref, `${workspace.path}/${path}`, before);
			}
		}
		// A graph also shows the other checkouts. It is worked out when one is read, so a page that
		// shows none never does.
		for (const checkout of demoCheckoutsOf(session, workspace)) {
			port.git.setHistory(checkout.path, () =>
				createDemoGitHistory(session, checkout, startedAt, log),
			);
		}
		port.git.setSummary(workspace.workspaceId, summaryOf(workspace, revision));
	};
	/** Publishes every checkout of a repository after one of them has other commits. */
	const publishRepository = (workspace: DemoWorldWorkspace): void => {
		const checkouts = demoCheckoutsOf(session, workspace);
		checkouts.forEach(learnTimes);
		for (const { path: folder } of checkouts) {
			for (const { commits, files } of checkouts.map(({ repository }) => repository)) {
				const commit = memoryCommitName(commits[0]?.hash ?? '');
				for (const [path, text] of files) {
					port.git.setShow(folder, commit, `${folder}/${path}`, text);
				}
			}
		}
		for (const checkout of checkouts) {
			port.git.setLog(checkout.path, log(checkout));
			publishGit(checkout);
		}
	};
	const register = (workspace: DemoWorldWorkspace): void => {
		for (const [path, content] of session.files.filesUnder(workspace.path)) {
			port.writeFile(`${workspace.path}/${path}`, content);
		}
		port.setRoot(workspace.workspaceId, workspace.path);
		publishRepository(workspace);
	};
	for (const workspace of session.world.workspaces) register(workspace);
	const stops = [
		session.subscribeWorkspaces(register),
		session.subscribeFiles((workspace, path) => {
			const absolute = `${workspace.path}/${path}`;
			port.writeFile(absolute, session.files.read(absolute) ?? '');
			publishGit(workspace);
		}),
		session.subscribeRepositories(publishRepository),
	];
	return {
		port,
		stop: () => {
			for (const stop of stops) stop();
		},
	};
}
