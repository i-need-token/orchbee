import { z } from 'zod';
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

export const WORKBENCH_MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES = 96 * 1024;
const WORKBENCH_MAXIMUM_WORKTREE_OPERATION_ATTEMPTS = 64;

/** A branch, tag or commit a Worktree operation names; empty is not a reference. */
export const WorktreeReferenceSchema = z
	.string()
	.min(1)
	.max(1024)
	.refine(
		(value) =>
			!value.startsWith('-') &&
			!/[\uD800-\uDFFF]/u.test(value) &&
			[...value].every((character) => {
				const code = character.codePointAt(0);
				return code !== undefined && code >= 32 && code !== 127;
			}) &&
			new TextEncoder().encode(value).length <= 1024,
		'Git reference must be bounded UTF-8 without control characters or a leading dash',
	)
	.brand<'WorktreeReference'>();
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
			force: z.boolean(),
			trustRepository: z.boolean(),
			deleteBranch: WorktreeBranchDeletionSchema.optional(),
			// A person confirmed leaving the Workspace's pages that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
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
				(value.intent.kind !== 'remove' && value.intent.source.kind === 'directory'),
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
const WorktreeProgressSchema = z
	.strictObject({
		path: WorkbenchDirectoryPathSchema.nullable(),
		checkout: WorktreeCheckoutFactsSchema.nullable(),
		workspace: WorktreeWorkspaceDispositionSchema,
		gitEffect: z.enum(['none', 'may-have-changed', 'changed']),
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
		})
		.refine(
			(status) => status.reused === (status.terminalOutcome === null),
			'Only a reused Workspace omits terminal launch outcome',
		)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('removed'),
			path: WorkbenchDirectoryPathSchema,
			workspaceId: WorkbenchWorkspaceIdSchema,
			/** Present only when the removal was asked to delete the branch. */
			branch: WorktreeBranchOutcomeSchema.optional(),
		})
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
