export {
	createProjectedTerminalActionComposition,
	type ProjectedTerminalActionResultEvent,
} from './createProjectedTerminalActionComposition';
export {
	PROJECTED_TERMINAL_ACTION_IDS,
	type ProjectedTerminalActionCatalog,
} from './projected-terminal-action-ids';
export type { ProjectedTerminalControlPresentation } from './registerProjectedTerminalControlAction';
export {
	registerProjectedTerminalQuotaResumeActions,
	type ProjectedTerminalQuotaResumeRequest,
} from './registerProjectedTerminalQuotaResumeActions';
export type {
	ProjectedTerminalFileOpener,
	ProjectedTerminalLinkCopier,
	ProjectedTerminalWebLinks,
} from './registerProjectedTerminalActions';
export { installProjectedTerminalShortcuts } from './installProjectedTerminalShortcuts';
export type {
	ProjectedTerminalShortcutBindingSource,
	ProjectedTerminalShortcutPlatform,
} from '../../projected-terminal-keyboard-shortcuts';
