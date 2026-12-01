/** How the File Bar's column moves focus into Source Control. */
export interface SourceControlFocus {
	/**
	 * Focuses the section focused last, else the first that shows its rows of Changes, Repositories
	 * and Graph, as VS Code focuses its last focused view, or the Changes view while its Repositories
	 * view is hidden by default.
	 */
	focus(): void;
}
