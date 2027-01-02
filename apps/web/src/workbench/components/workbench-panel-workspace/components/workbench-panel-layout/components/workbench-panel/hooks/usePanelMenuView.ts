import { withLaterNewTabChoices } from '@orchbee/tab-strip';
import { useState } from 'react';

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
 * moves under the pointer. An Agent found since joins the end of More Agents.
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
				const now = view.childTerminalCreation(id)?.sections;
				return creation?.sections === undefined || now === undefined
					? creation
					: { ...creation, sections: withLaterNewTabChoices(creation.sections, now) };
			},
			terminalAgentStart: (id, presentationId) => {
				const sections = opened.terminalAgentStart?.(id, presentationId);
				const now = view.terminalAgentStart?.(id, presentationId);
				return sections === undefined || now === undefined
					? sections
					: withLaterNewTabChoices(sections, now);
			},
		},
	};
}
