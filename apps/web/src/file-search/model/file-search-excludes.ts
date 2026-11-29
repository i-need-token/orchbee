/**
 * VS Code's `files.exclude` and `search.exclude` at their defaults, which its file and text searches
 * leave out together while Use Exclude Settings and Ignore Files is on, as Orchbee's settings stay
 * at VS Code's defaults.
 */
export const FILE_SEARCH_DEFAULT_EXCLUDES: readonly string[] = Object.freeze([
	'**/.git',
	'**/.svn',
	'**/.hg',
	'**/.jj',
	'**/.DS_Store',
	'**/Thumbs.db',
	'**/node_modules',
	'**/bower_components',
	'**/*.code-search',
]);
