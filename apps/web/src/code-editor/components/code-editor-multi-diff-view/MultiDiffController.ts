import type { CodeEditorDiffLayout } from '../../code-editor-diff-options';
import type { CodeEditorSelection } from '../../code-editor-multi-diff-handle';
import type { CodeEditorTextHandle } from '../../code-editor-text-handle';
import { CodeEditorMultiDiffLayout } from '../../CodeEditorMultiDiffLayout';
import { CodeEditorMultiDiffModels } from '../../CodeEditorMultiDiffModels';
import type { CodeEditorTextDocument } from '../../CodeEditorTextDocument';
import type { editor } from '../../monaco-entry';
import {
	MULTI_DIFF_BOTTOM_PADDING,
	MULTI_DIFF_ESTIMATED_FILE_HEIGHT,
	MULTI_DIFF_HEADER_HEIGHT,
} from './constants/multi-diff-geometry';

/** A diff editor's selections in its modified side. */
type MultiDiffSelections = Parameters<editor.ICodeEditor['setSelections']>[0];

/** How many files that went out of sight keep their sides, for the way back to them. */
const KEPT_FILES = 10;

/** A file's two sides, held until they are let go of. */
export interface MultiDiffSides {
	readonly modified: CodeEditorTextDocument<editor.ITextModel>;
	readonly original: CodeEditorTextDocument<editor.ITextModel>;
	readonly release: () => void;
}

/** Whether a side's first read has yet to land. */
function isUnread({ modified, original }: MultiDiffSides): boolean {
	return [modified, original].some((side) => side.getState().kind === 'loading');
}

/** One file of a multi-diff. */
export interface MultiDiffEntry {
	/** The file's identity in the list: unique within it, and stable as the list changes. */
	readonly key: string;
	/** The file's name, which its header shows and a refusal quotes. */
	readonly name: string;
	/** Where the file is, such as its folder, which its header shows after the name. */
	readonly description: string;
	/** The file's path, which picks its icon. */
	readonly path: string;
	/** Where a renamed file was; null for any other. */
	readonly renamedFrom: MultiDiffRenamedFrom | null;
	/** Whether the file has both sides, and at one path. */
	readonly status: 'added' | 'deleted' | 'modified' | 'renamed';
	/** Holds the file's sides while its diff shows, and a little longer. */
	readonly hold: () => MultiDiffSides;
}

/** Where a renamed file was, as its header shows it. */
interface MultiDiffRenamedFrom {
	readonly description: string;
	readonly name: string;
	readonly path: string;
}

/** What one slot of the pool shows. A slot keeps the same object while nothing it shows changes. */
export interface MultiDiffSlot {
	readonly entry: MultiDiffEntry;
	readonly collapsed: boolean;
	/** The file's top edge in the content, in CSS pixels. */
	readonly top: number;
	readonly height: number;
	readonly frameHeight: number;
	/** The file's sides; null while it is collapsed. */
	readonly sides: MultiDiffSides | null;
	/** The left side's share of the width, while the sides show beside each other; VS Code's half. */
	readonly splitRatio: number | undefined;
	/** The width of the view, which every diff editor takes. */
	readonly width: number;
}

/** How one file of a multi-diff was left. */
interface MultiDiffFileState {
	readonly collapsed: boolean;
	/** The measured height of the file's diff or placeholder, which places the files below it. */
	readonly contentHeight: number | undefined;
	readonly selections: MultiDiffSelections | undefined;
	readonly splitRatio: number | undefined;
}

/**
 * Where a multi-diff was scrolled and how its files were left, as VS Code's multi-diff editor keeps
 * its view state: the offsets, the file at the top of the view and how far into it, and each file's
 * collapsed state and selections. A file's measured height comes along, as VS Code's view model keeps
 * it, so the view returns to the same place without measuring the files above it again.
 */
export interface CodeEditorMultiDiffViewState {
	/** The file that takes the keys, as VS Code keeps its active item; null before any had them. */
	readonly activeKey: string | null;
	/** The file at the top of the view and how far into it, which outlasts changes to the list. */
	readonly anchor: { readonly key: string; readonly offset: number } | null;
	readonly files: ReadonlyMap<string, MultiDiffFileState>;
	readonly scrollLeft: number;
	readonly scrollTop: number;
}

/** What takes the keys for the file a slot shows. */
interface MultiDiffFocusTarget {
	/** The file the slot shows. */
	readonly key: string;
	focus(): void;
}

/** What takes the keys for a file that shows no diff. */
interface MultiDiffSlotHeader extends MultiDiffFocusTarget {
	/** Whether the file is collapsed, and not refused as a diff. */
	readonly collapsed: boolean;
}

/** A change of a file: its first or last, or the one after or before its cursor. */
type MultiDiffChange = 'first' | 'last' | 'next' | 'previous';

/** What the view is on its way to, once the file can show it. */
interface MultiDiffArrival {
	/** The change that takes the cursor; null leaves the cursor where it is. */
	readonly change: MultiDiffChange | null;
	/** Whether the file takes the keys. */
	readonly focus: boolean;
	/** The file; null for the first one listed. */
	readonly key: string | null;
}

/** The size of a slot's diff editor, and how far it is scrolled, in CSS pixels. */
interface MultiDiffEditorPlace {
	readonly height: number;
	readonly scrollLeft: number;
	readonly scrollTop: number;
	readonly width: number;
}

/** The part of a slot's diff editor that the controller drives. */
export interface MultiDiffSlotEditor extends MultiDiffFocusTarget {
	readonly layout: CodeEditorDiffLayout;
	/** The right side, the same object for every file the slot shows. */
	readonly modified: CodeEditorTextHandle;
	/** Both sides, whose commands act on the current one. */
	readonly whole: CodeEditorTextHandle;
	/** Goes to a change of the file, if it has it and its diff is computed. */
	goTo(change: MultiDiffChange): 'gone' | 'none' | 'uncomputed';
	/** Takes the size its file's frame leaves it, and shows the part of the file the view reaches. */
	place(place: MultiDiffEditorPlace): void;
	selections(): MultiDiffSelections | null;
}

/**
 * A mounted multi-diff: its files' heights and the offsets the view shows, which files the view
 * shows, and the pool of slots that shows them. A file keeps its slot, and the slot's diff editor,
 * while it stays in sight or has the keys; a file scrolling in takes a slot that a file scrolling
 * out left, so there are only as many editors as files in sight at once, and one more at most. It
 * holds the sides of the files whose diffs those slots show, and of a few that showed last.
 *
 * All files share one sideways offset, as in VS Code's multi-diff, which the files in sight bound:
 * the view scrolls as far as the widest of them overflows it.
 *
 * Views read it through `subscribe` and the snapshot getters, which return the same value until
 * what they describe changes. Diff editors, which the view cannot redraw, take their offsets
 * through the slot editors they lend it.
 */
export class MultiDiffController {
	readonly models = new CodeEditorMultiDiffModels();
	private readonly layout = new CodeEditorMultiDiffLayout();
	private entries: readonly MultiDiffEntry[] = [];
	private readonly indexes = new Map<string, number>();
	/** The sides the files hold, the file that showed last at the end. */
	private readonly holds = new Map<
		string,
		{ readonly entry: MultiDiffEntry; readonly sides: MultiDiffSides }
	>();
	private disposed = false;
	private readonly collapsedKeys = new Set<string>();
	/** The measured height of each file's diff or placeholder, while the file is listed. */
	private readonly contentHeights = new Map<string, number>();
	/** Each file's selections from when it last left its editor, while the file is listed. */
	private readonly keptSelections = new Map<string, MultiDiffSelections>();
	/** The file last revealed or focused, VS Code's active item. */
	private activeKeyValue: string | null = null;
	private arrival: MultiDiffArrival | null = null;
	/** Whether every file's divider moves together, VS Code's Resize All Diffs Together. */
	private syncSplit = true;
	/** Where a drag of any file's divider last left it. */
	private sharedRatio: number | undefined;
	/** Where each file's divider is while they move apart. */
	private readonly splitRatios = new Map<string, number>();
	private readonly slotKeys: (string | null)[] = [];
	/** The files in sight, each in a slot. */
	private inSight: ReadonlySet<string> = new Set();
	private slotsValue: readonly (MultiDiffSlot | null)[] = [];
	private viewWidth = 0;
	private viewHeight = 0;
	/** How far each slot's diff overflows the view sideways, while it shows one. */
	private readonly overflows = new Map<number, number>();
	private maxScrollLeftValue = 0;
	private scrollLeftValue = 0;
	/** A restored sideways offset that waits for files wide enough to reach it. */
	private pendingScrollLeft: number | null = null;
	/** The sizes the view rendered last. */
	private rendered = { contentHeight: 0, scrollWidth: 0 };
	private element: HTMLElement | null = null;
	private horizontalElement: HTMLElement | null = null;
	private overflowWidgetsValue: HTMLElement | null = null;
	/** Whether an offset moved by the controller's own choice and its scroller has yet to follow. */
	private scrollPending = false;
	private scrollLeftPending = false;
	private readonly listeners = new Set<() => void>();
	private readonly slotElements = new Map<number, HTMLElement>();
	private readonly slotEditors = new Map<number, MultiDiffSlotEditor>();
	/** The headers of the slots whose file shows no diff to take the keys. */
	private readonly slotHeaders = new Map<number, MultiDiffSlotHeader>();

	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	get contentHeight(): number {
		return this.layout.totalHeight;
	}

	get scrollTop(): number {
		return this.layout.scrollTop;
	}

	get scrollLeft(): number {
		return this.scrollLeftValue;
	}

	/** How far the view scrolls sideways: as far as the widest file in sight overflows it. */
	get maxScrollLeft(): number {
		return this.maxScrollLeftValue;
	}

	/** The width of the view, which the sideways scrollbar spans. */
	get viewportWidth(): number {
		return this.viewWidth;
	}

	/** Whether every file is collapsed, which turns VS Code's Collapse All Diffs into Expand All. */
	get allCollapsed(): boolean {
		return this.entries.every((entry) => this.collapsedKeys.has(entry.key));
	}

	/** One entry per slot of the pool: what it shows, or null while it waits for a file. */
	get slots(): readonly (MultiDiffSlot | null)[] {
		return this.slotsValue;
	}

	slot(slot: number): MultiDiffSlot | null {
		return this.slotsValue[slot] ?? null;
	}

	/** Whether the file that takes the keys can take them yet. */
	get focusable(): boolean {
		return this.focusTarget() !== null;
	}

	focus(): void {
		this.focusTarget()?.focus();
	}

	/** Records that a file's diff or header took the keys. */
	focused(key: string): void {
		if (this.arrivalKey() !== key) this.arrival = null;
		if (this.activeKey === key) return;
		this.activeKeyValue = key;
		this.notify();
	}

	/**
	 * A file's diff is computed. The file the view is on its way to goes to its change now, as the
	 * first file does when a list shows from the start: VS Code's multi-diff selects the first change
	 * once it loads.
	 */
	computed(key: string): void {
		if (this.arrivalKey() === key) this.arrive();
	}

	/** The file a list of the files selects. */
	get currentKey(): string | null {
		if (this.activeKey !== null && this.inSight.has(this.activeKey)) return this.activeKey;
		const anchor = this.layout.anchor();
		return (anchor === null ? undefined : this.entries[anchor.index]?.key) ?? this.activeKey;
	}

	/** The active file, VS Code's active item; null without one. */
	get activeKey(): string | null {
		return this.activeKeyValue;
	}

	/** The active file's editor, VS Code's active control; null while none shows it. */
	get activeEditor(): MultiDiffSlotEditor | null {
		return this.activeKey === null ? null : this.editorOf(this.activeKey);
	}

	/** Every editor that shows a file. */
	get shownEditors(): Iterable<MultiDiffSlotEditor> {
		return this.slotEditors.values();
	}

	goToChange(direction: 'next' | 'previous'): void {
		const { activeKey } = this;
		if (activeKey === null || !this.indexes.has(activeKey)) {
			this.goToFile(0, 'first');
			return;
		}
		this.expand(activeKey);
		if (this.slotKeys.includes(activeKey)) {
			this.arrival = { change: direction, focus: false, key: activeKey };
			this.arrive();
		} else this.goPast(activeKey, direction);
	}

	/** Opens a listed file as a list of the files does; one that takes the keys expands first. */
	open(key: string, focus: boolean): void {
		if (!this.indexes.has(key)) return;
		if (focus) this.expand(key);
		this.reveal(key);
		if (!focus) return;
		this.arrival = { change: null, focus, key };
		this.arrive();
	}

	/** Moves every file's divider together, or each one's apart from where they are. */
	setSyncSplit(syncSplit: boolean): void {
		if (syncSplit === this.syncSplit) return;
		if (!syncSplit) {
			for (const { key } of this.entries) this.keepSplitRatio(key, this.sharedRatio);
		}
		this.syncSplit = syncSplit;
		this.update();
	}

	/** Follows a drag of a file's divider, or its reset with undefined. */
	setSplitRatio(key: string, ratio: number | undefined): void {
		this.sharedRatio = ratio;
		this.keepSplitRatio(key, ratio);
		this.update();
	}

	clampScrollTop(offset: number): number {
		return this.layout.clampScrollTop(offset);
	}

	clampScrollLeft(offset: number): number {
		return Math.max(0, Math.min(offset, this.maxScrollLeftValue));
	}

	/**
	 * Where the diff editors put widgets such as the hover, outside every file's frame, so a widget
	 * shows above the files after its own, as VS Code's multi-diff hosts them.
	 */
	get overflowWidgets(): HTMLElement | null {
		return this.overflowWidgetsValue;
	}

	/**
	 * The elements that scroll, which follow offsets the controller chooses: the list, and the
	 * sideways scrollbar under it. The widgets' host goes with them.
	 */
	attach(
		element: HTMLElement | null,
		horizontalElement: HTMLElement | null,
		overflowWidgets: HTMLElement | null,
	): void {
		this.element = element;
		this.horizontalElement = horizontalElement;
		this.overflowWidgetsValue = overflowWidgets;
	}

	setEntries(entries: readonly MultiDiffEntry[]): void {
		if (entries === this.entries) return;
		this.entries = entries;
		this.indexes.clear();
		for (const [index, entry] of entries.entries()) this.indexes.set(entry.key, index);
		for (const key of this.collapsedKeys) {
			if (!this.indexes.has(key)) this.collapsedKeys.delete(key);
		}
		for (const key of this.contentHeights.keys()) {
			if (!this.indexes.has(key)) this.contentHeights.delete(key);
		}
		for (const key of this.keptSelections.keys()) {
			if (!this.indexes.has(key)) this.keptSelections.delete(key);
		}
		for (const key of this.splitRatios.keys()) {
			if (!this.indexes.has(key)) this.splitRatios.delete(key);
		}
		for (const [key, { sides }] of this.holds) {
			if (this.indexes.has(key)) continue;
			this.holds.delete(key);
			sides.release();
		}
		this.models.retain(new Set(this.indexes.keys()));
		this.layout.reset(entries.map((entry) => this.fileHeight(entry.key)));
		this.update();
	}

	setViewport(width: number, height: number): void {
		this.viewWidth = Math.max(0, Math.floor(width));
		this.viewHeight = Math.max(0, Math.floor(height));
		this.layout.setViewportHeight(this.viewHeight);
		this.update();
	}

	/** Follows the list's offset after the person scrolled it. */
	scrollTo(offset: number): void {
		// The list's own echo of an offset the controller chose leaves what still waits to show waiting.
		if (Math.abs(offset - this.layout.scrollTop) >= 1) {
			this.pendingScrollLeft = null;
			this.arrival = null;
		}
		this.layout.scrollTo(offset);
		this.update();
	}

	/**
	 * Follows sideways scrolling: the person's, from the wheel or the scrollbar, or a diff editor's that
	 * scrolled itself, as to reveal its cursor, which every file then follows.
	 */
	scrollLeftTo(offset: number): void {
		this.pendingScrollLeft = null;
		const next = this.clampScrollLeft(offset);
		if (next === this.scrollLeftValue) return;
		this.scrollLeftValue = next;
		this.scrollLeftPending = true;
		this.update();
	}

	/** Expands or collapses a file; one collapsed from its header at the top keeps the header there. */
	toggle(key: string): void {
		const index = this.indexes.get(key);
		if (index === undefined) return;
		if (!this.collapsedKeys.delete(key)) this.collapsedKeys.add(key);
		const { top } = this.layout.geometry(index);
		this.layout.setHeight(index, this.fileHeight(key));
		if (top < this.layout.scrollTop) {
			this.layout.scrollTo(top);
			this.scrollPending = true;
		}
		this.update();
	}

	/** Scrolls a listed file to the top of the view, as VS Code's multi-diff reveals one. */
	reveal(key: string): void {
		const index = this.indexes.get(key);
		if (index === undefined) return;
		this.activeKeyValue = key;
		this.arrival = null;
		this.placeAnchor(index, 0);
		this.scrollPending = true;
		this.update();
	}

	/** VS Code's Collapse All Diffs. */
	collapseAll(): void {
		this.setAllCollapsed(true);
	}

	/** VS Code's Expand All Diffs. */
	expandAll(): void {
		this.setAllCollapsed(false);
	}

	/** Records the height of a file's diff, or of the placeholder in its place. */
	setContentHeight(key: string, height: number): void {
		if (this.contentHeights.get(key) === height) return;
		this.contentHeights.set(key, height);
		const index = this.indexes.get(key);
		if (index === undefined || this.collapsedKeys.has(key)) return;
		const offset = this.layout.scrollTop;
		this.layout.setHeight(index, this.fileHeight(key));
		if (this.layout.scrollTop !== offset) this.scrollPending = true;
		this.update();
	}

	/** Records how far a slot's diff overflows the view sideways; 0 once it shows none. */
	setOverflow(slot: number, overflow: number): void {
		const value = Math.max(0, overflow);
		if ((this.overflows.get(slot) ?? 0) === value) return;
		if (value === 0) this.overflows.delete(slot);
		else this.overflows.set(slot, value);
		let widest = 0;
		for (const each of this.overflows.values()) widest = Math.max(widest, each);
		// The scrollbar shows again at the shared offset.
		if (this.maxScrollLeftValue === 0 && widest > 0) this.scrollLeftPending = true;
		this.maxScrollLeftValue = widest;
		this.placeScrollLeft(this.pendingScrollLeft ?? this.scrollLeftValue);
		this.update();
	}

	/** Lends the controller the element of a slot, which tells whether its file has the keys. */
	setSlotElement(slot: number, element: HTMLElement | null): void {
		if (element === null) this.slotElements.delete(slot);
		else this.slotElements.set(slot, element);
	}

	/**
	 * Lends the controller a slot's diff editor, or takes it back with null. The editor takes the place
	 * of the file it shows at once, and then as the view scrolls and the file's height changes.
	 */
	setSlotEditor(slot: number, slotEditor: MultiDiffSlotEditor | null): void {
		if (slotEditor === null) {
			const lent = this.slotEditors.get(slot);
			if (lent !== undefined) this.keepSelections(lent);
			this.slotEditors.delete(slot);
			this.notify();
			return;
		}
		this.slotEditors.set(slot, slotEditor);
		this.place(slotEditor);
		if (this.arrivalKey() === slotEditor.key) this.arrive();
		this.notify();
	}

	/** Lends the controller the header of a slot whose file shows no diff, or takes it back with null. */
	setSlotHeader(slot: number, header: MultiDiffSlotHeader | null): void {
		if (header === null) {
			this.slotHeaders.delete(slot);
		} else {
			this.slotHeaders.set(slot, header);
			if (this.arrivalKey() === header.key) this.arrive();
		}
		this.notify();
	}

	/** The selections a file had when it last left its editor, for the next editor that shows it. */
	selectionsOf(key: string): MultiDiffSelections | undefined {
		return this.keptSelections.get(key);
	}

	/** The main selection a file has in the editor that shows it, else had in the one it last left. */
	currentSelection(key: string): CodeEditorSelection | null {
		const shown = this.editorOf(key);
		const main = (shown === null ? this.keptSelections.get(key) : shown.selections())?.[0];
		if (main === undefined) return null;
		const { positionColumn, positionLineNumber, selectionStartColumn, selectionStartLineNumber } =
			main;
		const forward =
			selectionStartLineNumber < positionLineNumber ||
			(selectionStartLineNumber === positionLineNumber && selectionStartColumn <= positionColumn);
		return forward
			? {
					endColumn: positionColumn,
					endLineNumber: positionLineNumber,
					startColumn: selectionStartColumn,
					startLineNumber: selectionStartLineNumber,
				}
			: {
					endColumn: selectionStartColumn,
					endLineNumber: selectionStartLineNumber,
					startColumn: positionColumn,
					startLineNumber: positionLineNumber,
				};
	}

	/**
	 * Follows a diff editor that scrolled itself, as to reveal its cursor: the view moves so that the
	 * file sits at its top, scrolled as its editor is. The editor of a file that its frame shows whole
	 * scrolls only for content the frame is about to grow for, and goes back.
	 */
	followInnerScroll(key: string, scrollTop: number): void {
		const index = this.indexes.get(key);
		if (index === undefined) return;
		const geometry = this.layout.geometry(index);
		if (Math.abs(scrollTop - geometry.innerScrollTop) < 1) return;
		if (geometry.frameHeight === geometry.height) {
			const shown = this.editorOf(key);
			if (shown !== null) this.place(shown);
			return;
		}
		this.scrollView(
			geometry.top + Math.min(Math.max(0, scrollTop), geometry.height - geometry.frameHeight),
		);
	}

	/**
	 * Follows the cursor of a file's diff editor, whose frame may reach out of sight: the view scrolls as
	 * little as shows the row, below the header that stays at the top of the view.
	 */
	followCursor(key: string, row: { readonly height: number; readonly top: number }): void {
		const index = this.indexes.get(key);
		if (index === undefined || this.collapsedKeys.has(key)) return;
		const highest = this.layout.geometry(index).top + row.top;
		const lowest = highest + MULTI_DIFF_HEADER_HEIGHT + row.height - this.viewHeight;
		const offset = Math.min(Math.max(this.layout.scrollTop, lowest), highest);
		if (offset !== this.layout.scrollTop) this.scrollView(offset);
	}

	/** Takes the content height and the scroll width that the view rendered last. */
	setRendered(rendered: { readonly contentHeight: number; readonly scrollWidth: number }): void {
		this.rendered = rendered;
		this.flushScroll();
	}

	/** The view state to keep as the view lets go of its files. */
	viewState(): CodeEditorMultiDiffViewState {
		for (const slotEditor of this.slotEditors.values()) this.keepSelections(slotEditor);
		const files = new Map<string, MultiDiffFileState>();
		for (const { key } of this.entries) {
			files.set(key, {
				collapsed: this.collapsedKeys.has(key),
				contentHeight: this.contentHeights.get(key),
				selections: this.keptSelections.get(key),
				splitRatio: this.splitRatioOf(key),
			});
		}
		const anchor = this.layout.anchor();
		const anchorKey = anchor === null ? undefined : this.entries[anchor.index]?.key;
		return {
			activeKey: this.activeKey,
			anchor:
				anchor === null || anchorKey === undefined
					? null
					: { key: anchorKey, offset: anchor.offset },
			files,
			scrollLeft: this.scrollLeftValue,
			scrollTop: this.layout.scrollTop,
		};
	}

	/**
	 * Shows the listed files as a view state left them, or from the start without one. The file at
	 * the top returns to the top; a sideways offset waits until files wide enough to reach it show.
	 */
	restore(state: CodeEditorMultiDiffViewState | undefined): void {
		this.activeKeyValue = state?.activeKey ?? null;
		this.arrival = state === undefined ? { change: 'first', focus: false, key: null } : null;
		this.collapsedKeys.clear();
		this.keptSelections.clear();
		this.splitRatios.clear();
		for (const [key, file] of state?.files ?? []) {
			if (!this.indexes.has(key)) continue;
			if (file.collapsed) this.collapsedKeys.add(key);
			if (file.selections !== undefined) this.keptSelections.set(key, file.selections);
			this.keepSplitRatio(key, file.splitRatio);
			// A height measured since stays: it is the file's diff as it is now.
			if (file.contentHeight !== undefined && !this.contentHeights.has(key)) {
				this.contentHeights.set(key, file.contentHeight);
			}
		}
		this.layout.reset(this.entries.map((entry) => this.fileHeight(entry.key)));
		const anchor = state?.anchor ?? null;
		const anchorIndex = anchor === null ? undefined : this.indexes.get(anchor.key);
		if (anchor === null || anchorIndex === undefined) this.layout.scrollTo(state?.scrollTop ?? 0);
		else this.placeAnchor(anchorIndex, anchor.offset);
		this.scrollPending = true;
		this.scrollLeftValue = 0;
		this.scrollLeftPending = true;
		const scrollLeft = state?.scrollLeft ?? 0;
		this.pendingScrollLeft = scrollLeft > 0 ? scrollLeft : null;
		this.placeScrollLeft(scrollLeft);
		this.update();
	}

	dispose(): void {
		this.disposed = true;
		this.models.dispose();
		for (const { sides } of this.holds.values()) sides.release();
		this.holds.clear();
	}

	private focusTarget(): MultiDiffFocusTarget | null {
		const { activeKey } = this;
		const key =
			activeKey !== null && this.slotKeys.includes(activeKey) ? activeKey : this.currentKey;
		return key === null ? null : this.focusTargetOf(key);
	}

	/** What takes the keys for a file: its diff, or its header while it shows none. */
	private focusTargetOf(key: string): MultiDiffFocusTarget | null {
		const collapsed = this.collapsedKeys.has(key);
		for (const header of this.slotHeaders.values()) {
			// The header of a file that just expanded waits for its diff.
			if (header.key === key && header.collapsed === collapsed) return header;
		}
		return this.editorOf(key);
	}

	private editorOf(key: string): MultiDiffSlotEditor | null {
		for (const slotEditor of this.slotEditors.values()) {
			if (slotEditor.key === key) return slotEditor;
		}
		return null;
	}

	/** The file the view is on its way to. */
	private arrivalKey(): string | null {
		return this.arrival === null ? null : (this.arrival.key ?? this.entries[0]?.key ?? null);
	}

	/** Ends the way to a file once the file can show what it leads to. */
	private arrive(): void {
		const key = this.arrivalKey();
		if (this.arrival === null || key === null) return;
		const { change, focus } = this.arrival;
		const target = this.focusTargetOf(key);
		if (target === null) return;
		const shown = this.editorOf(key);
		// A file without a diff has no change to go to.
		const outcome = change === null || shown !== target ? 'none' : shown.goTo(change);
		if (outcome === 'uncomputed') return;
		this.arrival = null;
		if (outcome === 'none' && (change === 'next' || change === 'previous')) {
			this.goPast(key, change);
			return;
		}
		this.activeKeyValue = key;
		if (focus) target.focus();
		this.notify();
	}

	/** Goes to the file after or before another, around the list's end. */
	private goPast(key: string, direction: 'next' | 'previous'): void {
		const index = this.indexes.get(key);
		const { length } = this.entries;
		if (index === undefined) return;
		const step = direction === 'next' ? 1 : -1;
		this.goToFile((index + step + length) % length, direction === 'next' ? 'first' : 'last');
	}

	/** Reveals a file and goes to its first or last change, with the keys. */
	private goToFile(index: number, change: 'first' | 'last'): void {
		const key = this.entries[index]?.key;
		if (key === undefined) return;
		this.expand(key);
		this.reveal(key);
		this.arrival = { change, focus: true, key };
		this.arrive();
	}

	private scrollView(offset: number): void {
		this.layout.scrollTo(offset);
		this.scrollPending = true;
		this.update();
	}

	/** Moves the scrollers to offsets the controller chose, once the content they need has rendered. */
	private flushScroll(): void {
		const { contentHeight, scrollWidth } = this.rendered;
		if (this.scrollPending && this.element !== null && contentHeight === this.layout.totalHeight) {
			this.scrollPending = false;
			this.element.scrollTop = this.layout.scrollTop;
		}
		if (
			this.scrollLeftPending &&
			this.horizontalElement !== null &&
			scrollWidth === this.viewWidth + this.maxScrollLeftValue
		) {
			this.scrollLeftPending = false;
			this.horizontalElement.scrollLeft = this.scrollLeftValue;
		}
	}

	private expand(key: string): void {
		const index = this.indexes.get(key);
		if (index === undefined || !this.collapsedKeys.delete(key)) return;
		this.layout.setHeight(index, this.fileHeight(key));
		this.update();
	}

	private splitRatioOf(key: string): number | undefined {
		return this.syncSplit ? this.sharedRatio : this.splitRatios.get(key);
	}

	private keepSplitRatio(key: string, ratio: number | undefined): void {
		if (ratio === undefined) this.splitRatios.delete(key);
		else this.splitRatios.set(key, ratio);
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}

	private keepSelections(slotEditor: MultiDiffSlotEditor): void {
		if (!this.indexes.has(slotEditor.key)) return;
		const selections = slotEditor.selections();
		if (selections !== null) this.keptSelections.set(slotEditor.key, selections);
	}

	/** Collapses or expands every file, keeping the file at the top of the view at the top. */
	private setAllCollapsed(collapsed: boolean): void {
		const anchor = this.layout.anchor();
		if (collapsed) {
			for (const { key } of this.entries) this.collapsedKeys.add(key);
		} else {
			this.collapsedKeys.clear();
		}
		this.layout.reset(this.entries.map((entry) => this.fileHeight(entry.key)));
		if (anchor !== null) this.placeAnchor(anchor.index, anchor.offset);
		this.scrollPending = true;
		this.update();
	}

	/**
	 * Scrolls a file to the top of the view, as far into it as before; an offset past the file's end
	 * shows the file from its start, as VS Code maps the view's top through a file that shrank.
	 */
	private placeAnchor(index: number, offset: number): void {
		const { height, top } = this.layout.geometry(index);
		this.layout.scrollTo(top + (offset < height ? offset : 0));
	}

	/** Moves the sideways offset toward `wanted` as far as the files in sight reach. */
	private placeScrollLeft(wanted: number): void {
		const next = this.clampScrollLeft(wanted);
		if (this.pendingScrollLeft !== null && next >= this.pendingScrollLeft) {
			this.pendingScrollLeft = null;
		}
		if (next === this.scrollLeftValue) return;
		this.scrollLeftValue = next;
		this.scrollLeftPending = true;
	}

	/** Gives an editor the size its file's frame leaves it, scrolled as the view's offsets reach it. */
	private place(slotEditor: MultiDiffSlotEditor): void {
		const index = this.indexes.get(slotEditor.key);
		if (index === undefined || this.collapsedKeys.has(slotEditor.key)) return;
		const { frameHeight, innerScrollTop } = this.layout.geometry(index);
		slotEditor.place({
			height: Math.max(0, frameHeight - MULTI_DIFF_HEADER_HEIGHT - MULTI_DIFF_BOTTOM_PADDING),
			scrollLeft: this.scrollLeftValue,
			scrollTop: innerScrollTop,
			width: this.viewWidth,
		});
	}

	private fileHeight(key: string): number {
		if (this.collapsedKeys.has(key)) return MULTI_DIFF_HEADER_HEIGHT;
		const content = this.contentHeights.get(key);
		return content === undefined
			? MULTI_DIFF_ESTIMATED_FILE_HEIGHT
			: MULTI_DIFF_HEADER_HEIGHT + content + MULTI_DIFF_BOTTOM_PADDING;
	}

	/** Whether the file a slot shows has the keys. */
	private holdsKeys(slot: number): boolean {
		const element = this.slotElements.get(slot);
		return element?.contains(element.ownerDocument.activeElement) === true;
	}

	/** Lends the slots to the files in sight, scrolls their editors, and tells the views. */
	private update(): void {
		const range = this.layout.visibleRange();
		const visible = new Set<string>();
		if (range !== null) {
			for (const entry of this.entries.slice(range.first, range.last + 1)) visible.add(entry.key);
		}
		this.inSight = visible;
		const placed = new Set<string>();
		for (const [slot, key] of this.slotKeys.entries()) {
			if (key === null) continue;
			// VS Code keeps the file that has the keys, which would be lost with its editor.
			if (visible.has(key) || (this.indexes.has(key) && this.holdsKeys(slot))) placed.add(key);
			else this.slotKeys[slot] = null;
		}
		for (const key of visible) {
			if (placed.has(key)) continue;
			const free = this.slotKeys.indexOf(null);
			if (free === -1) this.slotKeys.push(key);
			else this.slotKeys[free] = key;
		}
		this.holdShown();
		let changed = this.slotsValue.length !== this.slotKeys.length;
		const slots = this.slotKeys.map((key, slot) => {
			const previous = this.slotsValue[slot] ?? null;
			const next = key === null ? null : this.describe(key, previous);
			if (next !== previous) changed = true;
			return next;
		});
		if (changed) this.slotsValue = slots;
		for (const slotEditor of this.slotEditors.values()) this.place(slotEditor);
		this.notify();
		// Offsets that wait for no new content can move the scrollers now.
		if (!changed) this.flushScroll();
	}

	/**
	 * Holds the sides of the files whose diffs the slots show, and lets go of those out of sight the
	 * longest, past the few kept for the way back to them. A file that left before it was read is let
	 * go of at once, as its reads would only keep the files in sight waiting for theirs.
	 */
	private holdShown(): void {
		if (this.disposed) return;
		const shown = new Set<string>();
		for (const key of this.slotKeys) {
			if (key === null || this.collapsedKeys.has(key)) continue;
			const index = this.indexes.get(key);
			const entry = index === undefined ? undefined : this.entries[index];
			if (entry === undefined) continue;
			shown.add(key);
			const held = this.holds.get(key);
			this.holds.delete(key);
			if (held?.entry === entry) {
				this.holds.set(key, held);
			} else {
				this.holds.set(key, { entry, sides: entry.hold() });
				held?.sides.release();
			}
		}
		for (const [key, { sides }] of this.holds) {
			if (shown.has(key) || !isUnread(sides)) continue;
			this.holds.delete(key);
			sides.release();
		}
		let kept = this.holds.size - shown.size;
		for (const [key, { sides }] of this.holds) {
			if (kept <= KEPT_FILES) return;
			if (shown.has(key)) continue;
			this.holds.delete(key);
			sides.release();
			kept -= 1;
		}
	}

	private describe(key: string, previous: MultiDiffSlot | null): MultiDiffSlot | null {
		const index = this.indexes.get(key);
		const entry = index === undefined ? undefined : this.entries[index];
		if (index === undefined || entry === undefined) return null;
		const { frameHeight, height, top } = this.layout.geometry(index);
		const collapsed = this.collapsedKeys.has(key);
		const sides = collapsed ? null : (this.holds.get(key)?.sides ?? null);
		const splitRatio = this.splitRatioOf(key);
		if (
			previous?.entry === entry &&
			previous.collapsed === collapsed &&
			previous.top === top &&
			previous.height === height &&
			previous.frameHeight === frameHeight &&
			previous.sides === sides &&
			previous.splitRatio === splitRatio &&
			previous.width === this.viewWidth
		) {
			return previous;
		}
		return { collapsed, entry, frameHeight, height, sides, splitRatio, top, width: this.viewWidth };
	}
}
