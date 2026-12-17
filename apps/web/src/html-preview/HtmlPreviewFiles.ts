import { fileDataUrl, type FileBytesDocumentState } from '../code-editor';
import type { FileResource } from '../file-session';
import { markdownLinkTarget } from '../markdown-preview';
import type { HtmlPreviewFile, HtmlPreviewPorts } from './html-preview-ports';
import { htmlFileMimeType, STYLESHEET_MIME_TYPE } from './html-file-mime-type';
import { inlineHtmlFiles, inlineStyleFiles } from './inline-html-files';

/** How long a page waits for a file; one that comes later shows with the page after. */
const FILE_WAIT_MS = 1500;

/** How much the addresses of a page's files may come to; what would pass it is left out. */
const ADDRESSES_LENGTH = 64 * 1024 * 1024;

/** How deep stylesheets may take in others, which may go round in a circle. */
const STYLESHEET_DEPTH = 4;

/** A held file, and what the page that shows took of it; null until one did. */
interface HeldFile extends HtmlPreviewFile {
	taken: FileBytesDocumentState | null;
}

/** One making of the page. */
interface HtmlPageMaking {
	/** Of the files other than stylesheets, by the file's key. */
	readonly addresses: Map<string, Promise<string | null>>;
	/** The keys of the files the page names. */
	readonly named: Set<string>;
	room: number;
}

/** What a file holds once it is read, or after a while. */
function settled({ document }: HtmlPreviewFile): Promise<FileBytesDocumentState> {
	return new Promise((resolve) => {
		const end = (): void => {
			stop();
			clearTimeout(timer);
			resolve(document.getState());
		};
		const stop = document.subscribe(() => {
			if (document.getState().kind !== 'loading') end();
		});
		const timer = setTimeout(end, FILE_WAIT_MS);
		if (document.getState().kind !== 'loading') end();
	});
}

/**
 * The files one page takes in of the machine's: its stylesheets, scripts, images, fonts, sound and
 * video. Each stands in the page's text as a `data:` address, and is held while the page names it, so
 * that a change to one shows the page again.
 */
export class HtmlPreviewFiles {
	private readonly controller = new AbortController();
	/** By the file's key. */
	private readonly held = new Map<string, HeldFile>();
	private readonly onChange: () => void;
	private readonly ports: Pick<HtmlPreviewPorts, 'holdFile' | 'locateFile'>;

	/** `onChange` is told once a file no longer holds what the page took of it. */
	public constructor(
		ports: Pick<HtmlPreviewPorts, 'holdFile' | 'locateFile'>,
		onChange: () => void,
	) {
		this.onChange = onChange;
		this.ports = ports;
	}

	/** The page's text with its files in it, which lets go of those it no longer names. */
	public async inline(html: string): Promise<string> {
		const making: HtmlPageMaking = {
			addresses: new Map(),
			named: new Set(),
			room: ADDRESSES_LENGTH,
		};
		const page = await inlineHtmlFiles(html, (reference) =>
			this.address(reference, null, making, 0),
		);
		for (const [key, file] of this.held) {
			if (making.named.has(key)) continue;
			this.held.delete(key);
			file.release();
		}
		return page;
	}

	public dispose(): void {
		this.controller.abort();
		for (const file of this.held.values()) file.release();
		this.held.clear();
	}

	/** The address of the file that a reference of the page, or of its stylesheet `from`, names. */
	private async address(
		reference: string,
		from: FileResource | null,
		making: HtmlPageMaking,
		depth: number,
	): Promise<string | null> {
		const target = markdownLinkTarget(reference.trim());
		const type = target.kind === 'path' ? htmlFileMimeType(target.path) : undefined;
		if (target.kind !== 'path' || type === undefined) return null;
		const { signal } = this.controller;
		const resource = await this.ports.locateFile(target.path, from, signal).catch(() => null);
		if (resource === null || signal.aborted) return null;
		making.named.add(resource.key);
		const address = await (type === STYLESHEET_MIME_TYPE
			? this.stylesheet(resource, making, depth)
			: this.file(resource, type, making));
		if (address === null || address.length > making.room) return null;
		making.room -= address.length;
		return address;
	}

	/** Once for each file, which a page may name many times. */
	private file(
		resource: FileResource,
		type: string,
		{ addresses }: HtmlPageMaking,
	): Promise<string | null> {
		const known = addresses.get(resource.key);
		if (known !== undefined) return known;
		const address = this.bytes(resource).then((bytes) =>
			bytes === null ? null : fileDataUrl(bytes, type),
		);
		addresses.set(resource.key, address);
		return address;
	}

	/** Each time it is named, since two stylesheets that take in each other would wait for each other. */
	private async stylesheet(
		resource: FileResource,
		making: HtmlPageMaking,
		depth: number,
	): Promise<string | null> {
		const bytes = await this.bytes(resource);
		if (bytes === null || depth === STYLESHEET_DEPTH) return null;
		const css = await inlineStyleFiles(new TextDecoder().decode(bytes), (reference) =>
			this.address(reference, resource, making, depth + 1),
		);
		return fileDataUrl(new TextEncoder().encode(css), STYLESHEET_MIME_TYPE);
	}

	private async bytes(resource: FileResource): Promise<Uint8Array | null> {
		const file = this.hold(resource);
		file.taken = await settled(file);
		return file.taken.kind === 'bytes' ? file.taken.bytes : null;
	}

	private hold(resource: FileResource): HeldFile {
		const known = this.held.get(resource.key);
		if (known !== undefined) return known;
		const { document, release } = this.ports.holdFile(resource);
		const stop = document.subscribe(() => {
			if (file.taken !== null && file.taken !== document.getState()) this.onChange();
		});
		const file: HeldFile = {
			document,
			release: () => {
				stop();
				release();
			},
			taken: null,
		};
		this.held.set(resource.key, file);
		return file;
	}
}
