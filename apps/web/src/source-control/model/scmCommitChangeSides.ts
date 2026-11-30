import type { FileChangeSide } from '../../file-overlay';
import { filePathKey, type FilePathRules, type GitCommitChange } from '../../file-session';

/** The commits a list of changes compares; without a parent it compares with nothing. */
interface ScmComparedCommits {
	readonly commit: string;
	readonly parent: string | null;
	readonly repository: string;
}

/** The versions a commit's change compares, as VS Code's Git opens a commit's files. */
export function scmCommitChangeSides(
	{ original, path, type }: GitCommitChange,
	{ commit, parent, repository }: ScmComparedCommits,
	rules: FilePathRules,
): { readonly modified: FileChangeSide | null; readonly original: FileChangeSide | null } {
	const version = (ref: string, at: string): FileChangeSide => ({
		kind: 'git',
		ref,
		repository,
		resource: { key: filePathKey(at, rules), path: at },
	});
	return {
		modified: type === 'deleted' ? null : version(commit, path),
		original: type === 'added' || parent === null ? null : version(parent, original ?? path),
	};
}
