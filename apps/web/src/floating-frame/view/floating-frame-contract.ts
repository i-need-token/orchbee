/** How a floating frame closes what it holds. */
export interface FloatingFrameClose {
	/** The close control's name. */
	readonly label: string;
	readonly run: () => void;
	/** The keys that close it, as the control's tooltip shows them. */
	readonly shortcut: string | undefined;
}

/** The asks to give a floating frame the keys. */
export interface FloatingFrameFocusRequest {
	/** How many asks there have been; each renders the frame again. */
	readonly count: number;
	/** Takes the ask that waits: true once for each ask that still stands, then false until the next. */
	readonly take: () => boolean;
}
