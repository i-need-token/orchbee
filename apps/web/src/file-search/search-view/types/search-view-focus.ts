/** How the File Bar's column moves focus into the Search view. */
export interface SearchViewFocus {
	/**
	 * Focuses the search box and selects its text, or the results when they had focus last and still
	 * show any, as VS Code focuses its Search view.
	 */
	focus(): void;
}
