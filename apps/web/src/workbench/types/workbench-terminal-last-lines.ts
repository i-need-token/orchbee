/**
 * The last lines of the terminals this window shows in picture in picture, each read only while
 * something watches it. A source reads a bounded number at a time, the earliest watched first; a
 * terminal past the bound, or one whose viewer was refused, has none.
 */
export interface WorkbenchTerminalLastLines {
	/**
	 * The bottom-most visible row of a terminal, by its Presentation, that shows text, without its
	 * blanks; null while none is known.
	 */
	read(presentationId: string): string | null;
	/** Reads a terminal's last line until the returned stop, calling `listener` at each change. */
	watch(presentationId: string, listener: () => void): () => void;
}
