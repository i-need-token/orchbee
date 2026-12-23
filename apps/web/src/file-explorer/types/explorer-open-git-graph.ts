import type { FileResource } from '../../file-session';

/** Shows the history of a file or folder of the Explorer in its repository's Git graph. */
export type ExplorerOpenGitGraph = (item: FileResource) => void;
