import type { FileBarFileOperations } from '../../file-bar';
import type { FileTabContents } from '../../file-overlay';
import {
	filePathKey,
	fileRequestId,
	readFilePathRules,
	type FileError,
	type FileResult,
	type FileSessionHold,
	type FileWorkspaceSession,
	type FileWriteRequest,
} from '../../file-session';
import type { WorkbenchSaveAsSource } from './file-save-targets';
import type { WorkbenchFileSaves } from './WorkbenchFileSaves';

/** What a Save As needs of the Workbench. */
export interface FileSaveAsContext {
	/**
	 * Holds a file session that grants and writes the new file on the machine of the files the source's
	 * tab shows.
	 */
	readonly hold: (source: WorkbenchSaveAsSource) => FileSessionHold;
	/** Whether a Workspace is gone, whose tabs nothing shows. */
	readonly isGone: (workspaceId: string) => boolean;
	/** Takes a file's tabs along as it is renamed. */
	readonly moved: FileBarFileOperations['tabs']['moved'];
	/** Saves the file in place when the person chose the file itself, and says why one failed. */
	readonly saves: WorkbenchFileSaves;
	/** Gives the keys to the tab that shows the new file, as VS Code does as it replaces the editor. */
	readonly showSaved: (
		workspaceId: string,
		saved: NonNullable<ReturnType<FileTabContents['savedAs']>>,
	) => void;
}

/** One Save As, after the person chose where to save. */
export interface FileSaveAsRequest {
	/** The content behind the Workspace's tabs, whose tab shows the new file once it is written. */
	readonly contents: FileTabContents;
	/** The file chosen, as the Workspace's machine spells it. */
	readonly path: string;
	/** The file whose text is saved, or that is copied. */
	readonly source: WorkbenchSaveAsSource;
	/** The tab that asked, the file's own or a diff of it, or a new file's. */
	readonly tabId: string;
	/**
	 * Leaves the tab as it is, as a close's Save of a new file does: VS Code saves it and closes its
	 * tab without the saved file taking its place.
	 */
	readonly closing?: boolean | undefined;
	/** Clears a read-only file's attribute first, as Overwrite does on a read-only file. */
	readonly unlock?: boolean | undefined;
}

/** Why a file outside the Workspace's root, or one that is gone, takes no new name. */
const UNNAMEABLE: ReadonlySet<FileError['code']> = new Set([
	'link-target-outside',
	'not-found',
	'outside-scope',
]);

/** What a copied file's bytes are written in: each is the one character that Latin-1 writes as it. */
const COPY_ENCODING = 'iso88591';

/** The most a copy reads, which is written as one text. */
const COPY_LIMIT = 256 * 1024 * 1024;

/** The bytes as Latin-1 text, a name that the browser's own decoder takes for Windows-1252. */
function latin1Text(bytes: Uint8Array): string {
	const parts: string[] = [];
	for (let start = 0; start < bytes.length; start += 8192) {
		parts.push(String.fromCharCode(...bytes.subarray(start, start + 8192)));
	}
	return parts.join('');
}

type SavedContent = Pick<FileWriteRequest, 'bom' | 'encoding' | 'recorded' | 'text'>;

/** What the new file takes; null without any text to save. */
async function savedContent(
	source: WorkbenchSaveAsSource,
	{ content }: FileWorkspaceSession,
	signal: AbortSignal,
): Promise<FileResult<SavedContent> | null> {
	if (source.document !== null) {
		const state = source.document.getState();
		const text = source.document.fileText();
		if (state.kind !== 'text' || text === null) return null;
		const { bom, encoding } = state.content;
		return { kind: 'ok', value: { bom, encoding, text } };
	}
	const { path } = source.resource;
	const read = await content.read({ limit: COPY_LIMIT, mode: 'bytes', path }, signal);
	if (read.kind === 'error') return read;
	if (read.value.kind !== 'bytes') return { error: { code: 'failed' }, kind: 'error' };
	const text = latin1Text(read.value.bytes);
	return { kind: 'ok', value: { bom: false, encoding: COPY_ENCODING, recorded: false, text } };
}

/**
 * VS Code's Save As once the person chose a file: the file itself saves in place, even without
 * unsaved edits, renamed first where the person spelled it in another case, since the machine cannot
 * hold both; any other file, anywhere on the Workspace's machine, takes the text in the encoding,
 * byte order mark and line ending it was read with, or the bytes of the previewed file, replacing what
 * is there, since the dialog that chose it asked before replacing a file. The tab then shows the new
 * file in its place, and the saved file goes back to its contents on disk where another tab shows it,
 * or a new file to none before its tab closes, as VS Code replaces the editor and reverts the source.
 * Where a tab showed the replaced file already, its text takes the new one, and Undo brings its unsaved
 * edits back. The tabs of a Workspace that is gone only close, once their text is saved elsewhere. A
 * failure says why on the saved file's card, whose button writes the new file again. Answers whether the
 * file was saved.
 */
export async function saveFileAs(
	context: FileSaveAsContext,
	request: FileSaveAsRequest,
	signal: AbortSignal,
): Promise<boolean> {
	const { hold: holdSession, isGone, moved, saves, showSaved } = context;
	const { closing, contents, path, source, tabId, unlock } = request;
	const failed = (code: FileError['code']): false => {
		saves.saveAsFailed(source, path, code, (again) => {
			void saveFileAs(context, { ...request, unlock: again }, new AbortController().signal);
		});
		return false;
	};
	const hold = holdSession(source);
	const { session } = hold;
	try {
		const content = await savedContent(source, session, signal);
		if (content === null || signal.aborted) return false;
		if (content.kind === 'error') return failed(content.error.code);
		const rules = await readFilePathRules(session, signal);
		if (signal.aborted) return false;
		if (rules === null) return failed('failed');
		const resource = { key: filePathKey(path, rules), path };
		if (resource.key === source.resource.key) {
			const from = source.resource.path;
			if (path !== from) {
				const renamed = await session.mutations.rename(
					{ from, requestId: fileRequestId(), to: path },
					signal,
				);
				const moves = [{ from, to: path }];
				if (renamed.kind === 'ok') moved(source.workspaceId, session.machine, moves, rules);
				else if (!UNNAMEABLE.has(renamed.error.code)) return failed(renamed.error.code);
			}
			return source.document === null || (await saves.save(source, { force: true, unlock }));
		}
		const granted = await session.grants.grant(path, 'save-as', signal);
		if (granted.kind === 'error') return failed(granted.error.code);
		try {
			const written = await session.content.write(
				{
					...content.value,
					path,
					precondition: granted.value === null ? 'create' : 'none',
					requestId: fileRequestId(),
					unlock,
				},
				signal,
			);
			if (written.kind === 'error') return failed(written.error.code);
			if (source.document !== null && isGone(source.workspaceId)) {
				contents.discard(source.document);
				return true;
			}
			const encoding = source.document === null ? null : content.value.encoding;
			const reread = contents.fileDocument(resource.key, source.machine);
			reread?.reopenWithEncoding(encoding ?? 'utf8', true);
			// Before the revert, so that the new file shows where the text was left.
			const saved = closing === true ? null : contents.savedAs(tabId, resource, encoding);
			if (saved !== null) showSaved(source.workspaceId, saved);
			// A failed revert leaves the edits in the saved file's document. A search editor's went on as
			// the new file's, so nothing shows the old results any more.
			if (source.searchFile === undefined) await source.document?.revert();
			return true;
		} finally {
			// The tab that shows the new file holds its own grant from here on.
			session.grants.ungrant([path]);
		}
	} finally {
		hold.release();
	}
}
