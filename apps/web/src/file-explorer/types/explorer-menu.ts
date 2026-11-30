import type { ActionExecution, ActionInvocationSource } from '@orchbee/actions';

import type { VirtualTreeMenuItem } from '../../virtual-tree';
import type { ExplorerMenuCommand } from '../model/explorer-menus';

/**
 * Runs an Action a person invoked from the Explorer's menu, and says its refusal or failure when no
 * surface said it while the Action ran.
 */
export type FileExplorerReportActionOutcome = (
	source: ActionInvocationSource,
	start: () => ActionExecution<unknown>,
) => void;

/** One row of the Explorer's context menu, which runs its command's Action. */
export interface ExplorerMenuItem extends VirtualTreeMenuItem {
	readonly id: ExplorerMenuCommand;
}

/** The rows between two separators. */
export type ExplorerMenuGroup = readonly ExplorerMenuItem[];
