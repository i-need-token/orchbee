import { useState } from 'react';

import { withLaterChoices } from '../../../../../../../utils/new-tab-menu';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';

type PanelMenuChoices = Pick<
	WorkbenchPanelWorkspaceView,
	'childTerminalCreation' | 'terminalAgentStart'
>;

interface PanelMenuView {
	/** Hears a menu of the Panel open, which looks for installed Agents again. */
	readonly menuOpens: () => void;
	/** The view as such a menu draws its rows from it. */
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * What a terminal Panel's menu starts, as it stood when the menu opened: the launch profiles and Agents
 * may change while a person reads the menu, as when a lookup finds one, and no row then comes, goes or
 * moves under the pointer. An Agent found since joins the end of an open list of them.
 */
export function usePanelMenuView(
	panelId: string,
	view: WorkbenchPanelWorkspaceView,
): PanelMenuView {
	const [opened, setOpened] = useState<PanelMenuChoices>(view);
	return {
		menuOpens: () => {
			view.childTerminalCreation(panelId)?.lookForAgents('panel-menu');
			setOpened({
				childTerminalCreation: view.childTerminalCreation,
				terminalAgentStart: view.terminalAgentStart,
			});
		},
		view: {
			...view,
			childTerminalCreation: (id) => {
				const creation = opened.childTerminalCreation(id);
				const now = view.childTerminalCreation(id)?.catalog;
				return creation?.catalog === undefined || now === undefined
					? creation
					: { ...creation, catalog: withLaterChoices(creation.catalog, now) };
			},
			terminalAgentStart: (id, presentationId) => {
				const catalog = opened.terminalAgentStart?.(id, presentationId);
				const now = view.terminalAgentStart?.(id, presentationId);
				return catalog === undefined || now === undefined
					? catalog
					: withLaterChoices(catalog, now);
			},
		},
	};
}
