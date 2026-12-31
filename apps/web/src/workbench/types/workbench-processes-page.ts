import type { ActionInvocationSource } from '@orchbee/actions';

import type {
	WorkbenchPortInput,
	WorkbenchProcessInput,
	WorkbenchServiceInput,
} from '../actions/workbench-action-ids';
import type { ProcessesPageModel } from '../components/workbench-processes-page/model/ProcessesPageModel';
import type { WorkbenchNamedTerminal } from '../model/nameWorkbenchTerminals';
import type { WorkbenchAgentNavigationInput } from '../model/project-workbench-agent-overview';
import type { WorkbenchProcessesActivity } from '../processes-page/WorkbenchProcessesActivity';
import type { WorkbenchOtherMachines } from './workbench-other-machines';
import type { WorkbenchProcesses, WorkbenchProcessesView } from './workbench-processes';
import type { WorkbenchShortcutPlatform } from './workbench-shortcut-platform';

/** What a row does, as it stands now. How it went shows on the row, except for opening and copying. */
export interface WorkbenchProcessesPageCommand {
	readonly disabled: boolean;
	readonly run: (source: ActionInvocationSource) => void;
}

/** What the page's rows do; each answers null where it does not apply to what it is asked for. */
export interface WorkbenchProcessesPageCommands {
	readonly goToTerminal: (terminal: Omit<WorkbenchAgentNavigationInput, 'terminal'>) => void;
	/** Opens a service in a web page of the layout, as a page without an address offers it. */
	readonly openInPage: (
		contentId: string,
		service: WorkbenchServiceInput,
		source: ActionInvocationSource,
	) => void;
	/** Opens a service in the Workspace whose card offers it, which the window goes to first. */
	readonly openInWorkspace: (
		workspaceId: string,
		service: WorkbenchServiceInput,
		source: ActionInvocationSource,
	) => void;
	readonly port: (
		command: 'forward' | 'stop-forwarding',
		port: WorkbenchPortInput,
	) => WorkbenchProcessesPageCommand | null;
	readonly process: (
		command: 'copy-command' | 'end',
		process: WorkbenchProcessInput,
	) => WorkbenchProcessesPageCommand | null;
	/** `system-browser` answers null too where `open` already goes there. */
	readonly service: (
		command: 'copy-address' | 'open' | 'stop' | 'system-browser',
		service: WorkbenchServiceInput,
	) => WorkbenchProcessesPageCommand | null;
	/** Shows the page's other category, in every window that shows the page. */
	readonly turn: (
		contentId: string,
		view: WorkbenchProcessesView,
		source: ActionInvocationSource,
	) => void;
}

/** Where the services are read, and what names their machines and terminals. */
export type WorkbenchServicesSource = Pick<
	WorkbenchProcessesPageHost,
	'otherMachines' | 'processes' | 'terminals'
>;

/** What the cards of the Workspaces name the services with that their terminals run. */
export interface WorkbenchWorkspaceServices extends WorkbenchServicesSource {
	readonly open: WorkbenchProcessesPageCommands['openInWorkspace'];
}

/**
 * What the pages of ports and processes in a window share, whichever Panel shows one, and the web pages
 * that offer the services with them.
 */
export interface WorkbenchProcessesPageHost {
	readonly activity: WorkbenchProcessesActivity;
	/** Takes how the page with this content takes the keyboard, while it is in the window. */
	readonly bindFocus: (contentId: string, focus: () => void) => () => void;
	readonly commands: WorkbenchProcessesPageCommands;
	/** What this window keeps of a page while it is in the layout, made by the first Panel to show it. */
	readonly modelOf: (contentId: string, create: () => ProcessesPageModel) => ProcessesPageModel;
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly platform: WorkbenchShortcutPlatform;
	readonly processes: WorkbenchProcesses;
	/** Every terminal of the Session by the name the person finds it by, in the sidebar's order. */
	readonly terminals: {
		getSnapshot(): readonly WorkbenchNamedTerminal[];
		subscribe(listener: () => void): () => void;
	};
	/** The Workspace that holds this page, or a web page; null once none does. */
	readonly workspaceOf: (contentId: string) => string | null;
}
