import type { TerminalGeometry } from '@orchbee/terminal-protocol';
import type { ProjectedTerminalCommand } from '@orchbee/workbench-client-protocol';

/** How a cell is drawn, by its place in the style table every frame of the preview carries. */
const PreviewStyle = { accent: 3, dim: 1, plain: 0, strong: 2 } as const;
type PreviewStyleId = (typeof PreviewStyle)[keyof typeof PreviewStyle];

interface PreviewCell {
	readonly grapheme: string;
	readonly style: PreviewStyleId;
}

/** The program's screen at the terminal's size: its rows from the top and where its cursor stands. */
export interface PreviewScreen {
	readonly cursor: { readonly column: number; readonly row: number; readonly visible: boolean };
	readonly rows: readonly (readonly PreviewCell[])[];
	readonly title: string;
}

/** One surface's end of the terminal, which the terminal tells of each change. */
export interface PreviewTerminalSurface {
	/** Whether this surface holds the terminal's input, and its size if it sizes the terminal. */
	controlChanged(holds: boolean): void;
	screenChanged(): void;
}

const OPTIONS = [
	'Yes',
	"Yes, and don't ask again this session",
	'No, and tell the agent what to do',
];
const UNSIZED: TerminalGeometry = {
	cellPixelHeight: 17,
	cellPixelWidth: 8,
	columns: 100,
	rows: 30,
};

/**
 * One terminal shown by several surfaces at once, in a Host's place: it keeps a single grid, which
 * only the surface holding its control sizes, and runs a program that asks an Agent's question.
 * Every size a surface without that control asks for is counted, so the page can show that none
 * came from a view.
 */
export class PreviewTerminal {
	readonly #surfaces = new Set<PreviewTerminalSurface>();
	readonly #log: string[] = [];
	#controller: PreviewTerminalSurface | null = null;
	#escapes = 0;
	#geometry: TerminalGeometry = UNSIZED;
	readonly #listeners = new Set<() => void>();
	readonly #promptAtTop: boolean;
	#selected = 0;
	#typed = '';
	#unsizedRequests = 0;

	/**
	 * `promptAtTop` draws the screen of a program that hides its cursor while it shows a prompt: the
	 * prompt from the top row, with blank rows below it.
	 */
	public constructor(options: { readonly promptAtTop?: boolean } = {}) {
		this.#promptAtTop = options.promptAtTop === true;
	}

	public get geometry(): TerminalGeometry {
		return this.#geometry;
	}

	public get controller(): PreviewTerminalSurface | null {
		return this.#controller;
	}

	/** The sizes asked by surfaces that do not size the terminal; a view should ask for none. */
	public get unsizedRequests(): number {
		return this.#unsizedRequests;
	}

	public attach(surface: PreviewTerminalSurface): () => void {
		this.#surfaces.add(surface);
		return () => {
			this.#surfaces.delete(surface);
			if (this.#controller === surface) this.#controller = null;
			this.#changed();
		};
	}

	/** Gives the terminal's control to `surface`, as acquire does while no one holds it. */
	public acquire(surface: PreviewTerminalSurface): boolean {
		if (this.#controller !== null) return false;
		this.#controller = surface;
		this.#changed();
		return true;
	}

	/** Moves the terminal's control to `surface`, as a takeover does, and tells both ends. */
	public takeover(surface: PreviewTerminalSurface): void {
		const previous = this.#controller;
		if (previous === surface) return;
		this.#controller = surface;
		previous?.controlChanged(false);
		surface.controlChanged(true);
		this.#changed();
	}

	public resize(surface: PreviewTerminalSurface, geometry: TerminalGeometry): void {
		if (surface !== this.#controller) {
			this.#unsizedRequests += 1;
			this.#changed();
			return;
		}
		const current = this.#geometry;
		if (
			current.columns === geometry.columns &&
			current.rows === geometry.rows &&
			current.cellPixelWidth === geometry.cellPixelWidth &&
			current.cellPixelHeight === geometry.cellPixelHeight
		) {
			return;
		}
		this.#geometry = geometry;
		this.#screenChanged();
	}

	/** A view's renderer asked for a size it has no lease to ask for. */
	public refuseViewSize(): void {
		this.#unsizedRequests += 1;
		this.#changed();
	}

	public input(surface: PreviewTerminalSurface, command: ProjectedTerminalCommand): void {
		if (surface !== this.#controller) return;
		switch (command.kind) {
			case 'paste-input':
			case 'text-input':
				this.#type(command.payload.text);
				return;
			case 'key-input': {
				const { action, composing, key, modifiers, text } = command.payload;
				if (action === 'release' || composing) return;
				this.#key(key, modifiers.alt || modifiers.control || modifiers.meta ? '' : text);
				return;
			}
			default:
		}
	}

	/** Hears every change of the terminal's size, control or screen, as the page's readout does. */
	public subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}

	public screen(): PreviewScreen {
		const { columns, rows } = this.#geometry;
		const width = Math.max(columns, 1);
		const inner = Math.max(width - 4, 0);
		const lines: PreviewCell[][] = [];
		const boxed = (text: string, style: PreviewStyleId): PreviewCell[] => [
			...cells('│ ', PreviewStyle.dim),
			...cells(text.slice(0, inner).padEnd(inner), style),
			...cells(' │', PreviewStyle.dim),
		];
		const fixed: PreviewCell[][] = [
			cells(`╭${'─'.repeat(Math.max(width - 2, 0))}╮`, PreviewStyle.dim),
			boxed('Bash command', PreviewStyle.strong),
			boxed('', PreviewStyle.plain),
			boxed('  pnpm --filter @orchbee/web typecheck', PreviewStyle.plain),
			boxed('  Check the types of the web application', PreviewStyle.dim),
			boxed('', PreviewStyle.plain),
			boxed('Do you want to proceed?', PreviewStyle.plain),
			...OPTIONS.map((option, index) =>
				index === this.#selected
					? boxed(`> ${String(index + 1)}. ${option}`, PreviewStyle.accent)
					: boxed(`  ${String(index + 1)}. ${option}`, PreviewStyle.plain),
			),
			cells(`╰${'─'.repeat(Math.max(width - 2, 0))}╯`, PreviewStyle.dim),
			cells(`> ${this.#typed}`, PreviewStyle.plain),
			cells(
				`  ${String(columns)}x${String(rows)} · esc ${String(this.#escapes)} · up/down choose · enter confirm`,
				PreviewStyle.dim,
			),
		];
		const history = [
			...Array.from(
				{ length: 40 },
				(_, index) => `  step ${String(index + 1)} compiled module-${String(index + 1)}.ts`,
			),
			...this.#log,
		];
		if (this.#promptAtTop) {
			const shownRows = fixed.slice(0, rows);
			while (shownRows.length < rows) shownRows.push([]);
			return {
				cursor: { column: 0, row: 0, visible: false },
				rows: shownRows.map((line) => fit(line, width)),
				title: 'preview agent',
			};
		}
		const logRows = Math.max(rows - fixed.length, 0);
		for (const line of history.slice(Math.max(history.length - logRows, 0))) {
			lines.push(cells(line, line.startsWith('  chose') ? PreviewStyle.accent : PreviewStyle.dim));
		}
		while (lines.length < logRows) lines.push([]);
		lines.push(...fixed);
		const shown = lines.slice(Math.max(lines.length - rows, 0));
		const inputRow = shown.length - 2;
		return {
			cursor: {
				column: Math.min(2 + [...this.#typed].length, width - 1),
				row: Math.max(inputRow, 0),
				visible: true,
			},
			rows: shown.map((line) => fit(line, width)),
			title: 'preview agent',
		};
	}

	#type(text: string): void {
		for (const character of text) {
			if (character === '\r' || character === '\n') this.#confirm();
			else if (character >= ' ' && character !== '\u007f') this.#typed += character;
		}
		this.#screenChanged();
	}

	#key(key: string, text: string): void {
		switch (key) {
			case 'ArrowUp':
				this.#selected = (this.#selected + OPTIONS.length - 1) % OPTIONS.length;
				break;
			case 'ArrowDown':
				this.#selected = (this.#selected + 1) % OPTIONS.length;
				break;
			case 'Enter':
			case 'NumpadEnter':
				this.#confirm();
				break;
			case 'Backspace':
				this.#typed = [...this.#typed].slice(0, -1).join('');
				break;
			case 'Escape':
				this.#escapes += 1;
				this.#typed = '';
				break;
			default:
				this.#type(text);
				return;
		}
		this.#screenChanged();
	}

	#confirm(): void {
		const typed = this.#typed.length === 0 ? '' : `: ${this.#typed}`;
		this.#log.push(
			`  chose ${String(this.#selected + 1)}. ${OPTIONS[this.#selected] ?? ''}${typed}`,
		);
		this.#typed = '';
	}

	#screenChanged(): void {
		for (const surface of this.#surfaces) surface.screenChanged();
		this.#changed();
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}
}

function cells(text: string, style: PreviewStyleId): PreviewCell[] {
	return [...text].map((grapheme) => ({ grapheme, style }));
}

function fit(line: readonly PreviewCell[], width: number): PreviewCell[] {
	const fitted = line.slice(0, width);
	while (fitted.length < width) fitted.push({ grapheme: ' ', style: PreviewStyle.plain });
	return fitted;
}
