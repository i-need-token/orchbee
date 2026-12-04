import { WorkbenchAgentStartProviderSchema } from '../agent-launch-settings';
import { z } from 'zod';

export const WORKBENCH_PROTOCOL_VERSION = 1;
export const WORKBENCH_MAXIMUM_ENCODED_INTENT_BYTES = 16 * 1024;
export const WORKBENCH_MAXIMUM_ENCODED_PROJECTION_BYTES = 1024 * 1024;
/** The most Unicode scalars a Project, Workspace, Tab, group or Panel label may hold. */
export const WORKBENCH_MAXIMUM_LABEL_LENGTH = 512;
const WORKBENCH_MAXIMUM_PROJECTS = 256;
const WORKBENCH_MAXIMUM_DIRECTORIES_PER_PROJECT = 256;
const WORKBENCH_MAXIMUM_DIRECTORIES =
	WORKBENCH_MAXIMUM_PROJECTS * WORKBENCH_MAXIMUM_DIRECTORIES_PER_PROJECT;
const WORKBENCH_MAXIMUM_DIRECTORY_PATH_BYTES = 4096;
const WORKBENCH_MAXIMUM_WORKSPACES_PER_PROJECT = 256;
const WORKBENCH_MAXIMUM_TERMINAL_CONTEXTS = 1024;
const WORKBENCH_MAXIMUM_TAB_GROUPS_PER_CONTEXT = 64;
export const WORKBENCH_MAXIMUM_TABS_PER_CONTEXT = 256;
export const WORKBENCH_MAXIMUM_PANEL_NODE_DEPTH = 16;
export const WORKBENCH_MAXIMUM_PANEL_NODES_PER_CONTEXT = 4096;
const WORKBENCH_MAXIMUM_DELTA_CHANGES = 1024;

const MAXIMUM_UINT64_TEXT = '18446744073709551615';
const ZERO_IDENTITY = '00000000000000000000000000000000';
const MAXIMUM_DECODED_VALUE_DEPTH = 64;
const excessiveDepthSentinel = Symbol('orchbee-workbench-excessive-value-depth');

const identitySchema = z
	.string()
	.regex(/^[0-9a-f]{32}$/u)
	.refine((value) => value !== ZERO_IDENTITY, 'Identity must not use the zero sentinel');

export const SessionIdSchema = identitySchema.brand<'SessionId'>();
export const WorkbenchRequestIdSchema = identitySchema.brand<'WorkbenchRequestId'>();
export const WorkbenchProjectIdSchema = identitySchema.brand<'WorkbenchProjectId'>();
export const WorkbenchWorkspaceIdSchema = identitySchema.brand<'WorkbenchWorkspaceId'>();
export const WorkbenchDirectoryIdSchema = identitySchema.brand<'WorkbenchDirectoryId'>();
export const WorkbenchTerminalContextIdSchema =
	identitySchema.brand<'WorkbenchTerminalContextId'>();
export const WorkbenchTabGroupIdSchema = identitySchema.brand<'WorkbenchTabGroupId'>();
export const WorkbenchTabIdSchema = identitySchema.brand<'WorkbenchTabId'>();
export const WorkbenchPanelIdSchema = identitySchema.brand<'WorkbenchPanelId'>();
export const WorkbenchSplitIdSchema = identitySchema.brand<'WorkbenchSplitId'>();
export const WorkbenchPanelSlotIdSchema = identitySchema.brand<'WorkbenchPanelSlotId'>();
export const TerminalPresentationIdSchema = identitySchema.brand<'TerminalPresentationId'>();
export const WorkerIdSchema = identitySchema.brand<'WorkerId'>();
/** A machine of the Session's own catalog, as the `id` of its record names it. */
export const WorkbenchMachineIdSchema = identitySchema.brand<'WorkbenchMachineId'>();
/** Where a level places its terminals: `local` for this computer, else a machine of the catalog. */
export const WorkbenchPlacementSchema = z.union([z.literal('local'), WorkbenchMachineIdSchema]);
export const TerminalIdSchema = identitySchema.brand<'TerminalId'>();
/** The identity a Session stop is recorded and read under, as `server stop --request-id` names it. */
export const WorkbenchStopIdSchema = identitySchema.brand<'WorkbenchStopId'>();

export const WorkbenchRevisionSchema = z
	.string()
	.regex(/^(?:0|[1-9][0-9]{0,19})$/u)
	.refine(
		(value) =>
			value.length < MAXIMUM_UINT64_TEXT.length ||
			(value.length === MAXIMUM_UINT64_TEXT.length && value <= MAXIMUM_UINT64_TEXT),
		'Revision exceeds unsigned 64-bit range',
	)
	.brand<'WorkbenchRevision'>();

export const WorkbenchTabGroupLabelSchema = z
	.string()
	.refine(
		(value) => !/[\uD800-\uDFFF]/u.test(value),
		'Label contains an unpaired Unicode surrogate',
	)
	.refine(
		(value) => [...value].length <= WORKBENCH_MAXIMUM_LABEL_LENGTH,
		'Label exceeds the Unicode code-point limit',
	);

export const WorkbenchLabelSchema = WorkbenchTabGroupLabelSchema.refine(
	(value) => /[^\p{White_Space}]/u.test(value),
	'Label must not be empty or whitespace-only',
);

export const WorkbenchPanelCustomLabelSchema = WorkbenchLabelSchema.refine(
	(value) => !/^\p{White_Space}|\p{White_Space}$/u.test(value),
	'Panel custom label must already be trimmed',
);

export const WorkbenchPanelLabelUpdateSchema = z
	.string()
	.refine(
		(value) => !/[\uD800-\uDFFF]/u.test(value),
		'Label contains an unpaired Unicode surrogate',
	)
	.refine(
		(value) => [...value].length <= WORKBENCH_MAXIMUM_LABEL_LENGTH,
		'Label exceeds the Unicode code-point limit',
	)
	.nullish()
	.transform((value) => value?.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '') || null);

export const WorkbenchDirectoryPathSchema = z
	.string()
	.min(1)
	.max(WORKBENCH_MAXIMUM_DIRECTORY_PATH_BYTES)
	.refine(
		(value) => /^(?:\/|(?:\\\\\?\\)?[A-Za-z]:[/\\])/u.test(value),
		'Directory path must be absolute local-platform text',
	)
	.refine(
		(value) => !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value),
		'Directory path must contain UTF-8 text without NUL',
	)
	.refine(
		(value) => new TextEncoder().encode(value).length <= WORKBENCH_MAXIMUM_DIRECTORY_PATH_BYTES,
		'Directory path exceeds the UTF-8 byte limit',
	)
	.brand<'WorkbenchDirectoryPath'>();

type WorkbenchProjectId = z.infer<typeof WorkbenchProjectIdSchema>;

type WorkbenchTerminalContextId = z.infer<typeof WorkbenchTerminalContextIdSchema>;
type WorkbenchTabGroupId = z.infer<typeof WorkbenchTabGroupIdSchema>;
type WorkbenchTabId = z.infer<typeof WorkbenchTabIdSchema>;
type WorkbenchPanelId = z.infer<typeof WorkbenchPanelIdSchema>;
type WorkbenchSplitId = z.infer<typeof WorkbenchSplitIdSchema>;
type WorkbenchPanelSlotId = z.infer<typeof WorkbenchPanelSlotIdSchema>;
type TerminalPresentationId = z.infer<typeof TerminalPresentationIdSchema>;

type TerminalId = z.infer<typeof TerminalIdSchema>;
export const WorkbenchPresentationBindingSchema = z
	.strictObject({ terminalId: TerminalIdSchema, workerId: WorkerIdSchema })
	.readonly();

const launchUtf8 = new TextEncoder();

/** Applies the explicit launch selection's combined UTF-8 and worst-case escaped budgets. */
export function fitsWorkbenchLaunchSelectionBudget(texts: readonly string[]): boolean {
	let bytes = 0;
	let escaped = 0;
	for (const text of texts) {
		for (const byte of launchUtf8.encode(text)) {
			bytes += 1;
			if (byte <= 31) escaped += 6;
			else if (byte === 34 || byte === 92) escaped += 2;
			else escaped += 1;
		}
	}
	return bytes <= 30 * 1024 && escaped <= 30 * 1024;
}

export const WorkbenchLaunchTextSchema = z
	.string()
	.refine(
		(value) => !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value),
		'Launch text must be NUL-free Unicode scalar text',
	);

export const WorkbenchLaunchExecutableSchema = WorkbenchLaunchTextSchema.refine(
	(value) => /^(?:\/|(?:\\\\\?\\)?[A-Za-z]:[/\\])/u.test(value),
	'Launch executable must be an absolute path',
);

export const WorkbenchTerminalFailureReasonSchema = z.enum(['terminal-create-failed']);

/**
 * Why a Presentation shows no running terminal: its bound creation failed, or a restore held it
 * because its saved directory was unavailable or because its terminal had ended before the restart.
 * A Server sends `ended-before-restart` only to a Client that negotiated `ended-before-restart`.
 */
const WorkbenchPresentationLaunchFailureReasonSchema = z.enum([
	'terminal-create-failed',
	'directory-unavailable',
	'ended-before-restart',
]);

const WORKBENCH_MAXIMUM_SAFE_UINT32 = 0xffff_ffff;

/** How a terminal held by a restore had ended before the restart. */
const WorkbenchPresentationTerminalEndSchema = z.discriminatedUnion('kind', [
	/** Its process exited with `code`, which keeps a Windows status unsigned. */
	z
		.strictObject({
			code: z.number().int().min(0).max(WORKBENCH_MAXIMUM_SAFE_UINT32),
			kind: z.literal('exited'),
		})
		.readonly(),
	/** A signal ended its process. */
	z
		.strictObject({
			kind: z.literal('signaled'),
			signal: z.number().int().min(0).max(WORKBENCH_MAXIMUM_SAFE_UINT32),
		})
		.readonly(),
	/** Its process ended without an exit code the machine could read. */
	z.strictObject({ kind: z.literal('unknown') }).readonly(),
	/** The terminal stopped after a runtime failure. */
	z.strictObject({ kind: z.literal('failed') }).readonly(),
]);

/**
 * What the machine that runs a terminal found at the directory its failed creation was to start
 * in. A Server sends it only to a Client that negotiated `launch-failure-cause`.
 */
const WorkbenchPresentationLaunchFailureCauseSchema = z.enum([
	'directory-missing',
	'not-a-directory',
	'directory-inaccessible',
]);

/**
 * The Server's fact that the bound terminal never started, or that a restore held the unbound
 * Presentation because its saved directory was unavailable or its terminal had ended before the
 * restart. It never carries arguments.
 */
const WorkbenchPresentationLaunchFailureSchema = z
	.strictObject({
		/** With `directory-unavailable` only: a retained Agent conversation waits for that directory. */
		agentResume: z.boolean().optional(),
		/** With `terminal-create-failed` only, and exactly beside a `directory`. */
		cause: WorkbenchPresentationLaunchFailureCauseSchema.optional(),
		/**
		 * The saved directory a restore could not reach, present exactly with `directory-unavailable`;
		 * the directory a failed creation was to start in, present exactly with `cause`; or, with
		 * `ended-before-restart`, the directory its terminal starts again in, absent for the home
		 * folder.
		 */
		directory: WorkbenchDirectoryPathSchema.optional(),
		/** How its terminal ended, present exactly with `ended-before-restart`. */
		end: WorkbenchPresentationTerminalEndSchema.optional(),
		executable: WorkbenchLaunchExecutableSchema.refine(
			(value) => fitsWorkbenchLaunchSelectionBudget([value]),
			'Launch executable exceeds its byte budget',
		).nullable(),
		reason: WorkbenchPresentationLaunchFailureReasonSchema,
	})
	.readonly();

const WORKBENCH_MAXIMUM_LAUNCH_PROGRAM_BYTES = 128;

/** The file name of the program the current binding launches; it never carries a directory. */
const WorkbenchPresentationLaunchProgramSchema = z
	.string()
	.min(1)
	.refine(
		(value) =>
			!/[\uD800-\uDFFF]/u.test(value) &&
			![...value].some((character) => {
				const code = character.charCodeAt(0);
				return code < 32 || (code >= 127 && code <= 159) || character === '/' || character === '\\';
			}) &&
			launchUtf8.encode(value).length <= WORKBENCH_MAXIMUM_LAUNCH_PROGRAM_BYTES,
		'Launch program must be a bounded file name without a separator or control character',
	);

/**
 * The Server gave up resuming a retained Agent conversation in the current binding's terminal and
 * typed nothing, at `at` Unix milliseconds. It names the provider, never the session.
 */
const WorkbenchPresentationAgentNotResumedSchema = z
	.strictObject({
		at: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
		providerId: z
			.string()
			.max(64)
			.regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u),
		reason: z.enum(['prompt-unconfirmed', 'terminal-too-old']),
	})
	.readonly();

export {
	WorkbenchAgentStartProviderSchema,
	type WorkbenchAgentStartProvider,
} from '../agent-launch-settings';

/**
 * The Server found that the Agent start the Presentation's creation carried did not happen in the
 * current binding's terminal, at `at` Unix milliseconds. Clients show it once.
 */
const WorkbenchPresentationAgentStartFailureSchema = z
	.strictObject({
		at: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
		providerId: WorkbenchAgentStartProviderSchema,
		reason: z.enum([
			'not-found',
			'exited',
			'unsupported-shell',
			'prompt-unconfirmed',
			'terminal-too-old',
		]),
	})
	.readonly();

export const WorkbenchPresentationSchema = z
	.strictObject({
		agentNotResumed: WorkbenchPresentationAgentNotResumedSchema.optional(),
		agentStartFailure: WorkbenchPresentationAgentStartFailureSchema.optional(),
		binding: WorkbenchPresentationBindingSchema.nullable(),
		customLabel: WorkbenchPanelCustomLabelSchema.nullable(),
		label: WorkbenchLabelSchema,
		launchFailure: WorkbenchPresentationLaunchFailureSchema.optional(),
		launchProgram: WorkbenchPresentationLaunchProgramSchema.optional(),
		// Where its terminal runs, present only while that differs from its Workspace's machine.
		machine: WorkbenchPlacementSchema.optional(),
		presentationId: TerminalPresentationIdSchema,
	})
	.readonly();

export type WorkbenchPresentation = z.infer<typeof WorkbenchPresentationSchema>;

interface WorkbenchPanelNodePanel {
	readonly childPresentations: readonly WorkbenchPresentation[];
	readonly kind: 'panel';
	readonly panelId: WorkbenchPanelId;
	readonly primaryPresentation: WorkbenchPresentation;
}

interface WorkbenchPanelNodeSlot {
	readonly node: WorkbenchPanelNode;
	readonly slotId: WorkbenchPanelSlotId;
}

export const WorkbenchSplitRatioSchema = z.number().finite().min(0.1).max(0.9);

interface WorkbenchPanelNodeSplit {
	readonly children: readonly [WorkbenchPanelNodeSlot, WorkbenchPanelNodeSlot];
	readonly kind: 'split';
	readonly orientation: 'horizontal' | 'vertical';
	readonly splitId: WorkbenchSplitId;
	readonly ratio?: number | undefined;
}

export type WorkbenchPanelNode = WorkbenchPanelNodePanel | WorkbenchPanelNodeSplit;

export const WorkbenchPanelNodeSchema: z.ZodType<WorkbenchPanelNode> = z.lazy(() =>
	z.discriminatedUnion('kind', [
		z
			.strictObject({
				childPresentations: z.array(WorkbenchPresentationSchema).readonly(),
				kind: z.literal('panel'),
				panelId: WorkbenchPanelIdSchema,
				primaryPresentation: WorkbenchPresentationSchema,
			})
			.readonly(),
		z
			.strictObject({
				children: z
					.tuple([
						z
							.strictObject({
								node: WorkbenchPanelNodeSchema,
								slotId: WorkbenchPanelSlotIdSchema,
							})
							.readonly(),
						z
							.strictObject({
								node: WorkbenchPanelNodeSchema,
								slotId: WorkbenchPanelSlotIdSchema,
							})
							.readonly(),
					])
					.readonly(),
				kind: z.literal('split'),
				orientation: z.enum(['horizontal', 'vertical']),
				splitId: WorkbenchSplitIdSchema,
				ratio: WorkbenchSplitRatioSchema.optional(),
			})
			.readonly(),
	]),
);

export const WorkbenchTabGroupSchema = z
	.strictObject({
		color: z.enum(['blue', 'cyan', 'green', 'grey', 'orange', 'pink', 'purple', 'red', 'yellow']),
		groupId: WorkbenchTabGroupIdSchema,
		label: WorkbenchTabGroupLabelSchema,
	})
	.readonly();

const WorkbenchTabSchema = z
	.strictObject({
		automaticLabel: z.boolean().optional(),
		groupId: WorkbenchTabGroupIdSchema.nullable(),
		label: WorkbenchLabelSchema,
		// Where its new Panels place their terminals, present only while that differs from its
		// Workspace's machine.
		machine: WorkbenchPlacementSchema.optional(),
		pinned: z.boolean(),
		root: WorkbenchPanelNodeSchema,
		tabId: WorkbenchTabIdSchema,
	})
	.readonly();

const WorkbenchTerminalContextSchema = z
	.strictObject({
		groups: z
			.array(WorkbenchTabGroupSchema)
			.max(WORKBENCH_MAXIMUM_TAB_GROUPS_PER_CONTEXT)
			.readonly(),
		tabs: z.array(WorkbenchTabSchema).max(WORKBENCH_MAXIMUM_TABS_PER_CONTEXT).readonly(),
		terminalContextId: WorkbenchTerminalContextIdSchema,
	})
	.readonly();

const WorkbenchDirectorySchema = z
	.strictObject({
		directoryId: WorkbenchDirectoryIdSchema,
		workerId: WorkerIdSchema,
		path: WorkbenchDirectoryPathSchema,
		machine: WorkbenchMachineIdSchema.optional(),
	})
	.readonly();

export const WorkbenchWorkspaceSchema = z
	.strictObject({
		automaticLabel: z.boolean().optional(),
		label: WorkbenchLabelSchema,
		projectId: WorkbenchProjectIdSchema.nullable(),
		primaryDirectoryId: WorkbenchDirectoryIdSchema.nullable(),
		terminalContextId: WorkbenchTerminalContextIdSchema,
		terminalDirectory: WorkbenchDirectoryPathSchema.optional(),
		workspaceId: WorkbenchWorkspaceIdSchema,
	})
	.readonly();

const WorkbenchProjectSchema = z
	.strictObject({
		label: WorkbenchLabelSchema,
		projectId: WorkbenchProjectIdSchema,
	})
	.readonly();

export const WorkbenchWorkspacePlacementSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('ungrouped') }).readonly(),
	z.strictObject({ kind: z.literal('project'), projectId: WorkbenchProjectIdSchema }).readonly(),
	z.strictObject({ kind: z.literal('new-project'), label: WorkbenchLabelSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('alongside'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			projectLabel: WorkbenchLabelSchema,
		})
		.readonly(),
]);

function validateDisplayOrder(
	order: readonly string[] | undefined,
	members: readonly string[],
	entity: string,
	context: z.RefinementCtx,
): void {
	if (order === undefined || order.length === 0) return;
	const identities = new Set(members);
	if (
		order.length !== members.length ||
		identities.size !== members.length ||
		new Set(order).size !== order.length ||
		order.some((id) => !identities.has(id))
	) {
		context.addIssue({
			code: 'custom',
			message: `${entity} display order must be an exact permutation of navigation membership`,
		});
	}
}

const WorkbenchNavigationSchema = z
	.strictObject({
		directories: z.array(WorkbenchDirectorySchema).max(WORKBENCH_MAXIMUM_DIRECTORIES).readonly(),
		projects: z.array(WorkbenchProjectSchema).max(WORKBENCH_MAXIMUM_PROJECTS).readonly(),
		projectOrder: z
			.array(WorkbenchProjectIdSchema)
			.max(WORKBENCH_MAXIMUM_PROJECTS)
			.readonly()
			.optional(),
		workspaces: z
			.array(WorkbenchWorkspaceSchema)
			.max(WORKBENCH_MAXIMUM_TERMINAL_CONTEXTS)
			.readonly(),
		workspaceOrder: z
			.array(WorkbenchWorkspaceIdSchema)
			.max(WORKBENCH_MAXIMUM_TERMINAL_CONTEXTS)
			.readonly()
			.optional(),
	})
	.superRefine((navigation, context) => {
		validateCanonicalOrder(
			navigation.projects.map((project) => project.projectId),
			'Projects',
			context,
		);
		validateCanonicalOrder(
			navigation.directories.map((directory) => directory.directoryId),
			'Directories',
			context,
		);
		validateCanonicalOrder(
			navigation.workspaces.map((workspace) => workspace.workspaceId),
			'Workspaces',
			context,
		);
		const projects = new Set(navigation.projects.map((project) => project.projectId));
		const directories = new Set(navigation.directories.map((directory) => directory.directoryId));
		const groupSizes = new Map<WorkbenchProjectId, number>();
		const contexts = new Set<WorkbenchTerminalContextId>();
		for (const workspace of navigation.workspaces) {
			if (contexts.has(workspace.terminalContextId)) {
				context.addIssue({
					code: 'custom',
					message: 'Each Terminal Context has exactly one navigation owner',
				});
			}
			contexts.add(workspace.terminalContextId);
			if (workspace.projectId !== null) {
				const count = (groupSizes.get(workspace.projectId) ?? 0) + 1;
				groupSizes.set(workspace.projectId, count);
				if (
					!projects.has(workspace.projectId) ||
					count > WORKBENCH_MAXIMUM_WORKSPACES_PER_PROJECT
				) {
					context.addIssue({
						code: 'custom',
						message: 'Workspace Project must resolve within its membership bound',
					});
				}
			}
			if (workspace.primaryDirectoryId !== null && !directories.has(workspace.primaryDirectoryId)) {
				context.addIssue({
					code: 'custom',
					message: 'Workspace Directory must resolve in the Session',
				});
			}
		}
		validateDisplayOrder(
			navigation.projectOrder,
			navigation.projects.map((project) => project.projectId),
			'Project',
			context,
		);
		validateDisplayOrder(
			navigation.workspaceOrder,
			navigation.workspaces.map((workspace) => workspace.workspaceId),
			'Workspace',
			context,
		);
	})
	.readonly();

const workbenchSnapshotShapeSchema = z.strictObject({
	kind: z.literal('workbench.snapshot'),
	navigation: WorkbenchNavigationSchema,
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	revision: WorkbenchRevisionSchema,
	sessionId: SessionIdSchema,
	terminalContexts: z
		.array(WorkbenchTerminalContextSchema)
		.max(WORKBENCH_MAXIMUM_TERMINAL_CONTEXTS)
		.readonly(),
});

type WorkbenchSnapshotShape = z.infer<typeof workbenchSnapshotShapeSchema>;

const workbenchSnapshotBaseSchema: z.ZodType<WorkbenchSnapshotShape> = workbenchSnapshotShapeSchema
	.superRefine(validateWorkbenchSnapshot)
	.readonly();

export const WorkbenchSnapshotSchema = z.preprocess(
	(value) => (hasExcessiveDecodedDepth(value) ? excessiveDepthSentinel : value),
	workbenchSnapshotBaseSchema,
);

export const WorkbenchSnapshotReadIntentSchema = z
	.strictObject({
		kind: z.literal('workbench.snapshot.read'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
	})
	.readonly();

const WorkbenchDeltaChangeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({ kind: z.literal('navigation-replaced'), navigation: WorkbenchNavigationSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('terminal-context-upserted'),
			terminalContext: WorkbenchTerminalContextSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('terminal-context-removed'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
		})
		.readonly(),
]);

const workbenchDeltaBaseSchema = z
	.strictObject({
		baseRevision: WorkbenchRevisionSchema,
		changes: z.array(WorkbenchDeltaChangeSchema).max(WORKBENCH_MAXIMUM_DELTA_CHANGES).readonly(),
		kind: z.literal('workbench.delta'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		revision: WorkbenchRevisionSchema,
		sessionId: SessionIdSchema,
	})
	.readonly();

export const WorkbenchDeltaSchema = z.preprocess(
	(value) => (hasExcessiveDecodedDepth(value) ? excessiveDepthSentinel : value),
	workbenchDeltaBaseSchema,
);

export type WorkbenchTerminalContext = z.infer<typeof WorkbenchTerminalContextSchema>;

export type WorkbenchSnapshot = z.infer<typeof WorkbenchSnapshotSchema>;

interface SnapshotValidationIdentities {
	readonly boundTerminalIds: Set<TerminalId>;
	readonly groupIds: Set<WorkbenchTabGroupId>;
	readonly panelIds: Set<WorkbenchPanelId>;
	readonly presentationIds: Set<TerminalPresentationId>;
	readonly slotIds: Set<WorkbenchPanelSlotId>;
	readonly splitIds: Set<WorkbenchSplitId>;
	readonly tabIds: Set<WorkbenchTabId>;
}

interface ContextTreeValidationState {
	nodeCount: number;
}

function validateWorkbenchSnapshot(
	snapshot: WorkbenchSnapshotShape,
	context: z.RefinementCtx,
): void {
	validateCanonicalOrder(
		snapshot.navigation.projects.map((project) => project.projectId),
		'Projects',
		context,
	);
	const referencedContextCounts = new Map<WorkbenchTerminalContextId, number>();
	for (const workspace of snapshot.navigation.workspaces) {
		incrementReference(referencedContextCounts, workspace.terminalContextId);
	}

	validateCanonicalOrder(
		snapshot.terminalContexts.map((terminalContext) => terminalContext.terminalContextId),
		'Terminal Contexts',
		context,
	);
	const contextIds = new Set(
		snapshot.terminalContexts.map((terminalContext) => terminalContext.terminalContextId),
	);
	for (const [terminalContextId, count] of referencedContextCounts) {
		if (!contextIds.has(terminalContextId)) {
			context.addIssue({
				code: 'custom',
				message: `Missing referenced Terminal Context ${terminalContextId}`,
			});
		}
		if (count !== 1) {
			context.addIssue({
				code: 'custom',
				message: `Terminal Context ${terminalContextId} is referenced ${count} times`,
			});
		}
	}
	for (const terminalContextId of contextIds) {
		if (!referencedContextCounts.has(terminalContextId)) {
			context.addIssue({
				code: 'custom',
				message: `Unreferenced Terminal Context ${terminalContextId}`,
			});
		}
	}

	const identities: SnapshotValidationIdentities = {
		boundTerminalIds: new Set(),
		groupIds: new Set(),
		panelIds: new Set(),
		presentationIds: new Set(),
		slotIds: new Set(),
		splitIds: new Set(),
		tabIds: new Set(),
	};
	for (const terminalContext of snapshot.terminalContexts) {
		validateTerminalContext(terminalContext, identities, context);
	}
}

function validateTerminalContext(
	terminalContext: WorkbenchTerminalContext,
	identities: SnapshotValidationIdentities,
	context: z.RefinementCtx,
): void {
	const localGroupIds = new Set<WorkbenchTabGroupId>();
	for (const group of terminalContext.groups) {
		requireUnique(localGroupIds, group.groupId, 'Tab Group in Terminal Context', context);
		requireUnique(identities.groupIds, group.groupId, 'Tab Group', context);
	}

	let foundUnpinnedTab = false;
	const groupPositions = new Map<WorkbenchTabGroupId, number[]>();
	const treeState: ContextTreeValidationState = { nodeCount: 0 };
	for (const [index, tab] of terminalContext.tabs.entries()) {
		requireUnique(identities.tabIds, tab.tabId, 'Tab', context);
		if (tab.pinned) {
			if (foundUnpinnedTab) {
				context.addIssue({ code: 'custom', message: 'Pinned Tabs must form one leading prefix' });
			}
			if (tab.groupId !== null) {
				context.addIssue({ code: 'custom', message: `Pinned Tab ${tab.tabId} cannot be grouped` });
			}
		} else {
			foundUnpinnedTab = true;
		}
		if (tab.groupId !== null) {
			if (!localGroupIds.has(tab.groupId)) {
				context.addIssue({
					code: 'custom',
					message: `Tab ${tab.tabId} references a missing Tab Group`,
				});
			}
			const positions = groupPositions.get(tab.groupId) ?? [];
			positions.push(index);
			groupPositions.set(tab.groupId, positions);
		}
		validatePanelNode(tab.root, 1, treeState, identities, context);
	}
	for (const [groupId, positions] of groupPositions) {
		const first = positions[0];
		const last = positions.at(-1);
		if (first === undefined || last === undefined || last - first + 1 !== positions.length) {
			context.addIssue({
				code: 'custom',
				message: `Tab Group ${groupId} members must be contiguous`,
			});
		}
	}
	if (treeState.nodeCount > WORKBENCH_MAXIMUM_PANEL_NODES_PER_CONTEXT) {
		context.addIssue({
			code: 'custom',
			message: `Terminal Context ${terminalContext.terminalContextId} exceeds the Panel/Split node limit`,
		});
	}
}

function validatePanelNode(
	node: WorkbenchPanelNode,
	depth: number,
	state: ContextTreeValidationState,
	identities: SnapshotValidationIdentities,
	context: z.RefinementCtx,
): void {
	state.nodeCount += 1;
	if (depth > WORKBENCH_MAXIMUM_PANEL_NODE_DEPTH) {
		context.addIssue({ code: 'custom', message: 'Panel/Split tree exceeds the depth limit' });
	}
	if (node.kind === 'panel') {
		requireUnique(identities.panelIds, node.panelId, 'Panel', context);
		validatePresentation(node.primaryPresentation, identities, context);
		for (const presentation of node.childPresentations) {
			validatePresentation(presentation, identities, context);
		}
		return;
	}
	requireUnique(identities.splitIds, node.splitId, 'Split', context);
	for (const child of node.children) {
		requireUnique(identities.slotIds, child.slotId, 'Panel Slot', context);
		validatePanelNode(child.node, depth + 1, state, identities, context);
	}
}

/** Whether `failure`'s members are the ones its reason carries. */
function admitsLaunchFailure(failure: z.infer<typeof WorkbenchPresentationLaunchFailureSchema>) {
	switch (failure.reason) {
		case 'terminal-create-failed':
			return (
				(failure.directory !== undefined) === (failure.cause !== undefined) &&
				failure.agentResume !== true &&
				failure.end === undefined
			);
		case 'directory-unavailable':
			return (
				failure.directory !== undefined &&
				failure.executable === null &&
				failure.cause === undefined &&
				failure.end === undefined
			);
		case 'ended-before-restart':
			return (
				failure.executable === null &&
				failure.cause === undefined &&
				failure.agentResume !== true &&
				failure.end !== undefined
			);
	}
}

function validatePresentation(
	presentation: WorkbenchPresentation,
	identities: SnapshotValidationIdentities,
	context: z.RefinementCtx,
): void {
	requireUnique(
		identities.presentationIds,
		presentation.presentationId,
		'Terminal Presentation',
		context,
	);
	const failure = presentation.launchFailure;
	const held =
		failure?.reason === 'directory-unavailable' || failure?.reason === 'ended-before-restart';
	if (failure !== undefined && !admitsLaunchFailure(failure)) {
		context.addIssue({
			code: 'custom',
			message:
				'An unavailable directory names its directory and may wait for an Agent conversation; an ended terminal names how it ended; a failed creation names a directory exactly beside its cause',
		});
	}
	if (presentation.binding !== null) {
		requireUnique(
			identities.boundTerminalIds,
			presentation.binding.terminalId,
			'bound Terminal',
			context,
		);
		if (held) {
			context.addIssue({
				code: 'custom',
				message: 'A restore holds only an unbound Terminal Presentation',
			});
		}
	} else {
		if (failure !== undefined && !held) {
			context.addIssue({
				code: 'custom',
				message: 'A launch failure describes only a bound Terminal Presentation',
			});
		}
		if (presentation.launchProgram !== undefined) {
			context.addIssue({
				code: 'custom',
				message: 'A launched program names only a bound Terminal Presentation',
			});
		}
		if (presentation.agentNotResumed !== undefined) {
			context.addIssue({
				code: 'custom',
				message: 'A resume that typed nothing names only a bound Terminal Presentation',
			});
		}
		if (presentation.agentStartFailure !== undefined) {
			context.addIssue({
				code: 'custom',
				message: 'A start that did not happen names only a bound Terminal Presentation',
			});
		}
	}
}

function validateCanonicalOrder(
	identities: readonly string[],
	domain: string,
	context: z.RefinementCtx,
): void {
	let previous: string | undefined;
	for (const identity of identities) {
		if (previous !== undefined && compareIdentity(previous, identity) >= 0) {
			context.addIssue({
				code: 'custom',
				message: `${domain} must use unique canonical identity order`,
			});
			return;
		}
		previous = identity;
	}
}

function compareIdentity(left: string, right: string): number {
	if (left < right) return -1;
	return left === right ? 0 : 1;
}

function requireUnique<Identity extends string>(
	identities: Set<Identity>,
	identity: Identity,
	domain: string,
	context: z.RefinementCtx,
): void {
	if (identities.has(identity)) {
		context.addIssue({ code: 'custom', message: `Duplicate ${domain} identity ${identity}` });
		return;
	}
	identities.add(identity);
}

function incrementReference<Identity extends string>(
	counts: Map<Identity, number>,
	identity: Identity,
): void {
	counts.set(identity, (counts.get(identity) ?? 0) + 1);
}

function hasExcessiveDecodedDepth(value: unknown): boolean {
	const pending: { readonly depth: number; readonly value: unknown }[] = [{ depth: 0, value }];
	while (pending.length > 0) {
		const current = pending.pop();
		if (current === undefined) break;
		if (current.depth > MAXIMUM_DECODED_VALUE_DEPTH) return true;
		if (current.value === null || typeof current.value !== 'object') continue;
		for (const child of Object.values(current.value)) {
			pending.push({ depth: current.depth + 1, value: child });
		}
	}
	return false;
}
