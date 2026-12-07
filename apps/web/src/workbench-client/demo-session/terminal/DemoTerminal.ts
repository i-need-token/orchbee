import {
	rasterizeDemoScreen,
	type DemoRaster,
	type DemoScreenSize,
	type DemoStyleTable,
} from '../screen';
import type {
	DemoCellSize,
	DemoProgram,
	DemoProgramFactory,
	DemoProgramStatus,
	DemoRenderContext,
	DemoTerminalCommand,
	DemoTerminalInput,
} from './demo-program';
import type { DemoFrameClock, DemoFrameClockTarget } from './DemoFrameClock';

/** What a terminal's screen is drawn for until a surface reports its own size. */
const UNSHOWN_SIZE: DemoScreenSize = { columns: 100, rows: 30 };
const UNSHOWN_CELL: DemoCellSize = { height: 16, width: 8 };

/** One attached surface's end of a terminal, which the terminal tells about each change. */
export interface DemoTerminalViewer {
	screenChanged(): void;
	flush(): void;
	close(): void;
}

export interface DemoTerminalOptions {
	readonly clock: DemoFrameClock;
	readonly context: () => DemoRenderContext;
	/**
	 * Keeps the screen of a terminal no surface shows drawn into cells as it changes, as a Host keeps
	 * every terminal's screen current; without it, cells are laid out only for a surface.
	 */
	readonly keepUnshownScreens: boolean;
	readonly program: DemoProgramFactory;
	readonly styles: DemoStyleTable;
	/** The title or the Agent report changed. */
	readonly onStatusChanged: () => void;
}

/**
 * A terminal of the simulated Session: a stack of programs, where the last started answers input
 * and draws the screen, and the surfaces attached to it.
 */
export class DemoTerminal implements DemoFrameClockTarget {
	readonly #options: DemoTerminalOptions;
	readonly #programs: DemoProgram[] = [];
	readonly #viewers = new Set<DemoTerminalViewer>();
	#disposed = false;
	#cell: DemoCellSize = UNSHOWN_CELL;
	#raster: {
		readonly cell: DemoCellSize;
		readonly locale: string;
		readonly raster: DemoRaster;
		readonly size: DemoScreenSize;
		readonly version: number;
	} | null = null;
	#size: DemoScreenSize = UNSHOWN_SIZE;
	#status: DemoProgramStatus | null = null;
	#version = 0;

	public constructor(options: DemoTerminalOptions) {
		this.#options = options;
		this.#programs.push(options.program(this.#hostFor(() => this.#programs[0])));
	}

	public get disposed(): boolean {
		return this.#disposed;
	}

	/** The program that answers input now. */
	public get foreground(): DemoProgram {
		const program = this.#programs.at(-1);
		if (program === undefined) throw new Error('A demo terminal runs no program.');
		return program;
	}

	public get size(): DemoScreenSize {
		return this.#size;
	}

	public attach(viewer: DemoTerminalViewer): () => void {
		this.#viewers.add(viewer);
		return () => {
			this.#viewers.delete(viewer);
		};
	}

	public dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		for (const viewer of this.#viewers) viewer.close();
		this.#viewers.clear();
		for (const program of [...this.#programs].reverse()) program.dispose();
		this.#programs.length = 0;
	}

	public flush(): void {
		if (this.#disposed) return;
		if (this.#viewers.size === 0) {
			if (this.#options.keepUnshownScreens) this.raster(this.#size);
			return;
		}
		for (const viewer of this.#viewers) viewer.flush();
	}

	public input(input: DemoTerminalInput): void {
		if (this.#disposed) return;
		this.foreground.input(input);
	}

	/**
	 * Hands a surface's input to the foreground program as the terminal protocol carries it, where
	 * that program reads its terminal's input itself; false where it reads keys and text alone.
	 */
	public command(command: DemoTerminalCommand): boolean {
		if (this.#disposed) return true;
		const program = this.foreground;
		if (program.command === undefined) return false;
		program.command(command);
		return true;
	}

	/** Ends every program started over the first, which answers again, as quitting each would. */
	public endStarted(): void {
		if (this.#disposed || this.#programs.length <= 1) return;
		for (const program of this.#programs.splice(1).reverse()) program.dispose();
		this.#statusChanged();
		this.screenChanged();
	}

	/** Starts a program over the one running now, as a shell starts a command in the foreground. */
	public launch(program: DemoProgramFactory): DemoProgram {
		// A program may reach its host while it is built, before the factory returns it.
		const holder: { program?: DemoProgram } = {};
		const started = program(this.#hostFor(() => holder.program));
		holder.program = started;
		this.#programs.push(started);
		this.#statusChanged();
		this.screenChanged();
		return started;
	}

	/**
	 * The screen at `size`, in cells of `cell` pixels, laid out again only when it changed since it
	 * was last laid out.
	 */
	public raster(size: DemoScreenSize, cell: DemoCellSize = this.#cell): DemoRaster {
		const context = this.#options.context();
		const cached = this.#raster;
		if (
			cached !== null &&
			cached.version === this.#version &&
			cached.locale === context.intl.locale &&
			cached.size.columns === size.columns &&
			cached.size.rows === size.rows &&
			cached.cell.width === cell.width &&
			cached.cell.height === cell.height
		) {
			return cached.raster;
		}
		const program = this.foreground;
		const { styles } = this.#options;
		const raster =
			program.raster === undefined
				? rasterizeDemoScreen(program.render(size, context), size, styles)
				: program.raster(size, cell, context, styles);
		this.#raster = { cell, locale: context.intl.locale, raster, size, version: this.#version };
		return raster;
	}

	/** Draws everything again, as a language change needs. */
	public refresh(): void {
		this.#statusChanged();
		this.screenChanged();
	}

	/** A surface reported the size it shows the terminal at; the programs lay out for it from now. */
	public resize(size: DemoScreenSize, cell: DemoCellSize = this.#cell): void {
		if (
			size.columns === this.#size.columns &&
			size.rows === this.#size.rows &&
			cell.width === this.#cell.width &&
			cell.height === this.#cell.height
		) {
			return;
		}
		this.#size = size;
		this.#cell = cell;
		this.screenChanged();
	}

	public screenChanged(): void {
		if (this.#disposed) return;
		this.#version += 1;
		for (const viewer of this.#viewers) viewer.screenChanged();
		if (this.#viewers.size > 0 || this.#options.keepUnshownScreens) {
			this.#options.clock.request(this);
		}
	}

	public status(): DemoProgramStatus {
		this.#status ??= this.foreground.status(this.#options.context());
		return this.#status;
	}

	#hostFor(program: () => DemoProgram | undefined): Parameters<DemoProgramFactory>[0] {
		return {
			exit: () => {
				const current = program();
				const index = current === undefined ? -1 : this.#programs.indexOf(current);
				if (index <= 0 || current === undefined) return;
				this.#programs.splice(index, 1);
				current.dispose();
				this.#statusChanged();
				this.screenChanged();
			},
			launch: (next) => {
				if (program() === this.#programs.at(-1)) this.launch(next);
			},
			screenChanged: () => {
				if (program() === this.#programs.at(-1)) this.screenChanged();
			},
			statusChanged: () => {
				if (program() === this.#programs.at(-1)) this.#statusChanged();
			},
		};
	}

	#statusChanged(): void {
		if (this.#disposed) return;
		this.#status = null;
		this.#options.onStatusChanged();
	}
}
