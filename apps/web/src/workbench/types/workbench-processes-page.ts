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

type Command<Input> = (input: Input, source: ActionInvocationSource) => void;

/** What the page's rows and menus do. Its rows show how each of them goes, except opening one. */
export interface WorkbenchProcessesPageCommands {
	readonly copyAddress: Command<WorkbenchServiceInput>;
	readonly copyCommand: Command<WorkbenchProcessInput>;
	readonly end: Command<WorkbenchProcessInput>;
	readonly forward: Command<WorkbenchPortInput>;
	readonly goToTerminal: (terminal: Omit<WorkbenchAgentNavigationInput, 'terminal'>) => void;
	readonly open: Command<WorkbenchServiceInput>;
	/** Absent where the window opens services in the system browser already, or cannot at all. */
	readonly openInSystemBrowser: Command<WorkbenchServiceInput> | undefined;
	readonly stop: Command<WorkbenchServiceInput>;
	readonly stopForwarding: Command<WorkbenchPortInput>;
	readonly turn: Command<{ readonly contentId: string; readonly view: WorkbenchProcessesView }>;
}

/** What the pages of ports and processes in a window share, whichever Panel shows one. */
export interface WorkbenchProcessesPageHost {
	readonly activity: WorkbenchProcessesActivity;
	/** Hears how the page with this content takes the keyboard, while it is in the window. */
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
}
