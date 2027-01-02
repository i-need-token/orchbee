import { z } from 'zod';

import { WorktreeReferenceSchema } from '../worktree-reference';
import {
	SessionIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchDirectoryPathSchema,
	WorkbenchLabelSchema,
	WorkbenchProjectIdSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WorkbenchWorkspaceIdSchema,
} from './workbench-semantic-contract';
import { RepositoryNameSchema } from './workbench-worktree-contract';

export const WORKBENCH_MAXIMUM_ENCODED_REPOSITORIES_RESULT_BYTES = 1024 * 1024;

/**
 * Where to look for repositories. A folder in no repository stands for those that hold one level
 * below it.
 */
const RepositoriesScopeSchema = z.discriminatedUnion('kind', [
	/** Where the Workspace stands, then where the others of its Project do. */
	z
		.strictObject({ kind: z.literal('workspace'), workspaceId: WorkbenchWorkspaceIdSchema })
		.readonly(),
	/** Where the Workspaces of the Project stand. */
	z.strictObject({ kind: z.literal('project'), projectId: WorkbenchProjectIdSchema }).readonly(),
	z.strictObject({ kind: z.literal('directory'), path: WorkbenchDirectoryPathSchema }).readonly(),
]);
/** Sent only to a Server whose handshake answer lists `worktree-sets`. */
export const RepositoriesRequestSchema = z
	.strictObject({
		kind: z.literal('workbench.repositories'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
		sessionId: SessionIdSchema,
		scope: RepositoriesScopeSchema,
		/** Only the branches whose name holds this text, whatever its case; absent, the newest. */
		branchesLike: WorktreeReferenceSchema.optional(),
		trustRepository: z.boolean(),
	})
	.readonly();

const SurveyedCheckoutSchema = z
	.strictObject({
		path: WorkbenchDirectoryPathSchema,
		/** `null` for a detached checkout. */
		branch: WorktreeReferenceSchema.nullable(),
		/** Whether it is a worktree beside the repository's main checkout. */
		linked: z.boolean(),
		/** Git still lists it, but its folder is gone. */
		missing: z.boolean(),
		/**
		 * The Workspaces that stand in it, or in the folder that holds it beside the other
		 * repositories of one piece of work.
		 */
		workspaces: z
			.array(
				z
					.strictObject({
						projectId: WorkbenchProjectIdSchema.nullable(),
						workspaceId: WorkbenchWorkspaceIdSchema,
						label: WorkbenchLabelSchema,
					})
					.readonly(),
			)
			.readonly(),
	})
	.readonly();
const SurveyedBranchSchema = z
	.strictObject({
		/** Without the remote's name. */
		name: WorktreeReferenceSchema,
		/**
		 * Whether the repository itself has it. A branch only a remote has is taken from there when a
		 * worktree of it is made.
		 */
		local: z.boolean(),
		/** The remote that has it, as of the last fetch; `null` when none does. */
		remote: WorktreeReferenceSchema.nullable(),
		/** When its last commit was made, in seconds since 1970. */
		committedAt: z.number().int().min(0),
	})
	.refine((branch) => branch.local || branch.remote !== null, 'A branch is somewhere')
	.readonly();
const SurveyedRepositorySchema = z
	.strictObject({
		name: RepositoryNameSchema,
		/** Its main checkout, or its own folder where it is bare. */
		root: WorkbenchDirectoryPathSchema,
		commonDirectory: WorkbenchDirectoryPathSchema,
		/**
		 * The checkout the scope's own folder is in or holds, from which a new branch starts. Absent
		 * where only others of the Project stand in this repository: it then starts from `root`.
		 */
		checkout: WorkbenchDirectoryPathSchema.optional(),
		/**
		 * What a new branch starts at where nobody names it: the base the settings name, else the
		 * branch checked out there, or `HEAD` where none is.
		 */
		base: WorktreeReferenceSchema,
		checkouts: z.array(SurveyedCheckoutSchema).readonly(),
		/** The newest first. */
		branches: z.array(SurveyedBranchSchema).readonly(),
		/** It has more such branches than these. */
		moreBranches: z.boolean(),
	})
	.refine(({ checkout, checkouts }) => {
		const paths = new Set(checkouts.map(({ path }) => path));
		return paths.size === checkouts.length && (checkout === undefined || paths.has(checkout));
	}, 'Each checkout is listed once, the one stood in among them')
	.readonly();
export const RepositoriesResultSchema = z
	.strictObject({
		kind: z.literal('workbench.repositories.result'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
		sessionId: SessionIdSchema,
		outcome: z.discriminatedUnion('kind', [
			z
				.strictObject({
					kind: z.literal('found'),
					workbenchRevision: WorkbenchRevisionSchema,
					/**
					 * What `{repo}` of `worktrees.path` stands for where the worktrees of several
					 * repositories share a folder. Absent without a repository.
					 */
					groupName: RepositoryNameSchema.optional(),
					/** Those of the scope's own folder come first. */
					repositories: z.array(SurveyedRepositorySchema).max(16).readonly(),
				})
				.refine(
					({ groupName, repositories }) =>
						(groupName === undefined) === (repositories.length === 0) &&
						new Set(repositories.map(({ commonDirectory }) => commonDirectory)).size ===
							repositories.length,
					'Each repository is listed once, and a group name comes with them',
				)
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
