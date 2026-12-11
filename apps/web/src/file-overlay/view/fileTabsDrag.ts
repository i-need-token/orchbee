import type { FileDrag } from '../../file-drag';
import type { FilePathRules } from '../../file-session';
import { fileTabFile, type FileTab } from '../model';

/**
 * What tabs dragged to another place carry there, as a terminal takes their files' paths: each file
 * once, since a file and a diff of it are one path; null where none of them shows a file.
 */
export function fileTabsDrag(
	held: readonly FileTab[],
	rules: FilePathRules,
	workspaceId: string,
): FileDrag | null {
	const paths = new Set(held.flatMap(({ input }) => fileTabFile(input)?.resource.path ?? []));
	// The overlay that shows them already has nothing to open.
	return paths.size === 0
		? null
		: { files: [], paths: [...paths], rules, terminal: null, workspaceId };
}
