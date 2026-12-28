import { panelTerminalPresentations } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { PlacedPanel } from './workbench-file-content-places';

/**
 * A terminal of the Workspace on each machine one runs on, by its Presentation, through which a
 * content on another machine than the Workspace's reads its files: a main terminal there, or, where
 * none runs there, a child terminal, whose files the File Bar shows as well.
 */
export function machineTerminals(
	panels: readonly PlacedPanel[],
	machineOf: (id: string) => string,
): (machine: string) => string | undefined {
	let terminals: Map<string, string> | null = null;
	return (machine) => {
		if (terminals === null) {
			terminals = new Map();
			const held = panels.map(({ panel }) => panelTerminalPresentations(panel));
			// A main terminal outlasts its children, so the files change terminal less often.
			const mainFirst = [
				...held.flatMap((presentations) => presentations.slice(0, 1)),
				...held.flatMap((presentations) => presentations.slice(1)),
			];
			for (const { presentationId } of mainFirst) {
				const there = machineOf(presentationId);
				if (!terminals.has(there)) terminals.set(there, presentationId);
			}
		}
		return terminals.get(machine);
	};
}
