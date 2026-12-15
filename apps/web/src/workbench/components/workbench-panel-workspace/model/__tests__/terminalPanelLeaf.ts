import type { PanelLeaf, PanelTerminalContent } from '../panel-workspace-state';

/** A Panel that holds one terminal content alone, as every Panel of an earlier Server does. */
export function terminalPanelLeaf(
	id: string,
	content: Omit<PanelTerminalContent, 'kind'>,
): PanelLeaf {
	return {
		contents: [{ ...content, kind: 'terminal' }],
		id,
		kind: 'panel',
		shownContentId: content.primaryPresentation.presentationId,
	};
}
