import { FileBarColumn } from './components/file-bar-column/FileBarColumn';
import { FileBarGitSession } from './components/file-bar-git-session/FileBarGitSession';
import { FileBarToggleBadge } from './components/file-bar-toggle-badge/FileBarToggleBadge';
import { explorerOverlayDecorations } from '../file-explorer';
import { SearchViews } from '../file-search';
import { ScmBlame, scmChangedFiles, scmOverlayChanges } from '../source-control';
import type { FileBarModule } from './file-bar-contract';

/** The root of the File Bar's chunk: nothing outside this module reaches its views statically. */
export const fileBarModule: FileBarModule = {
	Blame: ScmBlame,
	createSearchViews: (options) =>
		new SearchViews({ ...options, changedFiles: ({ git }) => scmChangedFiles(git) }),
	FileBarColumn,
	FileBarGitSession,
	FileBarToggleBadge,
	overlayChanges: scmOverlayChanges,
	overlayGitDecorations: explorerOverlayDecorations,
};
