/** A file or folder from outside Orchbee, at the top of what a drop or a paste brought. */
export interface IncomingItem {
	readonly directory: boolean;
	/** Reads a folder; null where the browser gives none, and the item is read as a file. */
	readonly entry: FileSystemEntry | null;
	readonly file: File | null;
	readonly name: string;
	/** Its place among the files of the drop or the paste, by which the host knows its path. */
	readonly place: number;
}

/** What an incoming item holds, itself first, by its path from its own name on, joined by `/`. */
export type IncomingContent =
	/** A file, or a folder without content, which comes before what it holds. */
	| { readonly content: Blob | null; readonly kind: 'content'; readonly path: string }
	/** A file or a folder's listing that the browser cannot read. */
	| { readonly kind: 'unreadable'; readonly path: string };

function isFolder(entry: FileSystemEntry): entry is FileSystemDirectoryEntry {
	return entry.isDirectory;
}

function isFile(entry: FileSystemEntry): entry is FileSystemFileEntry {
	return entry.isFile;
}

/** A file's content, which is read later; null when the browser does not reach the file. */
function fileOf(entry: FileSystemEntry): Promise<File | null> {
	if (!isFile(entry)) return Promise.resolve(null);
	return new Promise((resolve) => {
		entry.file(resolve, () => resolve(null));
	});
}

/** The next entries of a folder, none at its end; null when the browser cannot list it. */
function nextEntries(
	reader: FileSystemDirectoryReader,
): Promise<readonly FileSystemEntry[] | null> {
	return new Promise((resolve) => {
		reader.readEntries(resolve, () => resolve(null));
	});
}

function contentOf(file: File | null, path: string): IncomingContent {
	return file === null ? { kind: 'unreadable', path } : { content: file, kind: 'content', path };
}

async function* readFolder(
	folder: FileSystemDirectoryEntry,
	path: string,
): AsyncGenerator<IncomingContent> {
	yield { content: null, kind: 'content', path };
	const reader = folder.createReader();
	for (;;) {
		const entries = await nextEntries(reader);
		if (entries === null) {
			yield { kind: 'unreadable', path };
			return;
		}
		if (entries.length === 0) return;
		const files = await Promise.all(entries.map(fileOf));
		for (const [index, entry] of entries.entries()) {
			const below = `${path}/${entry.name}`;
			if (isFolder(entry)) yield* readFolder(entry, below);
			else yield contentOf(files[index] ?? null, below);
		}
	}
}

/**
 * The files and folders a drop or a paste brought from outside Orchbee. The browser takes the
 * transfer back when its event ends, so this reads it at once; what they hold is read later.
 */
export function incomingItems(transfer: DataTransfer): readonly IncomingItem[] {
	return Array.from(transfer.items)
		.filter((item) => item.kind === 'file')
		.map((item, place): IncomingItem => {
			const entry = item.webkitGetAsEntry();
			const file = item.getAsFile();
			return {
				directory: entry?.isDirectory === true,
				entry,
				file,
				name: entry?.name ?? file?.name ?? '',
				place,
			};
		})
		.filter((item) => item.name !== '');
}

/** Reads an incoming item and, for a folder, all it holds, as far as it is asked for. */
export async function* readIncoming({
	entry,
	file,
	name,
}: IncomingItem): AsyncGenerator<IncomingContent> {
	if (entry !== null && isFolder(entry)) yield* readFolder(entry, name);
	else yield contentOf(file ?? (entry === null ? null : await fileOf(entry)), name);
}
