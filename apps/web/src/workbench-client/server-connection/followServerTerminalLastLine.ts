/**
 * Follows the last line of one Server terminal, as a picture in picture shows it, over a viewer of
 * its own on a lane of its own. The viewer attaches by the terminal's binding and never acquires
 * control or resizes, so it claims neither the terminal's size nor its input. It polls once as it
 * attaches, for a frame hinted before it watched, and after that only when the Server hints that it
 * holds a record: no timer polls, so a quiet terminal costs no request and a lost hint waits for the
 * terminal's next change. It answers each frame as a panel's renderer does, acknowledging it or
 * asking for a snapshot when the frame does not follow what it applied.
 */
import {
	type DecodedTerminalFrame,
	HistoryChangedSchema,
	MessageKind,
	PayloadEncoding,
	TerminalCellWidthCode,
	TerminalFrameKind,
	decodeControlJson,
	decodeProtocolEnvelope,
	decodeTerminalFrame,
	inspectTerminalFrameHeader,
} from '@orchbee/terminal-protocol';

import {
	type ClientServerResponse,
	type ClientServerViewerAction,
	createClientServerRequestId,
	decodeClientServerResponse,
	encodeClientServerRequest,
} from './client-server-carrier';
import type { ServerConnection } from './server-connection';
import type { ServerTerminalBinding } from './server-terminal-projection';

/** The bottom-most visible row that shows text. */
interface ServerTerminalLastLine {
	/** How far down the visible rows it ends, from 0 at their top to 1 at their foot. */
	readonly end: number;
	/** Its text without its blanks. */
	readonly text: string;
}

/** What a follower reports until it ends or is stopped. */
export interface ServerTerminalLastLineListener {
	/**
	 * The viewer ended on its own: refused, as when the Host has no viewer left for the terminal, or
	 * lost. Nothing follows.
	 */
	readonly ended: () => void;
	/** The last line, once a frame changed it; null when no row shows text. */
	readonly line: (line: ServerTerminalLastLine | null) => void;
}

type LastLineConnection = Pick<
	ServerConnection,
	'closeLane' | 'exchange' | 'onEnded' | 'openLane' | 'watchViewerReady'
>;

type SnapshotReason =
	| 'base-mismatch'
	| 'decoder-rejected'
	| 'dimensions-mismatch'
	| 'generation-mismatch'
	| 'sequence-gap'
	| 'store-reset';

/** A terminal's visible rows as the frames a viewer applied left them. */
interface ScreenRows {
	readonly activeScreen: DecodedTerminalFrame['activeScreen'];
	readonly columns: number;
	readonly generation: bigint;
	revision: bigint;
	/** Each visible row's text without its blanks, the top one first; history rows never count. */
	readonly texts: string[];
}

/** A row's text without its blanks; the spacer cells of wide characters carry no text of their own. */
function rowText(frame: DecodedTerminalFrame, rowOffset: number): string {
	const start = frame.rowData.cellOffsets[rowOffset] ?? 0;
	let text = '';
	for (let cell = start; cell < start + frame.columns; cell += 1) {
		const width = frame.cells.widths[cell];
		if (width === TerminalCellWidthCode.spacerHead || width === TerminalCellWidthCode.spacerTail) {
			continue;
		}
		const index = frame.cells.graphemeStringIndices[cell];
		const grapheme = index === undefined ? '' : (frame.strings[index] ?? '');
		text += grapheme === '' ? ' ' : grapheme;
	}
	return text.trim();
}

/** The bottom-most row that shows text; null when none does. */
function lastLineOf(texts: readonly string[]): ServerTerminalLastLine | null {
	for (let index = texts.length - 1; index >= 0; index -= 1) {
		const text = texts[index];
		if (text !== undefined && text !== '') return { end: (index + 1) / texts.length, text };
	}
	return null;
}

/** The text of the visible rows, kept by the frame rules a panel's renderer applies. */
class LastLineScreen {
	#lastLine: ServerTerminalLastLine | null = null;
	#lastSequence = 0n;
	#rows: ScreenRows | null = null;

	/** The last line as the latest frame applied left it, kept while a snapshot is awaited. */
	get lastLine(): ServerTerminalLastLine | null {
		return this.#lastLine;
	}

	/** Applies one frame; null once applied, else why it asks for a snapshot instead. */
	apply(frame: DecodedTerminalFrame): SnapshotReason | null {
		const previous = this.#lastSequence;
		this.refuse(frame.sequence);
		const reason =
			frame.kind === TerminalFrameKind.snapshot
				? this.#applySnapshot(frame, previous)
				: this.#applyDelta(frame, previous);
		// Only a snapshot follows a frame refused.
		if (reason !== null) this.#rows = null;
		else if (this.#rows !== null) this.#lastLine = lastLineOf(this.#rows.texts);
		return reason;
	}

	/** Counts a frame that will not be applied, so a later one must come after it. */
	refuse(sequence: bigint): void {
		if (sequence > this.#lastSequence) this.#lastSequence = sequence;
	}

	#applySnapshot(frame: DecodedTerminalFrame, previous: bigint): SnapshotReason | null {
		if (frame.sequence <= previous) return 'sequence-gap';
		const texts = Array.from({ length: frame.rows }, () => '');
		for (let rowOffset = 0; rowOffset < frame.rowData.indices.length; rowOffset += 1) {
			const index = frame.rowData.indices[rowOffset];
			if (index === undefined || index >= frame.rows) return 'dimensions-mismatch';
			texts[index] = rowText(frame, rowOffset);
		}
		this.#rows = {
			activeScreen: frame.activeScreen,
			columns: frame.columns,
			generation: frame.generation,
			revision: frame.revision,
			texts,
		};
		return null;
	}

	#applyDelta(frame: DecodedTerminalFrame, previous: bigint): SnapshotReason | null {
		const rows = this.#rows;
		if (rows === null) return 'store-reset';
		if (frame.sequence !== previous + 1n) return 'sequence-gap';
		if (frame.generation !== rows.generation || frame.activeScreen !== rows.activeScreen) {
			return 'generation-mismatch';
		}
		if (frame.columns !== rows.columns || frame.rows !== rows.texts.length) {
			return 'dimensions-mismatch';
		}
		if (frame.baseRevision !== rows.revision) return 'base-mismatch';
		const changed: (readonly [number, string])[] = [];
		for (let rowOffset = 0; rowOffset < frame.rowData.indices.length; rowOffset += 1) {
			const index = frame.rowData.indices[rowOffset];
			if (index === undefined || index >= rows.texts.length) return 'dimensions-mismatch';
			changed.push([index, rowText(frame, rowOffset)]);
		}
		for (const [index, text] of changed) rows.texts[index] = text;
		rows.revision = frame.revision;
		return null;
	}
}

class LastLineViewer {
	readonly #binding: ServerTerminalBinding;
	readonly #connection: LastLineConnection;
	readonly #laneId: bigint;
	readonly #listener: ServerTerminalLastLineListener;
	readonly #screen = new LastLineScreen();
	#attachment: { readonly attachmentId: string; readonly hostEpoch: string } | null = null;
	#done = false;
	#hinted = false;
	#line: ServerTerminalLastLine | null = null;
	#polling = false;
	#unsubscribeEnded: () => void = () => undefined;
	#unwatch: (() => void) | null = null;

	constructor(
		connection: LastLineConnection,
		laneId: bigint,
		binding: ServerTerminalBinding,
		listener: ServerTerminalLastLineListener,
	) {
		this.#binding = binding;
		this.#connection = connection;
		this.#laneId = laneId;
		this.#listener = listener;
		this.#unsubscribeEnded = connection.onEnded(() => this.#end());
		if (!this.#done) void this.#attach();
	}

	/** Detaches the viewer and closes its lane; the listener hears nothing more. */
	stop(): void {
		if (this.#done) return;
		this.#done = true;
		this.#release();
	}

	#end(): void {
		if (this.#done) return;
		this.#done = true;
		this.#release();
		this.#listener.ended();
	}

	#release(): void {
		this.#unsubscribeEnded();
		this.#unwatch?.();
		this.#unwatch = null;
		const close = (): void => this.#connection.closeLane(this.#laneId);
		if (this.#attachment === null) {
			close();
			return;
		}
		// A Detach frees the viewer at once, and the lane closes after it, which releases the rest.
		void this.#exchange({ attachmentId: this.#attachment.attachmentId, kind: 'detach' }).then(
			close,
			close,
		);
	}

	async #attach(): Promise<void> {
		const response = await this.#exchange({ kind: 'attach-binding', ...this.#binding });
		if (this.#done) return;
		const outcome = response?.kind === 'terminal.viewer.result' ? response.outcome : null;
		// A Host with no viewer left for the terminal answers server-busy, which ends it like any refusal.
		if (outcome?.kind !== 'attached') {
			this.#end();
			return;
		}
		this.#attachment = { attachmentId: outcome.attachmentId, hostEpoch: outcome.hostEpoch };
		this.#unwatch = this.#connection.watchViewerReady(BigInt(`0x${outcome.attachmentId}`), () =>
			this.#poll(),
		);
		this.#poll();
	}

	#poll(): void {
		const attachment = this.#attachment;
		if (this.#done || attachment === null) return;
		if (this.#polling) {
			this.#hinted = true;
			return;
		}
		this.#polling = true;
		this.#hinted = false;
		void this.#step(attachment).then(() => {
			this.#polling = false;
			// The Worker hints again when a Poll leaves a record behind.
			if (this.#hinted) this.#poll();
		});
	}

	/** One Poll, and the answer its record asks, before any other. */
	async #step(attachment: {
		readonly attachmentId: string;
		readonly hostEpoch: string;
	}): Promise<void> {
		const response = await this.#exchange({ attachmentId: attachment.attachmentId, kind: 'poll' });
		if (this.#done) return;
		if (response?.kind === 'terminal.viewer.result') {
			const { outcome } = response;
			// A busy Server leaves the record for the next hint, as a lost hint would.
			if (outcome.kind === 'empty') return;
			if (outcome.kind === 'unavailable' && outcome.reason === 'server-busy') return;
		}
		if (response?.kind !== 'terminal.viewer.record') {
			this.#end();
			return;
		}
		const answer = this.#answer(response.hostRecord, attachment);
		if (answer === undefined) {
			this.#end();
			return;
		}
		if (answer !== null) {
			const feedback = await this.#exchange(answer);
			if (this.#done) return;
			// The viewer holds back every frame past one it was not told of.
			if (
				feedback?.kind !== 'terminal.viewer.result' ||
				feedback.outcome.kind !== 'feedback-accepted'
			) {
				this.#end();
				return;
			}
		}
		const line = this.#screen.lastLine;
		if (line?.text === this.#line?.text && line?.end === this.#line?.end) return;
		this.#line = line;
		this.#listener.line(line);
	}

	/** What a record asks of the viewer: null for nothing, undefined for a record it cannot read. */
	#answer(
		hostRecord: Uint8Array,
		attachment: { readonly attachmentId: string; readonly hostEpoch: string },
	): ClientServerViewerAction | null | undefined {
		const decoded = decodeProtocolEnvelope(hostRecord);
		if (!decoded.ok) return undefined;
		const envelope = decoded.value;
		const { attachmentId } = attachment;
		if (
			(envelope.kind === MessageKind.snapshotFrame || envelope.kind === MessageKind.deltaFrame) &&
			envelope.payloadEncoding === PayloadEncoding.terminalFrame
		) {
			return this.#frameAnswer(envelope.payload, attachment);
		}
		if (envelope.kind === MessageKind.historyChanged) {
			const event = decodeControlJson(envelope.payload, HistoryChangedSchema);
			if (!event.ok || event.value.attachmentId !== attachmentId) return undefined;
			const { generation, revision, sequence } = event.value;
			return { attachmentId, generation, kind: 'history-observed', revision, sequence };
		}
		// An exit, a bell and the rest ask nothing of a viewer that only reads.
		return null;
	}

	#frameAnswer(
		payload: Uint8Array,
		{ attachmentId, hostEpoch }: { readonly attachmentId: string; readonly hostEpoch: string },
	): ClientServerViewerAction | undefined {
		const decoded = decodeTerminalFrame(payload);
		if (!decoded.ok) {
			// Only a frame whose route still reads can be answered.
			const header = inspectTerminalFrameHeader(payload);
			if (!header.ok || header.value.attachmentId !== attachmentId) return undefined;
			this.#screen.refuse(header.value.sequence);
			const sequence = header.value.sequence.toString();
			return { attachmentId, kind: 'need-snapshot', reason: 'decoder-rejected', sequence };
		}
		const frame = decoded.value;
		if (frame.attachmentId !== attachmentId || frame.hostEpoch !== hostEpoch) return undefined;
		const reason = this.#screen.apply(frame);
		const sequence = frame.sequence.toString();
		if (reason !== null) return { attachmentId, kind: 'need-snapshot', reason, sequence };
		return {
			attachmentId,
			generation: frame.generation.toString(),
			kind: 'frame-applied',
			revision: frame.revision.toString(),
			sequence,
		};
	}

	/** One request on this viewer's lane; null when it got no answer the carrier reads. */
	async #exchange(action: ClientServerViewerAction): Promise<ClientServerResponse | null> {
		try {
			const request = encodeClientServerRequest({
				action,
				kind: 'terminal.viewer',
				requestId: createClientServerRequestId(),
			});
			return decodeClientServerResponse(
				await this.#connection.exchange(request, { laneId: this.#laneId }),
			);
		} catch {
			return null;
		}
	}
}

/**
 * Starts following `binding`'s last line for `listener`; the returned stop detaches the viewer. A
 * connection that can open no lane more ends it at once.
 */
export function followServerTerminalLastLine(
	connection: LastLineConnection,
	binding: ServerTerminalBinding,
	listener: ServerTerminalLastLineListener,
): () => void {
	let laneId: bigint;
	try {
		laneId = connection.openLane();
	} catch {
		listener.ended();
		return () => undefined;
	}
	const viewer = new LastLineViewer(connection, laneId, binding, listener);
	return () => viewer.stop();
}
