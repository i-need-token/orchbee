import { z } from 'zod';

import { WorktreeReferenceSchema } from '../worktree-reference';
import {
	SessionIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchDirectoryPathSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WorkbenchWorkspaceIdSchema,
} from './workbench-semantic-contract';
import { WorktreeCommitSchema } from './workbench-worktree-contract';

const countSchema = z.number().int().min(0).max(4_294_967_295);
/** A checkout's uncommitted files, as `git status` lists them. */
const WorktreeUncommittedFilesSchema = z.discriminatedUnion('kind', [
	/** Tracked files with changes, conflicted ones included, and files Git neither tracks nor ignores. */
	z
		.strictObject({ kind: z.literal('counted'), changed: countSchema, untracked: countSchema })
		.readonly(),
	/** More files than one read holds. */
	z.strictObject({ kind: z.literal('many') }).readonly(),
	/** Git could not list them, or not in time. */
	z.strictObject({ kind: z.literal('unknown') }).readonly(),
]);
/** The branch a checkout has checked out, and what deleting it would discard. */
const WorktreeRemovalBranchSchema = z
	.strictObject({
		name: WorktreeReferenceSchema,
		/** The commit the branch names, which a removal that deletes it carries back. */
		tip: WorktreeCommitSchema,
		/** The branch its commits are compared with, as Git abbreviates it; `null` when there is none. */
		target: WorktreeReferenceSchema.nullable(),
		/** The target or its upstream already holds the branch's work, squash and rebase merges included. */
		merged: z.boolean(),
		/** Commits no other branch, remote-tracking branch or tag reaches; `null` when not counted. */
		uniqueCommits: countSchema.nullable(),
		/** Neither the target's branch nor the remote's default branch, and checked out nowhere else. */
		deletable: z.boolean(),
	})
	.refine((branch) => branch.target !== null || !branch.merged, 'Only a compared branch is merged')
	.readonly();
const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
	/** Absent for a worktree that no Workspace has, which the request's `checkout` then names. */
	workspaceId: WorkbenchWorkspaceIdSchema.optional(),
};
/** Sent only to a Server whose handshake answer lists `worktree-branch-removal`. */
export const WorktreeRemovalFactsRequestSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.worktree-removal-facts'),
		/**
		 * One of the worktrees the Workspace's folder holds; absent, the checkout the Workspace stands
		 * in. Sent only to a Server that lists `worktree-sets`.
		 */
		checkout: WorkbenchDirectoryPathSchema.optional(),
	})
	.refine(
		(request) => request.workspaceId !== undefined || request.checkout !== undefined,
		'Facts are about a Workspace or a worktree',
	)
	.readonly();
export const WorktreeRemovalFactsResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.worktree-removal-facts.result'),
		outcome: z.discriminatedUnion('kind', [
			z
				.strictObject({
					kind: z.literal('observed'),
					workbenchRevision: WorkbenchRevisionSchema,
					uncommitted: WorktreeUncommittedFilesSchema,
					/** Absent for a detached checkout or a branch without a commit. */
					branch: WorktreeRemovalBranchSchema.optional(),
				})
				.readonly(),
			z
				.strictObject({
					kind: z.literal('failed'),
					reason: z.enum(['denied', 'unavailable', 'not-found', 'source-changed', 'timeout']),
				})
				.readonly(),
		]),
	})
	.readonly();
