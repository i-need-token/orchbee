import {
	CloseOperationReadSchema,
	CloseOperationResultSchema,
} from './workbench-close-operation-contract';
import {
	PaneGraphicsRequestSchema,
	PaneGraphicsResultSchema,
} from './workbench-panel-graphics-contract';
import { GRAPHICS_REQUEST_BYTES, GRAPHICS_RESULT_BYTES } from './workbench-graphics-image-contract';
import {
	ConfiguredCommandRequestSchema,
	ConfiguredCommandResultSchema,
	WORKBENCH_MAXIMUM_CONFIGURED_COMMAND_BYTES,
} from './workbench-configured-command-contract';
import {
	SemanticEventsRequestSchema,
	SemanticEventsResultSchema,
	WORKBENCH_MAXIMUM_EVENTS_BYTES,
} from './workbench-events-contract';
import {
	WorkbenchCommandOutcomeSchema,
	WorkbenchSnapshotUnavailableReasonSchema,
	WorkbenchWorkspaceListSchema,
} from './workbench-command-outcome-contract';

import {
	RepositoriesRequestSchema,
	RepositoriesResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_REPOSITORIES_RESULT_BYTES,
} from './workbench-repositories-contract';
import {
	WorkspaceGitRequestSchema,
	WorkspaceGitResultSchema,
} from './workbench-workspace-git-contract';
import {
	CurrentDirectoryRequestSchema,
	CurrentDirectoryResultSchema,
	WORKBENCH_MAXIMUM_CURRENT_DIRECTORY_BYTES,
} from './workbench-current-directory-contract';
import {
	AgentCatalogRequestSchema,
	AgentCatalogResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_AGENT_CATALOG_BYTES,
} from './workbench-agent-catalog-contract';
import {
	AgentLookupRequestSchema,
	AgentLookupResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_AGENT_LOOKUP_RESULT_BYTES,
} from './workbench-agent-lookup-contract';
import {
	TerminalRuntimeRequestSchema,
	TerminalRuntimeResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES,
} from './workbench-terminal-runtime-contract';
import {
	ProcessesRequestSchema,
	ProcessesResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES,
} from './workbench-processes-contract';
import {
	NavigationIconsRequestSchema,
	NavigationIconsResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_NAVIGATION_ICONS_REQUEST_BYTES,
	WORKBENCH_MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES,
} from './workbench-navigation-icons-contract';
import {
	UsageRequestSchema,
	UsageResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_USAGE_REQUEST_BYTES,
} from './workbench-usage-contract';
import {
	WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_IDLE_RESULT_BYTES,
	WorkspaceIdleRequestSchema,
	WorkspaceIdleResultSchema,
} from './workbench-workspace-idle-contract';
import {
	AgentIntegrationRequestSchema,
	AgentIntegrationResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_AGENT_INTEGRATION_REQUEST_BYTES,
	WORKBENCH_MAXIMUM_ENCODED_AGENT_INTEGRATION_RESULT_BYTES,
} from './workbench-agent-integration-contract';
import { PluginRequestSchema, PluginResultSchema } from './workbench-plugin-contract';
import {
	WindowTitleRequestSchema,
	WindowTitleResultSchema,
} from './workbench-window-title-contract';
import {
	NotificationRequestSchema,
	NotificationResultSchema,
} from './workbench-notification-contract';
import {
	WorkbenchLayoutTemplateSchema,
	WorkbenchWorkspaceLayoutTemplateSchema,
	WORKBENCH_MAXIMUM_ENCODED_LAYOUT_COMMAND_BYTES,
} from './workbench-layout-template-contract';
import {
	AgentManifestsRequestSchema,
	AgentManifestsResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_AGENT_MANIFESTS_BYTES,
} from './workbench-agent-manifests-contract';
import {
	PanelAgentRequestSchema,
	PanelAgentResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_PANEL_AGENT_REQUEST_BYTES,
	WORKBENCH_MAXIMUM_ENCODED_PANEL_AGENT_RESULT_BYTES,
} from './workbench-panel-agent-contract';
import {
	PanelMetadataRequestSchema,
	PanelMetadataResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_PANEL_METADATA_RESULT_BYTES,
} from './workbench-panel-metadata-contract';
import {
	WorkspaceMetadataRequestSchema,
	WorkspaceMetadataResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_METADATA_RESULT_BYTES,
} from './workbench-workspace-metadata-contract';
import { WORKBENCH_MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES } from './workbench-client-layout-contract';
import {
	WORKBENCH_MAXIMUM_ENCODED_CLIENT_ATTENTION_BYTES,
	WorkbenchClientViewRequestSchema,
	WorkbenchClientViewResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_CLIENT_VIEW_RESULT_BYTES,
} from './workbench-client-view-contract';
import {
	WorkbenchWorkspaceGroupCloseRequestSchema,
	WorkbenchWorkspaceGroupCloseResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_GROUP_CLOSE_RESULT_BYTES,
} from './workbench-workspace-group-close-contract';
import {
	WorkbenchTabDuplicateRequestSchema,
	WorkbenchTabDuplicateResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_TAB_DUPLICATE_RESULT_BYTES,
} from './workbench-tab-duplicate-contract';
import {
	WorkbenchSessionStopRequestSchema,
	WorkbenchSessionStopResultSchema,
} from './workbench-session-stop-contract';
import {
	WorkbenchMachineReleaseRequestSchema,
	WorkbenchMachineReleaseResultSchema,
} from './workbench-machine-release-contract';
import {
	WorkbenchUpdateCheckRequestSchema,
	WorkbenchUpdateCheckResultSchema,
} from './workbench-update-check-contract';
import {
	WorkbenchTabSetCloseRequestSchema,
	WorkbenchTabSetCloseResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_TAB_SET_CLOSE_RESULT_BYTES,
} from './workbench-tab-set-close-contract';
import {
	WorkbenchWorktreeQuerySchema,
	WorkbenchWorktreeQueryResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_WORKTREE_QUERY_RESULT_BYTES,
} from './workbench-worktree-query-contract';
import {
	WorktreeRemovalFactsRequestSchema,
	WorktreeRemovalFactsResultSchema,
} from './workbench-worktree-removal-facts-contract';
import { z } from 'zod';
import {
	WorkbenchWorktreeListReadSchema,
	WorkbenchWorktreeListResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_WORKTREE_LIST_RESULT_BYTES,
} from './workbench-worktree-list-contract';
import {
	ConfigurationRequestSchema,
	ConfigurationResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_CONFIGURATION_BYTES,
} from './workbench-configuration-contract';
import {
	SettingsRequestSchema,
	SettingsResultSchema,
	WORKBENCH_MAXIMUM_NATIVE_SETTINGS_REQUEST_BYTES,
} from './workbench-settings-contract';
import {
	WorkbenchTerminalLaunchFieldsSchema,
	WorkbenchWorkspaceLaunchFieldsSchema,
	normalizeWorkbenchTerminalLaunch,
	WORKBENCH_MAXIMUM_ENCODED_LAUNCH_COMMAND_BYTES,
	WorkbenchAgentMessageSchema,
	WorkbenchTerminalGeometrySchema,
} from './workbench-terminal-launch-contract';
import {
	WorkbenchWorktreeRequestSchema,
	WorkbenchWorktreeResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES,
} from './workbench-worktree-contract';

import {
	WorkbenchTabCloseReadSchema,
	WorkbenchTabCloseReadResultSchema,
	WorkbenchTabCloseResumeSchema,
	WorkbenchTabCloseResumeResultSchema,
} from './workbench-tab-close-contract';
import {
	WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_CLOSE_READ_RESULT_BYTES,
	WorkbenchWorkspaceCloseReadResultSchema,
	WorkbenchWorkspaceCloseReadSchema,
	WorkbenchWorkspaceCloseResumeResultSchema,
	WorkbenchWorkspaceCloseResumeSchema,
} from './workbench-workspace-close-contract';

import {
	ONE_WEB_CONTENT_ADDRESS,
	SessionIdSchema,
	WORKBENCH_MAXIMUM_ENCODED_INTENT_BYTES,
	WORKBENCH_MAXIMUM_TABS_PER_CONTEXT,
	WORKBENCH_MAXIMUM_ENCODED_PROJECTION_BYTES,
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchDeltaSchema,
	WorkbenchAgentStartProviderSchema,
	WorkbenchDirectoryIdSchema,
	WorkbenchDirectoryPathSchema,
	WorkbenchLabelSchema,
	WorkbenchTabGroupLabelSchema,
	WorkbenchPanelCustomLabelSchema,
	WorkbenchAgentDraftSchema,
	workbenchAgentTakesChoices,
	workbenchAgentTakesMessage,
	type WorkbenchAgentDraft,
	WorkbenchPanelLabelUpdateSchema,
	WorkbenchPanelIdSchema,
	WorkbenchPanelSlotIdSchema,
	WorkbenchSplitIdSchema,
	WorkbenchSplitRatioSchema,
	WorkbenchAreaSplitIdSchema,
	WorkbenchProjectIdSchema,
	WorkbenchProcessesViewSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WorkbenchSnapshotReadIntentSchema,
	WorkbenchSnapshotSchema,
	WorkbenchTabIdSchema,
	WorkbenchTabGroupIdSchema,
	WorkbenchTabGroupSchema,
	WorkbenchTerminalContextIdSchema,
	WorkbenchWorkspaceIdSchema,
	WorkbenchWorkspacePlacementSchema,
	WorkbenchPlacementSchema,
	TerminalPresentationIdSchema,
	WorkbenchContentIdSchema,
	WorkbenchFileContentEditorSchema,
	WorkbenchBrowserProfileIdSchema,
	WorkbenchBrowserProfileNameSchema,
	WorkbenchWebContentFileUrlSchema,
	WorkbenchWebContentOpenerSchema,
	WorkbenchWebContentProfileChoiceSchema,
	WorkbenchWebContentTitleSchema,
	WorkbenchWebContentUrlSchema,
	namesOneWebContentAddress,
} from './workbench-semantic-contract';
import {
	PageHostRequestSchema,
	PageHostResultSchema,
	PageOperationRequestSchema,
	PageOperationResultSchema,
	PagesRequestSchema,
	PagesResultSchema,
	WORKBENCH_MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES,
	WORKBENCH_MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES,
	WORKBENCH_MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES,
	WORKBENCH_MAXIMUM_ENCODED_PAGES_RESULT_BYTES,
	WORKBENCH_MAXIMUM_ENCODED_WEB_PAGE_REQUEST_BYTES,
} from './workbench-pages-contract';

const WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_ORDER_BYTES = 48 * 1024;

// Match Rust's Unicode whitespace check while preserving exact accepted text.
const WorkspaceLabelSchema = WorkbenchLabelSchema.refine((value) => /\P{White_Space}/u.test(value));
const WORKBENCH_MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES =
	WORKBENCH_MAXIMUM_ENCODED_PROJECTION_BYTES + 1024;
const WORKBENCH_MAXIMUM_RESULT_PUBLICATIONS = 64;

const WorkbenchTabMoveDirectionSchema = z.enum(['previous', 'next', 'first', 'last']);
const WorkbenchPanelSplitDirectionSchema = z.enum(['above', 'below', 'left', 'right']);

const WorkbenchTabIdSetSchema = z
	.array(WorkbenchTabIdSchema)
	.min(1)
	.max(WORKBENCH_MAXIMUM_TABS_PER_CONTEXT)
	.refine((ids) => new Set(ids).size === ids.length)
	.readonly();

const WorkbenchPanelTerminalTargetSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('child'),
			label: WorkbenchLabelSchema,
			// The name a person chose, sent only to a Server that lists `child-terminal-label`.
			customLabel: WorkbenchPanelCustomLabelSchema.optional(),
			agentStart: WorkbenchAgentStartProviderSchema.optional(),
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('unbound'), presentationId: TerminalPresentationIdSchema })
		.readonly(),
]);

const WorkbenchFloatDestinationSchema = z.strictObject({ kind: z.literal('float') }).readonly();

/**
 * The floating Area of Tabs for a content, a new one only where the Workspace has none, with whether
 * every window shows a new one large from the start instead of as picture in picture.
 */
const WorkbenchContentFloatDestinationSchema = z
	.strictObject({ kind: z.literal('float'), raised: z.boolean().optional() })
	.readonly();

/**
 * A new Tab's place: a boundary among its Area's Tabs before the move, counting a source Tab the
 * move closes. Sent only to a Server that lists `workbench-areas`; absent appends.
 */
const WorkbenchNewTabIndexSchema = z.number().int().min(0).max(WORKBENCH_MAXIMUM_TABS_PER_CONTEXT);

/**
 * Where `content.move` puts a content; an omitted Terminal Context is the source's. A drop on a
 * Panel's center sends `new-tab` with that Panel's Area and the boundary after its current Tab.
 */
const WorkbenchContentMoveDestinationSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('split'),
			terminalContextId: WorkbenchTerminalContextIdSchema.optional(),
			tabId: WorkbenchTabIdSchema,
			targetPanelId: WorkbenchPanelIdSchema.optional(),
			direction: WorkbenchPanelSplitDirectionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('new-tab'),
			terminalContextId: WorkbenchTerminalContextIdSchema.optional(),
			label: WorkbenchLabelSchema.optional(),
			index: WorkbenchNewTabIndexSchema.optional(),
		})
		.readonly(),
	WorkbenchContentFloatDestinationSchema,
]);

/** An Area of a Workspace: an Area of Tabs by its Terminal Context, or the Workspace's one File Bar. */
const WorkbenchAreaReferenceSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({ kind: z.literal('tabs'), terminalContextId: WorkbenchTerminalContextIdSchema })
		.readonly(),
	z.strictObject({ kind: z.literal('file-bar') }).readonly(),
]);

/** Where `tab.relocate` puts one Tab or one Tab Group. */
const WorkbenchTabRelocateDestinationSchema = z.discriminatedUnion('kind', [
	// Another Area of Tabs, of any Workspace, at a boundary among its Tabs or at its end.
	z
		.strictObject({
			kind: z.literal('area'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			index: WorkbenchNewTabIndexSchema.optional(),
		})
		.readonly(),
	// A new Area of Tabs of the source's Workspace beside a docked target, or along the layout's edge.
	z
		.strictObject({
			kind: z.literal('new-area'),
			target: WorkbenchAreaReferenceSchema.optional(),
			direction: WorkbenchPanelSplitDirectionSchema,
		})
		.readonly(),
	WorkbenchFloatDestinationSchema,
]);

/**
 * Where `area.relocate` puts an Area: docked beside a docked target or along the layout's edge,
 * docked beside all that a split of the layout holds, floating, or back into the layout.
 */
const WorkbenchAreaRelocateDestinationSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('edge'),
			target: WorkbenchAreaReferenceSchema.optional(),
			direction: WorkbenchPanelSplitDirectionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('split-edge'),
			splitId: WorkbenchAreaSplitIdSchema,
			direction: WorkbenchPanelSplitDirectionSchema,
		})
		.readonly(),
	WorkbenchFloatDestinationSchema,
	z.strictObject({ kind: z.literal('layout') }).readonly(),
]);

const WorkbenchNewContentTabDestinationSchema = z
	.strictObject({
		kind: z.literal('new-tab'),
		terminalContextId: WorkbenchTerminalContextIdSchema,
		index: WorkbenchNewTabIndexSchema.optional(),
	})
	.readonly();
const WorkbenchNewContentSplitDestinationSchema = z
	.strictObject({
		kind: z.literal('split'),
		terminalContextId: WorkbenchTerminalContextIdSchema,
		tabId: WorkbenchTabIdSchema,
		panelId: WorkbenchPanelIdSchema,
		direction: WorkbenchPanelSplitDirectionSchema,
	})
	.readonly();

/**
 * Where `content.file.open` puts a new file content: a new Tab of an Area of Tabs of the Workspace,
 * at a boundary among its Tabs that a window sends as the one after its current Tab there, or at
 * its end; a new Panel on one side of a Panel, sent only to a Server that lists
 * `file-content-split`; or the Workspace's floating Area, a new one only where there is none.
 */
const WorkbenchFileOpenDestinationSchema = z.discriminatedUnion('kind', [
	WorkbenchNewContentTabDestinationSchema,
	WorkbenchNewContentSplitDestinationSchema,
	WorkbenchFloatDestinationSchema,
]);

/**
 * Where `content.web.open` puts a new page: as a file, on one side of a Panel, or beside the caller's
 * Panel by the layout's split structure alone, which the Server resolves.
 */
const WorkbenchWebOpenDestinationSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('beside'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
		})
		.readonly(),
	WorkbenchNewContentSplitDestinationSchema,
	WorkbenchNewContentTabDestinationSchema,
	WorkbenchContentFloatDestinationSchema,
]);

const panelContent = {
	terminalContextId: WorkbenchTerminalContextIdSchema,
	tabId: WorkbenchTabIdSchema,
	panelId: WorkbenchPanelIdSchema,
	contentId: WorkbenchContentIdSchema,
};

/** Whether the draft's Agent takes each of its choices, as a creation's would. */
function takesDraft({ choices, providerId }: WorkbenchAgentDraft): boolean {
	return choices === null || workbenchAgentTakesChoices(providerId, choices);
}

export const WorkbenchActionSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('tab.create-layout'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			label: WorkbenchLabelSchema,
			automaticLabel: z.boolean(),
			layout: WorkbenchLayoutTemplateSchema,
		})
		.readonly(),
	WorkbenchTerminalLaunchFieldsSchema.safeExtend({
		kind: z.literal('panel.create-terminal'),
		terminalContextId: WorkbenchTerminalContextIdSchema,
		tabId: WorkbenchTabIdSchema,
		panelId: WorkbenchPanelIdSchema,
		target: WorkbenchPanelTerminalTargetSchema,
		geometry: WorkbenchTerminalGeometrySchema,
	})
		.refine(
			(value) => !value.options?.pluginPanel && !value.options?.pluginContext,
			'Plugin Panel creation requires tab.create or panel.split',
		)
		.refine(
			(value) => !value.options?.agentStart,
			'A new child terminal carries its Agent start in its target',
		)
		.refine((value) => !value.options?.agentDraft, 'Only tab.create and panel.split hold a draft')
		.refine(
			(value) => !value.options?.machine || value.target.kind !== 'unbound',
			'An unbound Presentation starts on its own machine',
		)
		.transform(normalizeWorkbenchTerminalLaunch)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab.close'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			// A person confirmed leaving the pages it closes that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab.close-if-idle'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			// A person confirmed leaving the pages it closes that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('project.create'),
			label: WorkbenchLabelSchema,
			// A random Project identity, sent only to a Server that lists `project-identity`.
			projectId: WorkbenchProjectIdSchema.refine((id) => /^[89a-f]/u.test(id)).optional(),
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('project.dissolve'), projectId: WorkbenchProjectIdSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('project.dissolve-if-idle'),
			projectId: WorkbenchProjectIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.set-project'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			projectId: WorkbenchProjectIdSchema.nullable(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.create-project'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			label: WorkbenchLabelSchema,
		})
		.readonly(),
	WorkbenchWorkspaceLaunchFieldsSchema.safeExtend({
		kind: z.literal('workspace.launch'),
		placement: WorkbenchWorkspacePlacementSchema,
		label: WorkspaceLabelSchema,
		automaticLabel: z.boolean().optional(),
		geometry: WorkbenchTerminalGeometrySchema,
	})
		.transform(({ automaticLabel, ...value }) => {
			const canonical = normalizeWorkbenchTerminalLaunch(value);
			return {
				...canonical,
				...(automaticLabel ? { automaticLabel } : {}),
				options: { ...canonical.options, cwd: value.options.cwd },
			};
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('project.rename'),
			projectId: WorkbenchProjectIdSchema,
			label: WorkbenchLabelSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.create'),
			projectId: WorkbenchProjectIdSchema.nullable(),
			label: WorkspaceLabelSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.rename'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			label: WorkspaceLabelSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.move'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			insertIndex: z.number().int().min(0).max(1024),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.move-block'),
			workspaceIds: WorkbenchWorkspaceListSchema,
			beforeWorkspaceId: WorkbenchWorkspaceIdSchema.nullish().transform(
				(value) => value ?? undefined,
			),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.close'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			// A person confirmed leaving the pages it closes that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.close-if-idle'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			// A person confirmed leaving the pages it closes that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	// Replaces a Workspace's Areas with a template's, answered and read as a Workspace Close; sent
	// only to a Server that lists `workbench-areas`.
	z
		.strictObject({
			kind: z.literal('workspace.replace-layout'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			layout: WorkbenchWorkspaceLayoutTemplateSchema,
			// A person confirmed leaving the pages it closes that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('workspace.primary-directory.accept'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			path: WorkbenchDirectoryPathSchema,
		})
		.readonly(),
	/** Places the Workspace's later terminals on `machine`; running terminals stay where they run. */
	z
		.strictObject({
			kind: z.literal('workspace.set-machine'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			machine: WorkbenchPlacementSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('layout.set-split-ratio'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			split: z
				.strictObject({
					splitId: WorkbenchSplitIdSchema,
					firstSlotId: WorkbenchPanelSlotIdSchema,
					secondSlotId: WorkbenchPanelSlotIdSchema,
				})
				.refine((split) => split.firstSlotId !== split.secondSlotId)
				.readonly(),
			previousRatio: WorkbenchSplitRatioSchema,
			ratio: WorkbenchSplitRatioSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel.rename'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			label: WorkbenchPanelLabelUpdateSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('navigation.configure'),
			operation: z.discriminatedUnion('kind', [
				z
					.strictObject({
						kind: z.literal('move-project'),
						projectId: WorkbenchProjectIdSchema,
						beforeProjectId: WorkbenchProjectIdSchema.nullable(),
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('move-workspace'),
						workspaceId: WorkbenchWorkspaceIdSchema,
						projectId: WorkbenchProjectIdSchema.nullable(),
						beforeWorkspaceId: WorkbenchWorkspaceIdSchema.nullable(),
					})
					.readonly(),
			]),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tabs.configure'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			operation: z.discriminatedUnion('kind', [
				z
					.strictObject({
						kind: z.literal('move-tabs-by-drag'),
						tabIds: WorkbenchTabIdSetSchema,
						insertIndex: z.number().int().min(0).max(WORKBENCH_MAXIMUM_TABS_PER_CONTEXT),
						groupId: WorkbenchTabGroupIdSchema.nullable(),
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('create-group-for-tabs'),
						tabIds: WorkbenchTabIdSetSchema,
						label: WorkbenchTabGroupLabelSchema,
						color: WorkbenchTabGroupSchema.unwrap().shape.color,
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('set-tabs-group'),
						tabIds: WorkbenchTabIdSetSchema,
						groupId: WorkbenchTabGroupIdSchema.nullable(),
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('set-tabs-pinned'),
						tabIds: WorkbenchTabIdSetSchema,
						pinned: z.boolean(),
					})
					.readonly(),
				// Places the Tab's later terminals on `machine`, or with null on its Workspace's.
				z
					.strictObject({
						kind: z.literal('set-machine'),
						tabId: WorkbenchTabIdSchema,
						machine: WorkbenchPlacementSchema.nullable(),
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('move-tab'),
						tabId: WorkbenchTabIdSchema,
						direction: z.enum(['previous', 'next', 'first', 'last']),
						adjacentGroupCollapsed: z.boolean(),
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('create-group'),
						tabId: WorkbenchTabIdSchema,
						label: WorkbenchTabGroupLabelSchema,
						color: WorkbenchTabGroupSchema.unwrap().shape.color,
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('set-group'),
						tabId: WorkbenchTabIdSchema,
						groupId: WorkbenchTabGroupIdSchema.nullable(),
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('update-group'),
						groupId: WorkbenchTabGroupIdSchema,
						label: WorkbenchTabGroupLabelSchema,
						color: WorkbenchTabGroupSchema.unwrap().shape.color,
					})
					.readonly(),
				z
					.strictObject({ kind: z.literal('ungroup'), groupId: WorkbenchTabGroupIdSchema })
					.readonly(),
				z
					.strictObject({
						kind: z.literal('set-pinned'),
						tabId: WorkbenchTabIdSchema,
						pinned: z.boolean(),
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('move-group'),
						groupId: WorkbenchTabGroupIdSchema,
						direction: z.enum(['previous', 'next']),
					})
					.readonly(),
			]),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab.rename'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			label: WorkbenchLabelSchema,
		})
		.readonly(),
	WorkbenchTerminalLaunchFieldsSchema.safeExtend({
		kind: z.literal('tab.create'),
		placement: z
			.discriminatedUnion('kind', [
				z.strictObject({ kind: z.literal('after-tab'), tabId: WorkbenchTabIdSchema }),
				z.strictObject({ kind: z.literal('in-group'), groupId: WorkbenchTabGroupIdSchema }),
				z.strictObject({ kind: z.literal('new-group') }),
				z.strictObject({ kind: z.literal('duplicate'), tabId: WorkbenchTabIdSchema }),
			])
			.nullish(),
		automaticLabel: z.boolean().optional(),
		terminalContextId: WorkbenchTerminalContextIdSchema,
		label: WorkbenchLabelSchema,
		geometry: WorkbenchTerminalGeometrySchema,
	})
		.transform(({ automaticLabel, placement, ...action }) => ({
			...normalizeWorkbenchTerminalLaunch(action),
			...(automaticLabel ? { automaticLabel } : {}),
			...(placement ? { placement } : {}),
		}))
		.readonly(),
	WorkbenchTerminalLaunchFieldsSchema.safeExtend({
		kind: z.literal('panel.split'),
		terminalContextId: WorkbenchTerminalContextIdSchema,
		tabId: WorkbenchTabIdSchema,
		panelId: WorkbenchPanelIdSchema,
		direction: WorkbenchPanelSplitDirectionSchema,
		label: WorkbenchLabelSchema,
		customLabel: WorkbenchPanelCustomLabelSchema.nullish(),
		geometry: WorkbenchTerminalGeometrySchema,
	})
		.transform(({ customLabel, ...action }) => ({
			...normalizeWorkbenchTerminalLaunch(action),
			...(customLabel === undefined || customLabel === null ? {} : { customLabel }),
		}))
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab.move'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			direction: WorkbenchTabMoveDirectionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab.move-index'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			insertIndex: z.number().int().min(0).max(256),
		})
		.readonly(),
	/**
	 * Replaces the Agent draft the Presentation holds, its Agent, choices, folder and machine together,
	 * decided against the current draft rather than the expected revision; where the Server lists
	 * `agent-drafts`.
	 */
	z
		.strictObject({
			kind: z.literal('panel.update-agent-draft'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
			draft: WorkbenchAgentDraftSchema,
		})
		.refine(({ draft }) => takesDraft(draft))
		.readonly(),
	/**
	 * Starts the Agent draft the Presentation holds, in place: it first makes `draft` the draft, then
	 * starts the Agent in a new terminal of the same Presentation with `agentMessage` as its first
	 * message; where the Server lists `agent-drafts`.
	 */
	z
		.strictObject({
			kind: z.literal('panel.start-agent-draft'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
			draft: WorkbenchAgentDraftSchema,
			geometry: WorkbenchTerminalGeometrySchema,
			agentMessage: WorkbenchAgentMessageSchema.nullable(),
		})
		.refine(
			({ agentMessage, draft }) =>
				takesDraft(draft) &&
				(agentMessage === null || workbenchAgentTakesMessage(draft.providerId)),
		)
		.readonly(),
	/** Starts a Presentation a restore held for an unavailable directory: there again, or at home. */
	z
		.strictObject({
			kind: z.literal('panel.restore-terminal'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
			directory: z.enum(['saved', 'home']),
		})
		.readonly(),
	/** Closes one Panel, or with `presentationId` only that child terminal of the Panel. */
	z
		.strictObject({
			kind: z.literal('panel.close'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema.optional(),
			// A person confirmed leaving the pages it closes that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel.close-if-idle'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema.optional(),
			// A person confirmed leaving the pages it closes that are known to ask before they are left.
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	/**
	 * Starts the Panel's main terminal again on `machine`, or with `presentationId` that child
	 * terminal, and stops the one it replaces.
	 */
	z
		.strictObject({
			kind: z.literal('panel.set-machine'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema.optional(),
			machine: WorkbenchPlacementSchema,
			geometry: WorkbenchTerminalGeometrySchema,
		})
		.readonly(),
	/** `panel.set-machine` only while the terminal runs nothing beyond an idle shell, or has ended. */
	z
		.strictObject({
			kind: z.literal('panel.set-machine-if-idle'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema.optional(),
			machine: WorkbenchPlacementSchema,
			geometry: WorkbenchTerminalGeometrySchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel.move'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			targetPanelId: WorkbenchPanelIdSchema,
			direction: WorkbenchPanelSplitDirectionSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel.swap'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			targetPanelId: WorkbenchPanelIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('panel.relocate'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema,
			panelId: WorkbenchPanelIdSchema,
			destination: z.discriminatedUnion('kind', [
				z
					.strictObject({
						kind: z.literal('tab'),
						terminalContextId: WorkbenchTerminalContextIdSchema.optional(),
						tabId: WorkbenchTabIdSchema,
						targetPanelId: WorkbenchPanelIdSchema.optional(),
						direction: WorkbenchPanelSplitDirectionSchema,
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('new-tab'),
						terminalContextId: WorkbenchTerminalContextIdSchema.optional(),
						label: WorkbenchLabelSchema.optional(),
						index: WorkbenchNewTabIndexSchema.optional(),
					})
					.readonly(),
				z
					.strictObject({
						kind: z.literal('new-workspace'),
						projectId: WorkbenchProjectIdSchema.nullable(),
						primaryDirectoryId: WorkbenchDirectoryIdSchema.optional(),
						primaryDirectoryPath: WorkbenchDirectoryPathSchema.optional(),
						label: WorkbenchLabelSchema,
						tabLabel: WorkbenchLabelSchema.optional(),
					})
					.refine(
						(value) =>
							value.primaryDirectoryId === undefined || value.primaryDirectoryPath === undefined,
					)
					.readonly(),
				// The source Workspace's floating Area; sent only to a Server that lists `workbench-areas`.
				WorkbenchFloatDestinationSchema,
			]),
		})
		.readonly(),
	// The Area commands below are sent only to a Server that lists `workbench-areas`.
	z
		.strictObject({
			kind: z.literal('content.move'),
			...panelContent,
			destination: WorkbenchContentMoveDestinationSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.close'),
			...panelContent,
			// A person confirmed leaving a page that asks before it is left.
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('content.close-if-idle'), ...panelContent }).readonly(),
	z
		.strictObject({
			kind: z.literal('area.merge'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			targetTerminalContextId: WorkbenchTerminalContextIdSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('tab.relocate'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
			tabId: WorkbenchTabIdSchema.optional(),
			groupId: WorkbenchTabGroupIdSchema.optional(),
			destination: WorkbenchTabRelocateDestinationSchema,
		})
		.refine(
			(value) => (value.tabId === undefined) !== (value.groupId === undefined),
			'One Tab or one Tab Group moves',
		)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('area.relocate'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			area: WorkbenchAreaReferenceSchema,
			destination: WorkbenchAreaRelocateDestinationSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('area.set-split-ratio'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			splitId: WorkbenchAreaSplitIdSchema,
			previousRatio: WorkbenchSplitRatioSchema,
			ratio: WorkbenchSplitRatioSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.file.open'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			machine: WorkbenchPlacementSchema,
			label: WorkbenchLabelSchema,
			editor: WorkbenchFileContentEditorSchema,
			path: WorkbenchDirectoryPathSchema.optional(),
			destination: WorkbenchFileOpenDestinationSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.file.update'),
			contentId: WorkbenchContentIdSchema,
			label: WorkbenchLabelSchema.optional(),
			path: WorkbenchDirectoryPathSchema.optional(),
			editor: WorkbenchFileContentEditorSchema.optional(),
		})
		.refine(
			(value) =>
				value.label !== undefined || value.path !== undefined || value.editor !== undefined,
			'An update changes at least one thing',
		)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.processes.open'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			view: WorkbenchProcessesViewSchema,
			// A command asked for it, so a floating window that opens may show large in every window.
			raised: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.processes.update'),
			contentId: WorkbenchContentIdSchema,
			view: WorkbenchProcessesViewSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.usage.open'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			// As in `content.processes.open`.
			raised: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.web.open'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			machine: WorkbenchPlacementSchema,
			profile: WorkbenchWebContentProfileChoiceSchema,
			url: WorkbenchWebContentUrlSchema.optional(),
			// The address of a file of `machine`, in place of `url`, for a Server that lists
			// `workbench-local-pages`.
			fileUrl: WorkbenchWebContentFileUrlSchema.optional(),
			opener: WorkbenchWebContentOpenerSchema.optional(),
			// The Peek page a window shows, which enters the layout under its identity, on its own machine
			// and with its own profile, whatever `machine` and `profile` name.
			adopt: WorkbenchContentIdSchema.optional(),
			destination: WorkbenchWebOpenDestinationSchema,
		})
		.refine(namesOneWebContentAddress, ONE_WEB_CONTENT_ADDRESS)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.web.update'),
			contentId: WorkbenchContentIdSchema,
			url: WorkbenchWebContentUrlSchema.optional(),
			fileUrl: WorkbenchWebContentFileUrlSchema.optional(),
			title: WorkbenchWebContentTitleSchema.optional(),
		})
		.refine(namesOneWebContentAddress, ONE_WEB_CONTENT_ADDRESS)
		.refine(
			(value) =>
				value.url !== undefined || value.fileUrl !== undefined || value.title !== undefined,
			'An update changes at least one thing',
		)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.web.set-machine'),
			contentId: WorkbenchContentIdSchema,
			machine: WorkbenchPlacementSchema,
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('content.web.set-profile'),
			contentId: WorkbenchContentIdSchema,
			profile: WorkbenchWebContentProfileChoiceSchema,
			leaveConfirmed: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('browser-profile.create'),
			name: WorkbenchBrowserProfileNameSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.enum(['browser-profile.delete', 'browser-profile.delete-complete']),
			profileId: WorkbenchBrowserProfileIdSchema,
		})
		.readonly(),
]);

const correlation = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
};

const WorkbenchCommandSchema = z
	.strictObject({
		kind: z.literal('workbench.command'),
		...correlation,
		sessionId: SessionIdSchema,
		expectedRevision: WorkbenchRevisionSchema,
		action: WorkbenchActionSchema,
	})
	.readonly();

const WorkbenchPublicationReadIntentSchema = z
	.strictObject({
		kind: z.literal('workbench.publication.read'),
		...correlation,
		knownRevision: WorkbenchRevisionSchema,
	})
	.readonly();

export const WorkbenchRequestSchema = z
	.discriminatedUnion('kind', [
		WorkbenchSnapshotReadIntentSchema,
		WorkbenchCommandSchema,
		WorkbenchTabCloseReadSchema,
		WorkbenchTabCloseResumeSchema,
		WorkbenchPublicationReadIntentSchema,
		WorkbenchWorkspaceCloseReadSchema,
		WorkbenchWorkspaceCloseResumeSchema,
		WorkbenchWorktreeRequestSchema,
		WorkbenchWorktreeListReadSchema,
		WorkbenchWorktreeQuerySchema,
		WorkspaceMetadataRequestSchema,
		WorkspaceGitRequestSchema,
		WorktreeRemovalFactsRequestSchema,
		RepositoriesRequestSchema,
		CurrentDirectoryRequestSchema,
		AgentCatalogRequestSchema,
		AgentLookupRequestSchema,
		TerminalRuntimeRequestSchema,
		ProcessesRequestSchema,
		NavigationIconsRequestSchema,
		UsageRequestSchema,
		WorkspaceIdleRequestSchema,
		AgentManifestsRequestSchema,
		ConfigurationRequestSchema,
		CloseOperationReadSchema,
		SettingsRequestSchema,
		ConfiguredCommandRequestSchema,
		SemanticEventsRequestSchema,
		PaneGraphicsRequestSchema,
		PluginRequestSchema,
		AgentIntegrationRequestSchema,
		WindowTitleRequestSchema,
		NotificationRequestSchema,
		PanelAgentRequestSchema,
		PanelMetadataRequestSchema,
		WorkbenchWorkspaceGroupCloseRequestSchema,
		WorkbenchTabSetCloseRequestSchema,
		WorkbenchTabDuplicateRequestSchema,
		WorkbenchSessionStopRequestSchema,
		WorkbenchMachineReleaseRequestSchema,
		WorkbenchUpdateCheckRequestSchema,
		WorkbenchClientViewRequestSchema,
		PagesRequestSchema,
		PageOperationRequestSchema,
		PageHostRequestSchema,
	])
	.refine((value) => {
		let maximum = WORKBENCH_MAXIMUM_ENCODED_INTENT_BYTES;
		if (value.kind === 'workbench.configuration')
			maximum = WORKBENCH_MAXIMUM_ENCODED_CONFIGURATION_BYTES;
		if (value.kind === 'workbench.settings')
			maximum = WORKBENCH_MAXIMUM_NATIVE_SETTINGS_REQUEST_BYTES;
		if (value.kind === 'workbench.configured-command')
			maximum = WORKBENCH_MAXIMUM_CONFIGURED_COMMAND_BYTES;
		if (value.kind === 'workbench.events') maximum = WORKBENCH_MAXIMUM_EVENTS_BYTES;
		if (value.kind === 'workbench.panel-graphics') maximum = GRAPHICS_REQUEST_BYTES;
		// Of the Panel Agent requests, only an intent carries a message.
		if (value.kind === 'workbench.panel-agent' && value.action.kind === 'interface-act')
			maximum = WORKBENCH_MAXIMUM_ENCODED_PANEL_AGENT_REQUEST_BYTES;
		if (value.kind === 'workbench.agent-integration')
			maximum = WORKBENCH_MAXIMUM_ENCODED_AGENT_INTEGRATION_REQUEST_BYTES;
		if (
			value.kind === 'workbench.command' &&
			(value.action.kind === 'tab.create-layout' ||
				value.action.kind === 'workspace.replace-layout')
		)
			maximum = WORKBENCH_MAXIMUM_ENCODED_LAYOUT_COMMAND_BYTES;
		if (
			value.kind === 'workbench.command' &&
			(value.action.kind === 'panel.create-terminal' ||
				value.action.kind === 'workspace.launch' ||
				value.action.kind === 'tab.create' ||
				value.action.kind === 'panel.split' ||
				value.action.kind === 'panel.start-agent-draft')
		)
			maximum = WORKBENCH_MAXIMUM_ENCODED_LAUNCH_COMMAND_BYTES;
		if (
			value.kind === 'workbench.client-view' &&
			((value.action.kind === 'submit' && value.action.command.intent.kind === 'agent-attention') ||
				(value.action.kind === 'synchronize' &&
					value.action.completion?.outcome.kind === 'attention-read'))
		)
			maximum = WORKBENCH_MAXIMUM_ENCODED_CLIENT_ATTENTION_BYTES;
		if (value.kind === 'workbench.worktree.operation')
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES;
		if (
			value.kind === 'workbench.client-view' &&
			value.action.kind === 'synchronize' &&
			(value.action.completion?.outcome.kind === 'layout-read' ||
				value.action.completion?.outcome.kind === 'workspace-view-read')
		)
			maximum = WORKBENCH_MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES;
		if (value.kind === 'workbench.command' && value.action.kind === 'workspace.move-block')
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_ORDER_BYTES;
		if (
			value.kind === 'workbench.page-operation' ||
			(value.kind === 'workbench.command' &&
				(value.action.kind === 'content.web.open' || value.action.kind === 'content.web.update')) ||
			(value.kind === 'workbench.client-view' &&
				value.action.kind === 'submit' &&
				value.action.command.intent.kind === 'peek')
		)
			maximum = WORKBENCH_MAXIMUM_ENCODED_WEB_PAGE_REQUEST_BYTES;
		if (value.kind === 'workbench.page-host')
			maximum = WORKBENCH_MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES;
		if (value.kind === 'workbench.navigation-icons')
			maximum = WORKBENCH_MAXIMUM_ENCODED_NAVIGATION_ICONS_REQUEST_BYTES;
		if (value.kind === 'workbench.usage') maximum = WORKBENCH_MAXIMUM_ENCODED_USAGE_REQUEST_BYTES;
		return encodedBytes(value) <= maximum;
	}, 'Workbench request exceeds its encoded limit');

const deniedSchema = z.strictObject({ kind: z.literal('denied') }).readonly();

const WorkbenchSnapshotOutcomeSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('available'), snapshot: WorkbenchSnapshotSchema }).readonly(),
	deniedSchema,
	z
		.strictObject({
			kind: z.literal('unavailable'),
			reason: WorkbenchSnapshotUnavailableReasonSchema,
		})
		.readonly(),
]);

const WorkbenchCommandResultSchema = z
	.strictObject({
		kind: z.literal('workbench.command.result'),
		...correlation,
		outcome: WorkbenchCommandOutcomeSchema,
	})
	.readonly();
const WorkbenchSnapshotResultSchema = z
	.strictObject({
		kind: z.literal('workbench.snapshot.result'),
		...correlation,
		outcome: WorkbenchSnapshotOutcomeSchema,
	})
	.readonly();

const WorkbenchPublicationUnavailableReasonSchema = z.enum(['service-unavailable']);

const WorkbenchPublicationDocumentSchema = z.union([WorkbenchSnapshotSchema, WorkbenchDeltaSchema]);

const WorkbenchPublicationOutcomeSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('current'), revision: WorkbenchRevisionSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('published'),
			publications: z
				.array(WorkbenchPublicationDocumentSchema)
				.min(1)
				.max(WORKBENCH_MAXIMUM_RESULT_PUBLICATIONS)
				.readonly(),
		})
		.readonly(),
	deniedSchema,
	z
		.strictObject({
			kind: z.literal('unavailable'),
			reason: WorkbenchPublicationUnavailableReasonSchema,
		})
		.readonly(),
]);

const WorkbenchPublicationResultSchema = z
	.strictObject({
		kind: z.literal('workbench.publication.result'),
		...correlation,
		outcome: WorkbenchPublicationOutcomeSchema,
	})
	.readonly();

export const WorkbenchResponseSchema = z
	.discriminatedUnion('kind', [
		WorkbenchCommandResultSchema,
		WorkbenchSnapshotResultSchema,
		WorkbenchTabCloseReadResultSchema,
		WorkbenchTabCloseResumeResultSchema,
		WorkbenchPublicationResultSchema,
		WorkbenchWorkspaceCloseReadResultSchema,
		WorkbenchWorkspaceCloseResumeResultSchema,
		WorkbenchWorktreeResultSchema,
		WorkbenchWorktreeListResultSchema,
		WorkbenchWorktreeQueryResultSchema,
		WorkspaceMetadataResultSchema,
		WorkspaceGitResultSchema,
		WorktreeRemovalFactsResultSchema,
		RepositoriesResultSchema,
		CurrentDirectoryResultSchema,
		AgentCatalogResultSchema,
		AgentLookupResultSchema,
		TerminalRuntimeResultSchema,
		ProcessesResultSchema,
		NavigationIconsResultSchema,
		UsageResultSchema,
		WorkspaceIdleResultSchema,
		AgentManifestsResultSchema,
		ConfigurationResultSchema,
		CloseOperationResultSchema,
		SettingsResultSchema,
		ConfiguredCommandResultSchema,
		SemanticEventsResultSchema,
		PaneGraphicsResultSchema,
		PluginResultSchema,
		AgentIntegrationResultSchema,
		WindowTitleResultSchema,
		NotificationResultSchema,
		PanelAgentResultSchema,
		PanelMetadataResultSchema,
		WorkbenchWorkspaceGroupCloseResultSchema,
		WorkbenchTabSetCloseResultSchema,
		WorkbenchTabDuplicateResultSchema,
		WorkbenchSessionStopResultSchema,
		WorkbenchMachineReleaseResultSchema,
		WorkbenchUpdateCheckResultSchema,
		WorkbenchClientViewResultSchema,
		PagesResultSchema,
		PageOperationResultSchema,
		PageHostResultSchema,
	])
	.superRefine((value, context) => {
		// Each column of a usage report has its own bound, and the Server keeps the whole within its
		// limit: writing millions of bytes again to count them would hold up the window.
		if (value.kind === 'workbench.usage.result') return;
		let maximum = WORKBENCH_MAXIMUM_ENCODED_INTENT_BYTES;
		if (
			value.kind === 'workbench.snapshot.result' ||
			value.kind === 'workbench.publication.result'
		) {
			maximum = WORKBENCH_MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES;
		} else if (value.kind === 'workbench.configured-command.result') {
			maximum = WORKBENCH_MAXIMUM_CONFIGURED_COMMAND_BYTES;
		} else if (value.kind === 'workbench.panel-graphics.result') {
			maximum = GRAPHICS_RESULT_BYTES;
		} else if (value.kind === 'workbench.events.result') {
			maximum = WORKBENCH_MAXIMUM_EVENTS_BYTES;
		} else if (value.kind === 'workbench.client-view.result') {
			maximum =
				value.outcome.kind === 'operation' &&
				(value.outcome.operation.status.kind === 'layout-read' ||
					value.outcome.operation.status.kind === 'workspace-view-read')
					? WORKBENCH_MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES
					: WORKBENCH_MAXIMUM_ENCODED_CLIENT_VIEW_RESULT_BYTES;
		} else if (value.kind === 'workbench.workspace-group-close.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_GROUP_CLOSE_RESULT_BYTES;
		} else if (value.kind === 'workbench.tab-set-close.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_TAB_SET_CLOSE_RESULT_BYTES;
		} else if (value.kind === 'workbench.tab-duplicate.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_TAB_DUPLICATE_RESULT_BYTES;
		} else if (value.kind === 'workbench.agent-manifests.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_AGENT_MANIFESTS_BYTES;
		} else if (value.kind === 'workbench.settings.result') {
			maximum = WORKBENCH_MAXIMUM_NATIVE_SETTINGS_REQUEST_BYTES;
		} else if (value.kind === 'workbench.configuration.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_CONFIGURATION_BYTES;
		} else if (value.kind === 'workbench.panel-agent.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_PANEL_AGENT_RESULT_BYTES;
		} else if (value.kind === 'workbench.panel-metadata.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_PANEL_METADATA_RESULT_BYTES;
		} else if (value.kind === 'workbench.workspace-metadata.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_METADATA_RESULT_BYTES;
		} else if (value.kind === 'workbench.worktree.query.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKTREE_QUERY_RESULT_BYTES;
		} else if (value.kind === 'workbench.worktree.operation.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES;
		} else if (value.kind === 'workbench.workspace-close.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_CLOSE_READ_RESULT_BYTES;
		} else if (value.kind === 'workbench.workspace-idle.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_IDLE_RESULT_BYTES;
		} else if (value.kind === 'workbench.terminal-runtime.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES;
		} else if (value.kind === 'workbench.processes.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES;
		} else if (value.kind === 'workbench.navigation-icons.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES;
		} else if (value.kind === 'workbench.repositories.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_REPOSITORIES_RESULT_BYTES;
		} else if (value.kind === 'workbench.worktree-list.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKTREE_LIST_RESULT_BYTES;
		} else if (value.kind === 'workbench.current-directory.result') {
			maximum = WORKBENCH_MAXIMUM_CURRENT_DIRECTORY_BYTES;
		} else if (value.kind === 'workbench.agent-catalog.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_AGENT_CATALOG_BYTES;
		} else if (value.kind === 'workbench.agent-lookup.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_AGENT_LOOKUP_RESULT_BYTES;
		} else if (value.kind === 'workbench.agent-integration.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_AGENT_INTEGRATION_RESULT_BYTES;
		} else if (value.kind === 'workbench.pages.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_PAGES_RESULT_BYTES;
		} else if (value.kind === 'workbench.page-operation.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES;
		} else if (value.kind === 'workbench.page-host.result') {
			maximum = WORKBENCH_MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES;
		}

		if (value.kind === 'workbench.command.result' && value.outcome.kind === 'workspaces-reordered')
			maximum = WORKBENCH_MAXIMUM_ENCODED_WORKSPACE_ORDER_BYTES;
		if (encodedBytes(value) > maximum)
			context.addIssue({ code: 'custom', message: 'Workbench result exceeds its encoded limit' });
		if (
			value.kind === 'workbench.snapshot.result' &&
			value.outcome.kind === 'available' &&
			encodedBytes(value.outcome.snapshot) > WORKBENCH_MAXIMUM_ENCODED_PROJECTION_BYTES
		) {
			context.addIssue({
				code: 'custom',
				message: 'Nested Workbench snapshot exceeds its encoded limit',
			});
		}
		if (value.kind === 'workbench.publication.result' && value.outcome.kind === 'published') {
			for (const publication of value.outcome.publications) {
				if (encodedBytes(publication) > WORKBENCH_MAXIMUM_ENCODED_PROJECTION_BYTES) {
					context.addIssue({
						code: 'custom',
						message: 'Nested Workbench publication exceeds its encoded limit',
					});
					break;
				}
			}
		}
	});

export type WorkbenchCommand = z.infer<typeof WorkbenchCommandSchema>;
export type WorkbenchRequest = z.infer<typeof WorkbenchRequestSchema>;

export type WorkbenchCommandResult = z.infer<typeof WorkbenchCommandResultSchema>;

export type WorkbenchResponse = z.infer<typeof WorkbenchResponseSchema>;

function encodedBytes(value: unknown): number {
	return new TextEncoder().encode(JSON.stringify(value)).length;
}
