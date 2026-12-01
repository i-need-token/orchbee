/** An ask for the open editors to show, expanded, with the keys in their list. */
export interface OpenEditorsRequest {
	/** Whether the ask still waits, which shows and expands the section. */
	readonly pending: () => boolean;
	readonly take: () => void;
}
