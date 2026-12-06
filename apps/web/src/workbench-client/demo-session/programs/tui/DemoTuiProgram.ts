import { websiteDemoMessages, type IntlShape } from '@orchbee/i18n';

import {
	demoTextWidth,
	span,
	type DemoLine,
	type DemoScreenContent,
	type DemoScreenSize,
	type DemoStyle,
} from '../../screen';
import type {
	DemoProgram,
	DemoProgramHost,
	DemoProgramStatus,
	DemoRenderContext,
	DemoTerminalInput,
} from '../../terminal';
import type { DemoAgentListingState } from '../shell';

/** One Panel's main terminal as the Sidebar lists it, with the sub-Agents of its child terminals. */
export interface DemoTuiMainRow {
	readonly current: boolean;
	/** Null where the terminal runs no Agent. */
	readonly state: DemoAgentListingState | null;
	/** The sub-Agents' states, most urgent first. */
	readonly subAgents: readonly DemoAgentListingState[];
	readonly title: string;
}

interface DemoTuiWorkspaceRow {
	readonly ahead: number;
	readonly behind: number;
	readonly current: boolean;
	readonly label: string;
	/** The Git branch, or the folder's name. */
	readonly location: string;
	readonly mains: readonly DemoTuiMainRow[];
}

export type DemoTuiLayout =
	| {
			readonly focused: boolean;
			readonly kind: 'pane';
			readonly presentationId: string;
			readonly state: DemoAgentListingState | null;
			readonly title: string;
	  }
	| {
			readonly first: DemoTuiLayout;
			readonly kind: 'split';
			readonly orientation: 'horizontal' | 'vertical';
			readonly ratio: number;
			readonly second: DemoTuiLayout;
	  };

/** What the terminal interface shows of the Session at one moment. */
export interface DemoTuiView {
	readonly layout: DemoTuiLayout | null;
	readonly tabs: readonly { readonly current: boolean; readonly title: string }[];
	readonly workspaces: readonly DemoTuiWorkspaceRow[];
}

/** The Session as the terminal interface reaches it. */
export interface DemoTuiSource {
	/** The terminal of the focused pane, which keys go to; null where no pane shows. */
	focused(): string | null;
	/** Sends a keystroke to a pane's terminal. */
	input(presentationId: string, input: DemoTerminalInput): void;
	/** The screen of a pane's terminal at `size`, as its program lays it out. */
	screen(
		presentationId: string,
		size: DemoScreenSize,
		context: DemoRenderContext,
	): DemoScreenContent | null;
	/** Hears every beat on which something the interface shows may have changed. */
	subscribe(listener: () => void): () => void;
	view(): DemoTuiView;
}

/** The Sidebar's width, its right padding cell included, as the terminal interface docks it. */
const SIDEBAR_COLUMNS = 30;
const DIM: DemoStyle = { dim: true };
const BOLD: DemoStyle = { bold: true };
const FRAME: DemoStyle = { foreground: 'brightBlack' };
const ACTION: DemoStyle = { inverse: true };
const STATE_STYLES: Readonly<Record<DemoAgentListingState, DemoStyle>> = {
	blocked: { foreground: 'yellow' },
	done: { foreground: 'green' },
	idle: { foreground: 'brightBlack' },
	working: { foreground: 'blue' },
};

/** The hexagons of the honeycomb mark: hollow for an Agent at rest, solid otherwise. */
function stateGlyph(state: DemoAgentListingState): string {
	return state === 'idle' ? '⬡' : '⬢';
}

interface Cell {
	style: DemoStyle | undefined;
	/** Empty for the second column of a wide character. */
	text: string;
}

/** A screen of cells that text is painted into at a position, then read back as rows. */
class CellGrid {
	readonly #rows: Cell[][];
	readonly #columns: number;

	public constructor(columns: number, rows: number) {
		this.#columns = columns;
		this.#rows = Array.from({ length: rows }, () =>
			Array.from({ length: columns }, (): Cell => ({ style: undefined, text: ' ' })),
		);
	}

	/** Paints `line` from `column` on `row`, clipped to `width` columns; the columns it took. */
	public paint(row: number, column: number, line: DemoLine, width: number): number {
		const cells = this.#rows[row];
		if (cells === undefined) return 0;
		const end = Math.min(this.#columns, column + width);
		let at = column;
		for (const part of line) {
			for (const character of part.text) {
				const characterWidth = demoTextWidth(character);
				if (characterWidth === 0) continue;
				if (at + characterWidth > end) return at - column;
				const cell = cells[at];
				if (cell !== undefined) {
					cell.text = character;
					cell.style = part.style;
				}
				if (characterWidth === 2) {
					const second = cells[at + 1];
					if (second !== undefined) {
						second.text = '';
						second.style = part.style;
					}
				}
				at += characterWidth;
			}
		}
		return at - column;
	}

	/** Paints `text` on `row` across `width` columns, as a frame's rule or a filled surface does. */
	public fill(row: number, column: number, width: number, text: string, style?: DemoStyle): void {
		this.paint(row, column, [span(text.repeat(Math.max(0, width)), style)], width);
	}

	public lines(): DemoLine[] {
		return this.#rows.map((cells) => {
			const line: { style: DemoStyle | undefined; text: string }[] = [];
			for (const cell of cells) {
				if (cell.text === '') continue;
				const last = line.at(-1);
				if (last !== undefined && last.style === cell.style) last.text += cell.text;
				else line.push({ style: cell.style, text: cell.text });
			}
			return line.map((part) => span(part.text, part.style));
		});
	}
}

interface PaneArea {
	readonly column: number;
	readonly height: number;
	readonly pane: Extract<DemoTuiLayout, { kind: 'pane' }>;
	readonly row: number;
	readonly width: number;
}

/** Each pane's area inside `column`, `row`, `width` and `height`, with one shared rule between sides. */
function layOut(
	layout: DemoTuiLayout,
	column: number,
	row: number,
	width: number,
	height: number,
	areas: PaneArea[],
): void {
	if (layout.kind === 'pane') {
		areas.push({ column, height, pane: layout, row, width });
		return;
	}
	if (layout.orientation === 'horizontal') {
		const first = Math.max(1, Math.min(width - 2, Math.round((width - 1) * layout.ratio)));
		layOut(layout.first, column, row, first, height, areas);
		layOut(layout.second, column + first + 1, row, width - first - 1, height, areas);
		return;
	}
	const first = Math.max(2, Math.min(height - 2, Math.round(height * layout.ratio)));
	layOut(layout.first, column, row, width, first, areas);
	layOut(layout.second, column, row + first, width, height - first, areas);
}

/**
 * Orchbee's terminal interface, as a bare `orchbee` opens it in a terminal: the Sidebar with every
 * Workspace and its Agents, the Tab strip, and the current Tab's panes, each drawing its own
 * terminal's screen. Keys go to the focused pane, as they do in the real interface.
 *
 * A stand-in: `WasmTuiProgram`, the real terminal interface built to WebAssembly in step 10 of that
 * work, replaces it, here and in the website's frame beside the Desktop window.
 */
export class DemoTuiProgram implements DemoProgram {
	readonly #host: DemoProgramHost;
	readonly #source: DemoTuiSource;
	readonly #stop: () => void;

	public constructor(host: DemoProgramHost, source: DemoTuiSource) {
		this.#host = host;
		this.#source = source;
		this.#stop = source.subscribe(() => host.screenChanged());
	}

	public dispose(): void {
		this.#stop();
	}

	public input(input: DemoTerminalInput): void {
		const focused = this.#source.focused();
		if (focused !== null) this.#source.input(focused, input);
		this.#host.screenChanged();
	}

	public render(size: DemoScreenSize, context: DemoRenderContext): DemoScreenContent {
		const { intl } = context;
		const { columns, rows } = size;
		const view = this.#source.view();
		const grid = new CellGrid(columns, rows);
		const sidebar = Math.min(SIDEBAR_COLUMNS, Math.max(0, columns - 20));
		this.#paintSidebar(grid, view, sidebar, rows, intl);
		const contentColumn = sidebar + 1;
		const contentWidth = columns - contentColumn;
		this.#paintTabs(grid, view, contentColumn, contentWidth);
		if (view.layout !== null && contentWidth > 4 && rows > 3) {
			const areas: PaneArea[] = [];
			layOut(view.layout, contentColumn, 1, contentWidth, rows - 1, areas);
			for (const area of areas) this.#paintPane(grid, area, context);
			// The rules between side-by-side panes run from the title line down.
			for (const area of areas) {
				const right = area.column + area.width;
				if (right >= columns) continue;
				for (let row = area.row; row < area.row + area.height; row += 1) {
					grid.fill(row, right, 1, row === area.row ? '┬' : '│', FRAME);
				}
			}
		}
		return { cursor: null, lines: grid.lines(), title: 'orchbee' };
	}

	public status(): DemoProgramStatus {
		return { agent: null, directory: '/', title: 'orchbee' };
	}

	#paintSidebar(
		grid: CellGrid,
		view: DemoTuiView,
		width: number,
		rows: number,
		intl: IntlShape,
	): void {
		if (width === 0) return;
		const list = width - 1;
		grid.paint(
			0,
			0,
			[span(` ${intl.formatMessage(websiteDemoMessages.tuiNewWorkspace)} `, ACTION)],
			list,
		);
		grid.paint(0, list - 2, [span('◧', DIM)], 2);
		grid.paint(
			1,
			0,
			[span(` ${intl.formatMessage(websiteDemoMessages.tuiSearch)} `, ACTION)],
			list,
		);
		let row = 3;
		const bottom = rows - 1;
		const heading = intl.formatMessage(websiteDemoMessages.tuiWorkspaces);
		if (row < bottom) grid.paint(row, 1, [span(heading, DIM)], list - 1);
		row += 1;
		for (const workspace of view.workspaces) {
			if (row >= bottom) break;
			const divergence: DemoLine = [
				...(workspace.ahead > 0 ? [span(`↑${workspace.ahead}`, { foreground: 'green' })] : []),
				...(workspace.behind > 0 ? [span(`↓${workspace.behind}`, { foreground: 'yellow' })] : []),
			];
			const divergenceWidth = divergence.reduce(
				(total, part) => total + demoTextWidth(part.text),
				0,
			);
			grid.paint(row, 0, [span(workspace.current ? '›' : ' ', BOLD)], 1);
			grid.paint(
				row,
				1,
				[span(workspace.label, workspace.current ? BOLD : undefined)],
				list - 2 - divergenceWidth,
			);
			grid.paint(row, list - divergenceWidth, divergence, divergenceWidth);
			row += 1;
			if (row < bottom) grid.paint(row, 1, [span(workspace.location, DIM)], list - 1);
			row += 1;
			for (const main of workspace.mains) {
				if (row >= bottom) break;
				const guide = main.current ? span('┃', BOLD) : span('│', FRAME);
				const glyph =
					main.state === null
						? span('>', DIM)
						: span(stateGlyph(main.state), STATE_STYLES[main.state]);
				grid.paint(row, 1, [guide, span('  '), glyph, span(' ')], 5);
				grid.paint(row, 6, [span(main.title, main.current ? BOLD : undefined)], list - 6);
				row += 1;
				if (main.subAgents.length > 0 && row < bottom) {
					const line: DemoLine = main.subAgents.map((state) =>
						span(stateGlyph(state), STATE_STYLES[state]),
					);
					grid.paint(row, 1, [guide], 1);
					grid.paint(row, 6, line, list - 6);
					row += 1;
				}
			}
			row += 1;
		}
		grid.paint(
			bottom,
			0,
			[span(` ${intl.formatMessage(websiteDemoMessages.tuiSettings)} `, ACTION)],
			list,
		);
		grid.paint(bottom, list - 2, [span('?', DIM)], 2);
		for (let line = 1; line < rows; line += 1) grid.fill(line, width, 1, '│', FRAME);
	}

	#paintTabs(grid: CellGrid, view: DemoTuiView, column: number, width: number): void {
		let at = column;
		for (const tab of view.tabs) {
			const text = ` ${tab.title} `;
			const taken = grid.paint(
				0,
				at,
				[span(text, tab.current ? ACTION : DIM)],
				column + width - at,
			);
			at += taken + 1;
			if (at >= column + width) return;
		}
		grid.paint(0, at, [span('+', DIM)], Math.max(0, column + width - at));
	}

	#paintPane(grid: CellGrid, area: PaneArea, context: DemoRenderContext): void {
		const { column, height, pane, row, width } = area;
		const titleStyle: DemoStyle = pane.focused ? BOLD : DIM;
		grid.fill(row, column, width, '─', pane.focused ? undefined : FRAME);
		grid.paint(
			row,
			column + 1,
			[
				span(' ', titleStyle),
				...(pane.state === null
					? []
					: [span(stateGlyph(pane.state), STATE_STYLES[pane.state]), span(' ', titleStyle)]),
				span(pane.title, titleStyle),
				span(' ', titleStyle),
			],
			width - 2,
		);
		const contentRows = height - 1;
		if (contentRows <= 0) return;
		const screen = this.#source.screen(
			pane.presentationId,
			{ columns: Math.max(1, width), rows: contentRows },
			context,
		);
		if (screen === null) return;
		for (const [index, line] of screen.lines.slice(-contentRows).entries()) {
			grid.paint(row + 1 + index, column, line, width);
		}
	}
}
