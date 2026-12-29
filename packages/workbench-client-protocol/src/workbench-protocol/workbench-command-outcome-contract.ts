import { z } from 'zod';
import { WorkbenchTerminalOutcomeSchema } from './workbench-terminal-launch-contract';
import {
	TerminalPresentationIdSchema,
	WorkbenchBrowserProfileIdSchema,
	WorkbenchContentIdSchema,
	WorkbenchDirectoryIdSchema,
	WorkbenchPanelIdSchema,
	WorkbenchPanelSlotIdSchema,
	WorkbenchProjectIdSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WorkbenchSplitIdSchema,
	WorkbenchTabIdSchema,
	WorkbenchTabGroupIdSchema,
	WorkbenchTerminalContextIdSchema,
	WorkbenchWorkspaceIdSchema,
	WorkerIdSchema,
} from './workbench-semantic-contract';
export const WorkbenchWorkspaceListSchema = z
	.array(WorkbenchWorkspaceIdSchema)
	.min(1)
	.max(1024)
	.refine((ids) => new Set(ids).size === ids.length, 'Workspace IDs must be unique')
	.readonly();

const workspaceLaunchReceipt = {
	revision: WorkbenchRevisionSchema,
	projectId: WorkbenchProjectIdSchema.nullable(),
	workspaceId: WorkbenchWorkspaceIdSchema,
	directoryId: WorkbenchDirectoryIdSchema,
	terminalContextId: WorkbenchTerminalContextIdSchema,
	tabId: WorkbenchTabIdSchema,
	panelId: WorkbenchPanelIdSchema,
	presentationId: TerminalPresentationIdSchema,
};

const WorkbenchRejectionReasonSchema = z.enum([
	'session-mismatch',
	'revision-mismatch',
	'project-unavailable',
	'workspace-unavailable',
	'workspace-group-close-required',
	'workspace-directory-unavailable',
	'workspace-directory-conflict',
	'terminal-context-unavailable',
	'tab-unavailable',
	'tab-group-unavailable',
	'tab-move-index-out-of-bounds',
	'tab-move-order-conflict',
	'workspace-move-index-out-of-bounds',
	'workspace-move-target-in-block',
	'invalid-navigation-configuration',
	'panel-unavailable',
	'split-unavailable',
	'same-tab',
	'resource-limit',
	'identity-exhausted',
	'revision-exhausted',
	'request-identity-conflict',
	'confirmation-required',
	'launch-request-too-large',
	'content-unavailable',
	'area-unavailable',
	'content-unsaved',
	'last-docked-area',
	'page-unsaved',
	'profile-unavailable',
	'profile-in-use',
	'profile-name-taken',
	'url-invalid',
	'agent-pages-disabled',
]);

const WorkbenchCommandUnavailableReasonSchema = z.enum([
	'request-ledger-full',
	'no-compatible-worker',
	'terminal-busy',
	'terminal-runtime-unavailable',
	'server-busy',
	// Sent only to a Client whose handshake answer lists `terminal-limit-reached`.
	'terminal-limit-reached',
	// Sent only to a Client whose handshake answer lists `machine-disconnected`.
	'machine-disconnected',
	'service-unavailable',
	'directory-unavailable',
	'directory-missing',
	'not-a-directory',
	'directory-inaccessible',
]);
export const WorkbenchSnapshotUnavailableReasonSchema = z.enum(['service-unavailable']);
const deniedSchema = z.strictObject({ kind: z.literal('denied') }).readonly();
const commandUnavailableSchema = z
	.strictObject({ kind: z.literal('unavailable'), reason: WorkbenchCommandUnavailableReasonSchema })
	.readonly();

const WorkbenchPanelTransferSchema = z
	.strictObject({
		targetTerminalContextId: WorkbenchTerminalContextIdSchema,
		closedSourceTab: z.boolean(),
		closedSourceWorkspaceId: WorkbenchWorkspaceIdSchema.optional(),
		createdWorkspaceId: WorkbenchWorkspaceIdSchema.optional(),
		createdDirectoryId: WorkbenchDirectoryIdSchema.optional(),
	})
	.readonly();

export const WorkbenchCommandOutcomeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({ kind: z.literal('navigation-configured'), revision: WorkbenchRevisionSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tabs-configured'),
			revision: WorkbenchRevisionSchema,
			groupId: WorkbenchTabGroupIdSchema.nullable(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab-layout-created'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
		})
		.readonly(),
	z.strictObject({ kind: z.literal('launch-profile-unavailable') }).readonly(),
	z
		.strictObject({
			kind: z.literal('launch-profile-ambiguous'),
			candidateIds: z
				.array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/u))
				.max(64)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-terminal-pending'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-terminal-created'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
			terminalOutcome: WorkbenchTerminalOutcomeSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab-close-accepted'),
			closeRequestId: WorkbenchRequestIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			acceptedRevision: WorkbenchRevisionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('project-created'),
			revision: WorkbenchRevisionSchema,
			projectId: WorkbenchProjectIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('project-dissolved'),
			revision: WorkbenchRevisionSchema,
			projectId: WorkbenchProjectIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace-project-changed'),
			revision: WorkbenchRevisionSchema,
			workspaceId: WorkbenchWorkspaceIdSchema,
			projectId: WorkbenchProjectIdSchema.nullable(),
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('workspace-launch-pending'), ...workspaceLaunchReceipt })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace-launched'),
			...workspaceLaunchReceipt,
			terminalOutcome: WorkbenchTerminalOutcomeSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace-created'),
			revision: WorkbenchRevisionSchema,
			workspaceId: WorkbenchWorkspaceIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace-primary-directory-accepted'),
			revision: WorkbenchRevisionSchema,
			directoryId: WorkbenchDirectoryIdSchema,
			workerId: WorkerIdSchema,
		})
		.readonly(),
	z.strictObject({ kind: z.literal('renamed'), revision: WorkbenchRevisionSchema }).readonly(),
	z
		.strictObject({ kind: z.literal('split-ratio-configured'), revision: WorkbenchRevisionSchema })
		.readonly(),
	z.strictObject({ kind: z.literal('unchanged'), revision: WorkbenchRevisionSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('workspaces-reordered'),
			revision: WorkbenchRevisionSchema,
			workspaceOrder: WorkbenchWorkspaceListSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab-moved'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab-create-pending'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab-created'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
			terminalOutcome: WorkbenchTerminalOutcomeSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-split-pending'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			newPanelId: WorkbenchPanelIdSchema,
			splitId: WorkbenchSplitIdSchema,
			firstSlotId: WorkbenchPanelSlotIdSchema,
			secondSlotId: WorkbenchPanelSlotIdSchema,
			presentationId: TerminalPresentationIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-split-created'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			newPanelId: WorkbenchPanelIdSchema,
			splitId: WorkbenchSplitIdSchema,
			firstSlotId: WorkbenchPanelSlotIdSchema,
			secondSlotId: WorkbenchPanelSlotIdSchema,
			presentationId: TerminalPresentationIdSchema,
			terminalOutcome: WorkbenchTerminalOutcomeSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-close-accepted'),
			closeRequestId: WorkbenchRequestIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			acceptedRevision: WorkbenchRevisionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace-close-accepted'),
			closeRequestId: WorkbenchRequestIdSchema,
			workspaceId: WorkbenchWorkspaceIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			acceptedRevision: WorkbenchRevisionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-moved'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			targetPanelId: WorkbenchPanelIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-swapped'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			targetPanelId: WorkbenchPanelIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-relocated'),
			transfer: WorkbenchPanelTransferSchema.optional(),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			targetTabId: WorkbenchTabIdSchema,
			splitId: WorkbenchSplitIdSchema,
			firstSlotId: WorkbenchPanelSlotIdSchema,
			secondSlotId: WorkbenchPanelSlotIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel-relocated-to-new-tab'),
			transfer: WorkbenchPanelTransferSchema.optional(),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			newTabId: WorkbenchTabIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content-moved'),
			revision: WorkbenchRevisionSchema,
			contentId: WorkbenchContentIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content-close-accepted'),
			closeRequestId: WorkbenchRequestIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			contentId: WorkbenchContentIdSchema,
			acceptedRevision: WorkbenchRevisionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content-closed'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			contentId: WorkbenchContentIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('area-merged'),
			revision: WorkbenchRevisionSchema,
			targetTerminalContextId: WorkbenchTerminalContextIdSchema,
		})
		.readonly(),
	// Where the Tab, or the moved group's first Tab, now sits.
	z
		.strictObject({
			kind: z.literal('tab-relocated'),
			revision: WorkbenchRevisionSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('area-relocated'), revision: WorkbenchRevisionSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('file-content-opened'),
			revision: WorkbenchRevisionSchema,
			contentId: WorkbenchContentIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			// The same view was already open and stays where it was.
			existing: z.boolean().optional(),
		})
		.readonly(),
	// The draft as the command asked it holds at `revision`, the current one where nothing changed.
	z
		.strictObject({ kind: z.literal('agent-draft-updated'), revision: WorkbenchRevisionSchema })
		.readonly(),
	z
		.strictObject({ kind: z.literal('file-content-updated'), revision: WorkbenchRevisionSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('processes-content-opened'),
			revision: WorkbenchRevisionSchema,
			contentId: WorkbenchContentIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			// The page the Workspace had, which stays where it was.
			existing: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('processes-content-updated'),
			revision: WorkbenchRevisionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('usage-content-opened'),
			revision: WorkbenchRevisionSchema,
			contentId: WorkbenchContentIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			// The page the Workspace had, which stays where it was.
			existing: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('web-content-opened'),
			revision: WorkbenchRevisionSchema,
			contentId: WorkbenchContentIdSchema,
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			// How a new page was shown; `fallback` names the limit that turned a new Area or split
			// into a new Tab after the caller's Tab.
			placed: z.enum(['new-tab', 'new-area', 'split', 'float']).optional(),
			fallback: z.enum(['area-limit', 'split-limit']).optional(),
			// The page was already open where it would land, and shows again without reloading.
			existing: z.boolean().optional(),
		})
		.refine(
			({ placed, fallback, existing }) =>
				existing === true
					? placed === undefined && fallback === undefined
					: placed !== undefined && (fallback === undefined || placed === 'new-tab'),
			'A page opens new with its placement, or shows again as it was',
		)
		.readonly(),
	z
		.strictObject({ kind: z.literal('web-content-updated'), revision: WorkbenchRevisionSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('browser-profile-created'),
			revision: WorkbenchRevisionSchema,
			profileId: WorkbenchBrowserProfileIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.enum(['browser-profile-deleting', 'browser-profile-deleted']),
			revision: WorkbenchRevisionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('rejected'),
			revision: WorkbenchRevisionSchema,
			reason: WorkbenchRejectionReasonSchema,
		})
		.readonly(),
	deniedSchema,
	commandUnavailableSchema,
]);
