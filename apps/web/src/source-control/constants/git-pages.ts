import type { FilePathRules } from '../../file-session';

/** Git's download page for each system, as VS Code's welcome links them. */
export const GIT_DOWNLOADS = {
	linux: 'https://git-scm.com/download/linux',
	macos: 'https://git-scm.com/download/mac',
	windows: 'https://git-scm.com/download/win',
} as const satisfies Record<FilePathRules['os'], string>;

/** What Git says of marking a repository safe, which VS Code's warning of unsafe ones links. */
export const GIT_SAFE_DIRECTORY_HELP =
	'https://git-scm.com/docs/git-config#Documentation/git-config.txt-safedirectory';
