import type { FileResource } from '../../file-session';

/** Shows and pins the timeline of a file or folder of the Explorer. */
export type ExplorerOpenTimeline = (item: {
	readonly directory: boolean;
	readonly resource: FileResource;
}) => void;
