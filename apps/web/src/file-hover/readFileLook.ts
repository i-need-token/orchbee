import type { OrchbeeLocale } from '@orchbee/i18n';

import {
	fileBlob,
	fileNameExtension,
	imagePreviewMimeType,
	loadCodeEditor,
	type CodeEditorCodeLines,
} from '../code-editor';
import type { FileContentPort } from '../file-session';
import type { FileLinkLines, FileLookContent, FileLookNoteKind } from './file-look';

/** The file a look reads. */
export interface FileLookSource {
	readonly content: Pick<FileContentPort, 'read' | 'readHead'>;
	/** The lines the link names; null for none. */
	readonly lines: FileLinkLines | null;
	/** The language the editor loads in, whose colors the code takes. */
	readonly locale: OrchbeeLocale;
	readonly path: string;
	readonly size: number;
}

/** The largest picture a look reads, in bytes: any screenshot, and most photos. */
const PICTURE_BYTES = 10 * 1024 * 1024;
/** The largest drawing, in bytes, whose every shape the window's own thread draws. */
const DRAWING_BYTES = 1024 * 1024;
/** The most pixels of a picture, each of which takes four bytes while it is drawn. */
const PICTURE_PIXELS = 64_000_000;
/** How large a picture shows at most, in px. */
const PICTURE_WIDTH = 360;
const PICTURE_HEIGHT = 260;
const DRAWING_TYPE = 'image/svg+xml';

/** How many lines a look shows, and how many of them lead up to the line a link names. */
const LINES = 14;
const LINES_BEFORE = 4;
/** The longest piece of a line a look keeps, in characters, well past the card's edge. */
const LINE_LENGTH = 240;
/** How far into a file a look goes for the line a link names, in bytes. */
const NAMED_LINE_BYTES = 1024 * 1024;

/** How much code before the shown lines tells what they stand in, in characters. */
const CODE_BEFORE = 20_000;
/** Code longer than this, as a packed file's lines are, keeps the color of text. */
const CODE_LENGTH = 40_000;
/** How long the lines wait for their colors before they show without them, in ms. */
const COLORS_MS = 150;

const AUDIO: ReadonlySet<string> = new Set(
	'aac aif aiff flac m4a mp3 oga ogg opus wav wma'.split(' '),
);
const VIDEO: ReadonlySet<string> = new Set('avi flv m4v mkv mov mp4 mpeg mpg webm wmv'.split(' '));
const ARCHIVES: ReadonlySet<string> = new Set(
	'7z bz2 gz jar rar tar tgz txz xz zip zst'.split(' '),
);
const PROGRAMS: ReadonlySet<string> = new Set('apk appimage com deb exe msi pkg rpm'.split(' '));

/**
 * Reads as much of a file as a look into it shows and hands it to `show`: a picture, the file's first
 * lines or those around the ones the link names, and these again once they have their colors, or what
 * the file is and how large. A file that cannot be read shows nothing. What it holds of the file goes
 * once `signal` aborts.
 */
export async function readFileLook(
	source: FileLookSource,
	show: (content: FileLookContent) => void,
	signal: AbortSignal,
): Promise<void> {
	const { path, size } = source;
	const pictureType = imagePreviewMimeType(path);
	const played = noteByName(fileNameExtension(path));
	if (size === 0) show({ kind: 'note', note: 'empty', size });
	else if (played !== null) show({ kind: 'note', note: played, size });
	else if (pictureType === undefined) await showLines(source, show, signal);
	else {
		const picture = await readPicture(source, pictureType, signal);
		if (picture !== null) show(picture);
	}
}

/** What a file is whose name alone says that it shows as no text; null for any other. */
function noteByName(ending: string): FileLookNoteKind | null {
	if (ending === 'pdf') return 'pdf';
	// Some of them, as bzip2's, hold nothing at their start that tells them from a text.
	if (ARCHIVES.has(ending)) return 'archive';
	if (AUDIO.has(ending)) return 'audio';
	return VIDEO.has(ending) ? 'video' : null;
}

/** What a file is whose content is no text, as its name says. */
function noteOfBinary(ending: string): FileLookNoteKind {
	return PROGRAMS.has(ending) ? 'program' : 'binary';
}

async function readPicture(
	{ content, path, size }: FileLookSource,
	type: string,
	signal: AbortSignal,
): Promise<FileLookContent | null> {
	const tooLarge: FileLookContent = { kind: 'note', note: 'tooLarge', size };
	const drawing = type === DRAWING_TYPE;
	const limit = drawing ? DRAWING_BYTES : PICTURE_BYTES;
	if (size > limit) return tooLarge;
	const read = await content.read({ limit, mode: 'bytes', path }, signal);
	if (read.kind === 'error') return read.error.code === 'too-large' ? tooLarge : null;
	if (read.value.kind !== 'bytes' || signal.aborted) return null;
	const address = URL.createObjectURL(fileBlob(read.value.bytes, type));
	// A picture that shows by then stays while its card fades.
	signal.addEventListener('abort', () => URL.revokeObjectURL(address), { once: true });
	const pixels = await measurePicture(address);
	if (pixels === null) return { kind: 'note', note: 'unreadableImage', size };
	// A drawing without a size of its own fills the room there is.
	const width = pixels.width === 0 ? PICTURE_HEIGHT : pixels.width;
	const height = pixels.height === 0 ? PICTURE_HEIGHT : pixels.height;
	if (!drawing && width * height > PICTURE_PIXELS) return tooLarge;
	const scale = Math.min(1, PICTURE_WIDTH / width, PICTURE_HEIGHT / height);
	return {
		address,
		height: Math.max(1, Math.round(height * scale)),
		kind: 'picture',
		pixels: drawing ? null : pixels,
		size,
		width: Math.max(1, Math.round(width * scale)),
	};
}

/**
 * How large a picture is, which its first bytes tell without drawing it: the window draws it only
 * where it shows, no larger than it shows there. Null for one it cannot show.
 */
function measurePicture(
	address: string,
): Promise<{ readonly height: number; readonly width: number } | null> {
	return new Promise((resolve) => {
		const image = document.createElement('img');
		image.addEventListener('load', () => {
			resolve({ height: image.naturalHeight, width: image.naturalWidth });
		});
		image.addEventListener('error', () => resolve(null));
		image.src = address;
	});
}

async function showLines(
	source: FileLookSource,
	show: (content: FileLookContent) => void,
	signal: AbortSignal,
): Promise<void> {
	const { content, lines: named, path } = source;
	const start = named === null ? 1 : Math.max(1, named.from - LINES_BEFORE);
	const read = await content.readHead(
		// The first chunk always holds the first lines, or as much of them as shows.
		{ bytes: named === null ? 1 : NAMED_LINE_BYTES, lines: start + LINES - 1, path },
		signal,
	);
	if (read.kind === 'error' || signal.aborted) return;
	const head = read.value;
	if (head.kind === 'binary') {
		show({ kind: 'note', note: noteOfBinary(fileNameExtension(path)), size: head.size });
		return;
	}
	const all = head.text.split(/\r\n|\r|\n/u);
	// What follows the last break is no line, or one the read cut.
	if (all.length > 1 && (!head.whole || all.at(-1) === '')) all.pop();
	const there = named !== null && named.from <= all.length;
	const full = Math.max(1, all.length - LINES + 1);
	let first = 1;
	if (there) first = Math.min(start, full);
	// The file ends before the line the link names, so its end is the nearest to it.
	else if (named !== null && head.whole) first = full;
	const shown = all.slice(first - 1, first - 1 + LINES);
	const showAs = (lines: CodeEditorCodeLines): void =>
		show({ first, kind: 'text', lines, named: there ? named : null });

	const coloring = colorLines(source, all, { count: shown.length, first }, signal);
	const soon = await Promise.race([
		coloring,
		new Promise<null>((resolve) => {
			setTimeout(resolve, COLORS_MS, null);
		}),
	]);
	if (soon === null) {
		showAs(shown.map((line) => [{ role: null, text: line.slice(0, LINE_LENGTH) }]));
	}
	const colored = soon ?? (await coloring);
	if (colored !== null) showAs(colored);
}

/** The shown lines in the colors an editor gives the file; null where it gives none. */
async function colorLines(
	{ locale, path }: FileLookSource,
	all: readonly string[],
	shown: { readonly count: number; readonly first: number },
	signal: AbortSignal,
): Promise<CodeEditorCodeLines | null> {
	const at = shown.first - 1;
	let from = at;
	for (let room = CODE_BEFORE; from > 0; from -= 1) {
		room -= (all[from - 1]?.length ?? 0) + 1;
		if (room < 0) break;
	}
	const code = all.slice(from, at + shown.count).join('\n');
	if (code.length > CODE_LENGTH) return null;
	try {
		const runtime = await loadCodeEditor(locale);
		if (signal.aborted) return null;
		const declared = runtime.languages.getLanguages();
		const language = runtime.languageIdForPath(declared, path, all[0] ?? '');
		const lines = await runtime.tokenizeCode(code, language, runtime);
		return lines === null ? null : lines.slice(at - from).map(cutLine);
	} catch {
		// An editor or a language that does not load leaves the lines plain.
		return null;
	}
}

function cutLine(runs: CodeEditorCodeLines[number]): CodeEditorCodeLines[number] {
	let room = LINE_LENGTH;
	return runs.flatMap((run) => {
		if (room <= 0) return [];
		const text = run.text.slice(0, room);
		room -= text.length;
		return [{ ...run, text }];
	});
}
