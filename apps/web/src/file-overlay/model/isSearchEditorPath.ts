/** Whether a file opens in a search editor by its name, as VS Code's `.code-search` files do. */
export function isSearchEditorPath(path: string): boolean {
	return /[^/\\]\.code-search$/u.test(path);
}
