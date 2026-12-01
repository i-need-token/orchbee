/**
 * The key that a file's editor keeps its view state under while a codec reads the file, as a search
 * editor's does, apart from the one its text editor keeps.
 */
export function codedViewStateKey(resourceKey: string): string {
	return `coded:${resourceKey}`;
}
