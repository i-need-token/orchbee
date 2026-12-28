/** A box in the Workbench root's coordinates, in CSS pixels. */
export interface FloatingFrameBox {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

/** What a floating frame lies over, measured in the Workbench root. */
export interface FloatingFrameRegions {
	/**
	 * The docked File Bar wherever it stands, among the Areas or beside them from top to bottom; null
	 * while none is docked.
	 */
	readonly dockedFileBar: FloatingFrameBox | null;
	/** A File Bar docked among the Areas of the terminal area; null where it stands beside them. */
	readonly fileBar: FloatingFrameBox | null;
	/** How much of the window's width the Sidebar takes at its left. */
	readonly sidebar: number;
	/**
	 * The terminal area, from the 36px row down to the window's bottom, without a File Bar that takes
	 * one of its sides from top to bottom.
	 */
	readonly terminal: FloatingFrameBox;
	/** The Workbench root's width. */
	readonly width: number;
}
