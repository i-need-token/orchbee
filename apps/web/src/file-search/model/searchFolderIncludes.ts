import type { FilePathRules } from '../../file-session';
import { escapeSearchGlob } from './search-globs';

/**
 * Files to include for a search in some folders, as VS Code names them in a folder opened on its
 * own: a glob from the root for each folder, once, with `./` and forward slashes on every machine.
 * The root itself and a folder outside it give none.
 */
export function searchFolderIncludes(
	folders: Iterable<string>,
	root: string,
	rules: FilePathRules,
): string {
	const prefix = root.endsWith(rules.separator) ? root : `${root}${rules.separator}`;
	const includes = new Set<string>();
	for (const folder of folders) {
		if (!folder.startsWith(prefix)) continue;
		const relative = folder.slice(prefix.length).split(rules.separator).join('/');
		if (relative !== '') includes.add(escapeSearchGlob(`./${relative}`));
	}
	return [...includes].join(', ');
}
