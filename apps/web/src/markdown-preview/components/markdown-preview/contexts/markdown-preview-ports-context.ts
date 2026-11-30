import { createContext, useContext } from 'react';

import type { MarkdownPreviewPorts } from '../../../markdown-preview-ports';

/** What the elements of one preview ask of the application. */
export interface MarkdownPreviewElementPorts extends MarkdownPreviewPorts {
	/** Scrolls to a place in the document itself, empty for its start. */
	readonly scrollToFragment: (fragment: string) => void;
}

export const MarkdownPreviewPortsContext = createContext<MarkdownPreviewElementPorts | null>(null);

export function useMarkdownPreviewPorts(): MarkdownPreviewElementPorts {
	const ports = useContext(MarkdownPreviewPortsContext);
	if (ports === null) throw new Error('An element of a Markdown preview shows outside one.');
	return ports;
}
