/**
 * Where the text ends in the terminals this window shows in picture in picture, each read only while
 * something watches it. A source reads a bounded number at a time, the earliest watched first; a
 * terminal past the bound, or one whose viewer was refused, has none.
 */
export interface WorkbenchTerminalLastLines {
	/**
	 * How far down a terminal's visible rows, by its Presentation, the last one that shows text ends,
	 * from 0 at their top to 1 at their foot; null while that is not known.
	 */
	read(presentationId: string): number | null;
	/** Reads where a terminal's text ends until the returned stop, calling `listener` at each change. */
	watch(presentationId: string, listener: () => void): () => void;
}
