import { codeEditorCompactness } from '../../code-editor-compactness';
import type {
	CodeEditorPeekedChange,
	CodeEditorQuickDiff,
	CodeEditorQuickDiffKind,
	CodeEditorQuickDiffPeek,
} from '../../code-editor-quick-diff';
import type { CodeEditorLineChanges } from '../../code-editor-line-changes';
import type { CodeEditorRangeEdits } from '../../code-editor-range-edits';
import type { CodeEditorTextHandle } from '../../code-editor-text-handle';
import { applyChanges, type CodeEditorLineChange } from '../../line-change-edits';
import { lineChangeRanges } from '../../lineChangeRanges';
import type { editor } from '../../monaco-entry';
import {
	nextQuickDiffChange,
	previousQuickDiffChange,
	quickDiffEndLine,
	quickDiffMeetsLine,
	quickDiffTouches,
	QUICK_DIFF_KINDS,
	sameQuickDiffChange,
	type QuickDiffChange,
	type QuickDiffVersions,
} from '../../quick-diff-changes';
import { QuickDiffModel } from '../../QuickDiffModel';
import { replaceShownText } from '../../replaceShownText';
import { textEditorHandle, type TextEditorHandleRuntime } from '../../textEditorHandle';
import {
	QUICK_DIFF_MARK_CLASS,
	quickDiffDecorations,
	type QuickDiffMarkLabels,
} from './quick-diff-decorations';
import { QuickDiffPeek, type QuickDiffPeekRuntime } from './QuickDiffPeek';

/** What Quick Diff needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface QuickDiffRuntime extends TextEditorHandleRuntime {
	readonly editor: QuickDiffPeekRuntime['editor'] &
		TextEditorHandleRuntime['editor'] &
		Pick<typeof editor, 'MinimapPosition'>;
}

/** How far beside its bar a mark still takes a press, as the bar widens under the pointer. */
const MARK_REACH = 3;

/** The peek as it shows. */
interface OpenPeek {
	readonly change: QuickDiffChange;
	/** The change's place among all of them. */
	readonly index: number;
	readonly peek: QuickDiffPeek;
	readonly state: CodeEditorQuickDiffPeek;
}

/** Where a list of changes first differs from another, or null where both are the same. */
function firstDifference(
	left: readonly QuickDiffChange[],
	right: readonly QuickDiffChange[],
): number | null {
	const length = Math.max(left.length, right.length);
	for (let index = 0; index < length; index += 1) {
		const [one, other] = [left[index], right[index]];
		if (one === undefined || other === undefined) return index;
		if (!sameQuickDiffChange(one.change, other.change)) return index;
	}
	return null;
}

/**
 * VS Code's Quick Diff in one text editor: the marks of its text's changes, and the peek at one of
 * them. Nothing of it exists until the editor's text has a version to compare with. A compact editor
 * shows no marks, as it shows its text alone.
 *
 * A diff that changes the list at or before the peeked change moves the peek on to the next one, as
 * in VS Code, unless the peek's own text has the keys. The editor takes the keys then only where it
 * had them, so a file that changes on disk does not take them from the rest of the Workbench.
 */
export class QuickDiffController implements CodeEditorLineChanges, CodeEditorQuickDiff {
	/** The peek's side that has the keys, or had them last; null for the editor itself. */
	private current: CodeEditorTextHandle | null = null;
	private decorations: editor.IEditorDecorationsCollection | null = null;
	private readonly disposables: { dispose(): void }[] = [];
	private readonly instance: editor.IStandaloneCodeEditor;
	private labels: QuickDiffMarkLabels = { added: '', deleted: '', modified: '' };
	private readonly listeners = new Set<() => void>();
	private model: QuickDiffModel | null = null;
	private open: OpenPeek | null = null;
	/** The line whose mark the pointer pressed. */
	private pressed: number | null = null;
	private readonly runtime: QuickDiffRuntime;

	public constructor(instance: editor.IStandaloneCodeEditor, runtime: QuickDiffRuntime) {
		this.instance = instance;
		this.runtime = runtime;
	}

	public async against(
		kind: CodeEditorQuickDiffKind,
	): Promise<readonly CodeEditorLineChange[] | null> {
		return (await this.model?.settled(kind))?.changes ?? null;
	}

	public async change(): Promise<CodeEditorPeekedChange | null> {
		const peeked = this.open?.change;
		if (peeked?.kind !== 'primary') return null;
		const diff = await this.model?.settled('primary');
		if (diff === null || diff === undefined || this.instance.getModel() !== diff.modified)
			return null;
		const { changes, modified, original } = diff;
		// The text may have changed since the diff the peek shows.
		const found = changes.find((each) => sameQuickDiffChange(each, peeked.change));
		if (found === undefined) return null;
		const texts = { modified: modified.getValue(), original: original.getValue() };
		return {
			leave: () => {
				this.closePeek();
				// VS Code puts the cursor on the line below the change's first one.
				this.instance.setPosition({ column: 1, lineNumber: found.modifiedStartLineNumber + 1 });
			},
			revert: () =>
				replaceShownText(
					this.instance,
					applyChanges({ ...texts, changes: changes.filter((each) => each !== found) }),
				),
			staged: applyChanges({ ...texts, changes: [found] }),
		};
	}

	public closePeek(): void {
		const { open } = this;
		if (open === null) return;
		const focused = this.hasFocus();
		this.open = null;
		this.current = null;
		open.peek.dispose();
		if (focused) this.instance.focus();
		this.notify();
	}

	/** Compares the editor's text with its versions, or with none. */
	public compare(versions: QuickDiffVersions): void {
		const { model } = this;
		const none = QUICK_DIFF_KINDS.every((kind) => versions[kind] === null);
		if (model === null && none) return;
		(model ?? this.start()).compare(this.instance.getModel(), versions);
		this.notify();
	}

	/** The peek's side that has the keys, or had them last, by its handle; null for the editor. */
	public currentHandle(): CodeEditorTextHandle | null {
		return this.current;
	}

	public dispose(): void {
		this.open?.peek.dispose();
		this.open = null;
		for (const each of this.disposables) each.dispose();
		this.model?.dispose();
	}

	public goToNext(): void {
		this.goTo(nextQuickDiffChange(this.changes(), this.line(), false));
	}

	public goToPrevious(): void {
		this.goTo(previousQuickDiffChange(this.changes(), this.line(), false));
	}

	public hasChanges(): boolean {
		return this.changes().length > 0;
	}

	/** Whether the text of one of the peek's editors has the keys. */
	public hasTextFocus(): boolean {
		return this.open?.peek.hasTextFocus() === true;
	}

	public readonly peek = (): CodeEditorQuickDiffPeek | null => this.open?.state ?? null;

	/** Whether `node` lies in one of the peek's editors. */
	public peekEditorContains(node: Node): boolean {
		return this.open?.peek.editorContains(node) === true;
	}

	public ranges(): CodeEditorRangeEdits | null {
		const { model } = this;
		if (model === null || model.original('primary') === null) return null;
		const [, peeked] = this.open?.peek.editors() ?? [];
		// The peek's right side shows the same text, so its selections count while it has the keys.
		const instance = peeked?.hasTextFocus() === true ? peeked : this.instance;
		return lineChangeRanges({ instance, settled: () => model.settled('primary') });
	}

	/** Says what the marks tell on hover. */
	public relabel(labels: QuickDiffMarkLabels): void {
		this.labels = labels;
		this.mark();
	}

	public showNext(): void {
		if (this.canStep()) this.step(1, { focus: true });
	}

	public showPrevious(): void {
		if (this.canStep()) this.step(-1, { focus: true });
	}

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	public switchTo(kind: CodeEditorQuickDiffKind): void {
		const { open } = this;
		const changes = this.changes();
		if (open === null || open.change.kind === kind) return;
		const others = changes.flatMap((each, index) =>
			each.kind === kind && index !== open.index ? [index] : [],
		);
		// The closest on either side, wrapping around; of two, the nearer, or else the one before.
		const after = others.find((index) => index > open.index) ?? others[0];
		const before = others.filter((index) => index < open.index).at(-1) ?? others.at(-1);
		if (after === undefined || before === undefined) return;
		const distance = (index: number): number =>
			Math.abs(
				(changes[index]?.change.modifiedEndLineNumber ?? 0) -
					open.change.change.modifiedEndLineNumber,
			);
		this.show(distance(after) < distance(before) ? after : before, { focus: false, place: false });
	}

	public togglePeekFocus(): void {
		const { open } = this;
		if (open === null) return;
		if (open.peek.hasTextFocus()) this.instance.focus();
		else open.peek.focus();
	}

	/** A peek at the only change has none to move on to. */
	private canStep(): boolean {
		return this.open === null || this.changes().length > 1;
	}

	private changes(): readonly QuickDiffChange[] {
		return this.model?.changes ?? [];
	}

	/** Keeps the peek at the change its own text is edited in, as a new diff has it. */
	private follow(open: OpenPeek): void {
		const changes = this.changes();
		const index = changes.findIndex(
			({ change, kind }) =>
				kind === open.change.kind && quickDiffTouches(change, open.change.change),
		);
		const change = changes[index];
		if (change !== undefined) this.open = this.opened(open.peek, change, index);
	}

	private goTo(index: number): void {
		const found = this.changes()[index];
		if (found === undefined) return;
		const position = { column: 1, lineNumber: found.change.modifiedStartLineNumber };
		this.instance.setPosition(position);
		this.instance.revealPositionInCenter(position);
	}

	/** Whether the keys are anywhere in the editor, its widgets included. */
	private hasFocus(): boolean {
		return this.instance.getContainerDomNode().contains(document.activeElement);
	}

	private line(): number {
		return this.instance.getPosition()?.lineNumber ?? 1;
	}

	private mark(): void {
		this.decorations?.set(
			codeEditorCompactness.isCompact(this.instance.getContainerDomNode())
				? []
				: quickDiffDecorations(this.changes(), this.labels, this.runtime.editor),
		);
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}

	private onChanges(before: readonly QuickDiffChange[]): void {
		this.mark();
		const { open } = this;
		const difference = firstDifference(before, this.changes());
		if (open !== null && difference !== null) {
			if (open.peek.hasTextFocus()) this.follow(open);
			else if (difference <= open.index) this.step(1, { focus: false });
			else this.show(open.index, { focus: false, place: false });
		}
		this.notify();
	}

	private onMouseDown({ event, target }: editor.IEditorMouseEvent): void {
		this.pressed = null;
		const { MouseTargetType } = this.runtime.editor;
		if (!event.leftButton || target.type !== MouseTargetType.GUTTER_LINE_DECORATIONS) return;
		const { detail, element, range } = target;
		if (element?.classList.contains(QUICK_DIFF_MARK_CLASS) !== true) return;
		if (Math.abs(detail.offsetX - element.offsetLeft) > MARK_REACH) return;
		this.pressed = range.startLineNumber;
	}

	private onMouseUp({ target }: editor.IEditorMouseEvent): void {
		const line = this.pressed;
		this.pressed = null;
		if (line === null || target.range?.startLineNumber !== line) return;
		if (target.type !== this.runtime.editor.MouseTargetType.GUTTER_LINE_DECORATIONS) return;
		const changes = this.changes();
		const index = changes.findIndex(({ change }) => quickDiffMeetsLine(change, line));
		if (index < 0) return;
		const { open } = this;
		if (open?.index === index) this.closePeek();
		else {
			const next = nextQuickDiffChange(changes, line, true, open?.change.kind);
			this.show(next, { focus: true, place: true });
		}
	}

	private opened(peek: QuickDiffPeek, change: QuickDiffChange, index: number): OpenPeek {
		const changes = this.changes();
		const own = changes.filter(({ kind }) => kind === change.kind);
		const touching = changes.filter((each) => quickDiffTouches(each.change, change.change));
		return {
			change,
			index,
			peek,
			state: {
				count: own.length,
				kind: change.kind,
				kinds: QUICK_DIFF_KINDS.filter((kind) => touching.some((each) => each.kind === kind)),
				position: own.indexOf(change) + 1,
				title: peek.title,
			},
		};
	}

	/**
	 * Peeks at a change. With `place` the peek opens below it and the cursor goes to its last line;
	 * with `focus` the editor then takes the keys even where it did not have them.
	 */
	private show(
		index: number,
		{ focus, place }: { readonly focus: boolean; readonly place: boolean },
	): void {
		const change = this.changes()[index];
		const modified = this.instance.getModel();
		const original = change === undefined ? null : (this.model?.original(change.kind) ?? null);
		if (change === undefined || modified === null || original === null) return;
		const focused = focus || this.hasFocus();
		const peek = this.open?.peek ?? this.startPeek();
		this.open = this.opened(peek, change, index);
		peek.show(change.change, { modified, original }, { place });
		if (place) {
			this.instance.setPosition({ column: 1, lineNumber: quickDiffEndLine(change.change) });
			if (focused) this.instance.focus();
		}
		this.notify();
	}

	private start(): QuickDiffModel {
		const { instance } = this;
		const model = new QuickDiffModel(this.runtime.editor.createDiffEditor, (before) =>
			this.onChanges(before),
		);
		this.model = model;
		this.decorations = instance.createDecorationsCollection();
		const container = instance.getContainerDomNode();
		// Before the editor and its widgets, whose own Escape waits until the peek is closed.
		const onKeyDown = (event: KeyboardEvent): void => {
			if (this.open === null || event.key !== 'Escape' || event.isComposing) return;
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			event.preventDefault();
			event.stopPropagation();
			this.closePeek();
		};
		container.addEventListener('keydown', onKeyDown, true);
		this.disposables.push(
			instance.onDidChangeModel(() => this.closePeek()),
			instance.onMouseDown((event) => this.onMouseDown(event)),
			instance.onMouseUp((event) => this.onMouseUp(event)),
			instance.onDidFocusEditorText(() => {
				this.current = null;
			}),
			{ dispose: () => container.removeEventListener('keydown', onKeyDown, true) },
			{ dispose: codeEditorCompactness.subscribe(() => this.mark()) },
		);
		return model;
	}

	private startPeek(): QuickDiffPeek {
		const peek = new QuickDiffPeek(this.instance, this.runtime, () => this.closePeek());
		for (const side of peek.editors()) {
			const handle = textEditorHandle(side, this.runtime);
			side.onDidFocusEditorWidget(() => {
				this.current = handle;
			});
		}
		return peek;
	}

	/** Peeks at the next or the previous change, from the cursor while no peek shows. */
	private step(direction: -1 | 1, { focus }: { readonly focus: boolean }): void {
		const { open } = this;
		const changes = this.changes();
		if (changes.length === 0) {
			this.closePeek();
			return;
		}
		if (open === null) {
			const find = direction === 1 ? nextQuickDiffChange : previousQuickDiffChange;
			this.show(find(changes, this.line(), true), { focus, place: true });
			return;
		}
		// The peek stays with its version while that has changes.
		const kind = changes.some((each) => each.kind === open.change.kind)
			? open.change.kind
			: changes[0]?.kind;
		const own = changes.flatMap((each, index) => (each.kind === kind ? [index] : []));
		const at = own.indexOf(open.index) + direction;
		const next = own[(at + own.length) % own.length];
		if (next !== undefined) this.show(next, { focus, place: true });
	}
}
