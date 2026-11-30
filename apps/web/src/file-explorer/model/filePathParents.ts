import { type FilePathRules, filePathParent } from '../../file-session';

/** The folders that hold these paths, one for each that has one. */
export function filePathParents(paths: readonly string[], rules: FilePathRules): readonly string[] {
	return paths.flatMap((path) => filePathParent(path, rules) ?? []);
}
