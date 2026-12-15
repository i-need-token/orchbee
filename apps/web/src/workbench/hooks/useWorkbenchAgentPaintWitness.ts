import * as React from 'react';

import {
	collectPanelLeaves,
	getDisplayedTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchTerminalContext } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentSnapshot } from '../types/workbench-agent-observation';
import { subscribeToNothing } from '../utils/subscribeToNothing';

/** Receives the exact states a visible window painted, focused or not. */
type WorkbenchAgentPaintWitness = (
	observation: WorkbenchAgentSnapshot,
	presentationIds: ReadonlySet<string>,
) => void;

/**
 * Tells `painted` which terminals' exact Agent states the window painted where the person can see
 * them, so an Agent notification about a state already in front of them is withheld. Only the
 * active Workspace's terminals can be seen, so none are while no Workspace is open; of those, every
 * terminal the active Tab shows counts once its terminal layer is active and ready, a visible
 * browser frame after the change.
 */
export function useWorkbenchAgentPaintWitness(
	observation: WorkbenchAgentSnapshot,
	terminalContext: WorkbenchTerminalContext | null,
	root: React.RefObject<HTMLElement | null>,
	painted: WorkbenchAgentPaintWitness,
): void {
	const panelWorkspaceStore = terminalContext?.panelWorkspaceStore;
	const tabModel = terminalContext?.tabModel;
	const readPanels = () => panelWorkspaceStore?.getSnapshot() ?? null;
	const readTabs = () => tabModel?.getSnapshot() ?? null;
	const panels = React.useSyncExternalStore(
		panelWorkspaceStore?.subscribe ?? subscribeToNothing,
		readPanels,
		readPanels,
	);
	const tabs = React.useSyncExternalStore(
		tabModel?.subscribe ?? subscribeToNothing,
		readTabs,
		readTabs,
	);
	React.useEffect(() => {
		const element = root.current;
		if (element === null) return;
		const visiblePresentations = new Set<string>();
		const active = panels?.tabs.find((tab) => tab.tabId === tabs?.activeTabId);
		if (active !== undefined) {
			for (const panel of collectPanelLeaves(active.root)) {
				if (active.maximizedPanelId === null || active.maximizedPanelId === panel.id) {
					const shown = getDisplayedTerminal(panel);
					if (shown !== null) visiblePresentations.add(shown.presentationId);
				}
			}
		}
		let frame = 0;
		const schedule = () => {
			cancelAnimationFrame(frame);
			// Allow a visible browser frame before witnessing the exact observed version.
			frame = requestAnimationFrame(() => {
				frame = requestAnimationFrame(() => {
					if (
						panels !== (panelWorkspaceStore?.getSnapshot() ?? null) ||
						tabs !== (tabModel?.getSnapshot() ?? null)
					)
						return;
					if (document.visibilityState !== 'visible') return;
					// Selection can lead the visual handoff. Only a ready, active terminal
					// layer from this Workbench can witness a paint.
					const displayed = new Set<string>();
					for (const viewport of element.querySelectorAll(
						'[data-presentation-mode="active"] [data-terminal-display-ready="true"]',
					)) {
						const id = viewport.getAttribute('data-terminal-presentation-id');
						if (id !== null && visiblePresentations.has(id)) displayed.add(id);
					}
					painted(observation, displayed);
				});
			});
		};
		const observer = new MutationObserver(schedule);
		observer.observe(element, {
			attributeFilter: ['data-presentation-mode', 'data-terminal-display-ready'],
			attributes: true,
			subtree: true,
		});
		schedule();
		document.addEventListener('visibilitychange', schedule);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
			document.removeEventListener('visibilitychange', schedule);
		};
	}, [observation, painted, panels, tabs, panelWorkspaceStore, tabModel, root]);
}
