import type { FilePathRules } from '../../file-session';

/** Git's download page for each system, as VS Code's welcome links them. */
export const GIT_DOWNLOADS = {
	linux: 'https://git-scm.com/download/linux',
	macos: 'https://git-scm.com/download/mac',
	windows: 'https://git-scm.com/download/win',
} as const satisfies Record<FilePathRules['os'], string>;
