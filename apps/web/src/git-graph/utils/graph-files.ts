import type { ChangedFile, ChangedFilesPlace } from '../../changed-files';
import { filePathName, filePathParent, relativeFilePath } from '../../file-session';
import type { GraphChange } from '../model/GraphChangeReads';

/** A changed file as the details list it. */
export interface GraphFile extends ChangedFile {
	readonly change: GraphChange;
	readonly key: string;
}

/** The changed files with their names taken apart. */
export function graphFiles(
	changes: readonly GraphChange[],
	{ root, rules }: ChangedFilesPlace,
): readonly GraphFile[] {
	return changes.map((change) => {
		const { original, path, type } = change.change;
		const folder = filePathParent(path, rules) ?? '';
		return {
			change,
			description: root === null ? folder : relativeFilePath(folder, root, rules),
			key: path,
			name: filePathName(path, rules),
			path,
			renamedFrom: original === null ? null : { path: original },
			status: type,
		};
	});
}

/** How many lines changed in all of them. */
export function linesChanged(changes: readonly GraphChange[]): {
	readonly deletions: number;
	readonly insertions: number;
} {
	let [deletions, insertions] = [0, 0];
	for (const { change } of changes) {
		deletions += change.deletions ?? 0;
		insertions += change.insertions ?? 0;
	}
	return { deletions, insertions };
}
