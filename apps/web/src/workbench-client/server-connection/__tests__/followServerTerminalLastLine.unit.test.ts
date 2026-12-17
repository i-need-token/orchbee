import {
	ActiveScreen,
	AttachmentIdSchema,
	CURRENT_PROTOCOL_VERSION,
	CellWidth,
	CursorShape,
	HostEpochSchema,
	MessageKind,
	PayloadEncoding,
	RowPromptClass,
	SemanticContent,
	TerminalColorKind,
	TerminalFrameKind,
	UnderlineKind,
	encodeProtocolEnvelope,
	encodeTerminalFrame,
	type TerminalFrame,
} from '@orchbee/terminal-protocol';
import { describe, expect, it, vi } from 'vitest';

import { followServerTerminalLastLine } from '../followServerTerminalLastLine';

const ATTACHMENT_ID = 'a'.repeat(32);
const HOST_EPOCH = 'd'.repeat(32);
const LANE = 7n;
const COLUMNS = 8;
const ROWS = 4;
const BINDING = { sessionId: '1'.repeat(32), terminalId: 'e'.repeat(32), workerId: '2'.repeat(32) };

interface Request {
	readonly action: { readonly kind: string; readonly [field: string]: unknown };
	readonly kind: string;
	readonly requestId: string;
}

function jsonFrame(value: object): Uint8Array {
	const payload = new TextEncoder().encode(JSON.stringify({ ...value, protocolVersion: 1 }));
	const frame = new Uint8Array(8 + payload.byteLength);
	frame.set(new TextEncoder().encode('OBCS'));
	new DataView(frame.buffer).setUint16(4, 1);
	new DataView(frame.buffer).setUint16(6, payload.byteLength);
	frame.set(payload, 8);
	return frame;
}

/** The OBSR frame the Server sends for a Poll that moved one Host record. */
function recordFrame(requestId: string, hostRecord: Uint8Array): Uint8Array {
	const frame = new Uint8Array(28 + hostRecord.byteLength);
	frame.set(new TextEncoder().encode('OBSR'));
	new DataView(frame.buffer).setUint16(4, 1);
	new DataView(frame.buffer).setUint32(8, 16 + hostRecord.byteLength);
	for (let index = 0; index < 16; index += 1) {
		frame[12 + index] = Number.parseInt(requestId.slice(index * 2, index * 2 + 2), 16);
	}
	frame.set(hostRecord, 28);
	return frame;
}

/** Answers viewer requests as a Server does; a test scripts the attach and the records Polls move. */
class ScriptedConnection {
	attachOutcome: object = {
		attachmentId: ATTACHMENT_ID,
		creationId: 'c'.repeat(32),
		hostEpoch: HOST_EPOCH,
		hostTerminalId: 'f'.repeat(32),
		kind: 'attached',
	};
	readonly closedLanes: bigint[] = [];
	/** The lanes requests went on and the viewers watched for hints, which a test checks. */
	readonly lanesUsed = new Set<bigint | undefined>();
	readonly records: Uint8Array[] = [];
	readonly requests: Request[] = [];
	readonly viewersWatched: bigint[] = [];
	#hint: (() => void) | null = null;

	closeLane(laneId: bigint): void {
		this.closedLanes.push(laneId);
	}

	async exchange(bytes: Uint8Array, options?: { readonly laneId?: bigint }): Promise<Uint8Array> {
		await Promise.resolve();
		const request = JSON.parse(new TextDecoder().decode(bytes.subarray(8))) as Request;
		this.lanesUsed.add(options?.laneId);
		this.requests.push(request);
		const { kind } = request.action;
		const answer = (outcome: object): Uint8Array =>
			jsonFrame({ kind: 'terminal.viewer.result', outcome, requestId: request.requestId });
		if (kind === 'attach-binding') return answer(this.attachOutcome);
		if (kind === 'detach') return answer({ kind: 'detached' });
		if (kind !== 'poll') return answer({ kind: 'feedback-accepted' });
		const record = this.records.shift();
		return record === undefined
			? answer({ kind: 'empty' })
			: recordFrame(request.requestId, record);
	}

	hint(): void {
		this.#hint?.();
	}

	onEnded(): () => void {
		return () => undefined;
	}

	openLane(): bigint {
		return LANE;
	}

	/** Every viewer action this connection was asked, in order. */
	actions(): string[] {
		return this.requests.map((request) => request.action.kind);
	}

	watchViewerReady(viewerId: bigint, listener: () => void): () => void {
		this.viewersWatched.push(viewerId);
		this.#hint = listener;
		return () => {
			this.#hint = null;
		};
	}
}

const BLANK_STYLE: TerminalFrame['styles'][number] = {
	background: { kind: TerminalColorKind.default },
	blink: false,
	bold: false,
	faint: false,
	foreground: { kind: TerminalColorKind.default },
	hyperlink: null,
	inverse: false,
	invisible: false,
	italic: false,
	overline: false,
	strikethrough: false,
	underline: { kind: TerminalColorKind.none },
	underlineKind: UnderlineKind.none,
};

const NO_INTERACTION: TerminalFrame['interaction'] = {
	alternateScroll: false,
	applicationCursorKeys: false,
	applicationKeypad: false,
	bracketedPaste: false,
	focusReporting: false,
	kittyDisambiguateEscapeCodes: false,
	kittyReportAllKeysAsEscapeCodes: false,
	kittyReportAlternateKeys: false,
	kittyReportAssociatedText: false,
	kittyReportEventTypes: false,
	modifyOtherKeys2: false,
	mouseAny: false,
	mouseButton: false,
	mouseNormal: false,
	mouseSgr: false,
	mouseSgrPixels: false,
	mouseUtf8: false,
	mouseUrxvt: false,
	mouseX10: false,
};

type Cell = TerminalFrame['rowData'][number]['cells'][number];

/** A row's cells: `中` is wide, so its spacer follows it, and blanks fill the rest. */
function cellsOf(text: string): Cell[] {
	const cell = (grapheme: string, width: Cell['width']): Cell => ({
		grapheme,
		protected: false,
		semanticContent: SemanticContent.output,
		style: 0,
		width,
	});
	const cells: Cell[] = [];
	for (const character of text) {
		if (character === '中')
			cells.push(cell(character, CellWidth.wide), cell('', CellWidth.spacerTail));
		else cells.push(cell(character, CellWidth.narrow));
	}
	while (cells.length < COLUMNS) cells.push(cell('', CellWidth.narrow));
	return cells;
}

/** A frame record: a snapshot names every row, a delta those of `rows` on top of `baseRevision`. */
function frameRecord(
	sequence: bigint,
	rows: readonly (readonly [number, string])[],
	baseRevision: bigint | null = null,
): Uint8Array {
	const kind = baseRevision === null ? TerminalFrameKind.snapshot : TerminalFrameKind.delta;
	const frame = encodeTerminalFrame({
		activeScreen: ActiveScreen.primary,
		attachmentId: AttachmentIdSchema.parse(ATTACHMENT_ID),
		baseRevision,
		cellPixelHeight: 0,
		cellPixelWidth: 0,
		columns: COLUMNS,
		cursor: {
			blinking: false,
			column: 0,
			row: 0,
			shape: CursorShape.block,
			visible: true,
			wideTail: false,
		},
		currentDirectory: null,
		defaultColors: { backgroundRgb: 0, cursorRgb: null, foregroundRgb: 0xff_ff_ff },
		extensions: [],
		generation: 1n,
		hostEpoch: HostEpochSchema.parse(HOST_EPOCH),
		interaction: NO_INTERACTION,
		kind,
		revision: sequence * 10n,
		rowData: rows.map(([index, text]) => ({
			cells: cellsOf(text),
			index,
			promptClass: RowPromptClass.none,
			wrap: false,
			wrapContinuation: false,
		})),
		rows: ROWS,
		scrollbackRows: 0n,
		sequence,
		styles: [BLANK_STYLE],
		themeRevision: 0n,
		title: null,
	} satisfies TerminalFrame);
	if (!frame.ok) throw new Error(frame.detail);
	const envelope = encodeProtocolEnvelope({
		correlationId: null,
		event: true,
		hostEpoch: HOST_EPOCH,
		kind: baseRevision === null ? MessageKind.snapshotFrame : MessageKind.deltaFrame,
		optionalMessage: false,
		payload: frame.value,
		payloadEncoding: PayloadEncoding.terminalFrame,
		protocol: CURRENT_PROTOCOL_VERSION,
		response: false,
	});
	if (!envelope.ok) throw new Error(envelope.detail);
	return envelope.value;
}

function settle(): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
}

function follow(connection: ScriptedConnection) {
	const lines: (string | null)[] = [];
	const ended = vi.fn<() => void>();
	const stop = followServerTerminalLastLine(connection, BINDING, {
		ended,
		line: (line) => lines.push(line?.text ?? null),
	});
	return { ended, lines, stop };
}

describe('server terminal last line', () => {
	it('reads the lowest visible row with text from hinted frames, never claiming size or input', async () => {
		const connection = new ScriptedConnection();
		const { lines } = follow(connection);
		await settle();
		// The Poll as it attaches takes whatever a hint announced before the watch began.
		expect(connection.actions()).toEqual(['attach-binding', 'poll']);

		connection.records.push(
			frameRecord(1n, [
				[0, '$ ls'],
				[1, '  a中b'],
				[2, ''],
				[3, '   '],
			]),
		);
		await settle();
		expect(lines).toEqual([]);
		connection.hint();
		await settle();
		expect(lines).toEqual(['a中b']);

		connection.records.push(frameRecord(2n, [[3, ' done ']], 10n));
		connection.hint();
		await settle();
		expect(lines).toEqual(['a中b', 'done']);
		expect([...connection.lanesUsed]).toEqual([LANE]);
		expect(connection.viewersWatched).toEqual([BigInt(`0x${ATTACHMENT_ID}`)]);
		expect(connection.requests.filter(({ kind }) => kind !== 'terminal.viewer')).toEqual([]);
		expect(
			connection.requests.flatMap(({ action }) =>
				action.kind === 'frame-applied' ? [[action['sequence'], action['revision']]] : [],
			),
		).toEqual([
			['1', '10'],
			['2', '20'],
		]);
	});

	it('asks for a snapshot when a delta does not follow, keeping its line until one comes', async () => {
		const connection = new ScriptedConnection();
		connection.records.push(
			frameRecord(
				1n,
				[0, 1, 2, 3].map((index) => [index, `row ${index}`]),
			),
		);
		const { lines } = follow(connection);
		await settle();
		expect(lines).toEqual(['row 3']);

		connection.records.push(frameRecord(3n, [[3, 'skipped']], 20n));
		connection.hint();
		await settle();
		expect(connection.requests.at(-1)?.action).toMatchObject({
			kind: 'need-snapshot',
			reason: 'sequence-gap',
			sequence: '3',
		});
		expect(lines).toEqual(['row 3']);

		connection.records.push(
			frameRecord(4n, [
				[0, 'fresh'],
				[1, ''],
				[2, ''],
				[3, ''],
			]),
		);
		connection.hint();
		await settle();
		expect(lines).toEqual(['row 3', 'fresh']);
	});

	it('detaches when stopped and polls no more', async () => {
		const connection = new ScriptedConnection();
		const { ended, stop } = follow(connection);
		await settle();
		stop();
		await settle();
		connection.hint();
		await settle();
		expect(connection.actions()).toEqual(['attach-binding', 'poll', 'detach']);
		expect(connection.closedLanes).toEqual([LANE]);
		expect(ended).not.toHaveBeenCalled();
	});

	it('ends without polling when the Host has no viewer left for the terminal', async () => {
		const connection = new ScriptedConnection();
		connection.attachOutcome = { kind: 'unavailable', reason: 'server-busy' };
		const { ended, lines } = follow(connection);
		await settle();
		expect(ended).toHaveBeenCalledOnce();
		expect(connection.actions()).toEqual(['attach-binding']);
		expect(connection.closedLanes).toEqual([LANE]);
		expect(lines).toEqual([]);
	});
});
