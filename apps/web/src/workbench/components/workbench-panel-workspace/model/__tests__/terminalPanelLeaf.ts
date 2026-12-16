import type { PanelLeaf, PanelTerminalContent } from '../panel-workspace-state';

/** A Panel that holds a terminal content. */
export function terminalPanelLeaf(
	id: string,
	content: Omit<PanelTerminalContent, 'kind'>,
): PanelLeaf {
	return { content: { ...content, kind: 'terminal' }, id, kind: 'panel' };
}
