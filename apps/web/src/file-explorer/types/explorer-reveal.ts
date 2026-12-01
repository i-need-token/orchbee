import type { FileResource } from '../../file-session';

/** The latest ask to reveal a file in the Explorer, which it takes once, as soon as its tree shows. */
export interface ExplorerRevealRequest {
	/** Whether the file has not been taken yet, which expands the collapsed tree. */
	readonly pending: () => boolean;
	/** The file to reveal, which only the first call returns; null after it. */
	readonly take: () => FileResource | null;
}
