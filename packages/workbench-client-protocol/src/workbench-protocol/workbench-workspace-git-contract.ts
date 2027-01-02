import { z } from 'zod';
import {
	SessionIdSchema,
	WorkbenchRequestIdSchema,
	WorkbenchWorkspaceIdSchema,
	WorkbenchRevisionSchema,
	WORKBENCH_PROTOCOL_VERSION,
} from './workbench-semantic-contract';
import { RepositoryNameSchema } from './workbench-worktree-contract';
const GitDivergenceSchema = z
	.strictObject({
		ahead: z.number().int().min(0).max(4294967295),
		behind: z.number().int().min(0).max(4294967295),
	})
	.readonly();
/**
 * The lines a checkout's uncommitted changes add and remove: staged and unstaged changes to tracked
 * files against `HEAD`, plus untracked files that are not ignored, whose lines count as added.
 */
const GitChangesSchema = z
	.strictObject({
		added: z.number().int().min(0).max(4294967295),
		removed: z.number().int().min(0).max(4294967295),
	})
	.readonly();
const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
	workspaceId: WorkbenchWorkspaceIdSchema,
};
export const WorkspaceGitRequestSchema = z
	.strictObject({ ...identity, kind: z.literal('workbench.workspace-git') })
	.readonly();
const branchSchema = z
	.string()
	.min(1)
	.refine((v) => new TextEncoder().encode(v).length <= 1024 && !/[\p{Cc}\uD800-\uDFFF]/u.test(v));
/** One of the worktrees a Workspace's folder holds, each of another repository. */
const WorkspaceRepositorySchema = z
	.strictObject({
		/** The name of its folder in the Workspace's. */
		folder: RepositoryNameSchema,
		branch: branchSchema.nullable(),
		divergence: GitDivergenceSchema.nullable(),
		/** `null` while unknown. */
		changes: GitChangesSchema.nullable(),
	})
	.refine((v) => v.branch !== null || v.divergence === null)
	.readonly();
const WorkspaceGitOutcomeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('observed'),
			workbenchRevision: WorkbenchRevisionSchema,
			branch: branchSchema.nullable(),
			divergence: GitDivergenceSchema.nullable(),
			/**
			 * Absent while unknown, never null. Only a Server that lists `workspace-git-changes` sends
			 * it.
			 */
			changes: GitChangesSchema.optional(),
			/**
			 * The worktrees the Workspace's own folder holds, where it is in no repository itself and
			 * holds nothing but worktrees; `branch` is then the one they share, and the counts are
			 * their sums. Only a Server that lists `worktree-sets` sends it.
			 */
			repositories: z.array(WorkspaceRepositorySchema).min(1).max(8).readonly().optional(),
		})
		.refine((v) => v.branch !== null || v.divergence === null || v.repositories !== undefined)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('failed'),
			reason: z.enum([
				'denied',
				'unavailable',
				'not-found',
				'source-changed',
				'timeout',
				'malformed',
			]),
		})
		.readonly(),
]);
export const WorkspaceGitResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.workspace-git.result'),
		outcome: WorkspaceGitOutcomeSchema,
	})
	.readonly();
