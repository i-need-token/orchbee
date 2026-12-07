import {
	CellWidth,
	SelectionChangedSchema,
	type AttachmentId,
	type HostEpoch,
} from '@orchbee/terminal-protocol';
import type {
	ProjectedTerminalCommand,
	ProjectedTerminalEvent,
	ProjectedTerminalFailure,
} from '@orchbee/workbench-client-protocol';

import type { ProjectedTerminalTransport } from '../../terminal-projection';
import { encodeDemoFrame, type DemoRaster, type DemoStyleTable } from '../screen';
import { decodeDemoTerminalInput } from './terminal-input-decoding';
import type { DemoFrameClock } from './DemoFrameClock';
import type { DemoTerminal, DemoTerminalViewer } from './DemoTerminal';

/** A frame that was never acknowledged no longer holds the next one back after this long. */
const UNACKNOWLEDGED_FRAME_MILLISECONDS = 1_000;
/** The demo keeps one generation per attachment, so every frame carries the first. */
const GENERATION = 1n;
const SELECTION_PREVIEW_CHARACTERS = 512;

export interface DemoTerminalGeometry {
	readonly cellPixelHeight: number;
	readonly cellPixelWidth: number;
	readonly columns: number;
	readonly rows: number;
}

interface DemoCellPoint {
	readonly column: number;
	readonly row: number;
}

interface DemoSelection {
	readonly end: DemoCellPoint;
	readonly rectangle: boolean;
	readonly start: DemoCellPoint;
}

/**
 * One surface's attachment to a demo terminal, in the Host's place: it sends the screen as OBTF
 * frames, one at a time as the renderer applies them, as deltas of the rows that changed; it answers
 * selection as the Host owns it; and it hands input to the terminal's program, raw to a program
 * that reads its terminal's input itself and as keys and text to any other.
 */
export class DemoTerminalAttachment implements DemoTerminalViewer {
	public readonly attachmentId: AttachmentId;
	public readonly transport: ProjectedTerminalTransport;
	readonly #clock: DemoFrameClock;
	readonly #detach: () => void;
	readonly #hostEpoch: HostEpoch;
	readonly #styles: DemoStyleTable;
	readonly #terminal: DemoTerminal;
	#anchor: DemoCellPoint | null = null;
	#changed = true;
	#closed = false;
	#demand: 'active' | 'paused' = 'active';
	#geometry: DemoTerminalGeometry;
	#inFlightSince: number | null = null;
	#listener: ((value: unknown) => void) | null = null;
	#needsSnapshot = true;
	#revision = 0n;
	#selection: DemoSelection | null = null;
	#sent: DemoRaster | null = null;
	#sequence = 0n;

	public constructor(options: {
		readonly attachmentId: AttachmentId;
		readonly clock: DemoFrameClock;
		readonly geometry: DemoTerminalGeometry;
		readonly hostEpoch: HostEpoch;
		readonly styles: DemoStyleTable;
		readonly terminal: DemoTerminal;
	}) {
		this.attachmentId = options.attachmentId;
		this.#clock = options.clock;
		this.#geometry = options.geometry;
		this.#hostEpoch = options.hostEpoch;
		this.#styles = options.styles;
		this.#terminal = options.terminal;
		this.#sizeTerminal();
		this.#detach = this.#terminal.attach(this);
		this.transport = {
			close: () => this.close(),
			projectionBufferTrust: 'external',
			send: (command) => this.#receive(command),
			subscribe: (listener) => {
				this.#listener = listener;
				this.#needsSnapshot = true;
				this.#request();
				return () => {
					if (this.#listener === listener) this.#listener = null;
				};
			},
		};
	}

	public close(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#listener = null;
		this.#detach();
	}

	/** The surface applied the frame of `sequence`, so the next one may go. */
	public applied(sequence: bigint): void {
		this.#acknowledge(sequence.toString());
	}

	/** The surface could not apply a frame and waits for a snapshot. */
	public needSnapshot(): void {
		if (this.#closed) return;
		this.#needsSnapshot = true;
		this.#inFlightSince = null;
		this.#request();
	}

	/** Holds frames back while the surface pauses, and sends the screen as it is once it resumes. */
	public setDemand(demand: 'active' | 'paused'): void {
		if (this.#closed) return;
		this.#demand = demand;
		if (demand === 'active') this.#request();
	}

	/** The surface shows the terminal at `geometry` from now; the next frame is a snapshot. */
	public resize(geometry: DemoTerminalGeometry): void {
		if (this.#closed) return;
		this.#geometry = geometry;
		this.#selection = null;
		this.#needsSnapshot = true;
		this.#sizeTerminal();
		this.#request();
	}

	public flush(): void {
		if (this.#closed || this.#listener === null || this.#demand === 'paused') return;
		if (!this.#changed && !this.#needsSnapshot) return;
		if (
			this.#inFlightSince !== null &&
			performance.now() - this.#inFlightSince < UNACKNOWLEDGED_FRAME_MILLISECONDS
		) {
			return;
		}
		if (this.#inFlightSince !== null) this.#needsSnapshot = true;
		const { cellPixelHeight, cellPixelWidth, columns, rows } = this.#geometry;
		const raster = this.#terminal.raster(
			{ columns, rows },
			{ height: cellPixelHeight, width: cellPixelWidth },
		);
		const previous = this.#sent;
		const snapshot =
			this.#needsSnapshot ||
			previous === null ||
			previous.columns !== raster.columns ||
			previous.rows.length !== raster.rows.length;
		const rowIndexes: number[] = [];
		for (const [index, row] of raster.rows.entries()) {
			if (snapshot || previous?.rows[index]?.key !== row.key) rowIndexes.push(index);
		}
		this.#changed = false;
		if (
			!snapshot &&
			rowIndexes.length === 0 &&
			previous?.title === raster.title &&
			previous.interaction === raster.interaction &&
			previous.cursor.column === raster.cursor.column &&
			previous.cursor.row === raster.cursor.row &&
			previous.cursor.visible === raster.cursor.visible
		) {
			return;
		}
		const revision = this.#revision + 1n;
		const sequence = this.#sequence + 1n;
		const frame = encodeDemoFrame(
			raster,
			rowIndexes,
			{
				attachmentId: this.attachmentId,
				cellPixelHeight,
				cellPixelWidth,
				hostEpoch: this.#hostEpoch,
			},
			{
				baseRevision: snapshot ? null : this.#revision,
				generation: GENERATION,
				kind: snapshot ? 'snapshot' : 'delta',
				revision,
				sequence,
			},
			this.#styles,
		);
		this.#revision = revision;
		this.#sequence = sequence;
		this.#sent = raster;
		this.#needsSnapshot = false;
		this.#inFlightSince = performance.now();
		this.#emit({ frame, kind: 'frame' });
	}

	public screenChanged(): void {
		this.#changed = true;
	}

	#emit(event: ProjectedTerminalEvent): void {
		this.#listener?.(event);
	}

	#fail(failure: ProjectedTerminalFailure): void {
		queueMicrotask(() => {
			if (!this.#closed) this.#emit({ failure, kind: 'failure' });
		});
	}

	#receive(command: ProjectedTerminalCommand): void {
		if (this.#closed) return;
		switch (command.kind) {
			case 'frame-applied':
				this.#acknowledge(command.payload.sequence);
				return;
			case 'need-snapshot':
				this.needSnapshot();
				return;
			case 'resize-terminal': {
				const { cellPixelHeight, cellPixelWidth, columns, rows } = command.payload;
				this.resize({ cellPixelHeight, cellPixelWidth, columns, rows });
				return;
			}
			case 'set-projection-demand':
				this.setDemand(command.payload.demand);
				return;
			case 'focus-input':
			case 'mouse-input':
				this.#terminal.command(command);
				return;
			case 'key-input':
			case 'paste-input':
			case 'text-input':
				if (this.#terminal.command(command)) return;
				for (const input of decodeDemoTerminalInput(command)) this.#terminal.input(input);
				return;
			case 'read-rows':
				this.#fail({
					code: 'unsupported-message',
					message: 'The demo keeps no terminal history.',
					operation: 'history',
					requestSequence: command.payload.requestSequence,
					retryable: false,
				});
				return;
			case 'link-open':
				this.#fail({
					code: 'unsupported-message',
					message: 'The demo opens no links from a terminal.',
					operation: 'link',
					requestSequence: command.payload.requestSequence,
					retryable: false,
				});
				return;
			case 'selection-gesture':
				this.#selectionGesture(command.payload);
				return;
			case 'selection-command':
				this.#selectionCommand(command.payload);
				return;
			case 'selection-copy':
				this.#copySelection(command.payload.requestSequence);
				return;
			default:
				return;
		}
	}

	#request(): void {
		this.#changed = true;
		this.#clock.request(this.#terminal);
	}

	#acknowledge(sequence: string): void {
		if (this.#closed || sequence !== this.#sequence.toString()) return;
		this.#inFlightSince = null;
		if (this.#changed) this.#request();
	}

	#sizeTerminal(): void {
		const { cellPixelHeight, cellPixelWidth, columns, rows } = this.#geometry;
		this.#terminal.resize({ columns, rows }, { height: cellPixelHeight, width: cellPixelWidth });
	}

	#copySelection(
		requestSequence: Extract<
			ProjectedTerminalCommand,
			{ readonly kind: 'selection-copy' }
		>['payload']['requestSequence'],
	): void {
		const text = this.#selectedText() ?? '';
		const bytes = new TextEncoder().encode(text);
		const content = new ArrayBuffer(bytes.byteLength);
		new Uint8Array(content).set(bytes);
		queueMicrotask(() => {
			if (!this.#closed) this.#emit({ content, kind: 'selection-copy-content', requestSequence });
		});
	}

	#publishSelection(): void {
		const selection = this.#selection;
		queueMicrotask(() => {
			if (this.#closed) return;
			if (selection === null) {
				this.#emit({
					event: { attachmentId: this.attachmentId, state: 'none' },
					kind: 'selection-changed',
				});
				return;
			}
			const preview = this.#selectedText();
			const event = SelectionChangedSchema.safeParse({
				attachmentId: this.attachmentId,
				end: { column: selection.end.column, row: String(selection.end.row) },
				preview:
					preview === null ? null : [...preview].slice(0, SELECTION_PREVIEW_CHARACTERS).join(''),
				rectangle: selection.rectangle,
				start: { column: selection.start.column, row: String(selection.start.row) },
				state: 'active',
			});
			if (event.success) this.#emit({ event: event.data, kind: 'selection-changed' });
		});
	}

	#selectedText(): string | null {
		const selection = this.#selection;
		const raster = this.#sent;
		if (selection === null || raster === null) return null;
		const lines: string[] = [];
		for (let row = selection.start.row; row <= selection.end.row; row += 1) {
			const cells = raster.rows[row]?.cells ?? [];
			const first = selection.rectangle || row === selection.start.row ? selection.start.column : 0;
			const last =
				selection.rectangle || row === selection.end.row ? selection.end.column : cells.length - 1;
			let line = '';
			for (let column = first; column <= last; column += 1) {
				const cell = cells[column];
				if (cell === undefined || cell.width === CellWidth.spacerTail) continue;
				line += cell.grapheme;
			}
			lines.push(line.trimEnd());
		}
		return lines.join('\n');
	}

	#selectionCommand(
		payload: Extract<ProjectedTerminalCommand, { readonly kind: 'selection-command' }>['payload'],
	): void {
		const { columns, rows } = this.#geometry;
		switch (payload.command) {
			case 'clear':
			case 'select-output':
				this.#selection = null;
				break;
			case 'select-all':
				this.#selection = {
					end: { column: columns - 1, row: rows - 1 },
					rectangle: false,
					start: { column: 0, row: 0 },
				};
				break;
			case 'set-range':
				this.#selection = ordered(
					{ column: payload.start.column, row: Number(payload.start.row) },
					{ column: payload.end.column, row: Number(payload.end.row) },
					payload.rectangle,
				);
				break;
		}
		this.#publishSelection();
	}

	#selectionGesture(
		payload: Extract<ProjectedTerminalCommand, { readonly kind: 'selection-gesture' }>['payload'],
	): void {
		switch (payload.action) {
			case 'start': {
				const point = { column: payload.point.column, row: payload.point.row };
				this.#anchor = point;
				this.#selection =
					payload.clickCount === 1 ? null : this.#expand(point, payload.clickCount === 2);
				break;
			}
			case 'update': {
				const anchor = this.#anchor;
				if (anchor !== null) {
					this.#selection = ordered(
						anchor,
						{ column: payload.point.column, row: payload.point.row },
						payload.rectangle,
					);
				}
				break;
			}
			case 'end':
				this.#anchor = null;
				break;
			case 'cancel':
				this.#anchor = null;
				this.#selection = null;
				break;
		}
		this.#publishSelection();
	}

	/** The word under a double click, or the whole row under a triple click. */
	#expand(point: DemoCellPoint, word: boolean): DemoSelection {
		const cells = this.#sent?.rows[point.row]?.cells ?? [];
		if (!word) {
			return {
				end: { column: Math.max(0, cells.length - 1), row: point.row },
				rectangle: false,
				start: { column: 0, row: point.row },
			};
		}
		const isWordCell = (column: number): boolean => {
			const grapheme = cells[column]?.grapheme ?? ' ';
			return grapheme.trim().length > 0;
		};
		let start = point.column;
		let end = point.column;
		while (start > 0 && isWordCell(start - 1)) start -= 1;
		while (end < cells.length - 1 && isWordCell(end + 1)) end += 1;
		return {
			end: { column: end, row: point.row },
			rectangle: false,
			start: { column: start, row: point.row },
		};
	}
}

function ordered(first: DemoCellPoint, second: DemoCellPoint, rectangle: boolean): DemoSelection {
	if (rectangle) {
		return {
			end: { column: Math.max(first.column, second.column), row: Math.max(first.row, second.row) },
			rectangle,
			start: {
				column: Math.min(first.column, second.column),
				row: Math.min(first.row, second.row),
			},
		};
	}
	const firstLeads =
		first.row < second.row || (first.row === second.row && first.column <= second.column);
	return firstLeads
		? { end: second, rectangle, start: first }
		: { end: first, rectangle, start: second };
}
