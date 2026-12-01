import type { FileResource } from '../../file-session';

/** What another part of the window asks of the Explorer. */
export type ExplorerAsk =
	| {
			readonly directory: boolean;
			/** VS Code's New File and New Folder run elsewhere: a row for the new item's name. */
			readonly kind: 'create';
			/** Runs instead where the Workspace has no current directory. */
			readonly withoutFolder: () => void;
	  }
	/** Selects a file and takes the keys: Reveal in Explorer View. */
	| { readonly kind: 'reveal'; readonly resource: FileResource };

/** The latest ask of the Explorer, which takes it once, as soon as its tree can answer it. */
export interface ExplorerRequest {
	/** The ask until the Explorer takes it, which expands the collapsed tree; null from then on. */
	readonly pending: () => ExplorerAsk | null;
	readonly take: () => void;
}
