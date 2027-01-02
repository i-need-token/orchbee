import { z } from 'zod';

import { WorktreeReferenceSchema } from '../worktree-reference';
import {
	SessionIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchRequestIdSchema,
	WorkbenchProjectIdSchema,
	WorkbenchWorkspaceIdSchema,
	WorkbenchDirectoryPathSchema,
	workbenchAgentTakesChoices,
	workbenchAgentTakesMessage,
	WorkbenchLabelSchema,
	WorkbenchAgentStartProviderSchema,
} from './workbench-semantic-contract';
import {
	WorkbenchAgentChoicesSchema,
	WorkbenchAgentMessageSchema,
	WorkbenchTerminalGeometrySchema,
	WorkbenchTerminalOutcomeSchema,
} from './workbench-terminal-launch-contract';

export const WORKBENCH_MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES = 384 * 1024;
const WORKBENCH_MAXIMUM_WORKTREE_OPERATION_ATTEMPTS = 64;
const WORKBENCH_MAXIMUM_WORKTREE_SET_MEMBERS = 16;

/** A commit's full object name: 40 lowercase hexadecimal digits for SHA-1, 64 for SHA-256. */
export const WorktreeCommitSchema = z
	.string()
	.regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u)
	.brand<'WorktreeCommit'>();
/**
 * The local branch a removal also deletes once its checkout is gone, while the branch still names
 * `tip`, the commit the person saw. Sent only to a Server that lists `worktree-branch-removal`.
 */
const WorktreeBranchDeletionSchema = z
	.strictObject({ branch: WorktreeReferenceSchema, tip: WorktreeCommitSchema })
	.readonly();
/** Git's bounded raw error output. */
const diagnosticsSchema = z
	.array(
		z
			.number()
			.int()
			.min(0)
			.max(255)
			.transform((value) => (value === 0 ? 0 : value)),
	)
	.max(2048)
	.readonly();
/** What became of the branch a removal was asked to delete; the checkout is removed in every case. */
const WorktreeBranchOutcomeSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('deleted') }).readonly(),
	/** The branch named another commit than the requested tip, so it was kept. */
	z.strictObject({ kind: z.literal('moved') }).readonly(),
	/** Git did not delete the branch; `diagnostics` is empty when Git was not asked. */
	z.strictObject({ kind: z.literal('failed'), diagnostics: diagnosticsSchema }).readonly(),
	/** Whether the branch was deleted could not be proven. */
	z.strictObject({ kind: z.literal('unknown') }).readonly(),
]);
/** The name of a repository's folder, which a worktree of it takes beside those of others. */
export const RepositoryNameSchema = z
	.string()
	.min(1)
	.refine(
		(value) =>
			!/[\p{Cc}/\\\uD800-\uDFFF]/u.test(value) && new TextEncoder().encode(value).length <= 255,
		'A folder name is bounded and holds no separator or control character',
	);
/** One of the repositories a create makes the same branch in. */
const WorktreeSetRepositorySchema = z
	.strictObject({
		/**
		 * A checkout of the repository, or its own folder where it is bare. A branch that starts at
		 * `HEAD` starts at the one of this checkout.
		 */
		directory: WorkbenchDirectoryPathSchema,
		/** Where its new branch starts, before the create's own `base`. */
		base: WorktreeReferenceSchema.optional(),
	})
	.readonly();
/** One of the worktrees a removal deletes from the Workspace's folder. */
const WorktreeSetRemovalSchema = z
	.strictObject({
		path: WorkbenchDirectoryPathSchema,
		/** The branch to delete once this checkout is gone. */
		deleteBranch: WorktreeBranchDeletionSchema.optional(),
	})
	.readonly();
/** What a removal says of the worktrees it deletes, whether a Workspace has them or none. */
const removal = {
	force: z.boolean(),
	trustRepository: z.boolean(),
	deleteBranch: WorktreeBranchDeletionSchema.optional(),
	/**
	 * The worktrees that the folder holds, each with its own branch to delete, where the folder is no
	 * checkout itself. Sent only to a Server that lists `worktree-sets`.
	 */
	members: z
		.array(WorktreeSetRemovalSchema)
		.min(1)
		.max(WORKBENCH_MAXIMUM_WORKTREE_SET_MEMBERS)
		.refine(
			(members) => new Set(members.map((member) => member.path)).size === members.length,
			'Each worktree is named once',
		)
		.readonly()
		.optional(),
};
const namesBranchesOnce = (value: { deleteBranch?: unknown; members?: unknown }) =>
	value.members === undefined || value.deleteBranch === undefined;
const BRANCHES_NAMED_ONCE = 'A removal of several worktrees names each branch beside its worktree';
/** What a removal deleted. */
const removedWorktrees = {
	path: WorkbenchDirectoryPathSchema,
	/** Present only when the removal was asked to delete the branch. */
	branch: WorktreeBranchOutcomeSchema.optional(),
	/** Every worktree of a removal that named its `members`; `path` is the folder they were in. */
	members: z
		.array(
			z
				.strictObject({
					path: WorkbenchDirectoryPathSchema,
					branch: WorktreeBranchOutcomeSchema.optional(),
				})
				.readonly(),
		)
		.min(1)
		.max(WORKBENCH_MAXIMUM_WORKTREE_SET_MEMBERS)
		.readonly()
		.optional(),
	/** Something else is in the folder that held them, so the folder was kept. */
	folderKept: z.boolean().optional(),
};
const sharesOneFolder = (status: { branch?: unknown; folderKept?: unknown; members?: unknown }) =>
	status.members === undefined ? status.folderKept === undefined : status.branch === undefined;
const ONLY_SEVERAL_SHARE_A_FOLDER =
	'Several worktrees name their branches themselves, and only they share a folder';
const attemptSchema = z.number().int().min(1).max(WORKBENCH_MAXIMUM_WORKTREE_OPERATION_ATTEMPTS);
export const WorktreeSourceSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({ kind: z.literal('workspace'), workspaceId: WorkbenchWorkspaceIdSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace-directory'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			path: WorkbenchDirectoryPathSchema,
		})
		.readonly(),
	z.strictObject({ kind: z.literal('directory'), path: WorkbenchDirectoryPathSchema }).readonly(),
]);
const WorktreeSelectorSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('path'), path: WorkbenchDirectoryPathSchema }).readonly(),
	z.strictObject({ kind: z.literal('branch'), branch: WorktreeReferenceSchema }).readonly(),
]);
const launch = {
	source: WorktreeSourceSchema,
	label: WorkbenchLabelSchema.optional(),
	geometry: WorkbenchTerminalGeometrySchema,
	trustRepository: z.boolean(),
};
const WorktreeIntentSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('create'),
			...launch,
			branch: WorktreeReferenceSchema.optional(),
			base: WorktreeReferenceSchema.optional(),
			path: WorkbenchDirectoryPathSchema.optional(),
			/**
			 * The repositories to make the branch in, all or none of them, each with a worktree named as
			 * the repository's folder in the folder that `path` names. Sent only to a Server that lists
			 * `worktree-sets`; without it, `path` names the worktree of the source's repository itself.
			 */
			repositories: z
				.array(WorktreeSetRepositorySchema)
				.min(1)
				.max(WORKBENCH_MAXIMUM_WORKTREE_SET_MEMBERS)
				.readonly()
				.optional(),
			/** The Agent the new Workspace's first shell runs first; a reused Workspace starts nothing. */
			agentStart: WorkbenchAgentStartProviderSchema.optional(),
			/** Only beside agentStart, to a Server that lists `agent-start-choices`. */
			agentChoices: WorkbenchAgentChoicesSchema.optional(),
			/** Only beside agentStart, to a Server that lists `agent-start-message`. */
			agentMessage: WorkbenchAgentMessageSchema.optional(),
		})
		.refine(
			(value) =>
				value.agentStart !== undefined ||
				(value.agentChoices === undefined && value.agentMessage === undefined),
		)
		.refine(
			(value) =>
				value.agentStart === undefined ||
				((value.agentChoices === undefined ||
					workbenchAgentTakesChoices(value.agentStart, value.agentChoices)) &&
					(value.agentMessage === undefined || workbenchAgentTakesMessage(value.agentStart))),
		)
		.readonly(),
	z
		.strictObject({ kind: z.literal('open'), ...launch, selector: WorktreeSelectorSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('remove'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			...removal,
			// A person confirmed leaving the Workspace's pages that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
		.refine(namesBranchesOnce, BRANCHES_NAMED_ONCE)
		.readonly(),
	/**
	 * Deletes worktrees that no Workspace has, as a Close leaves them on disk: the one at `path`, or
	 * `members` of the folder there. Sent only to a Server that lists `worktree-sets`.
	 */
	z
		.strictObject({ kind: z.literal('delete'), path: WorkbenchDirectoryPathSchema, ...removal })
		.refine(namesBranchesOnce, BRANCHES_NAMED_ONCE)
		.readonly(),
]);
const WorkbenchWorktreeActionSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('start'),
			operationId: WorkbenchRequestIdSchema,
			projectId: WorkbenchProjectIdSchema.nullable(),
			intent: WorktreeIntentSchema,
		})
		.refine(
			(value) =>
				value.projectId === null ||
				((value.intent.kind === 'create' || value.intent.kind === 'open') &&
					value.intent.source.kind === 'directory'),
			'Only a Directory source accepts an explicit destination Project',
		)
		.readonly(),
	z.strictObject({ kind: z.literal('read'), operationId: WorkbenchRequestIdSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('resume'),
			operationId: WorkbenchRequestIdSchema,
			expectedAttempt: attemptSchema,
		})
		.readonly(),
]);
export const WorkbenchWorktreeRequestSchema = z
	.strictObject({
		kind: z.literal('workbench.worktree.operation'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
		sessionId: SessionIdSchema,
		action: WorkbenchWorktreeActionSchema,
	})
	.readonly();
const WorktreeCheckoutFactsSchema = z
	.strictObject({
		repositoryRoot: WorkbenchDirectoryPathSchema,
		commonDirectory: WorkbenchDirectoryPathSchema,
		path: WorkbenchDirectoryPathSchema,
		branch: WorktreeReferenceSchema.nullable(),
		dirty: z.boolean(),
	})
	.readonly();
const WorktreeWorkspaceDispositionSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('unassociated') }).readonly(),
	z.strictObject({ kind: z.literal('open'), workspaceId: WorkbenchWorkspaceIdSchema }).readonly(),
	z
		.strictObject({
			kind: z.enum(['closing', 'closed']),
			workspaceId: WorkbenchWorkspaceIdSchema,
			closeRequestId: WorkbenchRequestIdSchema,
		})
		.readonly(),
]);
const shownNameSchema = (bytes: number) =>
	z
		.string()
		.min(1)
		.refine(
			(value) =>
				!/[\uD800-\uDFFF]/u.test(value) &&
				[...value].every((character) => {
					const code = character.codePointAt(0);
					return code !== undefined && code >= 32 && code !== 127;
				}) &&
				new TextEncoder().encode(value).length <= bytes,
			'Name must be bounded UTF-8 without control characters',
		);
const WorktreeOperationFailureSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('git'),
			stage: z.enum(['probe', 'select', 'check-branch', 'dirty-check', 'mutate', 'verify']),
			error: z.enum([
				'git-failed',
				'spawn-unavailable',
				'spawn-failed',
				'invalid-repository',
				'checkout-not-found',
				'main-checkout',
				'dirty',
				'invalid-reference',
				'too-large',
				'timeout',
				'cancelled',
				'io',
				'repository-changed',
				'ambiguous-checkout',
			]),
			status: z
				.number()
				.int()
				.min(-2_147_483_648)
				.max(2_147_483_647)
				.transform((value) => (value === 0 ? 0 : value))
				.nullable(),
			diagnostics: diagnosticsSchema,
		})
		.refine(
			(failure) => failure.error === 'git-failed' || failure.status === null,
			'Only a Git process failure carries exit status',
		)
		.readonly(),
	z
		.strictObject({
			kind: z.enum([
				'worker-unavailable',
				'worker-busy',
				'launch-request-too-large',
				'worker-capacity',
				'unsupported',
				'transport-unknown',
				'physical-unknown',
				'source-changed',
				'checkout-in-use',
				'association-failed',
				'close-incomplete',
				'session-stopping',
				'internal',
			]),
		})
		.readonly(),
	/**
	 * `branch-checked-out`: another checkout, at `path`, has the branch. `folder-taken`: something
	 * else is at `path`, where the worktree goes. Only a Server that lists `worktree-sets` sends
	 * either.
	 */
	z
		.strictObject({
			kind: z.enum(['branch-checked-out', 'folder-taken']),
			path: WorkbenchDirectoryPathSchema,
		})
		.readonly(),
	/**
	 * A program has something of the checkout open, so it could not be deleted. `path` leads from the
	 * checkout down and is null for its own folder; `program` is null where the system names none.
	 */
	z
		.strictObject({
			kind: z.literal('file-in-use'),
			path: shownNameSchema(1024).nullable(),
			program: shownNameSchema(256).nullable(),
		})
		.readonly(),
]);
const shellCountSchema = z
	.number()
	.int()
	.min(0)
	.max(4096)
	.transform((value) => (value === 0 ? 0 : value));
const WorktreeShellRestorationSchema = z
	.strictObject({
		total: shellCountSchema,
		attempted: shellCountSchema,
		started: shellCountSchema,
		failed: shellCountSchema,
		unknown: shellCountSchema,
		failure: WorktreeOperationFailureSchema.nullable(),
	})
	.refine((value) => {
		const completed = value.started + value.failed + value.unknown;
		return (
			completed <= value.attempted &&
			value.attempted <= value.total &&
			value.attempted - completed <= 1
		);
	}, 'Restoration counts must describe one serial launch prefix')
	.readonly();
const fileCountSchema = z
	.number()
	.int()
	.min(0)
	.max(4_294_967_295)
	.transform((value) => (value === 0 ? 0 : value));
const WorktreeProgressSchema = z
	.strictObject({
		path: WorkbenchDirectoryPathSchema.nullable(),
		checkout: WorktreeCheckoutFactsSchema.nullable(),
		workspace: WorktreeWorkspaceDispositionSchema,
		gitEffect: z.enum(['none', 'may-have-changed', 'changed']),
		/** How many of the checkout's files are written or deleted, only while an operation does either. */
		files: z
			.strictObject({ done: fileCountSchema, total: fileCountSchema })
			.refine((files) => files.done <= files.total, 'No more files than there are')
			.readonly()
			.optional(),
		/** The repository the operation is at or stopped at, where it has several. */
		repository: RepositoryNameSchema.optional(),
		restoration: WorktreeShellRestorationSchema.optional(),
	})
	.refine(
		(progress) => progress.checkout === null || progress.checkout.path === progress.path,
		'Checkout facts must match the retained path',
	)
	.readonly();
const WorktreeOperationStatusSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('pending'),
			phase: z.enum([
				'observing-source',
				'creating',
				'opening',
				'attaching',
				'inspecting-remove',
				'closing',
				'removing',
			]),
			progress: WorktreeProgressSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('opened'),
			checkout: WorktreeCheckoutFactsSchema,
			workspaceId: WorkbenchWorkspaceIdSchema,
			reused: z.boolean(),
			terminalOutcome: WorkbenchTerminalOutcomeSchema.nullable(),
			/** Every worktree of a create that named its `repositories`; `checkout` is the first. */
			members: z
				.array(WorktreeCheckoutFactsSchema)
				.min(1)
				.max(WORKBENCH_MAXIMUM_WORKTREE_SET_MEMBERS)
				.readonly()
				.optional(),
		})
		.refine(
			({ checkout, members }) =>
				members === undefined || JSON.stringify(members[0]) === JSON.stringify(checkout),
			'The first worktree is the one the status names',
		)
		.refine(
			(status) => status.reused === (status.terminalOutcome === null),
			'Only a reused Workspace omits terminal launch outcome',
		)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('removed'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			...removedWorktrees,
		})
		.refine(sharesOneFolder, ONLY_SEVERAL_SHARE_A_FOLDER)
		.readonly(),
	/** What a `delete` took away, without a Workspace. */
	z
		.strictObject({ kind: z.literal('deleted'), ...removedWorktrees })
		.refine(sharesOneFolder, ONLY_SEVERAL_SHARE_A_FOLDER)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('failed'),
			reason: WorktreeOperationFailureSchema,
			progress: WorktreeProgressSchema,
			resumable: z.boolean(),
		})
		.refine((status) => {
			const recovery = status.progress.restoration;
			return (
				recovery === undefined ||
				(recovery.attempted === recovery.started + recovery.failed + recovery.unknown &&
					(recovery.unknown === 0 || !status.resumable))
			);
		}, 'Final recovery has no pending launch and unknown launch is not resumable')
		.readonly(),
]);
export const WorkbenchWorktreeOutcomeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('available'),
			projectId: WorkbenchProjectIdSchema.nullable(),
			attempt: attemptSchema,
			status: WorktreeOperationStatusSchema,
		})
		.readonly(),
	z.strictObject({ kind: z.enum(['not-found', 'conflict', 'denied']) }).readonly(),
	z
		.strictObject({
			kind: z.literal('unavailable'),
			reason: z.enum([
				'busy',
				'capacity',
				'worker-unavailable',
				'source-unavailable',
				'service-unavailable',
				'unsupported',
				'page-unsaved',
			]),
		})
		.readonly(),
]);
export const WorkbenchWorktreeResultSchema = z
	.strictObject({
		kind: z.literal('workbench.worktree.operation.result'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
		operationId: WorkbenchRequestIdSchema,
		outcome: WorkbenchWorktreeOutcomeSchema,
	})
	.readonly();
