import type { CodeEditorOverlayDocuments, CodeEditorOverlayHold } from '../../code-editor';
import type { FileResource } from '../../file-session';
import { filePreviewOf, type FileTextPreview } from '../file-previews';
import type { FileTab } from '../model';

/** How many pages stay as they were left: each is a document of its own, with its scripts or player. */
const KEPT_PAGES = 6;

type TextHold = Extract<CodeEditorOverlayHold, { readonly kind: 'text' }>;
type MediaHold = Extract<CodeEditorOverlayHold, { readonly kind: 'media' }>;

interface FileTabPageBase {
	/** Names the page in this window for as long as it is kept. */
	readonly id: number;
	readonly resource: FileResource;
	/** The documents that an HTML page's own files are held from, which its scripts may read. */
	readonly scope: CodeEditorOverlayDocuments;
	readonly tabId: string;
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

/** What a tab shows now. */
interface FileTabShowing {
	readonly scope: CodeEditorOverlayDocuments | null;
	/** Its file; null while it holds none. */
	readonly shown: {
		readonly hold: CodeEditorOverlayHold;
		/** The preview of a text; null while its text shows, or no text. */
		readonly preview: FileTextPreview | null;
	} | null;
}

let lastId = 0;

/** The page a tab shows, `before` while it is the one still; null for its text, an image or nothing. */
function shownPage(
	{ id: tabId, input }: FileTab,
	{ scope, shown }: FileTabShowing,
	before: FileTabPage | undefined,
): FileTabPage | null {
	if (scope === null || shown === null || input.kind !== 'file') return null;
	const { hold, preview } = shown;
	const { resource } = input;
	const base = { id: before?.id ?? lastId + 1, resource, scope, tabId };
	let page: FileTabPage;
	if (hold.kind === 'media') {
		const named = filePreviewOf(resource.path);
		page = { ...base, hold, preview: named === 'pdf-preview' ? named : 'video-preview' };
	} else if (hold.kind === 'text' && preview === 'html-preview') {
		page = { ...base, hold, preview };
	} else {
		return null;
	}
	if (before?.resource.path === resource.path && before.scope === scope) return before;
	lastId = Math.max(lastId, page.id);
	return page;
}

/**
 * The pages to keep as the tabs change, those that showed last at the end: of open tabs that still hold
 * the same document, with those of the tabs that show now, by their ids. Past the most that are kept,
 * the ones that showed longest ago go, but none that shows.
 */
export function keepFileTabPages(
	pages: readonly FileTabPage[],
	tabs: readonly FileTab[],
	showing: ReadonlyMap<string, FileTabShowing>,
	holds: ReadonlyMap<string, CodeEditorOverlayHold>,
): readonly FileTabPage[] {
	const open = pages.filter((page) => holds.get(page.tabId) === page.hold);
	const shown = tabs.flatMap((tab) => {
		const now = showing.get(tab.id);
		const before = open.find(({ tabId }) => tabId === tab.id);
		return (now === undefined ? null : shownPage(tab, now, before)) ?? [];
	});
	const others = open.filter(({ tabId }) => !shown.some((page) => page.tabId === tabId));
	const kept = [...others, ...shown].slice(-Math.max(KEPT_PAGES, shown.length));
	const same = kept.length === pages.length && kept.every((page, index) => page === pages[index]);
	return same ? pages : kept;
}
