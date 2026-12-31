import type { ActionInvocationSource } from '@orchbee/actions';

import type { WorkbenchActionMenuCatalog } from './workbench-action-menu';

/** Where a person starts a child terminal: a button, a Panel's menu or a terminal's right-click menu. */
export type WorkbenchChildTerminalCreationSource = Extract<
	ActionInvocationSource,
	'button' | 'context-menu' | 'menu'
>;

/** How a Panel's new child terminal starts: at once with the default launch profile, or with a choice. */
export interface WorkbenchChildTerminalCreation {
	/**
	 * Every launch profile, the default first, then the Agents while the Session can start one;
	 * absent while the default profile is the only choice.
	 */
	readonly catalog: WorkbenchActionMenuCatalog | undefined;
	/**
	 * Looks for installed Agents again, where the Panel's terminals can start one: always as a list of
	 * them opens, and as one of the Panel's menus opens, which serves much else, only when the last
	 * lookup is no longer recent.
	 */
	readonly lookForAgents: (opened: 'list' | 'panel-menu') => void;
	/** Starts a child terminal with the default launch profile. */
	readonly create: (source: WorkbenchChildTerminalCreationSource) => void;
}
