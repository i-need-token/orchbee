import {
	ActiveScreen,
	CanonicalUint64TextSchema,
	CellWidth,
	CursorShape,
	RowPromptClass,
	SemanticContent,
	TerminalColorKind,
	TerminalFrameKind,
	UnderlineKind,
	encodeTerminalFrame,
	type AttachmentId,
	type CreationId,
	type HostEpoch,
	type TerminalFrame,
	type TerminalId,
} from '@orchbee/terminal-protocol';
import {
	ProjectedAttachmentBootstrapSchema,
	type ProjectedAttachmentBootstrap,
	type ProjectedTerminalCommand,
	type ProjectedTerminalEvent,
} from '@orchbee/workbench-client-protocol';

import type { ProjectedTerminalTransport } from '../workbench-client';
import type { PreviewTerminal, PreviewTerminalSurface } from './PreviewTerminal';

type TerminalStyle = TerminalFrame['styles'][number];

/** A frame never acknowledged holds the next one back no longer than this. */
const UNACKNOWLEDGED_FRAME_MILLISECONDS = 1_000;
const GENERATION = 1n;

function style(
	foreground: TerminalStyle['foreground'],
	flags: { readonly bold?: boolean; readonly faint?: boolean },
): TerminalStyle {
	return {
		background: { kind: TerminalColorKind.default },
		blink: false,
		bold: flags.bold === true,
		faint: flags.faint === true,
		foreground,
		hyperlink: null,
		inverse: false,
		invisible: false,
		italic: false,
		overline: false,
		strikethrough: false,
		underline: { kind: TerminalColorKind.none },
		underlineKind: UnderlineKind.none,
	};
}

/** The preview's style table, in the order of the terminal's style IDs: plain, dim, strong, accent. */
const STYLES: readonly TerminalStyle[] = [
	style({ kind: TerminalColorKind.default }, {}),
	style({ kind: TerminalColorKind.default }, { faint: true }),
	style({ kind: TerminalColorKind.default }, { bold: true }),
	style({ index: 4, kind: TerminalColorKind.palette }, { bold: true }),
];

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

/** The bootstrap contract requires a theme, which only a Host theme transaction would paint. */
const UNREAD_BOOTSTRAP_THEME = {
	colorScheme: 'dark',
	defaultBackgroundRgb: 0,
	defaultCursorRgb: null,
	defaultForegroundRgb: 0xff_ff_ff,
	palette: Array.from({ length: 256 }, () => 0),
} as const;

export interface PreviewAttachmentOptions {
	readonly attachmentId: AttachmentId;
	readonly creationId: CreationId;
	readonly hostEpoch: HostEpoch;
	/** The geometry a surface that sizes the terminal measured; null for a view, which never does. */
	readonly geometry: PreviewGeometry | null;
	/** Whether the person can take the terminal's control from this surface. */
	readonly takesControl: boolean;
	readonly terminal: PreviewTerminal;
	readonly terminalId: TerminalId;
	readonly view: Pick<Window, 'requestAnimationFrame'>;
}

type PreviewGeometry = Parameters<PreviewTerminal['resize']>[1];

/**
 * One surface's attachment to the preview terminal, as the Server's projection is to a Host
 * terminal: every frame is the terminal's whole grid at the size its controller gave it, and the
 * capabilities change as the Server reports a takeover. A view's grant carries the input alone.
 */
export class PreviewAttachment implements PreviewTerminalSurface {
	readonly bootstrap: ProjectedAttachmentBootstrap;
	readonly transport: ProjectedTerminalTransport;
	readonly #attachmentId: AttachmentId;
	readonly #detach: () => void;
	readonly #hostEpoch: HostEpoch;
	readonly #sizes: boolean;
	readonly #terminal: PreviewTerminal;
	readonly #terminalId: TerminalId;
	readonly #view: Pick<Window, 'requestAnimationFrame'>;
	#capabilityRevision = 1n;
	#closed = false;
	#flushRequested = false;
	#inFlightSince: number | null = null;
	#listener: ((value: unknown) => void) | null = null;
	#paused = false;
	#revision = 0n;
	#sequence = 0n;

	constructor(options: PreviewAttachmentOptions) {
		const { attachmentId, geometry, terminal } = options;
		this.#attachmentId = attachmentId;
		this.#hostEpoch = options.hostEpoch;
		this.#sizes = geometry !== null;
		this.#terminal = terminal;
		this.#terminalId = options.terminalId;
		this.#view = options.view;
		this.#detach = terminal.attach(this);
		// A sizing surface takes the terminal while no one holds it, and sizes it at once, as the
		// Server's acquire and the resize after it do.
		const controls = geometry !== null && terminal.acquire(this);
		if (controls) terminal.resize(this, geometry);
		this.bootstrap = ProjectedAttachmentBootstrapSchema.parse({
			attachmentId,
			canInput: controls,
			canResize: controls,
			capabilityRevision: '1',
			creationId: options.creationId,
			hostEpoch: options.hostEpoch,
			terminalId: options.terminalId,
			terminalOutcome: null,
			theme: { operationId: null, revision: '0', terminal: UNREAD_BOOTSTRAP_THEME },
		});
		this.transport = {
			close: () => this.close(),
			projectionBufferTrust: 'external',
			send: (command) => this.#receive(command),
			subscribe: (listener) => {
				this.#listener = listener;
				this.#inFlightSince = null;
				this.#requestFlush();
				return () => {
					if (this.#listener === listener) this.#listener = null;
				};
			},
			...(options.takesControl
				? {
						takeControl: () => {
							if (this.#closed) return Promise.resolve('refused' as const);
							this.#terminal.takeover(this);
							return Promise.resolve('acquired' as const);
						},
					}
				: {}),
		};
	}

	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#listener = null;
		this.#detach();
	}

	controlChanged(holds: boolean): void {
		if (this.#closed) return;
		this.#capabilityRevision += 1n;
		const sizes = holds && this.#sizes;
		const attachmentId = this.#attachmentId;
		const terminalId = this.#terminalId;
		this.#emit({
			capabilities: {
				attachmentId,
				capabilities: { input: holds, read: true, resize: sizes },
				capabilityRevision: CanonicalUint64TextSchema.parse(this.#capabilityRevision.toString()),
				resizeLease: sizes,
				terminalId,
			},
			kind: 'attachment-input-capability-changed',
		});
		if (this.#sizes) {
			this.#emit({
				event: { attachmentId, resizeLease: holds, terminalId },
				kind: 'resize-lease-changed',
			});
		}
	}

	screenChanged(): void {
		this.#requestFlush();
	}

	#receive(command: ProjectedTerminalCommand): void {
		if (this.#closed) return;
		switch (command.kind) {
			case 'frame-applied':
				if (command.payload.sequence === this.#sequence.toString()) {
					this.#inFlightSince = null;
					this.#requestFlush();
				}
				return;
			case 'need-snapshot':
				this.#inFlightSince = null;
				this.#requestFlush();
				return;
			case 'set-projection-demand':
				this.#paused = command.payload.demand === 'paused';
				this.#requestFlush();
				return;
			case 'resize-terminal': {
				const { cellPixelHeight, cellPixelWidth, columns, rows } = command.payload;
				if (this.#sizes) {
					this.#terminal.resize(this, { cellPixelHeight, cellPixelWidth, columns, rows });
				} else {
					this.#terminal.refuseViewSize();
				}
				return;
			}
			case 'key-input':
			case 'paste-input':
			case 'text-input':
				this.#terminal.input(this, command);
				return;
			case 'read-rows':
				this.#fail('history', command.payload.requestSequence, 'The preview keeps no history.');
				return;
			case 'link-open':
				this.#fail('link', command.payload.requestSequence, 'The preview opens no links.');
				return;
			case 'selection-copy':
				queueMicrotask(() => {
					this.#emit({
						content: new ArrayBuffer(0),
						kind: 'selection-copy-content',
						requestSequence: command.payload.requestSequence,
					});
				});
				return;
			default:
		}
	}

	#fail(
		operation: 'history' | 'link',
		requestSequence: Extract<
			ProjectedTerminalCommand,
			{ readonly kind: 'read-rows' }
		>['payload']['requestSequence'],
		message: string,
	): void {
		queueMicrotask(() => {
			this.#emit({
				failure: {
					code: 'unsupported-message',
					message,
					operation,
					requestSequence,
					retryable: false,
				},
				kind: 'failure',
			});
		});
	}

	#requestFlush(): void {
		if (this.#flushRequested || this.#closed) return;
		this.#flushRequested = true;
		this.#view.requestAnimationFrame(() => {
			this.#flushRequested = false;
			this.#flush();
		});
	}

	#flush(): void {
		if (this.#closed || this.#listener === null || this.#paused) return;
		if (
			this.#inFlightSince !== null &&
			performance.now() - this.#inFlightSince < UNACKNOWLEDGED_FRAME_MILLISECONDS
		) {
			return;
		}
		const geometry = this.#terminal.geometry;
		const screen = this.#terminal.screen();
		const revision = this.#revision + 1n;
		const sequence = this.#sequence + 1n;
		const frame: TerminalFrame = {
			activeScreen: ActiveScreen.primary,
			attachmentId: this.#attachmentId,
			baseRevision: null,
			cellPixelHeight: geometry.cellPixelHeight,
			cellPixelWidth: geometry.cellPixelWidth,
			columns: geometry.columns,
			cursor: {
				blinking: true,
				column: screen.cursor.column,
				row: screen.cursor.row,
				shape: CursorShape.block,
				visible: screen.cursor.visible,
				wideTail: false,
			},
			currentDirectory: null,
			defaultColors: { backgroundRgb: 0, cursorRgb: null, foregroundRgb: 0xff_ff_ff },
			extensions: [],
			generation: GENERATION,
			hostEpoch: this.#hostEpoch,
			interaction: NO_INTERACTION,
			kind: TerminalFrameKind.snapshot,
			revision,
			rowData: screen.rows.map((row, index) => ({
				cells: row.map((cell) => ({
					grapheme: cell.grapheme,
					protected: false,
					semanticContent: SemanticContent.output,
					style: cell.style,
					width: CellWidth.narrow,
				})),
				index,
				promptClass: RowPromptClass.none,
				wrap: false,
				wrapContinuation: false,
			})),
			rows: geometry.rows,
			scrollbackRows: 0n,
			sequence,
			styles: [...STYLES],
			themeRevision: 0n,
			title: screen.title,
		};
		const encoded = encodeTerminalFrame(frame);
		if (!encoded.ok) throw new Error(`The preview frame does not encode: ${encoded.detail}`);
		const bytes = new Uint8Array(encoded.value.byteLength);
		bytes.set(encoded.value);
		this.#revision = revision;
		this.#sequence = sequence;
		this.#inFlightSince = performance.now();
		this.#emit({ frame: bytes, kind: 'frame' });
	}

	#emit(event: ProjectedTerminalEvent): void {
		this.#listener?.(event);
	}
}
