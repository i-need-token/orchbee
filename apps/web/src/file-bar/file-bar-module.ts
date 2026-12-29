import { FileBarColumn } from './components/file-bar-column/FileBarColumn';
import { FileBarGitSession } from './components/file-bar-git-session/FileBarGitSession';
import { explorerOverlayDecorations } from '../file-explorer';
import { SearchViews } from '../file-search';
import { ScmBlame, scmChangedFiles, scmOverlayChanges } from '../source-control';
import type { FileBarModule } from './file-bar-contract';
import { FileBarPlaces } from './FileBarPlaces';

/** The root of the File Bar's chunk: nothing outside this module reaches its views statically. */
export const fileBarModule: FileBarModule = {
	Blame: ScmBlame,
	createPlaces: (options) => new FileBarPlaces(options),
	createSearchViews: (options) =>
		new SearchViews({ ...options, changedFiles: ({ git }) => scmChangedFiles(git) }),
	FileBarColumn,
	FileBarGitSession,
	overlayChanges: scmOverlayChanges,
	overlayGitDecorations: explorerOverlayDecorations,
};
