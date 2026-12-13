/**
 * Where this window places a create itself for a Server whose handshake lacks `worktrees-path`, such
 * as 0.1.0-beta.31: under the folder its configuration names in the sealed `worktreesDirectory`. A
 * Server with it places every create without a path by its own rule.
 */

const MAXIMUM_DIRECTORY_PATH_BYTES = 4096;
const utf8 = new TextEncoder();

function slug(branch: string): string {
	let result = '';
	for (const character of branch) {
		if (/^[A-Za-z0-9]$/u.test(character)) result += character.toLowerCase();
		else if (result !== '' && !result.endsWith('-')) result += '-';
	}
	result = result.replace(/-+$/u, '');
	return result === '' ? 'worktree' : result;
}

/**
 * Where a configured Worktrees directory places a new checkout: the root, the repository's name and
 * a slug of the branch. Null when the result exceeds the protocol's path bound. Mirrors
 * `worktree_destination::destination` in the native Clients, on the platform the paths belong to.
 */
export function worktreeDestination(
	root: string,
	repositoryRoot: string,
	branch: string,
): string | null {
	const windows = !root.startsWith('/');
	const separators = windows ? /[\\/]/u : /\//u;
	const separator = windows ? '\\' : '/';
	const name = repositoryRoot
		.split(separators)
		.filter((component) => component !== '' && component !== '.')
		.at(-1);
	const repository =
		name === undefined || name === '..' || (windows && /^[A-Za-z]:$/u.test(name))
			? 'repository'
			: name;
	const joined = separators.test(root.at(-1) ?? '') ? root : `${root}${separator}`;
	const path = `${joined}${repository}${separator}${slug(branch)}`;
	return utf8.encode(path).length <= MAXIMUM_DIRECTORY_PATH_BYTES && !path.includes('\0')
		? path
		: null;
}
