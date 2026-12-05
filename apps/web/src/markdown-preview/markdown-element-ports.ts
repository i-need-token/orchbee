import { createContext } from 'react';

import type { MarkdownPreviewPorts } from './markdown-preview-ports';

/** What the elements of rendered Markdown ask of the view that shows them: a preview or a message. */
export interface MarkdownElementPorts {
	readonly highlight: MarkdownPreviewPorts['highlight'];
	readonly openLink: MarkdownPreviewPorts['openLink'];
	/** Scrolls to a place in the document itself, empty for its start. */
	readonly scrollToFragment: (fragment: string) => void;
}

export const MarkdownElementPortsContext = createContext<MarkdownElementPorts | null>(null);

/** The ports of the view an element shows in, which every view of Markdown provides. */
export function requiredMarkdownElementPorts(
	ports: MarkdownElementPorts | null,
): MarkdownElementPorts {
	if (ports === null)
		throw new Error('An element of rendered Markdown shows outside a view of it.');
	return ports;
}
