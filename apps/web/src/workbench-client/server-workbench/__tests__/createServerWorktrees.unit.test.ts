import { parseWorkbenchResponse } from '@orchbee/workbench-client-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	FIXTURE_WORKER_ID,
	type FixtureRecord,
	fixtureWorkspaceId,
	oneWorkspaceSnapshot,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import type { WorkbenchWorktreeCommand, WorkbenchWorktreeFinding } from '../../../workbench';
import { createServerWorktrees } from '../createServerWorktrees';

type WorktreeSession = Parameters<typeof createServerWorktrees>[0];

const WORKSPACE = fixtureWorkspaceId(1);
const REPOSITORY = 'C:\\work\\repository';
/** Where the Workspace stands: a linked checkout of the repository. */
const CHECKOUT = 'C:\\work\\directory-1';
const NEW_CHECKOUT = 'C:\\work\\topic';

const checkout = (worktreePath: string, branch: string): FixtureRecord => ({
	bare: false,
	branch: `refs/heads/${branch}`,
	detached: false,
	head: 'a'.repeat(40),
	locked: false,
	prunable: false,
	worktreePath,
});

/**
 * Runs `command` in a Session that says `status` of the operation each time it is asked, or nothing
 * for null.
 */
async function run(command: WorkbenchWorktreeCommand, status: () => FixtureRecord | null) {
	const snapshot = oneWorkspaceSnapshot(1, [snapshotTab(1)]);
	const session: WorktreeSession = {
		ask: async (request) => {
			const answer = { protocolVersion: 1, requestId: request.requestId };
			if (request.kind === 'workbench.worktree.query') {
				return {
					kind: 'answered',
					response: parseWorkbenchResponse({
						...answer,
						kind: 'workbench.worktree.query.result',
						outcome: {
							entries: [
								{ checkout: checkout(REPOSITORY, 'main'), linked: false, workspaces: [] },
								{
									checkout: checkout(CHECKOUT, 'feature'),
									linked: true,
									workspaces: [{ label: 'feature', projectId: null, workspaceId: WORKSPACE }],
								},
							],
							kind: 'found',
							sessionId: snapshot.sessionId,
							source: {
								checkoutPath: CHECKOUT,
								commonDirectory: `${REPOSITORY}\\.git`,
								repositoryRoot: REPOSITORY,
								requestedPath: CHECKOUT,
								workspaceId: WORKSPACE,
							},
							workbenchRevision: '1',
							workerId: FIXTURE_WORKER_ID,
						},
					}),
				};
			}
			if (request.kind !== 'workbench.worktree.operation') return { kind: 'not-submitted' };
			const said = status();
			if (said === null) return { kind: 'outcome-unknown' };
			return {
				kind: 'answered',
				response: parseWorkbenchResponse({
					...answer,
					kind: 'workbench.worktree.operation.result',
					operationId: request.action.operationId,
					outcome: { attempt: 1, kind: 'available', projectId: null, status: said },
				}),
			};
		},
		snapshot,
	};
	const worktrees = createServerWorktrees(session, { placesByRule: true });
	const discovered = worktrees.discover(WORKSPACE, undefined, CHECKOUT);
	await vi.runAllTimersAsync();
	await discovered;
	const findings: WorkbenchWorktreeFinding[] = [];
	const outcome = worktrees.run(command, (finding) => findings.push(finding));
	await vi.runAllTimersAsync();
	return { findings, outcome: await outcome };
}

const CREATE: WorkbenchWorktreeCommand = {
	branch: 'topic',
	kind: 'create',
	repositories: [{ directory: CHECKOUT, root: REPOSITORY }],
	together: false,
	workspaceId: WORKSPACE,
};

function writing(done: number): FixtureRecord {
	return {
		kind: 'pending',
		phase: 'creating',
		progress: {
			checkout: null,
			files: { done, total: 10_000 },
			gitEffect: 'may-have-changed',
			path: NEW_CHECKOUT,
			workspace: { kind: 'unassociated' },
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('createServerWorktrees', () => {
	it('follows a creation for as long as the Session says that it runs', async () => {
		const began = performance.now();
		let done = 0;
		const { findings, outcome } = await run(CREATE, () => {
			if (done === 10_000) {
				return {
					checkout: {
						branch: 'topic',
						commonDirectory: `${REPOSITORY}\\.git`,
						dirty: false,
						path: NEW_CHECKOUT,
						repositoryRoot: REPOSITORY,
					},
					kind: 'opened',
					reused: true,
					terminalOutcome: null,
					workspaceId: fixtureWorkspaceId(2),
				};
			}
			done += 5;
			return writing(done);
		});
		expect(outcome).toEqual({ kind: 'opened', workspaceId: fixtureWorkspaceId(2) });
		expect(performance.now() - began).toBeGreaterThan(600_000);
		expect(findings.at(-1)).toEqual({
			files: { done: 10_000, total: 10_000 },
			repository: null,
		});
	});

	it('takes an operation for lost once nobody has answered about it for a while', async () => {
		let answers = 0;
		const { outcome } = await run(CREATE, () => {
			answers += 1;
			return answers <= 3 ? writing(answers) : null;
		});
		expect(outcome).toMatchObject({ kind: 'unknown' });
	});

	it("gives Git's reason for refusing a creation, without its progress and hints", async () => {
		const output =
			"Preparing worktree (new branch 'topic')\nfatal: not a valid object name: 'develop'\nhint: none\n";
		const { outcome } = await run(CREATE, () => ({
			kind: 'failed',
			progress: {
				checkout: null,
				gitEffect: 'may-have-changed',
				path: NEW_CHECKOUT,
				workspace: { kind: 'unassociated' },
			},
			reason: {
				diagnostics: [...new TextEncoder().encode(output)],
				error: 'git-failed',
				kind: 'git',
				stage: 'mutate',
				status: 128,
			},
			resumable: true,
		}));
		expect(outcome).toMatchObject({
			cause: 'git-failed',
			gitReason: "not a valid object name: 'develop'",
		});
	});

	it('names what keeps a checkout, and leaves the next removal to ask anew', async () => {
		const { outcome } = await run(
			{ directory: CHECKOUT, kind: 'remove', path: CHECKOUT, workspaceId: WORKSPACE },
			() => ({
				kind: 'failed',
				progress: {
					checkout: null,
					gitEffect: 'none',
					path: CHECKOUT,
					workspace: { kind: 'open', workspaceId: WORKSPACE },
				},
				reason: { kind: 'file-in-use', path: 'src\\main.rs', program: 'Editor' },
				resumable: true,
			}),
		);
		expect(outcome).toEqual({
			cause: 'directory-in-use',
			inUse: { path: 'src\\main.rs', program: 'Editor' },
			kind: 'failed',
			resumable: null,
		});
	});
});
