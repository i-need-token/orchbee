import * as React from 'react';

import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentSnapshot } from '../types/workbench-agent-observation';
import { listShownTerminalPresentationIds } from '../utils/listShownTerminalPresentationIds';
import { isMostlyUnderWorkbenchFloatingFrame } from '../utils/workbench-floating-frame-dom';

/** Receives the exact states a visible window painted, focused or not. */
type WorkbenchAgentPaintWitness = (
	observation: WorkbenchAgentSnapshot,
	presentationIds: ReadonlySet<string>,
) => void;

/**
 * Tells `painted` which terminals' exact Agent states the window painted where the person can see
 * them, so an Agent notification about a state already in front of them is withheld. Only the
 * active Workspace's terminals can be seen, so none are while no Workspace is open; of those, every
 * terminal its docked Areas or its floating window shows, as `listShownTerminalPresentationIds` has
 * them, counts once its terminal layer is active and ready, a visible browser frame after the change,
 * unless the large floating window lies over most of it.
 * A Panel that shows its Agent's conversation in the terminal's place shows the state there, so the
 * terminal counts once the conversation shows.
 */
export function useWorkbenchAgentPaintWitness(
	observation: WorkbenchAgentSnapshot,
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
	floatingWindows: WorkbenchFloatingWindows,
	hiddenDockedAreas: WorkbenchHiddenDockedAreas,
	root: React.RefObject<HTMLElement | null>,
	painted: WorkbenchAgentPaintWitness,
): void {
	React.useEffect(() => {
		const element = root.current;
		if (element === null) return;
		let frame = 0;
		const schedule = () => {
			cancelAnimationFrame(frame);
			// Allow a visible browser frame before witnessing the exact observed version.
			frame = requestAnimationFrame(() => {
				frame = requestAnimationFrame(() => {
					if (document.visibilityState !== 'visible') return;
					const visiblePresentations = new Set<string>(
						listShownTerminalPresentationIds(
							projectWorkspaceRuntime,
							floatingWindows,
							hiddenDockedAreas,
						),
					);
					// Selection can lead the visual handoff. Only a ready, active terminal
					// layer from this Workbench can witness a paint.
					const displayed = new Set<string>();
					for (const viewport of element.querySelectorAll(
						'[data-presentation-mode="active"] [data-terminal-display-ready="true"], [data-presentation-mode="active"] [data-conversation-shown="true"]',
					)) {
						const id =
							viewport.getAttribute('data-terminal-presentation-id') ??
							viewport.getAttribute('data-conversation-presentation-id');
						if (id === null || !visiblePresentations.has(id)) continue;
						if (!isMostlyUnderWorkbenchFloatingFrame(element, viewport)) displayed.add(id);
					}
					painted(observation, displayed);
				});
			});
		};
		const observer = new MutationObserver(schedule);
		observer.observe(element, {
			attributeFilter: [
				'data-conversation-shown',
				'data-presentation-mode',
				'data-terminal-display-ready',
			],
			attributes: true,
			subtree: true,
		});
		// What shows can change without a terminal layer changing, as a Panel's zoom ending does.
		const stopView = projectWorkspaceRuntime.subscribeClientView(schedule);
		const stopWindows = floatingWindows.subscribe(schedule);
		const stopHidden = hiddenDockedAreas.subscribe(schedule);
		schedule();
		document.addEventListener('visibilitychange', schedule);
		return () => {
			observer.disconnect();
			stopView();
			stopWindows();
			stopHidden();
			cancelAnimationFrame(frame);
			document.removeEventListener('visibilitychange', schedule);
		};
	}, [floatingWindows, hiddenDockedAreas, observation, painted, projectWorkspaceRuntime, root]);
}
