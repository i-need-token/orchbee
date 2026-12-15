import { createContext } from 'react';

/**
 * What of a message's long code blocks and tables shows: their first lines and rows until the person
 * opens them. The view that shows the message keeps what was opened, so a message drawn again shows
 * the same.
 */
export interface MarkdownMessageFolding {
	readonly codeLines: number;
	readonly tableRows: number;
	/** The opened blocks, by their place among the message's code blocks (`c0`…) and tables (`t0`…). */
	readonly open: ReadonlySet<string>;
	readonly toggle: (block: string, open: boolean) => void;
}

export const MarkdownMessageFoldingContext = createContext<MarkdownMessageFolding | null>(null);
