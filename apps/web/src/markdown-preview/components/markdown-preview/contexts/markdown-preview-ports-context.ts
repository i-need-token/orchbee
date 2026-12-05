import { createContext, useContext } from 'react';

import type { MarkdownPreviewPorts } from '../../../markdown-preview-ports';

/** What the images of one preview ask of the application, which a message's never do. */
export const MarkdownPreviewPortsContext = createContext<MarkdownPreviewPorts | null>(null);

export function useMarkdownPreviewPorts(): MarkdownPreviewPorts {
	const ports = useContext(MarkdownPreviewPortsContext);
	if (ports === null) throw new Error('An element of a Markdown preview shows outside one.');
	return ports;
}
