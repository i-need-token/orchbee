import type { editor } from './monaco-entry';

/** A file that a link in a text names, as its `file:` address has it. */
export interface CodeEditorFileLink {
	/** The place in it, such as `L3` or `3,1-L5,4`, empty for none. */
	readonly fragment: string;
	/** Its path, which starts with `/`, before the drive of a Windows one as well. */
	readonly path: string;
}

/**
 * Who opens the files that links in the page's text editors name. Monaco follows the links of every
 * editor in one place, so the Workbench that shows them offers its way to open a file here.
 */
export class CodeEditorFileLinks {
	#open: ((link: CodeEditorFileLink) => void) | null = null;

	/** Opens followed links with `open` until the function returned runs. */
	public offer(open: (link: CodeEditorFileLink) => void): () => void {
		this.#open = open;
		return () => {
			if (this.#open === open) this.#open = null;
		};
	}

	/** Opens a link as it is followed; false while nothing opens files. */
	public follow(link: CodeEditorFileLink): boolean {
		this.#open?.(link);
		return this.#open !== null;
	}
}

/** The page's file links. */
export const codeEditorFileLinks = new CodeEditorFileLinks();

/** Gives Monaco's links to files of this machine, which it has no way to open, to `links`. */
export function followCodeEditorFileLinks(
	links: CodeEditorFileLinks,
	monaco: { readonly editor: Pick<typeof editor, 'registerLinkOpener'> },
): void {
	monaco.editor.registerLinkOpener({
		open: ({ authority, fragment, path, scheme }) =>
			scheme === 'file' && authority === '' && links.follow({ fragment, path }),
	});
}
