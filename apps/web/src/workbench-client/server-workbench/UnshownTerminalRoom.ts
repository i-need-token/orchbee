import type { TerminalGeometry } from '@orchbee/terminal-protocol';

import type { LiveInterfaceReading } from '../../agent-conversation-live';
import { UNSHOWN_TERMINAL_GEOMETRY as USUAL } from './unshown-terminal';

type TerminalSize = Pick<TerminalGeometry, 'columns' | 'rows'>;
/**
 * What came of asking for a size: the terminal has it, another Client controls the terminal or it
 * cannot be resized now, or this window shows it, whose surface sizes it.
 */
export type UnshownTerminalResize = 'given' | 'refused' | 'shown';
/** What a size gives an Agent: less than the usual room, that, or the rows for what is higher too. */
type Room = 'high' | 'small' | 'usual';

/** The rows a terminal has while its Agent draws something the usual ones cut off. */
const HIGH_ROWS = 480;
/** How long a screen may read as one nothing can read before it gets the rows: a redraw reads so briefly. */
const UNREAD_MILLISECONDS = 250;
/** How long the Agent may take to draw a screen that reads once the terminal has another size. */
const REDRAW_MILLISECONDS = 1000;
/** A terminal that needs the rows again this soon after it lost them keeps them. */
const AGAIN_MILLISECONDS = 5000;
/** A terminal whose size another Client controls is asked for again after this. */
const REFUSED_MILLISECONDS = 5000;
/** One this window shows is asked for again after this, as it shows it beneath only for a moment. */
const SHOWN_MILLISECONDS = 250;

function roomOf({ columns, rows }: TerminalSize): Room {
	if (columns < USUAL.columns || rows < USUAL.rows) return 'small';
	return rows < HIGH_ROWS ? 'usual' : 'high';
}

/** Whether the screen shows nothing that may be high: the Agent's input box alone, or no Agent. */
function isLow(reading: LiveInterfaceReading): boolean {
	if (reading.kind === 'none') return true;
	if (reading.kind !== 'read') return false;
	const { surface } = reading;
	return surface.kind === 'main' && surface.sideQuestion === null && surface.subagent === null;
}

/**
 * The size of a terminal whose Agent's conversation shows in its place, for as long as the window
 * reads it. A smaller one gets the usual room. An Agent cuts what is higher than the window, such as
 * a long script a subagent asks to run, at the window's edge, and nothing can read the screen then:
 * the terminal gets more rows until the screen shows nothing that may need them, as each sample of
 * the screen costs by its size. A screen that cannot be read counts as one only where the rows did not
 * help either, or are not to be had.
 */
export class UnshownTerminalRoom {
	/** Asks again for the size another Client refused. */
	#asksAgain: ReturnType<typeof setTimeout> | null = null;
	#closed = false;
	readonly #counts: (reading: LiveInterfaceReading) => void;
	/** Whether the terminal keeps the rows, as its Agent needed them again right after it lost them. */
	#keepsRows = false;
	/** When the terminal last lost the rows; null for never. */
	#lostRowsAt: number | null = null;
	/** What the terminal shows, and its size then; null while the Session does not tell that. */
	#now: { readonly reading: LiveInterfaceReading; readonly size: TerminalSize } | null = null;
	readonly #resize: (geometry: TerminalGeometry) => Promise<UnshownTerminalResize>;
	#resizing = false;
	/** The room in which a screen that cannot be read is given time to read. */
	#unread: { readonly room: Room; readonly timer: ReturnType<typeof setTimeout> } | null = null;
	/** Whether the rows did not help, after which they are tried again only once some screen reads. */
	#unreadable = false;

	/**
	 * `counts` takes each reading once it counts, and `resize` gives the terminal a size, where that is
	 * to be had now.
	 */
	constructor(
		counts: (reading: LiveInterfaceReading) => void,
		resize: (geometry: TerminalGeometry) => Promise<UnshownTerminalResize>,
	) {
		this.#counts = counts;
		this.#resize = resize;
	}

	/** Takes what the terminal shows at `size`, null where that is not told; whether it counts now. */
	take(reading: LiveInterfaceReading, size: TerminalSize | null): boolean {
		this.#now = size === null ? null : { reading, size };
		const room = size === null ? null : roomOf(size);
		const waits = reading.kind === 'unknown' && room !== null && !this.#unreadable;
		if (waits) {
			this.#awaitRead(room);
		} else {
			this.#endWait();
			if (reading.kind === 'read' && room === 'usual') this.#unreadable = false;
			this.#counts(reading);
		}
		this.#fit();
		return !waits;
	}

	/** Ends the reading. Rows that a request on the screen needs stay, so that it reads whole later. */
	close(): void {
		this.#closed = true;
		this.#endWait();
		if (this.#asksAgain !== null) clearTimeout(this.#asksAgain);
		const now = this.#now;
		if (now === null || roomOf(now.size) !== 'high') return;
		if (now.reading.kind !== 'read' || isLow(now.reading)) void this.#resize(this.#usual(now.size));
	}

	#usual({ columns }: TerminalSize): TerminalGeometry {
		return { ...USUAL, columns: Math.max(columns, USUAL.columns) };
	}

	/** Gives a screen that cannot be read some time to read in a terminal with this room. */
	#awaitRead(room: Room): void {
		if (this.#unread?.room === room) return;
		this.#endWait();
		const wait = room === 'usual' ? UNREAD_MILLISECONDS : REDRAW_MILLISECONDS;
		this.#unread = { room, timer: setTimeout(() => this.#stillUnread(room), wait) };
	}

	#endWait(): void {
		if (this.#unread !== null) clearTimeout(this.#unread.timer);
		this.#unread = null;
	}

	#stillUnread(room: Room): void {
		if (room === 'usual') void this.#giveRows();
		else if (room === 'high') this.#giveUp();
		// The usual room is not to be had for now, and the rows are for a terminal that has it.
		else this.#countUnread();
	}

	async #giveRows(): Promise<void> {
		const now = this.#now;
		if (now === null) return;
		if (this.#lostRowsAt !== null && Date.now() - this.#lostRowsAt < AGAIN_MILLISECONDS) {
			this.#keepsRows = true;
		}
		this.#resizing = true;
		const usual = this.#usual(now.size);
		const isGiven = (await this.#resize({ ...usual, rows: HIGH_ROWS })) === 'given';
		this.#resizing = false;
		if (this.#closed) {
			if (isGiven) void this.#resize(usual);
			return;
		}
		if (this.#unread?.room === 'usual') {
			if (!isGiven) this.#giveUp();
			else {
				const timer = setTimeout(() => this.#giveUp(), REDRAW_MILLISECONDS);
				this.#unread = { room: 'usual', timer };
			}
		}
		this.#fit();
	}

	#giveUp(): void {
		this.#endWait();
		this.#unreadable = true;
		this.#countUnread();
		this.#fit();
	}

	/** Has the screen that cannot be read count as it is. */
	#countUnread(): void {
		if (this.#now !== null) this.#counts(this.#now.reading);
	}

	/** Gives the terminal the usual room where it has less, or has rows that nothing there needs. */
	#fit(): void {
		const now = this.#now;
		if (this.#closed || this.#resizing || this.#asksAgain !== null || now === null) return;
		const { reading, size } = now;
		const room = roomOf(size);
		if (room === 'usual') return;
		if (room === 'high') {
			const over =
				reading.kind === 'unknown'
					? this.#unreadable
					: isLow(reading) && (reading.kind === 'none' || !this.#keepsRows);
			if (!over) return;
			this.#lostRowsAt = Date.now();
		}
		const usual = this.#usual(size);
		const rows = room === 'small' ? Math.max(size.rows, usual.rows) : usual.rows;
		this.#resizing = true;
		void this.#resize({ ...usual, rows }).then((resized) => {
			this.#resizing = false;
			if (this.#closed) return;
			if (resized === 'given') {
				// Only a later reading tells whether the size it was given is still the right one.
				if (this.#now !== now) this.#fit();
				return;
			}
			this.#asksAgain = setTimeout(
				() => {
					this.#asksAgain = null;
					this.#fit();
				},
				resized === 'shown' ? SHOWN_MILLISECONDS : REFUSED_MILLISECONDS,
			);
		});
	}
}
