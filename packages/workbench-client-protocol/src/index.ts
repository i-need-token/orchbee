export {
	ProjectedAttachmentBootstrapSchema,
	ProjectedTerminalEventSchema,
} from './projected-terminal-contract';
export type {
	ProjectedAttachmentBootstrap,
	ProjectedTerminalCommand,
	ProjectedTerminalEvent,
	ProjectedTerminalFailure,
} from './projected-terminal-contract';
export { TerminalPresentationIdSchema } from './terminal-presentation-contract';
/** @internal Builds presentation IDs for tests in this package and `apps/web`; production boundaries parse them with `TerminalPresentationIdSchema`. */
export { terminalPresentationId } from './terminal-presentation-contract';
export type {
	TerminalPresentationId,
	TerminalPresentationLifecycle,
} from './terminal-presentation-contract';

export {
	ClientWorkspaceViewSchema,
	WORKBENCH_MAXIMUM_BROWSER_PROFILE_NAME_BYTES,
	WORKBENCH_MAXIMUM_LABEL_LENGTH,
	WORKBENCH_PROTOCOL_VERSION,
	WORKBENCH_RESERVED_BROWSER_PROFILE_NAMES,
	WorkbenchAgentChoicesSchema,
	WorkbenchAgentStartProviderSchema,
	WorkbenchBrowserProfileNameSchema,
	WorkbenchContentIdSchema,
	WorkbenchDirectoryPathSchema,
	WorkbenchLabelSchema,
	WorkbenchLaunchSelectionSchema,
	WorkbenchMachineIdSchema,
	WorkbenchPlacementSchema,
	WorkbenchRequestIdSchema,
	WorkbenchStopIdSchema,
	WorkbenchWebContentFileUrlSchema,
	WorkbenchWorkspaceIdSchema,
	panelContent,
	panelPresentations,
	panelSoleTerminal,
	panelTerminals,
	parseWorkbenchAction,
	parseWorkbenchRequest,
	parseWorkbenchResponse,
	workbenchAgentTakesChoices,
	workbenchAgentTakesConversation,
	workbenchAgentTakesMessage,
	workbenchContentId,
	workspaceTerminalContexts,
} from './workbench-protocol';
export type {
	WorkbenchAgentCatalog,
	WorkbenchAgentChoices,
	WorkbenchAgentDraft,
	WorkbenchAgentLookup,
	WorkbenchAgentLookupOutcome,
	WorkbenchAgentStartProvider,
	WorkbenchCommand,
	WorkbenchCommandResult,
	WorkbenchNavigationIcons,
	WorkbenchPanelNode,
	WorkbenchPresentation,
	WorkbenchRequest,
	WorkbenchResponse,
	WorkbenchSnapshot,
	WorkbenchTerminalContext,
} from './workbench-protocol';

export {
	BUILT_IN_USER_LAUNCH_PROFILE_ID,
	USER_LAUNCH_PROFILE_LIMITS,
	UserLaunchProfileCatalogSchema,
	UserLaunchProfileNameSchema,
	UserLaunchProfileSchema,
} from './user-launch-profile-contract';
/** @internal Fixture parser for Web tests and Stories; production parses it only inside the catalog schemas. */
export { UserLaunchProfileIdSchema } from './user-launch-profile-contract';
export type {
	UserLaunchProfile,
	UserLaunchProfileCatalog,
	UserLaunchProfileId,
} from './user-launch-profile-contract';

/** Parser for the Web's in-memory settings in tests, Stories and the website demo; a Server's snapshots parse inside the settings result schema. */
export { SettingsSnapshotSchema } from './workbench-protocol';
export type {
	SettingChange,
	SettingEntries,
	SettingsRefusal,
	SettingsRefusalReason,
	SettingsSnapshot,
	WorktreeRepositorySettings,
} from './workbench-protocol';
export {
	isQuotaResumePrompt,
	isSettingOnPage,
	readSettingValue,
	settingDefault,
} from './setting-keys';
/** Every scalar key, for the Web's in-memory settings in tests and the website demo. */
export { SETTING_KEYS } from './setting-keys';
export type { SettingKey, SettingValues, SettingsPlatform } from './setting-keys';
export { agentArgumentsKey, agentYoloKey } from './setting-keys';
export {
	AGENT_YOLO_PROVIDERS,
	agentOverridesYolo,
	agentYoloFlag,
	compareAgentsByPopularity,
	parseAgentArguments,
	type AgentYoloProvider,
} from './agent-launch-settings';
/** @internal The file state, for Web fixtures that publish one. */
export type { SettingsFile } from './workbench-protocol';
export { sameDirectorySpelling } from './sameDirectorySpelling';
export { webContentFilePath } from './webContentFilePath';
export { WorktreeReferenceSchema } from './worktree-reference';
/** The Worktree path rule the Server creates checkouts by, for previews of `worktrees.path`. */
export {
	worktreePathExample,
	worktreePathForDirectory,
	worktreePathPatternFor,
	worktreePathPatternRefusal,
	type WorktreePathPatternRefusal,
} from './worktree-path-pattern';
/** What the repositories in reach offer, by the rules the native Clients follow. */
export {
	branchChoices,
	standsInRepository,
	workspaceWorktrees,
	worktreesShareFolder,
} from './worktree-choices';
