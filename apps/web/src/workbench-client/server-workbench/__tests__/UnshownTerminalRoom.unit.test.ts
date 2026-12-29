import type { TerminalGeometry } from '@orchbee/terminal-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LiveInterfaceReading } from '../../../agent-conversation-live';
import { UNSHOWN_TERMINAL_GEOMETRY as USUAL } from '../unshown-terminal';
import { UnshownTerminalRoom, type UnshownTerminalResize } from '../UnshownTerminalRoom';

/** What an Agent draws: how many rows it takes, and how it reads where the window has them. */
interface Drawn {
	readonly reading: LiveInterfaceReading;
	readonly rows: number;
}

function inputBox(subagent: { call: string; name: string; tool: string } | null): Drawn {
	return {
		reading: {
			kind: 'read',
			surface: {
				atWork: null,
				busy: false,
				compactsAt: null,
				draft: null,
				ended: null,
				kind: 'main',
				mode: 'default',
				model: null,
				models: null,
				queued: [],
				reply: null,
				retry: null,
				reviews: 0,
				shells: [],
				sideQuestion: null,
				subagent,
			},
		},
		rows: subagent === null ? 10 : 210,
	};
}

const BOX = inputBox(null);
const LONG_REQUEST = inputBox({ call: 'Bash(a long script)', name: 'self: Helper', tool: 'Bash' });
const NEVER_READS: Drawn = { reading: { kind: 'unknown', request: false }, rows: 10 };

/** A terminal whose Agent draws its screen again a little after each change of its size. */
class DrawingTerminal {
	changes = 0;
	readonly counted: LiveInterfaceReading[] = [];
	drawn = BOX;
	/** Whether another Client controls the size. */
	refuses = false;
	readonly room = new UnshownTerminalRoom(
		(reading) => this.counted.push(reading),
		(geometry) => this.#resize(geometry),
	);
	/** Whether this window shows the terminal, whose surface sizes it. */
	shown = false;
	size: TerminalGeometry = USUAL;

	async shows(drawn: Drawn, milliseconds = 3000): Promise<void> {
		this.counted.length = 0;
		this.drawn = drawn;
		this.#read();
		await vi.advanceTimersByTimeAsync(milliseconds);
	}

	async #resize(geometry: TerminalGeometry): Promise<UnshownTerminalResize> {
		if (this.refuses) return 'refused';
		if (this.shown) return 'shown';
		this.changes += 1;
		this.size = geometry;
		setTimeout(() => this.#read(), 100);
		return 'given';
	}

	#read(): void {
		const whole = this.drawn.rows <= this.size.rows;
		this.room.take(whole ? this.drawn.reading : { kind: 'unknown', request: false }, this.size);
	}
}

describe('the room of a terminal whose conversation shows', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('has the rows for a request that is higher only while it shows', async () => {
		const terminal = new DrawingTerminal();
		await terminal.shows(LONG_REQUEST);
		expect(terminal.counted).toEqual([LONG_REQUEST.reading]);
		await terminal.shows(BOX);
		expect(terminal.size).toEqual(USUAL);
	});

	it('is tried once for a screen nothing can read', async () => {
		const terminal = new DrawingTerminal();
		await terminal.shows(NEVER_READS, 60_000);
		expect(terminal.counted.at(-1)).toEqual({ kind: 'unknown', request: false });
		expect(terminal.size).toEqual(USUAL);
		expect(terminal.changes).toBe(2);
		await terminal.shows(BOX);
		await terminal.shows(LONG_REQUEST);
		expect(terminal.counted).toEqual([LONG_REQUEST.reading]);
	});

	it('stays high where the rows are needed again right after', async () => {
		const terminal = new DrawingTerminal();
		await terminal.shows(LONG_REQUEST);
		await terminal.shows(BOX);
		await terminal.shows(LONG_REQUEST);
		await terminal.shows(BOX);
		expect(terminal.size.rows).toBeGreaterThan(LONG_REQUEST.rows);
		terminal.room.close();
		expect(terminal.size).toEqual(USUAL);
	});

	it('is there again once this window showed the terminal at another size for a while', async () => {
		const terminal = new DrawingTerminal();
		terminal.shown = true;
		terminal.size = { ...USUAL, columns: 60, rows: 30 };
		await terminal.shows(BOX);
		expect(terminal.changes).toBe(0);
		terminal.shown = false;
		await vi.advanceTimersByTimeAsync(500);
		expect(terminal.size).toEqual(USUAL);
	});

	it('is left to another Client that controls it', async () => {
		const terminal = new DrawingTerminal();
		terminal.refuses = true;
		await terminal.shows(LONG_REQUEST);
		expect(terminal.counted).toEqual([{ kind: 'unknown', request: false }]);
	});
});
