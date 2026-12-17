/** The bottom-most visible row of a terminal that shows text. */
export interface WorkbenchTerminalLastLine {
	/** How far down the terminal's rows it ends, from 0 at their top to 1 at their foot. */
	readonly end: number;
	/** Its text without its blanks. */
	readonly text: string;
}

/**
 * The last lines of the terminals this window shows in picture in picture, each read only while
 * something watches it. A source reads a bounded number at a time, the earliest watched first; a
 * terminal past the bound, or one whose viewer was refused, has none.
 */
export interface WorkbenchTerminalLastLines {
	/**
	 * The last line of a terminal, by its Presentation, the same value until it changes; null while
	 * none is known.
	 */
	read(presentationId: string): WorkbenchTerminalLastLine | null;
	/** Reads a terminal's last line until the returned stop, calling `listener` at each change. */
	watch(presentationId: string, listener: () => void): () => void;
}
