import {
	filePathKey,
	fileRequestId,
	isFilePathWithin,
	readFilePathRules,
	type FileChange,
	type FileContent,
	type FileError,
	type FileGrantSource,
	type FilePathRules,
	type FileResource,
	type FileResult,
	type FileRootEvent,
	type FileTreePort,
	type FileWorkspaceSession,
	type FileWritten,
	type GitPort,
	type GitSummaryEvent,
} from '../file-session';
import type { CodeEditorTextRange } from './code-editor-text-handle';
import {
	CodeEditorTextDocument,
	type CodeEditorTextCodec,
	type CodeEditorTextContent,
	type CodeEditorTextDocumentOptions,
	type CodeEditorTextModel,
} from './CodeEditorTextDocument';
import { codedViewStateKey } from './codedViewStateKey';
import { CodeEditorViewStates } from './CodeEditorViewStates';
import type { CodeEditorMultiDiffViewState } from './components/code-editor-multi-diff-view/MultiDiffController';
import { FileBytesDocument } from './FileBytesDocument';
import { GitOutputLog } from './GitOutputLog';
import { ImagePreviewDocument } from './ImagePreviewDocument';
import type { ImageViewerViewState } from './ImageViewer';
import { imagePreviewMimeType } from './imagePreviewMimeType';
import { MediaPreviewDocument } from './MediaPreviewDocument';
import { mediaPreviewMimeType } from './media-preview-mime-type';
import {
	acceptedMergeConflicts,
	comparedMergeConflicts,
	mergeConflicts,
	mergeConflictText,
	type MergeConflictSide,
} from './merge-conflicts';
import type { CodeEditorSearchHighlights } from './highlightSearchResults';

const MEBIBYTE = 1024 * 1024;

/**
 * VS Code's `workbench.editorLargeFileConfirmation`: a file on this computer opens up to 1024 MB
 * before it asks, one on another machine up to 10 MB, as in a VS Code remote window.
 */
const LOCAL_LIMIT = 1024 * MEBIBYTE;
const REMOTE_LIMIT = 10 * MEBIBYTE;

/** The image preview reads the whole file, as VS Code's does; the backend keeps its own ceiling. */
const IMAGE_LIMIT = Number.MAX_SAFE_INTEGER;

/** A video or a PDF on this computer asks sooner than text does: its preview holds the whole file. */
const LOCAL_MEDIA_LIMIT = 256 * MEBIBYTE;

/** A file that another one's preview takes in stands in that preview whole, so a larger one is left out. */
const BYTES_LIMIT = 16 * MEBIBYTE;

/** What names the document of Git's output, and VS Code's language for a log with it. */
const GIT_OUTPUT_PATH = 'Git Output.log';
/** How long after a read of Git's output ends the next one starts. */
const GIT_OUTPUT_INTERVAL_MS = 1000;

/** The content of a side a change does not have, as VS Code's multi-diff shows an added file's. */
const EMPTY: FileResult<FileContent> = {
	kind: 'ok',
	value: {
		bom: false,
		changed: false,
		encoding: 'utf8',
		kind: 'text',
		lineEnding: 'none',
		text: '',
		version: { mtimeMs: 0, sha256: null, size: 0 },
	},
};

/** A new file has no file of its own to write; Save As writes one. */
const UNTITLED_WRITE: FileResult<FileWritten> = {
	error: { code: 'invalid-request' },
	kind: 'error',
};

/** A version that Git reads only once the session shows its repository again. */
const REPOSITORY_CLOSED: FileResult<never> = {
	error: { code: 'repository-closed' },
	kind: 'error',
};

/** How a grant is refused where no file is found at the path, though an earlier version had one. */
const WITHOUT_FILE: ReadonlySet<FileError['code']> = new Set([
	'is-directory',
	'not-directory',
	'not-found',
	'permission-denied',
]);

/**
 * Whether Git could not start in the repository's folder, as after a worktree was removed. On Unix
 * that looks as though no Git were installed.
 */
function isWithoutFolder({ code, reason }: FileError): boolean {
	return code === 'failed' || reason === 'git-missing';
}

/** A hold on the Workspace's file session, which stays open while any hold does. */
export interface CodeEditorFileSessionLease {
	readonly session: FileWorkspaceSession;
	/** Ends this hold; releasing it again does nothing. */
	release(): void;
}

/** How lines typed into text without a break end. */
interface CodeEditorNewLineBreaks {
	/** The line break the text was held with, where it was. */
	readonly held: 'crlf' | 'lf' | undefined;
	/** The machine's, as VS Code's `files.eol` `auto` gives it. */
	readonly machine: 'crlf' | 'lf';
}

/** How the documents make and refresh the models of the text they read. */
interface CodeEditorFileModels<Model> {
	/**
	 * Creates the model for a file's text, in the language its path selects; text without a line break
	 * takes the held one, or else its language's or the machine's. With an `undoKey`, its undo stack
	 * outlives it, and the next model under that key takes it back where its text is the same.
	 */
	create(
		content: CodeEditorTextContent,
		path: string,
		lineBreaks: CodeEditorNewLineBreaks,
		undoKey: string | undefined,
	): Model;
	/** The name a new file called `name` is saved under, as the model's language suggests it. */
	fileName(model: Model, name: string): string;
	/** Highlights a search's matches in the model, in place of those highlighted before; null for none. */
	highlight(model: Model, highlights: CodeEditorSearchHighlights | null): void;
	/** Marks ranges of the model as matches, in place of those marked before. */
	mark(model: Model, ranges: readonly CodeEditorTextRange[]): void;
	/** The ranges marked as matches, where edits have moved them. */
	marked(model: Model): readonly CodeEditorTextRange[];
	/** Takes a reload's text into the model. */
	update(model: Model, content: CodeEditorTextContent): void;
}

interface CodeEditorFileDocumentsOptions<Model> {
	/** Holds the session that serves the files now; the documents hold it while any is open. */
	readonly lease: () => CodeEditorFileSessionLease;
	readonly models: CodeEditorFileModels<Model>;
}

/** How a file opens. */
interface CodeEditorFileOpenOptions {
	/**
	 * How the file keeps the text shown, as a search editor's does: its document is one of its own,
	 * apart from the one that shows the file's text as it is.
	 */
	readonly codec?: CodeEditorTextCodec | undefined;
	/**
	 * The encoding a Save As wrote it in, which a text document that opens with this hold first
	 * reads it in, as VS Code's Save As gives the new file the encoding of the one saved.
	 */
	readonly encoding?: string | undefined;
	/** The gesture that opened it, which the backend admits it by. */
	readonly source: FileGrantSource;
	/**
	 * Opens it as text whatever its name, as Open in Text Editor does; otherwise an image opens in the
	 * image preview, and a video or a PDF in its own.
	 */
	readonly text: boolean;
}

/** What a file's document holds for what shows it: its image, its video or pages, or its text. */
type CodeEditorFileKind = 'image' | 'media' | 'text';

/** How a file's document is made. */
interface CodeEditorFileCreateOptions {
	/** How the file keeps its text, where it holds more than its editor shows. */
	readonly codec?: CodeEditorTextCodec | undefined;
	/** A text document saves where this is set and the session has the edit capability. */
	readonly editable?: boolean;
	readonly encoding?: string | undefined;
	/** The entry of the file's local history it shows instead of what the disk holds now. */
	readonly history?: string;
	/** What a text document that saves keeps its undo stack under while its file is closed. */
	readonly undoKey?: string | undefined;
}

interface CodeEditorFileHoldBase {
	/** The key the file's view state is kept under. */
	readonly viewStateKey: string;
	/** Ends this hold; releasing it again does nothing. */
	release(): void;
}

/** One holder's share of a file's document, and where its editor was left. */
export type CodeEditorFileHold<
	Model extends CodeEditorTextModel,
	TextViewState,
> = CodeEditorFileHoldBase &
	(
		| {
				readonly document: ImagePreviewDocument;
				readonly kind: 'image';
				readonly viewStates: CodeEditorViewStates<ImageViewerViewState>;
		  }
		| { readonly document: MediaPreviewDocument; readonly kind: 'media' }
		| {
				readonly document: CodeEditorTextDocument<Model>;
				readonly kind: 'text';
				readonly viewStates: CodeEditorViewStates<TextViewState>;
		  }
	);

/** A file's version in Git, as VS Code's Git names a `git:` resource. */
interface CodeEditorGitVersion {
	/**
	 * The encoding its content without a byte order mark is read in, as VS Code's Quick Diff reads a
	 * version in its file's; found out when absent.
	 */
	readonly encoding?: string | undefined;
	/** `HEAD`, `index`, or a commit's whole hash, whose versions never change. */
	readonly ref: string;
	/** The repository's toplevel path, which names it to Git. */
	readonly repository: string;
	readonly resource: FileResource;
}

/** One holder's share of a text document that no file's tab shows, such as a version in Git. */
export interface CodeEditorTextHold<Model extends CodeEditorTextModel> {
	readonly document: CodeEditorTextDocument<Model>;
	/** Ends this hold; releasing it again does nothing. */
	release(): void;
}

/** One holder's share of the bytes of a file that another one's preview takes in. */
export interface CodeEditorBytesHold {
	readonly document: FileBytesDocument;
	/** Ends this hold; releasing it again does nothing. */
	release(): void;
}

/** Text a document makes from a file's text, made again whenever either may have changed. */
interface CodeEditorDerivedText {
	/** The document's text made from the file's; null keeps the text it shows, or shows the file's. */
	readonly derive: (text: string) => string | null;
	/** Calls `listener` whenever what `derive` makes may have changed; the returned call stops. */
	readonly subscribe: (listener: () => void) => () => void;
}

/** A derived document's read while the file it is made from shows no text. */
const UNDERIVED: FileResult<FileContent> = { error: { code: 'failed' }, kind: 'error' };
/** What a derived document's text comes with: no file of its own, so no encoding or version. */
const DERIVED = {
	bom: false,
	changed: false,
	encoding: 'utf8',
	kind: 'text',
	version: { mtimeMs: 0, sha256: null, size: 0 },
} as const;

/** What several holders share. */
interface SharedEntry {
	holders: number;
}

/** The document of Git's output and the holds on it. */
interface GitOutputEntry<Model extends CodeEditorTextModel> extends SharedEntry {
	readonly document: CodeEditorTextDocument<Model>;
	/** Reads the log on, and shows what it holds that the document does not. */
	readonly follow: (signal: AbortSignal) => Promise<void>;
}

/** A new file's document and the holds on it. */
interface UntitledEntry<Model extends CodeEditorTextModel> extends SharedEntry {
	readonly document: CodeEditorTextDocument<Model>;
}

/** A version's document and the holds on it. */
interface VersionEntry<Model extends CodeEditorTextModel> extends SharedEntry {
	/** Whether it is a commit's, which the repository's status does not move on from. */
	readonly commit: boolean;
	readonly document: CodeEditorTextDocument<Model>;
	readonly repository: string;
}

type FileDocument<Model extends CodeEditorTextModel> =
	| { readonly document: FileBytesDocument; readonly kind: 'bytes' }
	| { readonly document: ImagePreviewDocument; readonly kind: 'image' }
	| { readonly document: MediaPreviewDocument; readonly kind: 'media' }
	| { readonly document: CodeEditorTextDocument<Model>; readonly kind: 'text' };

/** A document and the holds on it. */
type DocumentEntry<Model extends CodeEditorTextModel> = FileDocument<Model> &
	SharedEntry & {
		/** Whether it shows what the disk holds now, rather than what the file's local history kept. */
		readonly current: boolean;
		readonly resource: FileResource;
	};

/** A file some document shows, granted to the session while any does. */
interface OpenedFile {
	/** Gives up the grant asked for last, while it is still asked for. */
	grant: AbortController;
	/** Settles once that grant does, given or not; a read waits for it, so it may pass the root. */
	granted: Promise<void>;
	/** Whether the backend holds the grant, which closing the file gives back. */
	held: boolean;
	readonly path: string;
	shownIn: number;
}

/**
 * One Workspace's files as the overlay's tabs show them: each file's text, image or media document,
 * and the bytes of one that another's preview takes in, shared by every holder that shows it in the
 * same editor, and where each file's editors were left. A file
 * is granted while a document shows it, so its changes reach the documents, which read it again on
 * a change to it, to a folder above it that is added or deleted, a rescan at or above it, and the
 * snapshot that ends a gap in the stream. Versions of files in Git, which the diffs of Source
 * Control's changes show, are read again whenever their repository's status moves on, as VS Code
 * reads its `git:` documents again on every change to the repository; a commit's version and what a
 * file's local history kept never change. The session is held while any document is open, and
 * another may take its place while they are, as `move` says.
 */
export class CodeEditorFileDocuments<
	Model extends CodeEditorTextModel,
	TextViewState,
	DiffViewState = unknown,
> {
	/** By the tab that shows the diff, which VS Code keeps each diff editor's view state by. */
	public readonly diffViewStates = new CodeEditorViewStates<DiffViewState>();
	public readonly imageViewStates = new CodeEditorViewStates<ImageViewerViewState>();
	/** By the tab that shows the list. */
	public readonly multiDiffViewStates = new CodeEditorViewStates<CodeEditorMultiDiffViewState>();
	public readonly textViewStates = new CodeEditorViewStates<TextViewState>();
	private disposed = false;
	private readonly documents = new Map<string, DocumentEntry<Model>>();
	/** By the file's key. */
	private readonly files = new Map<string, OpenedFile>();
	/** Git's output, by the one name it has. */
	private readonly gitOutputs = new Map<string, GitOutputEntry<Model>>();
	private lease: CodeEditorFileSessionLease | null = null;
	private readonly options: CodeEditorFileDocumentsOptions<Model>;
	/**
	 * Each repository's status revision the versions were last read at; null while the session's Git
	 * no longer lists the repository.
	 */
	private readonly revisions = new Map<string, number | null>();
	private rules: FilePathRules | null = null;
	/** Records were lost since the last snapshot, so the next one reads every file again. */
	private stale = false;
	/** New files, by name, which hold the session for its line ending. */
	private readonly untitled = new Map<string, UntitledEntry<Model>>();
	private unfollow: (() => void) | null = null;
	private unfollowGit: (() => void) | null = null;
	/** The repositories the session's Git does not list, whose versions were read all the same. */
	private readonly unlisted = new Set<string>();
	/** By the reference, the encoding asked for and the file's key. */
	private readonly versions = new Map<string, VersionEntry<Model>>();
	/** What still writes files, whose session a move leaves only once it ended. */
	private readonly writes = new Set<Promise<unknown>>();

	public constructor(options: CodeEditorFileDocumentsOptions<Model>) {
		this.options = options;
	}

	/** Holds a file's document, opening it with the first hold; disposed documents open nothing. */
	public open(
		resource: FileResource,
		options: CodeEditorFileOpenOptions,
	): CodeEditorFileHold<Model, TextViewState> {
		if (this.disposed) throw new Error('The file documents were disposed of.');
		const { codec } = options;
		const kind = options.text ? 'text' : fileKind(resource.path);
		const id = codec === undefined ? `${kind}:${resource.key}` : codedViewStateKey(resource.key);
		const { entry: held, release } = this.takeDocument(id, () =>
			this.create(kind, resource, options.source, {
				codec,
				editable: true,
				encoding: options.encoding,
				// VS Code keeps none for a search editor's results.
				undoKey: codec === undefined ? id : undefined,
			}),
		);
		const hold = { release, viewStateKey: codec === undefined ? resource.key : id };
		switch (held.kind) {
			case 'bytes':
				release();
				throw new Error('A file opened for an editor opened as bytes.');
			case 'image':
				return {
					...hold,
					document: held.document,
					kind: 'image',
					viewStates: this.imageViewStates,
				};
			case 'media':
				return { ...hold, document: held.document, kind: 'media' };
			case 'text':
				return { ...hold, document: held.document, kind: 'text', viewStates: this.textViewStates };
		}
	}

	/**
	 * Holds the bytes of a file that another one's preview takes in, such as a page's stylesheet,
	 * reading it with the first hold and again as it changes; disposed documents open nothing.
	 */
	public openBytes(resource: FileResource): CodeEditorBytesHold {
		if (this.disposed) throw new Error('The file documents were disposed of.');
		const { entry, release } = this.takeDocument(`bytes:${resource.key}`, () =>
			this.create('bytes', resource, 'tree', {}),
		);
		if (entry.kind === 'bytes') return { document: entry.document, release };
		release();
		throw new Error('A file opened as bytes opened for an editor.');
	}

	/**
	 * Holds a file's content on disk as a read-only text document apart from the one its editors
	 * share, opening it with the first hold, as VS Code's save conflict compares the file with the
	 * editor's text. It reads the file again as the file changes; disposed documents open nothing.
	 */
	public openDisk(resource: FileResource): CodeEditorTextHold<Model> {
		if (this.disposed) throw new Error('The file documents were disposed of.');
		return this.takeText(`disk:${resource.key}`, resource, {});
	}

	/**
	 * Holds a file's content as an entry of its local history kept it, as a read-only text document,
	 * opening it with the first hold, as VS Code shows a `vscode-local-history:` resource; disposed
	 * documents open nothing.
	 */
	public openHistory(resource: FileResource, entry: string): CodeEditorTextHold<Model> {
		if (this.disposed) throw new Error('The file documents were disposed of.');
		return this.takeText(`history:${entry}:${resource.key}`, resource, { history: entry });
	}

	/**
	 * Holds a file's version in Git as a read-only text document, opening it with the first hold, as
	 * VS Code shows a `git:` resource; disposed documents open nothing.
	 */
	public openVersion(version: CodeEditorGitVersion): CodeEditorTextHold<Model> {
		if (this.disposed) throw new Error('The file documents were disposed of.');
		const { encoding, ref, repository, resource } = version;
		const { entry, release } = this.take(
			this.versions,
			`${ref}:${encoding ?? ''}:${resource.key}`,
			() => {
				const lease = this.hold();
				this.unfollowGit ??= lease.session.git.subscribe((event) => this.followGit(event));
				const { path } = resource;
				return {
					commit: /^[0-9a-f]+$/u.test(ref),
					document: this.textDocument(
						path,
						(options, signal) =>
							this.showVersion(
								this.served(lease),
								{ ...options, mode: 'text', path, ref, repository },
								signal,
							),
						{ origin: { path, version: { ref, repository } } },
						encoding,
					),
					holders: 0,
					repository,
				};
			},
			({ document }) => this.closeText(document),
		);
		return { document: entry.document, release };
	}

	/**
	 * Holds what the Workspace's Git ran and wrote as a read-only text document, opening it with the
	 * first hold, as VS Code shows Git's output; disposed documents open nothing.
	 */
	public openGitOutput(): CodeEditorFileHold<Model, TextViewState> {
		if (this.disposed) throw new Error('The file documents were disposed of.');
		const { entry, release } = this.take(
			this.gitOutputs,
			GIT_OUTPUT_PATH,
			() => this.createGitOutput(),
			({ document }) => this.closeText(document),
		);
		return {
			document: entry.document,
			kind: 'text',
			release,
			viewStateKey: GIT_OUTPUT_PATH,
			viewStates: this.textViewStates,
		};
	}

	/**
	 * Keeps the document of Git's output up with it, reading on a second after each read ends; the
	 * returned call stops. Nothing while no one holds the document.
	 */
	public followGitOutput(): () => void {
		const entry = this.gitOutputs.get(GIT_OUTPUT_PATH);
		if (entry === undefined) return () => undefined;
		const controller = new AbortController();
		const { signal } = controller;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const readOn = async (): Promise<void> => {
			await entry.follow(signal);
			if (!signal.aborted) timer = setTimeout(() => void readOn(), GIT_OUTPUT_INTERVAL_MS);
		};
		void readOn();
		return () => {
			controller.abort();
			clearTimeout(timer);
		};
	}

	/**
	 * Holds a read-only text document of its own whose text `derived` makes from the file's text, as
	 * VS Code's replace preview is made from the file's model: made again as the file's text changes
	 * or `derived` tells of a change, and taken into the same model, so the editors keep their view.
	 * It holds the file's text document while it lives, and releasing it disposes of it.
	 */
	public openDerived(
		resource: FileResource,
		derived: CodeEditorDerivedText,
	): CodeEditorTextHold<Model> {
		const source = this.open(resource, { source: 'restored', text: true });
		if (source.kind !== 'text') {
			source.release();
			throw new Error('A file opened as text opened in the image preview.');
		}
		const file = source.document;
		let shown: CodeEditorTextDocument<Model> | null = null;
		const shownText = (): string | null => {
			const state = shown?.getState();
			return state?.kind === 'text' ? state.model.getValue() : null;
		};
		// The text a remake just made, which the read it starts takes rather than make it again.
		let remade: string | null = null;
		// Null while the file is still loading, which the read waits out.
		const make = (): FileResult<FileContent> | null => {
			const state = file.getState();
			if (state.kind === 'loading') return null;
			if (state.kind !== 'text') return UNDERIVED;
			const text = state.model.getValue();
			const lineEnding = state.model.getEOL() === '\r\n' ? 'crlf' : 'lf';
			const made = remade ?? derived.derive(text) ?? shownText() ?? text;
			return { kind: 'ok', value: { ...DERIVED, lineEnding, text: made } };
		};
		const document = this.textDocument(
			resource.path,
			(_options, signal) =>
				new Promise((resolve) => {
					const made = make();
					if (made !== null) {
						resolve(made);
						return;
					}
					const stop = file.subscribe(() => {
						const later = make();
						if (later === null) return;
						stop();
						resolve(later);
					});
					signal.addEventListener('abort', stop, { once: true });
				}),
		);
		shown = document;
		const remake = (): void => {
			const state = file.getState();
			if (state.kind !== 'text') return;
			const made = derived.derive(state.model.getValue());
			if (made === null || made === shownText()) return;
			// A reload starts its read at once, which takes the text.
			remade = made;
			document.reload();
			remade = null;
		};
		// The file's model, whose edits make the text again; a new one replaces it as the file loads.
		let watched: { readonly model: Model; readonly stop: () => void } | null = null;
		const follow = (): void => {
			const state = file.getState();
			const model = state.kind === 'text' ? state.model : null;
			if (watched?.model === model) return;
			watched?.stop();
			watched = null;
			if (model === null) return;
			const listener = model.onDidChangeContent(remake);
			watched = { model, stop: () => listener.dispose() };
			remake();
		};
		const unfollowFile = file.subscribe(follow);
		follow();
		const unfollowDerived = derived.subscribe(remake);
		let released = false;
		return {
			document,
			release: () => {
				if (released) return;
				released = true;
				unfollowDerived();
				unfollowFile();
				watched?.stop();
				document.dispose();
				source.release();
			},
		};
	}

	/**
	 * Holds a read-only text document of its own with a side of each merge conflict of the file's text
	 * in its place, as VS Code's Compare Changes shows either side, made again as the text changes.
	 */
	public openConflictSide(
		resource: FileResource,
		side: MergeConflictSide,
	): CodeEditorTextHold<Model> {
		return this.openDerived(resource, {
			derive: (value) => {
				const text = mergeConflictText(value);
				return comparedMergeConflicts(text, mergeConflicts(text.lines), side);
			},
			subscribe: () => () => undefined,
		});
	}

	/**
	 * Accepts a side of every merge conflict in a document's text once it shows its text, as one step
	 * of its undo stack that stays unsaved. A document that shows none, and text without conflicts,
	 * stay as they are.
	 */
	public acceptConflicts(document: CodeEditorTextDocument<Model>, side: MergeConflictSide): void {
		const accept = (): boolean => {
			const state = document.getState();
			if (state.kind === 'loading') return false;
			if (state.kind !== 'text' || !document.writable) return true;
			const { content, model } = state;
			const text = mergeConflictText(model.getValue());
			const conflicts = mergeConflicts(text.lines);
			if (conflicts.length === 0) return true;
			const accepted = acceptedMergeConflicts(text, conflicts, side);
			const lineEnding = text.lineBreak === '\r\n' ? 'crlf' : 'lf';
			this.options.models.update(model, { ...content, lineEnding, text: accepted });
			return true;
		};
		if (accept()) return;
		const stop = document.subscribe(() => {
			if (accept()) stop();
		});
	}

	/**
	 * An empty text document of its own, for the side a change does not have, as VS Code's multi-diff
	 * compares an added file with nothing; it holds no session, and releasing it disposes of it.
	 */
	public openEmpty(path: string): CodeEditorTextHold<Model> {
		const document = this.textDocument(path, () => Promise.resolve(EMPTY));
		return { document, release: () => document.dispose() };
	}

	/**
	 * Holds a new file's text document, which no file holds until Save As writes one, as VS Code's
	 * untitled text model: it starts empty, in the line ending of the Workspace's machine, and its text
	 * is unsaved while it holds any. The file Save As writes keeps the text as `codec` has it. It
	 * writes nothing itself, and its holders share it by its name; disposed documents open nothing.
	 */
	public openUntitled(
		name: string,
		codec?: CodeEditorTextCodec,
	): CodeEditorFileHold<Model, TextViewState> {
		if (this.disposed) throw new Error('The file documents were disposed of.');
		const { entry, release } = this.take(
			this.untitled,
			name,
			() => {
				const { session } = this.hold();
				// The model takes its line ending from the machine's rules, which the session's snapshot gives.
				const document = this.textDocument(
					name,
					(_options, signal) => readFilePathRules(session, signal).then(() => EMPTY),
					{ codec, untitled: true, write: () => Promise.resolve(UNTITLED_WRITE) },
				);
				return { document, holders: 0 };
			},
			({ document }) => this.closeText(document),
		);
		return {
			document: entry.document,
			kind: 'text',
			release,
			viewStateKey: `untitled:${name}`,
			viewStates: this.textViewStates,
		};
	}

	/** The name to save a new file called `name` under, as its document's language suggests it. */
	public suggestFileName(document: CodeEditorTextDocument<Model>, name: string): string {
		const state = document.getState();
		return state.kind === 'text' ? this.options.models.fileName(state.model, name) : name;
	}

	/**
	 * Marks ranges of a document's text as a search's matches, in place of those marked before, which
	 * its editors then show and its edits move; nothing while it shows no text.
	 */
	public markMatches(
		document: CodeEditorTextDocument<Model>,
		ranges: readonly CodeEditorTextRange[],
	): void {
		const state = document.getState();
		if (state.kind === 'text') this.options.models.mark(state.model, ranges);
	}

	/** The ranges of a document's text marked as matches, where its edits have moved them. */
	public markedMatches(document: CodeEditorTextDocument<Model>): readonly CodeEditorTextRange[] {
		const state = document.getState();
		return state.kind === 'text' ? this.options.models.marked(state.model) : [];
	}

	/**
	 * Highlights the matches a search found in a document's text in its editors, in place of those
	 * highlighted before; null for none, and nothing while it shows no text.
	 */
	public highlightMatches(
		document: CodeEditorTextDocument<Model>,
		highlights: CodeEditorSearchHighlights | null,
	): void {
		const state = document.getState();
		if (state.kind === 'text') this.options.models.highlight(state.model, highlights);
	}

	/**
	 * Takes the session that `lease` holds now in place of the one the documents hold, as once the
	 * terminal whose session read the files has closed, and reads what they show again, also from the
	 * same session, which may have stopped serving the files or serve them again. Each file is asked
	 * for as a restored tab's is, wherever it lies. The documents stay, with their unsaved text and
	 * undo steps, and the next save goes through the new session, while one that still runs ends in
	 * the session it began in.
	 */
	public move(): void {
		const left = this.lease;
		if (left === null) return;
		const next = this.options.lease();
		if (next.session === left.session) {
			next.release();
			// The session refused what was asked for while it did not serve the files.
			for (const file of this.files.values()) {
				if (!file.held) this.ask(left.session, file, 'restored');
			}
		} else {
			this.takeLease(left, next);
		}
		for (const entries of [this.documents, this.versions]) {
			for (const { document } of entries.values()) document.reload();
		}
	}

	/** Closes every document, gives back every grant and lets go of the session. */
	public dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		const entries = [...this.documents.values()];
		this.documents.clear();
		for (const entry of entries) this.close(entry);
		const versions = [...this.versions.values()];
		this.versions.clear();
		for (const version of versions) version.document.dispose();
		const untitled = [...this.untitled.values()];
		this.untitled.clear();
		for (const { document } of untitled) document.dispose();
		const gitOutputs = [...this.gitOutputs.values()];
		this.gitOutputs.clear();
		for (const { document } of gitOutputs) document.dispose();
		this.letGoWhenUnused();
	}

	private createGitOutput(): GitOutputEntry<Model> {
		const { git } = this.hold().session;
		const log = new GitOutputLog((cursor, signal) => git.output(cursor, signal));
		let shown: string | null = null;
		const document = this.textDocument(GIT_OUTPUT_PATH, async (_options, signal) => {
			const read = await log.read(signal);
			if (read.kind === 'error') return read;
			shown = log.text;
			return { kind: 'ok', value: { ...DERIVED, lineEnding: 'lf', text: shown } };
		});
		const follow = async (signal: AbortSignal): Promise<void> => {
			const read = await log.read(signal).catch(() => null);
			if (signal.aborted || read?.kind !== 'ok') return;
			const { kind } = document.getState();
			// A document that is still loading reads the log itself.
			if (kind === 'text' && log.text !== shown) document.reload();
			else document.retry();
		};
		return { document, follow, holders: 0 };
	}

	private textDocument(
		path: string,
		read: CodeEditorTextDocumentOptions<Model>['read'],
		own?: Pick<
			CodeEditorTextDocumentOptions<Model>,
			'codec' | 'createFile' | 'exists' | 'guessEncoding' | 'origin' | 'size' | 'untitled' | 'write'
		>,
		encoding?: string,
		undoKey?: string,
	): CodeEditorTextDocument<Model> {
		const { models } = this.options;
		return new CodeEditorTextDocument<Model>({
			codec: own?.codec,
			createFile: own?.createFile,
			createModel: (text, held) =>
				models.create(
					text,
					path,
					{ held, machine: this.rules?.os === 'windows' ? 'crlf' : 'lf' },
					undoKey,
				),
			encoding,
			exists: own?.exists,
			guessEncoding: own?.guessEncoding,
			// What edits are compared with stays beside them.
			keepsUnserved: own?.write === undefined ? () => this.holdsUnsaved() : undefined,
			limit: this.lease?.session.remote === true ? REMOTE_LIMIT : LOCAL_LIMIT,
			origin: own?.origin,
			read,
			size: own?.size,
			untitled: own?.untitled,
			updateModel: (model, text) => models.update(model, text),
			write: own?.write,
		});
	}

	/** Holds the entry under `id`, made with the first hold; the last release closes it. */
	private take<Entry extends SharedEntry>(
		entries: Map<string, Entry>,
		id: string,
		create: () => Entry,
		close: (entry: Entry) => void,
	): { readonly entry: Entry; readonly release: () => void } {
		let entry = entries.get(id);
		if (entry === undefined) {
			entry = create();
			entries.set(id, entry);
		}
		entry.holders += 1;
		const held = entry;
		let released = false;
		const release = (): void => {
			if (released) return;
			released = true;
			held.holders -= 1;
			if (held.holders > 0 || entries.get(id) !== held) return;
			entries.delete(id);
			close(held);
		};
		return { entry: held, release };
	}

	private takeDocument(
		id: string,
		create: () => DocumentEntry<Model>,
	): { readonly entry: DocumentEntry<Model>; readonly release: () => void } {
		return this.take(this.documents, id, create, (entry) => this.close(entry));
	}

	/** Closes a text document that shows no file of its own. */
	private closeText(document: CodeEditorTextDocument<Model>): void {
		document.dispose();
		this.letGoWhenUnused();
	}

	/** Holds a read-only text document of a file apart from the one its editors share. */
	private takeText(
		id: string,
		resource: FileResource,
		options: CodeEditorFileCreateOptions,
	): CodeEditorTextHold<Model> {
		const { entry, release } = this.takeDocument(id, () =>
			this.create('text', resource, 'restored', options),
		);
		if (entry.kind === 'text') return { document: entry.document, release };
		release();
		throw new Error('A file opened as text opened in the image preview.');
	}

	private create(
		kind: CodeEditorFileKind | 'bytes',
		resource: FileResource,
		source: FileGrantSource,
		{
			codec,
			editable = false,
			encoding: savedEncoding,
			history,
			undoKey,
		}: CodeEditorFileCreateOptions,
	): DocumentEntry<Model> {
		const lease = this.hold();
		const file = this.openFile(lease.session, resource, source);
		const { path } = resource;
		/** The session that serves the file by then, once it was asked for the file. */
		const granted = async (): Promise<FileWorkspaceSession> => {
			for (;;) {
				const { granted: asked } = file;
				await asked;
				if (asked === file.granted) return this.served(lease);
			}
		};
		if (kind === 'bytes') {
			const limit = lease.session.remote ? REMOTE_LIMIT : BYTES_LIMIT;
			const document = new FileBytesDocument({
				read: async (signal) => {
					const { content } = await granted();
					return content.read({ limit, mode: 'bytes', path }, signal);
				},
			});
			return { current: true, document, holders: 0, kind, resource };
		}
		if (kind === 'image') {
			const document = new ImagePreviewDocument({
				path,
				read: async (signal) => {
					const { content } = await granted();
					return content.read({ limit: IMAGE_LIMIT, mode: 'bytes', path }, signal);
				},
			});
			return { current: true, document, holders: 0, kind, resource };
		}
		if (kind === 'media') {
			const document = new MediaPreviewDocument({
				limit: lease.session.remote ? REMOTE_LIMIT : LOCAL_MEDIA_LIMIT,
				path,
				read: async (limit, signal) => {
					const { content } = await granted();
					return content.read({ limit, mode: 'bytes', path }, signal);
				},
				size: async (signal) => fileSize((await granted()).tree, path, signal),
			});
			return { current: true, document, holders: 0, kind, resource };
		}
		// The session saves only with the edit capability, which a release Server withholds.
		const writable = editable && lease.session.capabilities.has('files-edit');
		const document = this.textDocument(
			path,
			async ({ encoding, forceText, limit }, signal) => {
				const { content } = await granted();
				return content.read({ encoding, forceText, history, limit, mode: 'text', path }, signal);
			},
			{
				codec,
				...(history === undefined
					? {
							guessEncoding: async (signal: AbortSignal) =>
								(await granted()).content.guessEncoding(path, signal),
							origin: { path, version: null },
							size: async (signal: AbortSignal) => fileSize((await granted()).tree, path, signal),
						}
					: {}),
				...(writable
					? {
							createFile: (signal: AbortSignal) =>
								this.writing(
									this.served(lease).mutations.create(
										{ path, requestId: fileRequestId(), type: 'file' },
										signal,
									),
								),
							exists: async (signal: AbortSignal) =>
								fileExists((await granted()).tree, path, signal),
							write: async (request, signal) => {
								const { content } = await granted();
								return this.writing(content.write({ ...request, path }, signal));
							},
						}
					: {}),
			},
			savedEncoding,
			writable ? undoKey : undefined,
		);
		return { current: history === undefined, document, holders: 0, kind, resource };
	}

	/** Grants a file as it opens in its first document, and counts the documents that show it. */
	private openFile(
		session: FileWorkspaceSession,
		resource: FileResource,
		source: FileGrantSource,
	): OpenedFile {
		const opened = this.files.get(resource.key);
		if (opened !== undefined) {
			opened.shownIn += 1;
			return opened;
		}
		const file: OpenedFile = {
			grant: new AbortController(),
			granted: Promise.resolve(),
			held: false,
			path: resource.path,
			shownIn: 1,
		};
		this.ask(session, file, source);
		this.files.set(resource.key, file);
		return file;
	}

	/** Asks a session for a file, giving up what was still asked for before. */
	private ask(session: FileWorkspaceSession, file: OpenedFile, source: FileGrantSource): void {
		file.grant.abort();
		const grant = new AbortController();
		file.grant = grant;
		file.held = false;
		file.granted = session.grants.grant(file.path, source, grant.signal).then(
			(result) => {
				if (result.kind !== 'ok') return;
				// Given up between the grant landing and this answer, too late for the abort.
				if (grant.signal.aborted) session.grants.ungrant([file.path]);
				else file.held = true;
			},
			() => undefined,
		);
	}

	/**
	 * Reads a file's version from Git. Of a repository the session does not list, as that of a diff
	 * whose terminal has closed, Git reads the files the session was granted alone, so the version's is
	 * asked for while it is read: as a Save As destination where the session saves, since the working
	 * tree may no longer have it. With something else at its path, such as a folder, or without the
	 * repository's folder, only a session that lists the repository reads it.
	 */
	private async showVersion(
		{ capabilities, git, grants }: FileWorkspaceSession,
		request: Parameters<GitPort['show']>[0],
		signal: AbortSignal,
	): Promise<FileResult<FileContent>> {
		const listed = await git.show(request, signal);
		const { path, repository } = request;
		if (listed.kind === 'ok' || listed.error.code !== 'not-found') return listed;
		if (this.lists(repository)) return listed;
		const source = capabilities.has('files-edit') ? 'save-as' : 'restored';
		const grant = await grants.grant(path, source, signal);
		if (grant.kind === 'error') {
			return WITHOUT_FILE.has(grant.error.code) ? REPOSITORY_CLOSED : grant;
		}
		try {
			const shown = await git.show(request, signal);
			if (shown.kind === 'error') return isWithoutFolder(shown.error) ? REPOSITORY_CLOSED : shown;
			if (!this.lists(repository)) this.unlisted.add(repository);
			return shown;
		} finally {
			grants.ungrant([path]);
		}
	}

	/** Counts what writes a file until it ends. */
	private writing<Value>(write: Promise<Value>): Promise<Value> {
		const ended = (): void => {
			this.writes.delete(write);
		};
		this.writes.add(write);
		void write.then(ended, ended);
		return write;
	}

	/** Whether some file here has edits it does not hold yet. */
	private holdsUnsaved(): boolean {
		return [...this.documents.values()].some((entry) => {
			const state = entry.kind === 'text' ? entry.document.getState() : null;
			return state?.kind === 'text' && state.unsaved;
		});
	}

	private close(entry: DocumentEntry<Model>): void {
		entry.document.dispose();
		const file = this.files.get(entry.resource.key);
		if (file === undefined) return;
		file.shownIn -= 1;
		if (file.shownIn > 0) return;
		this.files.delete(entry.resource.key);
		// A grant still being asked for is given back once it lands.
		if (file.held) this.lease?.session.grants.ungrant([file.path]);
		else file.grant.abort();
		this.letGoWhenUnused();
	}

	/** Lets go of the session once no document is open. */
	private letGoWhenUnused(): void {
		const open = [this.files, this.gitOutputs, this.untitled, this.versions];
		if (open.every(({ size }) => size === 0)) this.letGo();
	}

	/** The session, held from the first open file on and followed for changes to the files. */
	private hold(): CodeEditorFileSessionLease {
		if (this.lease !== null) return this.lease;
		const lease = this.options.lease();
		this.lease = lease;
		this.unfollow = lease.session.subscribe((event) => this.follow(event));
		return lease;
	}

	/** The session that serves a document made while `lease` was held, whose place `move` may take. */
	private served(lease: CodeEditorFileSessionLease): FileWorkspaceSession {
		return (this.lease ?? lease).session;
	}

	/** Goes on with `next`, asking it for every file, and lets go of `left` once its writes ended. */
	private takeLease(left: CodeEditorFileSessionLease, next: CodeEditorFileSessionLease): void {
		this.unfollow?.();
		this.unfollowGit?.();
		// Each session's Git counts its own revisions.
		this.revisions.clear();
		this.unlisted.clear();
		this.stale = false;
		this.lease = next;
		const held = [...this.files.values()].filter((file) => file.held).map(({ path }) => path);
		for (const file of this.files.values()) this.ask(next.session, file, 'restored');
		this.unfollow = next.session.subscribe((event) => this.follow(event));
		this.unfollowGit =
			this.versions.size === 0
				? null
				: next.session.git.subscribe((event) => this.followGit(event));
		void Promise.allSettled(this.writes).then(() => {
			left.session.grants.ungrant(held);
			left.release();
		});
	}

	private letGo(): void {
		this.unfollow?.();
		this.unfollow = null;
		this.unfollowGit?.();
		this.unfollowGit = null;
		this.lease?.release();
		this.lease = null;
		this.revisions.clear();
		this.unlisted.clear();
		this.rules = null;
		this.stale = false;
	}

	/** Whether the session's Git lists a repository now, and so reads every version in it. */
	private lists(repository: string): boolean {
		return typeof this.revisions.get(repository) === 'number';
	}

	private versionsOf(repository: string): readonly VersionEntry<Model>[] {
		return [...this.versions.values()].filter((version) => version.repository === repository);
	}

	/**
	 * Reads a repository's versions again as its status moves on, as a commit or staging changes
	 * them; a commit's stay. The revision the versions opened at is only noted, except that those read
	 * before Git listed their repository, as a restored tab's are, are read again: they failed, or were
	 * read without the text conversions the repository sets, which Git runs only where it is listed.
	 * Git stops listing a repository once no terminal is in it, and lists none while its process starts
	 * again. What failed is then read again, which `showVersion` does in another way, and once more as
	 * the repository comes back.
	 */
	private followGit(event: GitSummaryEvent): void {
		const repositories = event.kind === 'gap' ? [] : event.summary.repositories;
		for (const { repository, revision } of repositories) {
			const known = this.revisions.get(repository);
			this.revisions.set(repository, revision);
			if (known === revision) continue;
			const unlisted = this.unlisted.delete(repository);
			for (const { commit, document } of this.versionsOf(repository)) {
				if (unlisted) document.reload();
				else if (known === undefined || (commit && known === null)) retryFailedRead(document);
				else if (!commit) document.reload();
			}
		}
		const listed = new Set(repositories.map(({ repository }) => repository));
		for (const repository of this.revisions.keys()) {
			if (listed.has(repository) || !this.lists(repository)) continue;
			this.revisions.set(repository, null);
			for (const { document } of this.versionsOf(repository)) retryFailedRead(document);
		}
	}

	private follow(event: FileRootEvent): void {
		switch (event.kind) {
			case 'snapshot':
				this.rules = event.rules;
				if (this.stale) this.reloadWhere(() => true);
				this.stale = false;
				return;
			case 'gap':
				this.stale = true;
				return;
			case 'update': {
				const { rules } = this;
				if (rules === null) return;
				this.reloadWhere(
					(path) =>
						event.rescan.some((under) => isFilePathWithin(path, under, rules)) ||
						event.changes.some((change) => reaches(change, path, rules)),
				);
			}
		}
	}

	private reloadWhere(changed: (path: string) => boolean): void {
		for (const entry of this.documents.values()) {
			if (entry.current && changed(entry.resource.path)) entry.document.reload();
		}
	}
}

/** What a file's document holds by its name, where nothing asks for its text. */
function fileKind(path: string): CodeEditorFileKind {
	if (imagePreviewMimeType(path) !== undefined) return 'image';
	return mediaPreviewMimeType(path) === undefined ? 'text' : 'media';
}

/** Whether the file at `path` is there, by its stat; null when the stat cannot tell. */
async function fileExists(
	tree: FileTreePort,
	path: string,
	signal: AbortSignal,
): Promise<boolean | null> {
	const result = await tree.stat([path], signal);
	const item = result.kind === 'ok' ? result.value[0] : undefined;
	if (item === undefined) return null;
	if (item.kind === 'entry') return true;
	return item.error.code === 'not-found' ? false : null;
}

/** The size of the file at `path`, by its stat; null when the stat cannot tell. */
async function fileSize(
	tree: FileTreePort,
	path: string,
	signal: AbortSignal,
): Promise<number | null> {
	const result = await tree.stat([path], signal);
	const item = result.kind === 'ok' ? result.value[0] : undefined;
	return item?.kind === 'entry' ? item.entry.size : null;
}

/**
 * Whether a change may have changed the file at `path`: a change to the file itself, or a folder
 * above it that was added or deleted, which brings the file or takes it away.
 */
function reaches(change: FileChange, path: string, rules: FilePathRules): boolean {
	if (!change.directory) return filePathKey(change.path, rules) === filePathKey(path, rules);
	return change.type !== 'changed' && isFilePathWithin(path, change.path, rules);
}

/** Reads a document again whose read failed, or fails once the read still running ends. */
function retryFailedRead<Model extends CodeEditorTextModel>(
	document: CodeEditorTextDocument<Model>,
): void {
	if (document.getState().kind !== 'loading') {
		document.retry();
		return;
	}
	const stop = document.subscribe(() => {
		if (document.getState().kind === 'loading') return;
		stop();
		document.retry();
	});
}
