import {
	fileRequestId,
	type FileContent,
	type FileContentVersion,
	type FileError,
	type FileResult,
	type FileWriteRequest,
	type FileWritten,
} from '../file-session';
import type { CodeEditorHeldText } from './code-editor-held-text';

/** The ceiling Open Anyway reads up to, as VS Code's `Number.MAX_VALUE` does. */
const LIFTED_LIMIT = Number.MAX_SAFE_INTEGER;
/** No alternative version of a model's, so nothing undo returns to counts as saved. */
const UNSAVED_ALTERNATIVE = -1;
/** What a read finds by itself: UTF-8, which it decodes by default, and UTF-16 by its byte order mark. */
const FOUND_ENCODINGS: ReadonlySet<string> = new Set(['utf16be', 'utf16le', 'utf8']);

/** What a text read decoded, which the model holds and the info row describes. */
export interface CodeEditorTextContent {
	readonly bom: boolean;
	readonly encoding: string;
	readonly lineEnding: 'crlf' | 'lf' | 'none';
	readonly text: string;
}

/**
 * How the text a document shows is kept in its file, where the two differ, as a search editor's file
 * keeps its search above its results.
 */
export interface CodeEditorTextCodec {
	/** The text to show for the file's. */
	decode(text: string): string;
	/** The text the file keeps for the one shown. */
	encode(text: string): string;
}

/** Where a document's text comes from, which tells the sides of a comparison apart. */
export interface CodeEditorTextOrigin {
	readonly path: string;
	/** The version in Git and its repository's toplevel path; null for the file on disk. */
	readonly version: { readonly ref: string; readonly repository: string } | null;
}

/** What a document needs of the model it shows; Monaco's text models have it. */
export interface CodeEditorTextModel {
	dispose(): void;
	/** Returns to an earlier value as undo or redo returns to that edit, as Monaco's does. */
	getAlternativeVersionId(): number;
	/** The line break its lines end in. */
	getEOL(): string;
	/** The text, with the model's line ending. */
	getValue(): string;
	/** Moves on with every edit. */
	getVersionId(): number;
	onDidChangeContent(listener: () => void): { dispose(): void };
}

interface CodeEditorTextState<Model> {
	readonly content: Omit<CodeEditorTextContent, 'text'>;
	/**
	 * The file is gone from disk while the model keeps its text, as VS Code's orphaned model; a save
	 * writes the file again.
	 */
	readonly deleted: boolean;
	readonly kind: 'text';
	readonly model: Model;
	/** The model holds edits the file does not, as VS Code's dirty working copy does. */
	readonly unsaved: boolean;
}

/** A shown file as the text editor sees it, by VS Code's placeholders for content it refuses. */
export type CodeEditorTextDocumentState<Model> =
	| { readonly kind: 'binary' }
	| { readonly error: FileError; readonly kind: 'error' }
	| { readonly kind: 'loading' }
	| CodeEditorTextState<Model>
	/**
	 * `lifted` once Open Anyway read past the Client's ceiling and the backend still refused, and the
	 * file's size in bytes where it is known.
	 */
	| { readonly kind: 'too-large'; readonly lifted: boolean; readonly size: number | null };

/** How a save treats the file on disk. */
export interface CodeEditorSaveOptions {
	/** Writes whatever the file holds, as VS Code's Overwrite does after a conflict. */
	readonly overwrite?: boolean | undefined;
	/** Writes even without unsaved edits, as an explicit Save does in VS Code. */
	readonly force?: boolean | undefined;
	/**
	 * Writes the file another way where the document's own write was refused, as once the Workspace its
	 * session is of is gone; answers null where there is none, which leaves the refusal.
	 */
	readonly rewrite?:
		| ((
				request: Omit<FileWriteRequest, 'path'>,
				refusal: FileError,
				signal: AbortSignal,
		  ) => Promise<FileResult<FileWritten> | null>)
		| undefined;
	/** Clears the file's read-only attribute first, as Overwrite does on a read-only file. */
	readonly unlock?: boolean | undefined;
}

/** How a save ended; a failed one keeps the edits unsaved. */
export type CodeEditorSaveOutcome =
	| { readonly error: FileError; readonly kind: 'failed' }
	/** The file now holds the text the save wrote, as `version` names it. */
	| { readonly kind: 'saved'; readonly version: FileContentVersion }
	/** Nothing to write: no unsaved edits, no text shown, or a read-only document. */
	| { readonly kind: 'skipped' };

export interface CodeEditorTextDocumentOptions<Model> {
	/** How the file keeps the text the document shows; without it, as it shows it. */
	readonly codec?: CodeEditorTextCodec | undefined;
	/** Creates the file, empty; without it a file that is not found cannot be created. */
	readonly createFile?: ((signal: AbortSignal) => Promise<FileResult<unknown>>) | undefined;
	/**
	 * Creates the model from the text a read decoded; the document disposes of it. Text without a line
	 * break takes `lineBreak`, or else the machine's.
	 */
	readonly createModel: (content: CodeEditorTextContent, lineBreak?: 'crlf' | 'lf') => Model;
	/**
	 * The encoding its reads decode content without a byte order mark in from the first one on, as
	 * if Reopen with Encoding had chosen it; without it the backend detects one.
	 */
	readonly encoding?: string | undefined;
	/**
	 * Says whether the file is still there without reading it, null when it cannot tell. A document
	 * with unsaved edits reads nothing as the file changes, so it asks this instead, as VS Code checks
	 * that a dirty model's file is gone before it marks the model orphaned.
	 */
	readonly exists?: ((signal: AbortSignal) => Promise<boolean | null>) | undefined;
	/**
	 * The encoding the file's content suggests, as `FileContentPort.guessEncoding` answers with the
	 * document's path; without it nothing is guessed.
	 */
	readonly guessEncoding?:
		| ((signal: AbortSignal) => Promise<FileResult<string | null>>)
		| undefined;
	/**
	 * Whether its text stays though no terminal serves the file here any more, as beside edits it is
	 * compared with; its own edits always stay.
	 */
	readonly keepsUnserved?: (() => boolean) | undefined;
	/** The Client's ceiling in bytes before VS Code's large-file confirmation. */
	readonly limit: number;
	/** Where its text comes from; absent where that is neither a file on disk nor a version in Git. */
	readonly origin?: CodeEditorTextOrigin | undefined;
	/** Reads the file as text, as `FileContentPort.read` does with the document's path. */
	readonly read: (
		options: {
			readonly encoding: string | undefined;
			readonly forceText: boolean;
			readonly limit: number;
		},
		signal: AbortSignal,
	) => Promise<FileResult<FileContent>>;
	/** The file's size in bytes, null when it cannot tell, for a file too large to read. */
	readonly size?: ((signal: AbortSignal) => Promise<number | null>) | undefined;
	/**
	 * Whether no file holds the text yet, as none holds a new file's until Save As writes one: it is
	 * never read again, and the encoding chosen for it waits for that file.
	 */
	readonly untitled?: boolean | undefined;
	/** Takes the text a reload decoded into the model the document shows. */
	readonly updateModel: (model: Model, content: CodeEditorTextContent) => void;
	/**
	 * Saves text over the file, as `FileContentPort.write` does with the document's path; without
	 * it the document is read only, as a version in Git is.
	 */
	readonly write?:
		| ((
				request: Omit<FileWriteRequest, 'path'>,
				signal: AbortSignal,
		  ) => Promise<FileResult<FileWritten>>)
		| undefined;
}

/** A read that rejected, answered with bytes, or whose model could not be created. */
const FAILED: FileError = { code: 'failed' };
const FAILED_STATE = { error: FAILED, kind: 'error' } as const;
const SKIPPED: CodeEditorSaveOutcome = { kind: 'skipped' };

/**
 * One file's text for the editors that show it, loaded when created. Content the text editor
 * refuses, binary or larger than the Client's ceiling, waits for Open Anyway; a failed read waits
 * for Try Again. A reload after the file changed keeps what the document shows until its read
 * lands. Disposing of the document abandons its read and its save and disposes of its model.
 *
 * A writable document saves as VS Code's text file model does. Its edits are unsaved until a save
 * writes them, and undo back to the saved text leaves them saved again. A save names the version the
 * document last read or wrote, so the backend refuses it as `content-newer` once another writer
 * changed the file. Saves run one at a time, and those asked for while one runs share the next. A
 * reload never touches unsaved edits, nor text edited while its read ran; one asked for while a save
 * runs follows the save, so a change another writer made meanwhile still arrives. A file gone from
 * disk keeps its text, marked deleted until the file is found again or a save writes it. Once no
 * terminal serves the file here any more, text that matches it gives way to that failure.
 */
export class CodeEditorTextDocument<Model extends CodeEditorTextModel> {
	/** Where its text comes from; null where that is neither a file on disk nor a version in Git. */
	public readonly origin: CodeEditorTextOrigin | null;
	/** Whether no file holds the text until Save As writes one. */
	public readonly untitled: boolean;
	/** Whether the document saves, which every editor that shows it follows. */
	public readonly writable: boolean;
	/** The model's edit a disk update is applying, which marks nothing unsaved. */
	private applying = false;
	private controller: AbortController | null = null;
	/** The file is being created. */
	private creating = false;
	private disposed = false;
	/**
	 * The encoding Reopen with Encoding chose, or Save with Encoding wrote, for content without a byte
	 * order mark.
	 */
	private encoding: string | undefined;
	private forceText = false;
	/** The model's alternative version whose edits the person chose not to save. */
	private letGoAlternative: number | null = null;
	private limit: number;
	private readonly listeners = new Set<() => void>();
	/** A save asked for while one ran, which runs once that one ends. */
	private nextSave: Promise<CodeEditorSaveOutcome> | null = null;
	private readonly options: CodeEditorTextDocumentOptions<Model>;
	/** A disk change arrived while a save ran, so the document reads the file once it ends. */
	private reloadAfterSave = false;
	/** The model's alternative version that matches the file, as last read or written. */
	private savedAlternative = 0;
	private readonly saveController = new AbortController();
	private saving: Promise<CodeEditorSaveOutcome> | null = null;
	private state: CodeEditorTextDocumentState<Model> = { kind: 'loading' };
	private unwatch: (() => void) | null = null;
	/** The version the next save names; null until a read reported its digest. */
	private version: FileContentVersion | null = null;

	public constructor(options: CodeEditorTextDocumentOptions<Model>) {
		this.options = options;
		this.encoding = options.encoding;
		this.limit = options.limit;
		this.origin = options.origin ?? null;
		this.untitled = options.untitled === true;
		this.writable = options.write !== undefined;
		this.load();
	}

	public readonly getState = (): CodeEditorTextDocumentState<Model> => this.state;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** Open Anyway: decodes binary content as text, or reads past the Client's ceiling. */
	public openAnyway(): void {
		if (this.state.kind === 'binary') {
			this.forceText = true;
		} else if (this.state.kind === 'too-large' && !this.state.lifted) {
			this.limit = LIFTED_LIMIT;
		} else {
			return;
		}
		this.load();
	}

	/** Try Again: reads the file again after a failed read. */
	public retry(): void {
		if (this.state.kind === 'error') this.load();
	}

	/** Whether the file was not found and can be created. */
	public get creatable(): boolean {
		const { options, state } = this;
		return (
			options.createFile !== undefined && state.kind === 'error' && state.error.code === 'not-found'
		);
	}

	/**
	 * Create File: creates the file that was not found, empty, and reads it unless a change on disk
	 * already did; resolves with whether the file is there. A failure takes the place of the missing
	 * file's.
	 */
	public async createFile(): Promise<boolean> {
		const { createFile } = this.options;
		if (createFile === undefined || this.creating || !this.creatable) return false;
		this.creating = true;
		const result = await createFile(this.saveController.signal).catch(
			(): FileResult<unknown> => FAILED_STATE,
		);
		this.creating = false;
		if (this.disposed) return false;
		const there = result.kind === 'ok' || result.error.code === 'exists';
		if (this.state.kind !== 'error') return there;
		if (there) this.load();
		else this.update(result);
		return there;
	}

	/**
	 * Reads the file again after it changed on disk. Shown text stays text, as a resolved VS Code
	 * model does: it reads past the binary check and the Client's ceiling, and its new text goes
	 * into the same model, so the editors keep their view. A failed read keeps the text, as VS Code
	 * keeps a model whose file is missing, and a file that is gone marks it deleted. A placeholder
	 * stays until the read lands, and a load still running starts again, so it reads what changed.
	 * Unsaved edits stay as they are, as VS Code ignores a dirty model's file changes: the document
	 * only asks whether the file is still there. A change during a save waits for the save to end,
	 * and is read then unless edits made meanwhile are unsaved.
	 */
	public reload(): void {
		if (this.disposed) return;
		if (this.state.kind === 'loading') {
			this.load();
			return;
		}
		if (this.state.kind === 'text' && this.writable) {
			if (this.saving !== null) {
				this.reloadAfterSave = true;
				return;
			}
			if (this.state.unsaved) {
				this.check();
				return;
			}
		}
		this.read();
	}

	/** The encoding the file's content suggests, which VS Code's encoding picks list first. */
	public async guessEncoding(signal: AbortSignal): Promise<string | null> {
		const { guessEncoding } = this.options;
		if (guessEncoding === undefined) return null;
		const result = await guessEncoding(signal).catch(() => null);
		return result?.kind === 'ok' ? result.value : null;
	}

	/**
	 * VS Code's Reopen with Encoding: reads the file again, decoding content without a byte order
	 * mark as `encoding`, as every later read does. Shown text takes the new text into its model, as a
	 * reload does. Unsaved edits refuse it unless `discard` drops them, as VS Code asks first, and a
	 * new file's text has nothing to read again; false when refused.
	 */
	public reopenWithEncoding(encoding: string, discard = false): boolean {
		const shown = this.state;
		if (this.disposed || this.untitled) return false;
		if (shown.kind === 'text' && shown.unsaved) {
			if (!discard) return false;
			this.markSaved(shown.model.getAlternativeVersionId());
		}
		this.encoding = encoding;
		this.reload();
		return true;
	}

	/**
	 * VS Code's Save with Encoding up to its save: the text takes `encoding`, with a byte order mark
	 * where `bom` says, and no longer matches the file, so the next save writes it even without edits,
	 * and what reads the file later decodes it so. Until a save does, a revert takes the file's own
	 * encoding again. A new file's text only takes the encoding, as VS Code's untitled file does.
	 */
	public changeEncoding(encoding: string, bom: boolean): void {
		const shown = this.state;
		if (!this.writable || this.disposed || shown.kind !== 'text') return;
		const content = { ...shown.content, bom, encoding };
		if (this.untitled) {
			this.update({ ...shown, content });
			return;
		}
		this.savedAlternative = UNSAVED_ALTERNATIVE;
		this.update({ ...shown, content, unsaved: true });
	}

	/**
	 * Saves the shown text over the file in the encoding and byte order mark it was read with or took
	 * since, and the line ending of its model, unless the document is read only or shows no text.
	 * Without `force` a document without unsaved edits writes nothing, as VS Code's Save All skips it.
	 */
	public save(options: CodeEditorSaveOptions = {}): Promise<CodeEditorSaveOutcome> {
		if (!this.writable || this.disposed || this.state.kind !== 'text') {
			return Promise.resolve(SKIPPED);
		}
		const running = this.saving;
		if (running === null) return this.start(options);
		this.nextSave ??= running.then(() => {
			this.nextSave = null;
			return this.start(options);
		});
		return this.nextSave;
	}

	/**
	 * VS Code's Revert File: drops the unsaved edits and takes the file's text again. A file that is
	 * gone leaves the text as it is, without unsaved edits, as VS Code's revert ignores a missing
	 * file; any other failed read keeps the edits unsaved.
	 */
	public async revert(): Promise<FileResult<null>> {
		const shown = this.state;
		if (!this.writable || this.disposed || shown.kind !== 'text')
			return { kind: 'ok', value: null };
		this.controller?.abort();
		const controller = new AbortController();
		this.controller = controller;
		const before = this.savedAlternative;
		this.markSaved(shown.model.getAlternativeVersionId());
		const result = await this.options
			.read({ encoding: this.encoding, forceText: true, limit: LIFTED_LIMIT }, controller.signal)
			.catch((): FileResult<FileContent> => ({ error: FAILED, kind: 'error' }));
		if (this.disposed || this.controller !== controller || this.state.kind !== 'text') {
			return { kind: 'ok', value: null };
		}
		this.controller = null;
		if (result.kind === 'ok' && result.value.kind === 'text') {
			this.take(this.state, result.value);
			return { kind: 'ok', value: null };
		}
		if (result.kind === 'error' && result.error.code === 'not-found') {
			this.markDeleted(true);
			return { kind: 'ok', value: null };
		}
		this.savedAlternative = before;
		this.followEdits();
		return result.kind === 'error' ? result : { error: FAILED, kind: 'error' };
	}

	/**
	 * Takes text made elsewhere, as a search editor's results are, in the model's line ending and as
	 * one step of the undo stack. It then counts as saved, as a new file's text that nobody typed does,
	 * or as unsaved edits.
	 */
	public accept(text: string, saved: boolean): void {
		const shown = this.state;
		if (this.disposed || shown.kind !== 'text') return;
		this.applying = true;
		try {
			this.options.updateModel(shown.model, { ...shown.content, lineEnding: 'none', text });
		} finally {
			this.applying = false;
		}
		this.savedAlternative = saved ? shown.model.getAlternativeVersionId() : UNSAVED_ALTERNATIVE;
		this.update({ ...shown, unsaved: !saved });
	}

	/** The text its file would keep for the one it shows; null while it shows none. */
	public fileText(): string | null {
		const shown = this.state;
		return shown.kind === 'text' ? this.encoded(shown.model) : null;
	}

	/** Its unsaved text, for another document of the file to take; null without any. */
	public held(): CodeEditorHeldText | null {
		const shown = this.state;
		if (shown.kind !== 'text' || !shown.unsaved) return null;
		const { bom, encoding } = shown.content;
		return {
			bom,
			chosenEncoding: this.encoding ?? null,
			deleted: shown.deleted,
			encoding,
			lineBreak: shown.model.getEOL() === '\r\n' ? 'crlf' : 'lf',
			text: this.encoded(shown.model),
			version: this.version,
		};
	}

	/**
	 * Takes the unsaved text another document of the file held, as VS Code resolves a model from its
	 * backup: it stays unsaved until a save or a revert, and the save names the version it was edited
	 * from, so a file changed since refuses it. Only whether the file is still there is asked.
	 */
	public restore(held: CodeEditorHeldText): void {
		if (this.disposed) return;
		this.controller?.abort();
		this.controller = null;
		this.encoding = held.chosenEncoding ?? undefined;
		const { bom, deleted, encoding, lineBreak } = held;
		const text = this.decoded(held.text);
		const content = { bom, encoding, lineEnding: lineBreak };
		let model: Model;
		if (this.state.kind === 'text') {
			({ model } = this.state);
			this.options.updateModel(model, { ...content, text });
		} else {
			model = this.options.createModel({ ...content, lineEnding: 'none', text }, lineBreak);
		}
		this.version = held.version;
		this.savedAlternative = UNSAVED_ALTERNATIVE;
		if (this.writable) this.watch(model);
		this.update({ content, deleted, kind: 'text', model, unsaved: true });
		this.check();
	}

	/** Whether the person chose not to save the edits it holds, and made none since. */
	public get wasLetGo(): boolean {
		const shown = this.state;
		return shown.kind === 'text' && shown.model.getAlternativeVersionId() === this.letGoAlternative;
	}

	/** The person chose not to save the edits it holds, as the window leaves what it shows. */
	public letGo(): void {
		const shown = this.state;
		if (shown.kind === 'text') this.letGoAlternative = shown.model.getAlternativeVersionId();
	}

	public dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.controller?.abort();
		this.controller = null;
		this.saveController.abort();
		this.unwatch?.();
		this.unwatch = null;
		if (this.state.kind === 'text') this.state.model.dispose();
		this.listeners.clear();
	}

	/** The text to show for the file's. */
	private decoded(text: string): string {
		return this.options.codec?.decode(text) ?? text;
	}

	/** The text the file keeps for the model's. */
	private encoded(model: Model): string {
		const text = model.getValue();
		return this.options.codec?.encode(text) ?? text;
	}

	private load(): void {
		this.update({ kind: 'loading' });
		this.read();
	}

	/** Reads the file, replacing any read still running; the answer settles the document. */
	private read(): void {
		this.controller?.abort();
		const controller = new AbortController();
		this.controller = controller;
		const shown = this.state.kind === 'text' ? this.state : null;
		// Text edited while a reload's read ran keeps the edit; the read changes nothing.
		const edit = shown?.model.getVersionId();
		// A reload that fails keeps the text, and nothing else changes the state.
		const failed = shown === null ? FAILED_STATE : null;
		const settle = (next: () => CodeEditorTextDocumentState<Model> | null): void => {
			// A disposed document, or one that started another read, ignores this answer.
			if (this.disposed || this.controller !== controller) return;
			let state: CodeEditorTextDocumentState<Model> | null;
			try {
				state = next();
			} catch {
				state = failed;
			}
			this.controller = null;
			if (state !== null) this.update(state);
		};
		const { encoding } = this;
		const options =
			shown === null
				? { encoding, forceText: this.forceText, limit: this.limit }
				: { encoding, forceText: true, limit: LIFTED_LIMIT };
		const answer = (result: FileResult<FileContent>, size: number | null): void =>
			settle(() => {
				if (shown === null) return this.settled(result, size);
				if (this.state !== shown || shown.model.getVersionId() !== edit) return null;
				return this.reloaded(shown, result);
			});
		void this.options.read(options, controller.signal).then(
			(result) => {
				const { size } = this.options;
				const tooLarge = result.kind === 'error' && result.error.code === 'too-large';
				if (shown !== null || size === undefined || !tooLarge) {
					answer(result, null);
					return;
				}
				void size(controller.signal).then(
					(bytes) => answer(result, bytes),
					() => answer(result, null),
				);
			},
			() => settle(() => failed),
		);
	}

	/**
	 * Asks whether the file is still there, replacing any read still running; the answer marks the
	 * text deleted or not, unless a save wrote the file meanwhile.
	 */
	private check(): void {
		const { exists } = this.options;
		if (exists === undefined) return;
		this.controller?.abort();
		const controller = new AbortController();
		this.controller = controller;
		const { version } = this;
		const settle = (found: boolean | null): void => {
			// A disposed document, one that started another read, or one whose save took a new
			// version ignores this answer.
			if (this.disposed || this.controller !== controller || this.version !== version) return;
			this.controller = null;
			if (found !== null) this.markDeleted(!found);
		};
		void exists(controller.signal).then(settle, () => settle(null));
	}

	private settled(
		result: FileResult<FileContent>,
		size: number | null,
	): CodeEditorTextDocumentState<Model> {
		if (result.kind === 'error') {
			return result.error.code === 'too-large'
				? { kind: 'too-large', lifted: this.limit === LIFTED_LIMIT, size }
				: { error: result.error, kind: 'error' };
		}
		const content = result.value;
		if (content.kind === 'binary') return { kind: 'binary' };
		// A text read never answers with bytes.
		if (content.kind === 'bytes') return { error: FAILED, kind: 'error' };
		const { bom, encoding, lineEnding, version } = content;
		const text = this.decoded(content.text);
		const model = this.options.createModel({ bom, encoding, lineEnding, text });
		this.version = version.sha256 === null ? null : version;
		this.savedAlternative = model.getAlternativeVersionId();
		if (this.writable) this.watch(model);
		return {
			content: { bom, encoding, lineEnding },
			deleted: false,
			kind: 'text',
			model,
			unsaved: false,
		};
	}

	private reloaded(
		shown: CodeEditorTextState<Model>,
		result: FileResult<FileContent>,
	): CodeEditorTextDocumentState<Model> | null {
		if (result.kind === 'error') {
			const { error } = result;
			if (error.code === 'terminal-closed') return this.unserved(shown, error);
			// A file gone from disk keeps its text, as VS Code's orphaned model does.
			return error.code === 'not-found' && !shown.deleted ? { ...shown, deleted: true } : null;
		}
		// The file is there again, whatever the read found in it.
		const found = shown.deleted ? { ...shown, deleted: false } : null;
		if (result.value.kind !== 'text') return found;
		if (this.writable && (shown.unsaved || this.saving !== null)) return found;
		return this.take(shown, result.value);
	}

	/**
	 * What the text becomes once no terminal serves its file here any more: `error` in its place where
	 * the file holds the same, and otherwise the text, which nothing else keeps.
	 */
	private unserved(
		shown: CodeEditorTextState<Model>,
		error: FileError,
	): CodeEditorTextDocumentState<Model> | null {
		if (shown.unsaved || shown.deleted || this.options.keepsUnserved?.() === true) return null;
		if (this.saving !== null) {
			this.reloadAfterSave = true;
			return null;
		}
		this.unwatch?.();
		this.unwatch = null;
		// The editors that show the model let go of it first.
		setTimeout(() => shown.model.dispose(), 0);
		return { error, kind: 'error' };
	}

	/** Takes a read's text into the shown model, which then matches the file. */
	private take(
		shown: CodeEditorTextState<Model>,
		content: Extract<FileContent, { readonly kind: 'text' }>,
	): CodeEditorTextState<Model> {
		const { bom, encoding, lineEnding, version } = content;
		const text = this.decoded(content.text);
		this.applying = true;
		try {
			this.options.updateModel(shown.model, { bom, encoding, lineEnding, text });
		} finally {
			this.applying = false;
		}
		this.version = version.sha256 === null ? null : version;
		this.savedAlternative = shown.model.getAlternativeVersionId();
		const state: CodeEditorTextState<Model> = {
			content: { bom, encoding, lineEnding },
			deleted: false,
			kind: 'text',
			model: shown.model,
			unsaved: false,
		};
		if (this.state === shown) this.update(state);
		return state;
	}

	/** Follows the model's edits, which leave it unsaved unless they return to the saved text. */
	private watch(model: Model): void {
		this.unwatch?.();
		const subscription = model.onDidChangeContent(() => {
			if (!this.applying) this.followEdits();
		});
		this.unwatch = () => subscription.dispose();
	}

	private followEdits(): void {
		const shown = this.state;
		if (shown.kind !== 'text') return;
		const unsaved = shown.model.getAlternativeVersionId() !== this.savedAlternative;
		if (unsaved !== shown.unsaved) this.update({ ...shown, unsaved });
	}

	private markSaved(alternative: number): void {
		this.savedAlternative = alternative;
		this.followEdits();
	}

	private markDeleted(deleted: boolean): void {
		const shown = this.state;
		if (shown.kind === 'text' && shown.deleted !== deleted) this.update({ ...shown, deleted });
	}

	/** Runs a save as the running one; once the last ends, a change that came meanwhile is read. */
	private start(options: CodeEditorSaveOptions): Promise<CodeEditorSaveOutcome> {
		const save: Promise<CodeEditorSaveOutcome> = this.write(options).then((outcome) => {
			if (this.saving === save && this.nextSave === null) {
				this.saving = null;
				if (this.reloadAfterSave) {
					this.reloadAfterSave = false;
					this.reload();
				}
			}
			return outcome;
		});
		this.saving = save;
		return save;
	}

	private async write(options: CodeEditorSaveOptions): Promise<CodeEditorSaveOutcome> {
		const shown = this.state;
		const { write } = this.options;
		if (this.disposed || shown.kind !== 'text' || write === undefined) return SKIPPED;
		if (options.force !== true && !shown.unsaved) return SKIPPED;
		const { version } = this;
		// A file read without a digest has no version to name; only Overwrite writes over it.
		if (version === null && options.overwrite !== true) return { error: FAILED, kind: 'failed' };
		const { model } = shown;
		const { bom, encoding } = shown.content;
		const edit = model.getVersionId();
		const alternative = model.getAlternativeVersionId();
		const request: Omit<FileWriteRequest, 'path'> = {
			bom,
			encoding,
			precondition: options.overwrite === true || version === null ? 'none' : version,
			requestId: fileRequestId(),
			text: this.encoded(model),
			unlock: options.unlock,
		};
		const { signal } = this.saveController;
		const failed = (): FileResult<FileWritten> => ({ error: FAILED, kind: 'error' });
		let result = await write(request, signal).catch(failed);
		if (this.disposed) return SKIPPED;
		if (result.kind === 'error' && options.rewrite !== undefined) {
			result = (await options.rewrite(request, result.error, signal).catch(failed)) ?? result;
			if (this.disposed) return SKIPPED;
		}
		if (result.kind === 'error') return { error: result.error, kind: 'failed' };
		this.version = result.value.version;
		if (this.encoding !== undefined || !FOUND_ENCODINGS.has(encoding)) this.encoding = encoding;
		// The file now holds the text as it was when the save began, whatever was edited since, and a
		// file that was gone is back.
		if (this.state.kind === 'text' && this.state.model === model) {
			const { content } = this.state;
			// An encoding chosen since is still to be written.
			if (content.bom === bom && content.encoding === encoding) {
				this.markSaved(
					model.getVersionId() === edit ? model.getAlternativeVersionId() : alternative,
				);
			}
			this.markDeleted(false);
		}
		return { kind: 'saved', version: result.value.version };
	}

	private update(state: CodeEditorTextDocumentState<Model>): void {
		this.state = state;
		for (const listener of this.listeners) listener();
	}
}
