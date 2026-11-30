import {
	filePathKey,
	type FileContent,
	type FileContentVersion,
	type FileError,
	type FilePathRules,
	type FileSessionHold,
	type FileUndoElement,
	type FileUndoStep,
} from '../../file-session';
import type {
	FileSearchEditableModel,
	FileSearchOpenDocument,
	FileSearchOpenText,
} from './searchOpenTexts';
import {
	eachFewAtOnce,
	textSearchFiles,
	writeRequestId,
	type TextSearchFiles,
} from './text-search-files';

/** The source the Search view's changes go under on a Workspace's undo stack. */
const TEXT_SEARCH_UNDO_SOURCE = 'search';

/**
 * One replacement in a file's text: where it starts in the text before it, the text it replaced
 * and the text that replaced it.
 */
export type TextReplacement = readonly [offset: number, before: string, after: string];

/** What a replace changed in one file, and where that change stands now. */
export interface TextSearchFileChange {
	/** The encoding the file was read and written in, which an undo reads it in again. */
	readonly encoding: string;
	readonly key: string;
	readonly path: string;
	/** In the order they lie in the file. */
	readonly replacements: readonly TextReplacement[];
	/** The replacements are in the file, since the replace or a redo, and not after an undo. */
	applied: boolean;
	/**
	 * What the disk holds as the change last saved or wrote it: the version, and whether it holds the
	 * replacements; null where no such write is known.
	 */
	disk: { readonly applied: boolean; readonly version: FileContentVersion } | null;
	/**
	 * The model the change was last made or taken back in, at its version then; null once the change
	 * went through the disk.
	 */
	model: { readonly alternative: number; readonly model: FileSearchEditableModel } | null;
}

/** VS Code's question before undoing a change across files, and its warning when it cannot. */
export interface TextSearchUndoPrompt {
	/** Asks whether to undo in every one of `files` files, in this file alone, or not at all. */
	ask(files: number, signal: AbortSignal): Promise<'all' | 'cancel' | 'file'>;
	/** Says that the change is undone in this file alone because these files changed since. */
	changed(paths: readonly string[]): void;
}

/** Where one file stands for an undo or a redo: how it can be taken, or why it cannot. */
type FileStanding =
	| { readonly kind: 'changed' }
	| {
			readonly content: Extract<FileContent, { readonly kind: 'text' }>;
			readonly kind: 'disk';
			readonly version: FileContentVersion;
	  }
	| { readonly document: FileSearchOpenDocument; readonly kind: 'model' }
	| { readonly error: FileError; readonly kind: 'failed' };

type Direction = 'redo' | 'undo';

const CHANGED: FileStanding = { kind: 'changed' };
const CONTENT_NEWER: FileError = { code: 'content-newer' };
const UNAVAILABLE: FileError = { code: 'unavailable' };

interface TextSearchReplaceUndoOptions {
	readonly changes: readonly TextSearchFileChange[];
	/** Holds the Workspace's file session, which the search that replaced may have closed since. */
	readonly hold: () => FileSessionHold | null;
	readonly label: string;
	/** The open tabs' text of the Workspace as they are now. */
	readonly openTexts: () => readonly FileSearchOpenText[];
	readonly rules: FilePathRules;
}

/** The text with a change's replacements taken back, or made again. */
function steppedText(
	text: string,
	replacements: readonly TextReplacement[],
	undo: boolean,
): string {
	let result = '';
	let last = 0;
	// The text after the change has each replacement where those before it moved it.
	let shift = 0;
	for (const [offset, before, after] of replacements) {
		const at = undo ? offset + shift : offset;
		result += text.slice(last, at) + (undo ? before : after);
		last = at + (undo ? after : before).length;
		shift += after.length - before.length;
	}
	return result + text.slice(last);
}

/**
 * A replace's change on a Workspace's undo stack, VS Code's workspace element for a bulk text edit.
 * Each file undoes where its change stands: in the open tab's model it was made in, while that model
 * is still at the change, by the model's own Undo, which leaves the edit unsaved as VS Code's does;
 * otherwise on the disk, while the file still holds what the change wrote and no tab holds edits of
 * it, by writing the text back. A file's editor takes it back with its Undo, which asks first whether
 * to undo in every file, and undoes in its file alone once another changed since or the person
 * answers Undo this File, as VS Code splits the element; a file taken back alone leaves it.
 */
export class TextSearchReplaceUndo implements FileUndoElement {
	readonly confirmBeforeUndo = false;
	readonly label: string;
	readonly source = TEXT_SEARCH_UNDO_SOURCE;
	#changes: readonly TextSearchFileChange[];
	readonly #options: TextSearchReplaceUndoOptions;
	/** Each file undoes alone, as after VS Code splits the element. */
	#split = false;

	constructor(options: TextSearchReplaceUndoOptions) {
		this.#changes = options.changes;
		this.#options = options;
		this.label = options.label;
	}

	get resources(): readonly string[] {
		return this.#changes.map(({ key }) => key);
	}

	/**
	 * Whether the editor of the file with `key`, showing `model`, takes this change back with its
	 * Undo: the model the change was made in, still at the change, or a tab opened on the file since,
	 * which shows what the disk holds while it is unedited.
	 */
	claims(key: string, model: FileSearchEditableModel, unsaved: boolean): boolean {
		const change = this.#changes.find((each) => each.key === key);
		if (change?.applied !== true) return false;
		const made = change.model;
		if (made !== null && made.model === model) {
			return model.getAlternativeVersionId() === made.alternative;
		}
		return change.disk?.applied === true && !unsaved && !model.canUndo();
	}

	undo(signal: AbortSignal): Promise<FileError | null> {
		return this.#everywhere('undo', signal);
	}

	redo(signal: AbortSignal): Promise<FileError | null> {
		return this.#everywhere('redo', signal);
	}

	/**
	 * The editor of the file with `key` takes the change back, as VS Code's undo service does for a
	 * workspace element: in every file once the person agrees and none changed since, else in this
	 * one alone. `newest` says whether the change is still the newest one to undo of a file.
	 */
	async undoInEditor(
		key: string,
		newest: (key: string) => boolean,
		prompt: TextSearchUndoPrompt,
		signal: AbortSignal,
	): Promise<FileUndoStep> {
		const hold = this.#options.hold();
		if (hold === null) return UNAVAILABLE;
		try {
			const files = textSearchFiles(hold.session.content, hold.session.remote);
			if (this.#split || this.#changes.length < 2) return await this.#alone(key, files, signal);
			let ready = await this.#ready(key, newest, prompt, files, signal);
			if (!Array.isArray(ready)) return ready;
			const answer = await prompt.ask(this.#changes.length, signal);
			if (answer === 'cancel') return 'declined';
			if (answer === 'file') {
				this.#split = true;
				return await this.#alone(key, files, signal);
			}
			// What changed while the question showed splits the change as before.
			ready = await this.#ready(key, newest, prompt, files, signal);
			if (!Array.isArray(ready)) return ready;
			return (await this.#take('undo', ready, files, signal)) ?? 'whole';
		} finally {
			hold.release();
		}
	}

	/**
	 * Where every file stands while all can be taken back together. Otherwise the change splits and
	 * is taken back in the file with `key` alone, saying which files changed, unless a file could
	 * not be read or that file itself changed.
	 */
	async #ready(
		key: string,
		newest: (key: string) => boolean,
		prompt: TextSearchUndoPrompt,
		files: TextSearchFiles,
		signal: AbortSignal,
	): Promise<FileStanding[] | FileUndoStep> {
		const standings = await this.#stand('undo', newest, files, signal);
		const changed: string[] = [];
		for (const [index, standing] of standings.entries()) {
			const change = this.#changes[index];
			if (standing.kind === 'failed') return standing.error;
			if (standing.kind !== 'changed' || change === undefined) continue;
			if (change.key === key) return CONTENT_NEWER;
			changed.push(change.path);
		}
		if (changed.length === 0) return standings;
		this.#split = true;
		prompt.changed(changed);
		return this.#alone(key, files, signal);
	}

	/** Takes the change back in the file with `key` alone, which then leaves it. */
	async #alone(key: string, files: TextSearchFiles, signal: AbortSignal): Promise<FileUndoStep> {
		const change = this.#changes.find((each) => each.key === key);
		if (change === undefined) return 'part';
		const standing = await this.#standing(change, 'undo', this.#open(), files, signal);
		const error = await this.#step(change, standing, 'undo', files, signal);
		if (error === null) this.#changes = this.#changes.filter((each) => each !== change);
		return error ?? 'part';
	}

	async #everywhere(direction: Direction, signal: AbortSignal): Promise<FileError | null> {
		const hold = this.#options.hold();
		if (hold === null) return UNAVAILABLE;
		try {
			const files = textSearchFiles(hold.session.content, hold.session.remote);
			const standings = await this.#stand(direction, () => true, files, signal);
			for (const standing of standings) {
				if (standing.kind === 'failed') return standing.error;
				if (standing.kind === 'changed') return CONTENT_NEWER;
			}
			return await this.#take(direction, standings, files, signal);
		} finally {
			hold.release();
		}
	}

	#open(): ReadonlyMap<string, FileSearchOpenText> {
		const { rules } = this.#options;
		return new Map(
			this.#options.openTexts().map((text) => [filePathKey(text.resource.path, rules), text]),
		);
	}

	/** Where every file stands, in the order of the changes; a file not read stands changed. */
	async #stand(
		direction: Direction,
		newest: (key: string) => boolean,
		files: TextSearchFiles,
		signal: AbortSignal,
	): Promise<FileStanding[]> {
		const open = this.#open();
		const standings = await eachFewAtOnce(
			this.#changes,
			(change) =>
				newest(change.key)
					? this.#standing(change, direction, open, files, signal)
					: Promise.resolve(CHANGED),
			signal,
		);
		return standings.map((standing) => standing ?? CHANGED);
	}

	async #standing(
		change: TextSearchFileChange,
		direction: Direction,
		open: ReadonlyMap<string, FileSearchOpenText>,
		files: TextSearchFiles,
		signal: AbortSignal,
	): Promise<FileStanding> {
		if (change.applied !== (direction === 'undo')) return CHANGED;
		const document = open.get(change.key)?.document;
		const made = change.model;
		if (document !== undefined && document !== null && document.model === made?.model) {
			return made.model.getAlternativeVersionId() === made.alternative
				? { document, kind: 'model' }
				: CHANGED;
		}
		// A tab holding edits of its own, or one that cannot save, keeps the file as it is.
		if (document === null || document?.unsaved === true) return CHANGED;
		const written = change.disk;
		if (written?.applied !== change.applied) return CHANGED;
		const read = await files.content.read(
			{ encoding: change.encoding, limit: files.limit, mode: 'text', path: change.path },
			signal,
		);
		if (read.kind === 'error') {
			return read.error.code === 'not-found' ? CHANGED : { error: read.error, kind: 'failed' };
		}
		const found = read.value;
		const { sha256 } = written.version;
		if (
			found.kind !== 'text' ||
			found.changed ||
			sha256 === null ||
			found.version.sha256 !== sha256
		) {
			return CHANGED;
		}
		return { content: found, kind: 'disk', version: { ...found.version, sha256 } };
	}

	/** Takes back, or makes again, every file where it stands; why the first that could not failed. */
	async #take(
		direction: Direction,
		standings: readonly FileStanding[],
		files: TextSearchFiles,
		signal: AbortSignal,
	): Promise<FileError | null> {
		const steps = this.#changes.map((change, index) => ({
			change,
			standing: standings[index] ?? CHANGED,
		}));
		const errors = await eachFewAtOnce(
			steps,
			({ change, standing }) => this.#step(change, standing, direction, files, signal),
			signal,
		);
		if (signal.aborted) return { code: 'cancelled' };
		return errors.find((error) => error !== null && error !== undefined) ?? null;
	}

	async #step(
		change: TextSearchFileChange,
		standing: FileStanding,
		direction: Direction,
		files: TextSearchFiles,
		signal: AbortSignal,
	): Promise<FileError | null> {
		const undo = direction === 'undo';
		switch (standing.kind) {
			case 'changed':
				return CONTENT_NEWER;
			case 'failed':
				return standing.error;
			case 'model': {
				// The disk keeps what it holds, which a redo in the model returns to.
				const { model } = standing.document;
				await (undo ? model.undo() : model.redo());
				change.applied = !undo;
				change.model = { alternative: model.getAlternativeVersionId(), model };
				return null;
			}
			case 'disk': {
				const found = standing.content;
				const written = await files.content.write(
					{
						bom: found.bom,
						encoding: found.encoding,
						path: change.path,
						precondition: standing.version,
						requestId: writeRequestId(),
						text: steppedText(found.text, change.replacements, undo),
					},
					signal,
				);
				if (written.kind === 'error') return written.error;
				change.applied = !undo;
				change.model = null;
				// Characters the encoding cannot hold were written as `?`, so the text no longer lines up.
				change.disk =
					written.value.replaced > 0 ? null : { applied: !undo, version: written.value.version };
				return null;
			}
		}
	}
}
