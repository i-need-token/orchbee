import type { AttachmentId, HostEpoch } from '@orchbee/terminal-protocol';
import type { TuiPageViewer } from '@orchbee/web-tui';

import type { DemoStyleTable } from '../screen';
import { decodeDemoTerminalBytes, decodeDemoTerminalPaste } from './terminal-input-decoding';
import type { DemoFrameClock } from './DemoFrameClock';
import type { DemoTerminal } from './DemoTerminal';
import { DemoTerminalAttachment } from './DemoTerminalAttachment';

/** The frame a demo attachment sent, when `event` is one. */
function frameOf(event: unknown): Uint8Array | null {
	if (typeof event !== 'object' || event === null) return null;
	if (!('kind' in event) || event.kind !== 'frame' || !('frame' in event)) return null;
	return event.frame instanceof Uint8Array ? event.frame : null;
}

/**
 * The terminal interface's viewer of a demo terminal, in the place of the Host's viewer a Server
 * relays: it holds the terminal's frames under the identity the interface gave it until the
 * interface reads them, and hands what the interface types to the terminal's program as the bytes
 * a terminal's keyboard sends. The terminal lays out for the viewer once the interface sizes it.
 */
export class DemoTuiViewer implements TuiPageViewer {
	public readonly terminal: DemoTerminal;
	readonly #attachmentId: AttachmentId;
	readonly #clock: DemoFrameClock;
	readonly #frames: Uint8Array[] = [];
	readonly #hostEpoch: HostEpoch;
	readonly #onDetach: () => void;
	readonly #styles: DemoStyleTable;
	readonly #wake: () => void;
	#attachment: DemoTerminalAttachment | null = null;
	#detached = false;
	#paused = false;

	public constructor(options: {
		readonly attachmentId: AttachmentId;
		readonly clock: DemoFrameClock;
		readonly hostEpoch: HostEpoch;
		readonly onDetach: () => void;
		readonly styles: DemoStyleTable;
		readonly terminal: DemoTerminal;
		/** Tells the interface a frame waits for it. */
		readonly wake: () => void;
	}) {
		this.terminal = options.terminal;
		this.#attachmentId = options.attachmentId;
		this.#clock = options.clock;
		this.#hostEpoch = options.hostEpoch;
		this.#onDetach = options.onDetach;
		this.#styles = options.styles;
		this.#wake = options.wake;
	}

	/** Whether the interface holds the viewer's frames back, as it does for a screen it hides. */
	public get paused(): boolean {
		return this.#paused;
	}

	public poll(): Uint8Array | undefined {
		if (this.#frames.length === 0) this.#attachment?.flush();
		return this.#frames.shift();
	}

	public frameApplied(sequence: bigint): void {
		this.#attachment?.applied(sequence);
	}

	public needSnapshot(): void {
		this.#frames.length = 0;
		this.#attachment?.needSnapshot();
	}

	public setPaused(paused: boolean): void {
		this.#paused = paused;
		this.#attachment?.setDemand(paused ? 'paused' : 'active');
	}

	public input(bytes: Uint8Array): void {
		if (this.#detached) return;
		for (const input of decodeDemoTerminalBytes(bytes)) this.terminal.input(input);
	}

	public paste(bytes: Uint8Array): void {
		if (this.#detached) return;
		for (const input of decodeDemoTerminalPaste(bytes)) this.terminal.input(input);
	}

	public resize(columns: number, rows: number, cellWidth: number, cellHeight: number): void {
		if (this.#detached || this.terminal.disposed) return;
		const geometry = { cellPixelHeight: cellHeight, cellPixelWidth: cellWidth, columns, rows };
		this.#frames.length = 0;
		if (this.#attachment !== null) {
			this.#attachment.resize(geometry);
			return;
		}
		const attachment = new DemoTerminalAttachment({
			attachmentId: this.#attachmentId,
			clock: this.#clock,
			geometry,
			hostEpoch: this.#hostEpoch,
			styles: this.#styles,
			terminal: this.terminal,
		});
		this.#attachment = attachment;
		if (this.#paused) attachment.setDemand('paused');
		attachment.transport.subscribe(
			(event) => {
				const frame = frameOf(event);
				if (frame === null || this.#detached) return;
				this.#frames.push(frame);
				this.#wake();
			},
			() => undefined,
		);
	}

	public detach(): void {
		if (this.#detached) return;
		this.#detached = true;
		this.#frames.length = 0;
		this.#attachment?.close();
		this.#attachment = null;
		this.#onDetach();
	}
}
