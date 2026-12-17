import type { CodeEditorOverlayDocuments, CodeEditorOverlayHold } from '../../code-editor';
import type { FileResource } from '../../file-session';
import { filePreviewOf, type FileTextPreview } from '../file-previews';
import type { FileTab } from '../model';

/** How many pages stay as they were left: each is a document of its own, with its scripts or player. */
const KEPT_PAGES = 6;

type TextHold = Extract<CodeEditorOverlayHold, { readonly kind: 'text' }>;
type MediaHold = Extract<CodeEditorOverlayHold, { readonly kind: 'media' }>;

interface FileTabPageBase {
	/** The documents its file's came from, which an HTML page's own files are held from. */
	readonly documents: CodeEditorOverlayDocuments;
	/** Names the page for as long as it is kept. */
	readonly id: number;
	readonly resource: FileResource;
	readonly tabId: string;
	/** Greater the later the page showed last. */
	readonly turn: number;
}

/**
 * An HTML file's page, a PDF file's pages or a video, which a tab shows of its file. It loads anew each
 * time it is made, so it stays while another tab or the file's text shows, as the person left it.
 */
export type FileTabPage = FileTabPageBase &
	(
		| { readonly hold: MediaHold; readonly preview: 'pdf-preview' | 'video-preview' }
		| { readonly hold: TextHold; readonly preview: 'html-preview' }
	);

export interface FileTabPages {
	/** The tab whose page shows; null while the active tab shows none. */
	readonly active: string | null;
	/** In the order they were made, as a page that moved in the document would load anew. */
	readonly kept: readonly FileTabPage[];
}

export const NO_FILE_TAB_PAGES: FileTabPages = { active: null, kept: [] };

/** What the active tab shows of its file: the document it holds, and the preview of a text. */
interface ShownDocument {
	readonly hold: CodeEditorOverlayHold;
	readonly preview: FileTextPreview | null;
}

/** The page the active tab shows of its file; null where it shows its text or an image. */
function shownPage(
	{ id: tabId, input }: FileTab,
	{ hold, preview }: ShownDocument,
	documents: CodeEditorOverlayDocuments,
	id: number,
): FileTabPage | null {
	if (input.kind !== 'file') return null;
	const { resource } = input;
	const base = { documents, id, resource, tabId, turn: id };
	if (hold.kind === 'media') {
		const named = filePreviewOf(resource.path);
		return { ...base, hold, preview: named === 'pdf-preview' ? named : 'video-preview' };
	}
	return hold.kind === 'text' && preview === 'html-preview' ? { ...base, hold, preview } : null;
}

/**
 * The pages to keep as the tabs change: those of open tabs that still hold the same document, with the
 * active tab's. Past the most that are kept, the one that showed longest ago goes.
 */
export function keepFileTabPages(
	pages: FileTabPages,
	tab: FileTab | undefined,
	shown: ShownDocument | null,
	holds: ReadonlyMap<string, CodeEditorOverlayHold>,
	documents: CodeEditorOverlayDocuments | null,
): FileTabPages {
	const open = pages.kept.filter((page) => holds.get(page.tabId) === page.hold);
	const latest = Math.max(0, ...open.map(({ turn }) => turn));
	const next =
		tab === undefined || shown === null || documents === null
			? null
			: shownPage(tab, shown, documents, latest + 1);
	const before = open.find((page) => page.tabId === next?.tabId);
	const stays =
		next === null || (before?.turn === latest && before.resource.path === next.resource.path);
	if (stays && open.length === pages.kept.length && pages.active === (next?.tabId ?? null)) {
		return pages;
	}
	if (next === null) return { active: null, kept: open };
	const kept =
		before === undefined
			? [...open, next]
			: open.map((page) =>
					page === before ? { ...before, resource: next.resource, turn: next.turn } : page,
				);
	const oldest = kept.reduce((left, right) => (right.turn < left.turn ? right : left));
	return {
		active: next.tabId,
		kept: kept.length > KEPT_PAGES ? kept.filter((page) => page !== oldest) : kept,
	};
}
