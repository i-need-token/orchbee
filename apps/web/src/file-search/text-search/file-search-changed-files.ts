/** The files a Workspace's Source Control lists changes of, which Search only in Changed Files searches. */
export interface FileSearchChangedFiles {
	/** Their paths; null while they are read for the first time. */
	list(): readonly string[] | null;
	/** Reads the files and calls `listener` after they may have changed, until the returned call. */
	subscribe(listener: () => void): () => void;
}
