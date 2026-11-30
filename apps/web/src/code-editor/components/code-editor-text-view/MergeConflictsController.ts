import type {
	CodeEditorMergeConflictLens,
	CodeEditorMergeConflicts,
} from '../../code-editor-merge-conflicts';
import {
	acceptedMergeConflict,
	comparedMergeConflictLine,
	mergeConflictAt,
	mergeConflictFrom,
	mergeConflictPartAt,
	mergeConflicts,
	type MergeConflict,
	type MergeConflictChoice,
} from '../../merge-conflicts';
import type { editor, languages } from '../../monaco-entry';
import {
	mergeConflictDecorations,
	type MergeConflictDecorationsRuntime,
	type MergeConflictNotes,
} from './mergeConflictDecorations';
import { MergeConflictStarts } from './MergeConflictStarts';

/** What merge conflicts need of Monaco, from what `loadCodeEditor` resolves to. */
export interface MergeConflictsRuntime {
	readonly editor: MergeConflictDecorationsRuntime & Pick<typeof editor, 'registerCommand'>;
	readonly languages: Pick<typeof languages, 'registerCodeLensProvider'>;
}

/** What the marks and the lenses say, in the interface's language. */
export type MergeConflictLabels = MergeConflictNotes &
	Readonly<Record<CodeEditorMergeConflictLens, string>>;

const NO_LABELS: MergeConflictLabels = {
	acceptBoth: '',
	acceptCurrent: '',
	acceptIncoming: '',
	compare: '',
	currentNote: '',
	incomingNote: '',
};

/** The length past which VS Code hands a text to none of its extensions, its merge conflict one too. */
const LENGTH_LIMIT = 50 * 1024 * 1024;

/**
 * A text up to this length is read again at once; a longer one, whose reading takes time off each key,
 * only once its changes pause for a moment.
 */
const PROMPT_LENGTH = 1024 * 1024;
const PAUSE = 250;

let controllers = 0;

/**
 * VS Code's merge conflicts in one text editor: the marks of its text's conflicts, the lenses above
 * each, and what its commands do. A press on a lens reaches the owner, by where its conflict starts
 * then. The conflicts are read again soon after each change to the text, and at once by a command
 * that comes before that, so none acts on ranges the text has moved on from.
 */
export class MergeConflictsController implements CodeEditorMergeConflicts {
	/** The command the lenses run, by the name Monaco knows it under. */
	private readonly command: string;
	private conflicts: readonly MergeConflict[] = [];
	private readonly decorations: editor.IEditorDecorationsCollection;
	private readonly disposables: readonly { dispose(): void }[];
	private readonly instance: editor.IStandaloneCodeEditor;
	private labels = NO_LABELS;
	private lenses: readonly CodeEditorMergeConflictLens[] = [];
	private readonly listeners = new Set<() => void>();
	private provider: { dispose(): void } | null = null;
	private reading: number | null = null;
	private readonly runtime: MergeConflictsRuntime;
	private readonly starts = new MergeConflictStarts();

	public constructor(
		instance: editor.IStandaloneCodeEditor,
		runtime: MergeConflictsRuntime,
		onLens: (lens: CodeEditorMergeConflictLens, line: number) => void,
	) {
		controllers += 1;
		this.command = `orchbee.merge-conflict.${controllers}`;
		this.instance = instance;
		this.runtime = runtime;
		this.decorations = instance.createDecorationsCollection();
		this.disposables = [
			instance.onDidChangeModel(() => this.read()),
			instance.onDidChangeModelContent(() => this.readSoon()),
			runtime.editor.registerCommand(
				this.command,
				(_accessor: unknown, lens: CodeEditorMergeConflictLens, mark: string) => {
					const line = this.starts.line(mark);
					if (line !== null) onLens(lens, line);
				},
			),
		];
	}

	public accept(choice: MergeConflictChoice, line?: number): 'accepted' | 'outside' {
		const conflict = this.find(line);
		if (conflict === null) return 'outside';
		this.resolve([conflict], choice);
		return 'accepted';
	}

	public acceptAll(choice: MergeConflictChoice): void {
		this.resolve(this.current(), choice);
	}

	public acceptSelection(): 'accepted' | 'ancestors' | 'outside' | 'splitter' {
		const conflict = this.find();
		const position = this.instance.getPosition();
		if (conflict === null || position === null) return 'outside';
		const part = mergeConflictPartAt(conflict, position);
		if (part === 'ancestors' || part === 'splitter') return part;
		this.resolve([conflict], part);
		return 'accepted';
	}

	public comparedLine(line?: number): number | null {
		const conflict = this.find(line);
		return conflict === null ? null : comparedMergeConflictLine(this.conflicts, conflict);
	}

	public dispose(): void {
		this.endRead();
		this.provider?.dispose();
		this.starts.dispose();
		for (const each of this.disposables) each.dispose();
	}

	public readonly exist = (): boolean => this.conflicts.length > 0;

	public goTo(direction: 'next' | 'previous'): 'moved' | 'none' | 'only' {
		const position = this.instance.getPosition();
		if (position === null) return 'none';
		const target = mergeConflictFrom(this.current(), position, direction);
		if (target === 'none' || target === 'only') return target;
		const { range } = target;
		this.instance.setPosition({ column: range.startColumn, lineNumber: range.startLineNumber });
		this.instance.revealRange(range);
		return 'moved';
	}

	/** Shows the marks and `lenses` in the words of `labels`. */
	public offer(labels: MergeConflictLabels, lenses: readonly CodeEditorMergeConflictLens[]): void {
		this.labels = labels;
		this.lenses = lenses;
		this.mark();
		// Monaco asks a new provider for the lenses of every editor anew.
		this.provider?.dispose();
		this.provider = null;
		this.provide();
	}

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** The conflicts of the text as it stands. */
	private current(): readonly MergeConflict[] {
		if (this.reading !== null) this.read();
		return this.conflicts;
	}

	private endRead(): void {
		if (this.reading !== null) window.clearTimeout(this.reading);
		this.reading = null;
	}

	/** The conflict that starts on `line`, or the one at the cursor. */
	private find(line?: number): MergeConflict | null {
		const conflicts = this.current();
		if (line !== undefined) {
			return conflicts.find(({ range }) => range.startLineNumber === line) ?? null;
		}
		const position = this.instance.getPosition();
		return position === null ? null : mergeConflictAt(conflicts, position);
	}

	private lensesIn(model: editor.ITextModel): languages.CodeLensList {
		if (model !== this.instance.getModel()) return { lenses: [] };
		const conflicts = this.current();
		const marks = this.starts.list();
		return {
			lenses: conflicts.flatMap(({ current: { header } }, index) =>
				this.lenses.map((lens) => ({
					command: {
						arguments: [lens, marks[index]],
						id: this.command,
						title: this.labels[lens],
					},
					range: header,
				})),
			),
		};
	}

	private mark(): void {
		const { conflicts, decorations, labels, runtime } = this;
		if (conflicts.length === 0 && decorations.length === 0) return;
		decorations.set(mergeConflictDecorations(conflicts, labels, runtime.editor));
	}

	/** Offers the lenses while the text has conflicts. */
	private provide(): void {
		if (this.conflicts.length === 0 || this.lenses.length === 0) {
			this.provider?.dispose();
			this.provider = null;
			return;
		}
		this.provider ??= this.runtime.languages.registerCodeLensProvider('*', {
			provideCodeLenses: (model) => this.lensesIn(model),
		});
	}

	private read(): void {
		this.endRead();
		const model = this.instance.getModel();
		const existed = this.exist();
		this.conflicts =
			model === null || model.getValueLength() > LENGTH_LIMIT
				? []
				: mergeConflicts(model.getLinesContent());
		this.starts.follow(
			model,
			this.conflicts.map(({ range }) => range.startLineNumber),
		);
		this.mark();
		this.provide();
		if (existed === this.exist()) return;
		for (const listener of this.listeners) listener();
	}

	private readSoon(): void {
		const prompt = (this.instance.getModel()?.getValueLength() ?? 0) <= PROMPT_LENGTH;
		if (prompt && this.reading !== null) return;
		this.endRead();
		this.reading = window.setTimeout(() => this.read(), prompt ? 0 : PAUSE);
	}

	private resolve(conflicts: readonly MergeConflict[], choice: MergeConflictChoice): void {
		const { instance } = this;
		const model = instance.getModel();
		if (model === null) return;
		const text = { lineBreak: model.getEOL(), lines: model.getLinesContent() };
		instance.pushUndoStop();
		instance.executeEdits(
			'merge-conflict',
			conflicts.map((conflict) => ({
				range: conflict.range,
				text: acceptedMergeConflict(text, conflict, choice),
			})),
		);
		instance.pushUndoStop();
	}
}
