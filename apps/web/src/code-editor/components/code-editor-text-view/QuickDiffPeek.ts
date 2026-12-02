import { codeEditorDisplay } from '../../code-editor-display';
import {
	COMPACT_EDITOR_PARTS,
	SHOWN_EDITOR_PARTS,
	type CodeEditorParts,
} from '../../code-editor-parts';
import { codeEditorLanguageOptions } from '../../codeEditorLanguageOptions';
import { DiffEditorSides } from '../../DiffEditorSides';
import { followCodeEditorDisplay } from '../../followCodeEditorDisplay';
import { followDiffDeletedLines } from '../../followDiffDeletedLines';
import type { CodeEditorLineChange } from '../../line-change-edits';
import type { editor } from '../../monaco-entry';
import { offerEditorContextMenu } from '../../offerEditorContextMenu';
import { quickDiffChangeType, quickDiffEndLine, quickDiffHeight } from '../../quick-diff-changes';
import { followDiffWordWrap } from '../../word-wrap';
import styles from './QuickDiffPeek.module.css';

/** What the peek never shows, whatever the editors around it do. */
const PEEK_DISPLAY_OPTIONS = {
	minimap: { enabled: false },
	stickyScroll: { enabled: false },
} satisfies editor.IEditorOptions;

/** VS Code's peek editor: the change inline, over the diff editor's defaults. */
const PEEK_DIFF_EDITOR_OPTIONS = {
	...SHOWN_EDITOR_PARTS,
	contextmenu: false,
	diffAlgorithm: 'advanced',
	fixedOverflowWidgets: true,
	ignoreTrimWhitespace: false,
	originalEditable: false,
	renderGutterMenu: false,
	renderIndicators: false,
	renderOverviewRuler: false,
	renderSideBySide: false,
	scrollBeyondLastLine: false,
	scrollbar: {
		...SHOWN_EDITOR_PARTS.scrollbar,
		horizontalHasArrows: false,
		useShadows: true,
		verticalHasArrows: false,
	},
} satisfies editor.IStandaloneDiffEditorConstructionOptions;

/** What the peek shows around the change. */
const PEEK_PARTS: CodeEditorParts = {
	compact: COMPACT_EDITOR_PARTS,
	shown: () => ({ ...SHOWN_EDITOR_PARTS, scrollbar: PEEK_DIFF_EDITOR_OPTIONS.scrollbar }),
};

const ARROW_SIZE = '--ob-comp-code-editor-peek-arrow-size';
const BLOCK_SIZE = '--ob-comp-code-editor-peek-block-size';
const BLOCK_START = '--ob-comp-code-editor-peek-block-start';
const INLINE_SIZE = '--ob-comp-code-editor-peek-inline-size';
const INLINE_START = '--ob-comp-code-editor-peek-inline-start';
const TITLE_SIZE = '--ob-comp-code-editor-peek-title-size';

/** Where the peek waits, out of sight, until the editor places its space. */
const UNPLACED = '-1000px';

/** The widths of the frame's upper and lower edges, and of the line below the title. */
const FRAME_LINES = 3;

/** The lines, exclusive, that dragging the lower edge resizes the peek between. */
const MIN_RESIZED_LINES = 5;
const MAX_RESIZED_LINES = 35;

/** What the peek needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface QuickDiffPeekRuntime {
	readonly editor: Pick<
		typeof editor,
		'EditorOption' | 'MouseTargetType' | 'ScrollType' | 'colorizeModelLine' | 'createDiffEditor'
	>;
}

/** The space the editor leaves for the peek, with the widget that shows over it. */
interface PeekPlace {
	readonly id: string;
	readonly widget: editor.IOverlayWidget;
	readonly zone: editor.IViewZone;
}

function part(className: string): HTMLElement {
	const element = document.createElement('div');
	element.className = styles[className] ?? '';
	return element;
}

/**
 * VS Code's peek at one change: a title bar its owner fills over an inline diff of the whole file,
 * scrolled to the change, in a space the editor leaves below the change's last line. Dragging its
 * lower edge resizes it by whole lines.
 */
export class QuickDiffPeek {
	/** The title bar. */
	public readonly title: HTMLElement;
	private readonly arrow: editor.IEditorDecorationsCollection;
	private bodyHeight = 0;
	private change: CodeEditorLineChange | null = null;
	private readonly diffEditor: editor.IStandaloneDiffEditor;
	private disposed = false;
	private readonly frame: HTMLElement;
	private readonly instance: editor.IStandaloneCodeEditor;
	private readonly listeners: { dispose(): void }[] = [];
	private readonly node: HTMLElement;
	private readonly onFolded: () => void;
	private place: PeekPlace | null = null;
	private placing = false;
	private readonly runtime: QuickDiffPeekRuntime;
	private readonly sides: DiffEditorSides;
	private waitingReveal: { dispose(): void } | null = null;

	/** `onFolded` hears that the lines the peek shows below were folded away. */
	public constructor(
		instance: editor.IStandaloneCodeEditor,
		runtime: QuickDiffPeekRuntime,
		onFolded: () => void,
	) {
		this.instance = instance;
		this.runtime = runtime;
		this.onFolded = onFolded;
		this.node = part('peek');
		this.node.dataset['slot'] = 'code-editor-quick-diff-peek';
		this.frame = part('frame');
		this.title = part('title');
		const body = part('body');
		const sash = part('sash');
		sash.setAttribute('aria-hidden', 'true');
		this.frame.append(this.title, body);
		this.node.append(this.frame, sash);
		this.arrow = instance.createDecorationsCollection();
		const shown = instance.getModel();
		this.diffEditor = runtime.editor.createDiffEditor(body, {
			...(shown === null ? null : codeEditorLanguageOptions(shown.getLanguageId())),
			...PEEK_DIFF_EDITOR_OPTIONS,
			readOnly: instance.getRawOptions().readOnly === true,
		});
		this.sides = new DiffEditorSides(this.diffEditor);
		const stopDisplay = followCodeEditorDisplay(
			codeEditorDisplay,
			(options) => this.diffEditor.updateOptions({ ...options, ...PEEK_DISPLAY_OPTIONS }),
			this.editors(),
			PEEK_PARTS,
		);
		this.listeners.push(
			{ dispose: stopDisplay },
			followDiffDeletedLines(this.diffEditor, runtime),
			followDiffWordWrap(this.diffEditor),
			instance.onDidLayoutChange(() => this.layout()),
			...this.editors().map((each) => offerEditorContextMenu(each, runtime.editor)),
		);
		this.followSash(sash);
	}

	/** Whether `node` lies in one of the peek's editors. */
	public editorContains(node: Node): boolean {
		return this.editors().some((each) => each.getContainerDomNode().contains(node));
	}

	public dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.waitingReveal?.dispose();
		for (const listener of this.listeners) listener.dispose();
		this.arrow.clear();
		const { place } = this;
		this.place = null;
		if (place !== null) {
			this.instance.changeViewZones((accessor) => accessor.removeZone(place.id));
			this.instance.removeOverlayWidget(place.widget);
		}
		this.diffEditor.dispose();
		this.sides.release();
	}

	/** The peek's editors: the version's, and the text's own. */
	public editors(): readonly [
		original: editor.IStandaloneCodeEditor,
		modified: editor.IStandaloneCodeEditor,
	] {
		return [this.diffEditor.getOriginalEditor(), this.diffEditor.getModifiedEditor()];
	}

	public focus(): void {
		this.diffEditor.focus();
	}

	public hasTextFocus(): boolean {
		return this.editors().some((each) => each.hasTextFocus());
	}

	/**
	 * Shows a change of the text against a version. With `place`, the peek opens below the change, as
	 * high as the change needs up to a third of the editor, and scrolls into sight; otherwise it keeps
	 * its place and height.
	 */
	public show(
		change: CodeEditorLineChange,
		models: { readonly modified: editor.ITextModel; readonly original: editor.ITextModel },
		{ place }: { readonly place: boolean },
	): void {
		this.change = change;
		const type = quickDiffChangeType(change);
		this.frame.dataset['change'] = type;
		this.waitingReveal?.dispose();
		const reveal = this.diffEditor.onDidUpdateDiff(() => {
			reveal.dispose();
			// The inline diff makes room for the version's lines only after it hears of its diff.
			setTimeout(() => {
				if (!this.disposed && this.change === change) this.revealChange(change);
			}, 0);
		});
		this.waitingReveal = reveal;
		this.sides.show(models);
		const line = quickDiffEndLine(change);
		this.arrow.set([
			{
				options: {
					className: [styles['arrow'], styles[type]].filter((name) => name !== undefined).join(' '),
				},
				// A column in, where the arrow is clear of the gutter.
				range: { endColumn: 2, endLineNumber: line, startColumn: 2, startLineNumber: line },
			},
		]);
		if (place) this.placeBelow(line, quickDiffHeight(change));
	}

	private arrowHeight(): number {
		return Math.round(this.lineHeight() / 3);
	}

	/** Resizes the peek as its lower edge is dragged. */
	private followSash(sash: HTMLElement): void {
		let drag: { readonly from: number; readonly lines: number } | null = null;
		const end = (): void => {
			drag = null;
		};
		sash.addEventListener('pointerdown', (event) => {
			if (event.button !== 0 || this.place === null) return;
			event.preventDefault();
			event.stopPropagation();
			sash.setPointerCapture(event.pointerId);
			drag = { from: event.clientY, lines: this.place.zone.heightInLines ?? 0 };
		});
		sash.addEventListener('pointermove', (event) => {
			const { place } = this;
			if (drag === null || place === null) return;
			const lines = drag.lines + Math.trunc((event.clientY - drag.from) / this.lineHeight());
			if (lines <= MIN_RESIZED_LINES || lines >= MAX_RESIZED_LINES) return;
			if (place.zone.heightInLines === lines) return;
			place.zone.heightInLines = lines;
			this.instance.changeViewZones((accessor) => accessor.layoutZone(place.id));
		});
		sash.addEventListener('pointerup', end);
		sash.addEventListener('pointercancel', end);
	}

	/** Fits the peek between the editor's left edge, or a minimap there, and its minimap. */
	private layout(): void {
		const { minimap, verticalScrollbarWidth, width } = this.instance.getLayoutInfo();
		const inner = Math.max(0, width - minimap.minimapWidth - verticalScrollbarWidth);
		const left = minimap.minimapLeft === 0 ? minimap.minimapWidth : 0;
		this.node.style.setProperty(INLINE_START, `${left}px`);
		this.node.style.setProperty(INLINE_SIZE, `${inner}px`);
		this.diffEditor.layout({ height: this.bodyHeight, width: inner });
	}

	private lineHeight(): number {
		return this.instance.getOption(this.runtime.editor.EditorOption.lineHeight);
	}

	/** Opens the peek's space below a line, and shows the peek over it. */
	private placeBelow(line: number, changeHeight: number): void {
		const lineHeight = this.lineHeight();
		const editorLines = this.instance.getLayoutInfo().height / lineHeight;
		// The arrow, the frame and the title take two lines; three lie on each side of the change.
		const wanted = Math.min(changeHeight + 2 + 6, Math.floor(Math.floor(editorLines) / 3));
		// A pixel more for the line below the title.
		const heightInLines = Math.min(wanted + 1 / lineHeight, Math.max(12, editorLines * 0.8));
		const zone: editor.IViewZone = {
			afterColumn: 1,
			afterLineNumber: line,
			domNode: document.createElement('div'),
			heightInLines,
			onComputedHeight: (height) => this.resize(height),
			onDomNodeTop: (top) => this.node.style.setProperty(BLOCK_START, `${top}px`),
			ordinal: 10_000,
		};
		const widget: editor.IOverlayWidget = {
			getDomNode: () => this.node,
			getId: () => 'orchbee.quick-diff-peek',
			getPosition: () => null,
		};
		this.placing = true;
		this.instance.changeViewZones((accessor) => {
			const before = this.place;
			if (before !== null) {
				accessor.removeZone(before.id);
				this.instance.removeOverlayWidget(before.widget);
			}
			this.node.style.setProperty(BLOCK_START, UNPLACED);
			this.place = { id: accessor.addZone(zone), widget, zone };
			this.instance.addOverlayWidget(widget);
		});
		this.resize(heightInLines * lineHeight);
		this.placing = false;
		const lineCount = this.instance.getModel()?.getLineCount() ?? line;
		this.instance.revealLineInCenterIfOutsideViewport(
			Math.min(line + 1, lineCount),
			this.runtime.editor.ScrollType.Smooth,
		);
	}

	/** Takes the height of the space, which the editor works out from its lines. */
	private resize(height: number): void {
		if (height <= 0) {
			if (!this.placing) this.onFolded();
			return;
		}
		const arrow = this.arrowHeight();
		const title = Math.ceil(this.lineHeight() * 1.2);
		// The editor draws the arrow, outside of the peek, so both read the sizes from its container.
		const { style } = this.instance.getContainerDomNode();
		style.setProperty(ARROW_SIZE, `${arrow}px`);
		style.setProperty(BLOCK_SIZE, `${height}px`);
		style.setProperty(TITLE_SIZE, `${title}px`);
		this.bodyHeight = Math.max(0, height - 2 * arrow - title - FRAME_LINES);
		this.layout();
	}

	/** Scrolls the diff to the change, with a line around it where it has both sides. */
	private revealChange(change: CodeEditorLineChange): void {
		const { modifiedEndLineNumber: end, modifiedStartLineNumber: start } = change;
		const { Immediate } = this.runtime.editor.ScrollType;
		const type = quickDiffChangeType(change);
		if (type === 'deleted') this.diffEditor.revealLinesInCenter(start, start + 1, Immediate);
		else if (type === 'added') this.diffEditor.revealLinesInCenter(start, end, Immediate);
		else this.diffEditor.revealLinesInCenter(start - 1, end + 1, Immediate);
	}
}
