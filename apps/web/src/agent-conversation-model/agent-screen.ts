/** What an Agent draws in its terminal, as text with the look it has there. */

/**
 * A color on the screen: one of the sixteen that the window's terminal theme gives a terminal, by its
 * number, or any other, as `#rrggbb`.
 */
export type AgentScreenColor = number | string;

/** Text that stands on one row and is drawn alike. What it says nothing of is as the rest is drawn. */
export interface AgentScreenStretch {
	readonly text: string;
	readonly foreground?: AgentScreenColor | undefined;
	readonly background?: AgentScreenColor | undefined;
	readonly bold?: boolean | undefined;
	readonly dim?: boolean | undefined;
	readonly italic?: boolean | undefined;
	readonly underline?: boolean | undefined;
	/** Whether the text has the color of its ground, and the ground that of the text. */
	readonly inverse?: boolean | undefined;
}

/** A row of the screen from its start, stretch by stretch; none for a blank one. */
export type AgentScreenRow = readonly AgentScreenStretch[];

/** An Agent's screen, or its last rows where it has many. */
export interface AgentScreen {
	readonly rows: readonly AgentScreenRow[];
	/** How large the terminal is, in cells; null where nothing tells. */
	readonly size: { readonly columns: number; readonly rows: number } | null;
	/** The version of the Agent; null where nothing tells. */
	readonly version: string | null;
}
