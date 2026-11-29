import {
	filePathKey,
	filePathParent,
	isFilePathWithin,
	type FilePathRules,
} from '../../file-session';

/**
 * VS Code's description of a file in Quick Open and the Search view, the label of its folder
 * relative to the workspace: the folder below the root, nothing for a file at the root, and the
 * whole folder outside it.
 */
export function describeFileFolder(
	path: string,
	root: string | null,
	rules: FilePathRules,
): string {
	const parent = filePathParent(path, rules);
	if (parent === null) return '';
	if (root === null || !isFilePathWithin(parent, root, rules)) return parent;
	if (filePathKey(parent, rules) === filePathKey(root, rules)) return '';
	return parent.slice(root.endsWith(rules.separator) ? root.length : root.length + 1);
}
