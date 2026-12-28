import { createContext } from 'react';

import type { MarkdownMessagePorts, MarkdownPreviewPorts } from './markdown-preview-ports';

/** What the elements of rendered Markdown ask of the view that shows them: a preview or a message. */
export interface MarkdownElementPorts {
	/** Follows a chosen link to anything but a place in the document itself. */
	readonly followLink: MarkdownMessagePorts['followLink'];
	readonly highlight: MarkdownPreviewPorts['highlight'];
	/** Scrolls to a place in the document itself, empty for its start. */
	readonly scrollToFragment: (fragment: string) => void;
	/**
	 * Whether a link to a web page carries its address, so that a pointer over it and the system's
	 * menu for links show where it leads, as a conversation's messages do; a document's preview keeps
	 * every address to itself.
	 */
	readonly linksShowTarget: boolean;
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
