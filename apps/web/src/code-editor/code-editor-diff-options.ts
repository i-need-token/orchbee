/** How a diff shows, as VS Code's settings of the same names say it. */
export interface CodeEditorDiffOptions {
	/** Whether the sides show beside each other, and not inline. */
	readonly renderSideBySide: boolean;
	/** Whether a diff too narrow for its sides beside each other shows them inline. */
	readonly useInlineViewWhenSpaceIsLimited: boolean;
}

/**
 * How a diff shows its sides while its width chooses, VS Code's Automatic. One that its resizing made
 * wide enough stays inline for the time being, VS Code's Inline (Temporary).
 */
export interface CodeEditorDiffLayout {
	/** Whether the diff is wide enough to show its sides beside each other. */
	automaticSideBySide(): boolean;
	/** Ends Inline (Temporary). */
	resetTemporaryInline(): void;
	temporaryInline(): boolean;
}
