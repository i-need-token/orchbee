import { relativeFilePath, type FilePathRules } from '../../file-session';

/** A first character that makes a line of the file something other than the name it starts with. */
const SPECIAL_START = /^[!#]/u;
/** What Git reads in a name as more than the name. */
const SPECIAL = /[[\\]/gu;

/**
 * The line of a repository's `.gitignore` that names a path in it, as VS Code's Add to .gitignore
 * writes it: from the repository's folder, with slashes, and with what Git would read as more than the
 * name escaped.
 */
export function scmIgnoreLine(path: string, repository: string, rules: FilePathRules): string {
	const relative = relativeFilePath(path, repository, rules);
	const escaped = relative
		.split(rules.separator)
		.map((segment) => segment.replaceAll(SPECIAL, String.raw`\$&`))
		.join('/');
	return escaped.replace(SPECIAL_START, String.raw`\$&`);
}
