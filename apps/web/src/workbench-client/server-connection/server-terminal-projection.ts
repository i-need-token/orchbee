/**
 * Opens one Server terminal as a renderer projection. The viewer and controller share a lane, so
 * closing the lane releases both. Poll is the only way to take a record, and the Server's hint says
 * when one is waiting. This holds no terminal semantics; the Host and Worker own those.
 */
import {
	CanonicalUint64TextSchema,
	HistoryChangedSchema,
	MessageKind,
	PayloadEncoding,
	SelectionChangedSchema,
	type TerminalGeometry,
	TerminalExitedSchema,
	TerminalFailedSchema,
	decodeControlJson,
	decodeProtocolEnvelope,
	encodeInputRequest,
} from '@orchbee/terminal-protocol';
import {
	type ProjectedAttachmentBootstrap,
	ProjectedAttachmentBootstrapSchema,
	type ProjectedTerminalCommand,
	type ProjectedTerminalEvent,
	type ProjectedTerminalFailure,
} from '@orchbee/workbench-client-protocol';

import { ContainedClientFault, reportContainedClientFault } from '../contained-client-fault';
import type {
	ProjectedTerminalFileTransfer,
	ProjectedTerminalPasteFileMediaType,
	ProjectedTerminalTakeControlOutcome,
	ProjectedTerminalTransport,
	TerminalProjection,
} from '../terminal-projection';
import {
	type ClientServerControlAction,
	type ClientServerControlOutcome,
	type ClientServerFileOutcome,
	type ClientServerFileRecord,
	type ClientServerRequest,
	type ClientServerResponse,
	type ClientServerViewerAction,
	type ClientServerViewerOutcome,
	MAXIMUM_FILE_CHUNK_BYTES,
	MAXIMUM_FILE_TRANSFER_BYTES,
	MAXIMUM_PASTE_CONTENT_BYTES,
	MAXIMUM_SEMANTIC_INPUT_BYTES,
	bytesToLowercaseHex,
	createClientServerRequestId,
	decodeClientServerResponse,
	encodeClientServerFile,
	encodeClientServerPaste,
	encodeClientServerRequest,
} from './client-server-carrier';
import {
	type ServerConnection,
	ServerConnectionEndedError,
	ServerStreamRefusedError,
} from './server-connection';
import { ServerSelectionCopy, readSelectionAnswer } from './server-selection-copy';
import {
	type ServerHostColors,
	ServerHostColorsReport,
	type ServerHostColorsSource,
} from './ServerHostColorsReport';
import { ServerTerminalEffects } from './ServerTerminalEffects';

export interface ServerTerminalBinding {
	readonly sessionId: string;
	readonly terminalId: string;
	readonly workerId: string;
}

/** A refusal while opening a projection, in the renderer's failure vocabulary. */
export class ServerTerminalProjectionError extends Error {
	readonly code: string;
	readonly retryable: boolean;

	constructor(code: string, retryable: boolean) {
		super(`Terminal projection failed: ${code}.`);
		this.name = 'ServerTerminalProjectionError';
		this.code = code;
		this.retryable = retryable;
	}
}

export interface ServerTerminalView extends TerminalProjection {
	/** Closes the transport, and settles once what was already typed has gone and the lane closed. */
	close(): Promise<void>;
	/** Asks at once for the room the terminal waits for, as when this window let a controller go. */
	roomFreed(): void;
}

export interface ServerTerminalProjection extends ServerTerminalView {
	/** One focus gesture; abort prevents any transfer that has not yet been submitted. */
	activateFocus(initial: boolean, signal: AbortSignal): Promise<void>;
}

/** How the Host settled the exact terminal a projection attached, as its renderer receives it. */
export type ServerTerminalSettlement = Extract<
	ProjectedTerminalEvent,
	{ readonly kind: 'terminal-exited' | 'terminal-failed' }
>;

/** Pacing of an empty Poll for a viewer that cannot yet rely on a Server hint. */
const UNHINTED_POLL_DELAY_MILLISECONDS = 8;
/** How long a lost hint can hide a record; it also bounds how long a Poll-carried notice waits. */
const FALLBACK_POLL_DELAY_MILLISECONDS = 250;
const BUSY_RETRY_DELAYS_MILLISECONDS = [4, 8, 16, 32, 64, 128, 256] as const;
/**
 * As the TUI's panes wait for a viewer, a terminal its machine had no room to type into asks again
 * after one second, two, and then every five, besides at once when this window lets a controller go.
 */
const ROOM_RETRY_DELAYS_MILLISECONDS = [1_000, 2_000] as const;
const ROOM_RETRY_INTERVAL_MILLISECONDS = 5_000;
const MINIMUM_ROW_READ_BYTES = 112;
const MAXIMUM_ROW_READ_BYTES = 8 * 1024 * 1024;
const MAXIMUM_QUEUED_COMMANDS = 1_024;
/** As in the TUI: the third record refused with no frame applied since stops the pane. */
const MAXIMUM_REFUSED_RECORDS = 3;
/** How long closing waits on queued input. The next surface for the terminal waits on this in turn. */
const INPUT_DELIVERY_LIMIT_MILLISECONDS = 500;
/**
 * The bootstrap contract requires a theme, and only a renderer's theme participant reads it. A Server
 * terminal's colors come from its Host, which the Worker configures at launch, so these never paint.
 */
const UNREAD_BOOTSTRAP_THEME = {
	colorScheme: 'dark',
	defaultBackgroundRgb: 0,
	defaultCursorRgb: null,
	defaultForegroundRgb: 0xff_ff_ff,
	palette: Array.from({ length: 256 }, () => 0),
} as const;

const utf8Encoder = new TextEncoder();
const FILE_TRANSFER_UNAVAILABLE = { kind: 'failed', reason: 'unavailable' } as const;
const FILE_TRANSFER_UNREADABLE = { kind: 'failed', reason: 'unreadable' } as const;

type StoredFile =
	| { readonly kind: 'stored'; readonly path: string; readonly pathStyle: 'posix' | 'windows' }
	| Extract<ProjectedTerminalFileTransfer, { readonly kind: 'failed' }>;

/** A file's name as its record carries it; one the record cannot carry leaves the Worker to name it. */
function recordFileName(name: string): string {
	return name.includes('\0') || utf8Encoder.encode(name).byteLength > 1024 ? '' : name;
}

/** A file's content kind as its record carries it, or none. */
function recordMediaType(type: string): string {
	return /^[\x21-\x7e]{0,127}$/u.test(type) ? type : '';
}

const SEMANTIC_INPUT_ROUTES = {
	'focus-input': { inputKind: 'focus', messageKind: MessageKind.focusInput },
	'key-input': { inputKind: 'key', messageKind: MessageKind.keyInput },
	'mouse-input': { inputKind: 'mouse', messageKind: MessageKind.mouseInput },
	'text-input': { inputKind: 'text', messageKind: MessageKind.textInput },
} as const;

type SemanticInputCommand = Extract<
	ProjectedTerminalCommand,
	{ readonly kind: keyof typeof SEMANTIC_INPUT_ROUTES }
>;

/**
 * Runs asynchronous steps one at a time so a retry can never overtake a later step. A step that
 * fails is reported and the next one runs, so it cannot stall every step behind it.
 */
class SerialSteps {
	readonly #queue: {
		readonly dropped: (() => void) | undefined;
		readonly run: () => Promise<void>;
	}[] = [];
	#onIdle: (() => void) | null = null;
	#running = false;

	get length(): number {
		return this.#queue.length;
	}

	/** `dropped` hears that the queue was cleared before the step began. */
	push(run: () => Promise<void>, dropped?: () => void): void {
		this.#queue.push({ dropped, run });
		if (!this.#running) void this.#run();
	}

	clear(): void {
		for (const { dropped } of this.#queue.splice(0)) dropped?.();
	}

	/** Calls back once no step is left to run, which may be at once. */
	whenIdle(listener: () => void): void {
		if (this.#running) this.#onIdle = listener;
		else listener();
	}

	async #run(): Promise<void> {
		this.#running = true;
		for (let step = this.#queue.shift(); step !== undefined; step = this.#queue.shift()) {
			try {
				await step.run();
			} catch (error) {
				reportContainedClientFault(new ContainedClientFault('terminal-step', error));
			}
		}
		this.#running = false;
		this.#onIdle?.();
	}
}

function delay(milliseconds: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, milliseconds);
	});
}

type FailureContext = Pick<ProjectedTerminalFailure, 'operation' | 'requestSequence'>;

/** A paste that no renderer command carries is input all the same. */
const PASTE_FAILURE: FailureContext = { operation: 'input' };

function failureContext(command: ProjectedTerminalCommand): FailureContext {
	switch (command.kind) {
		case 'apply-terminal-theme':
		case 'reconcile-terminal-theme':
		case 'frame-applied':
		case 'need-snapshot':
		case 'set-projection-demand':
			return { operation: 'protocol' };
		case 'clear-terminal':
		case 'reset-terminal':
			return { operation: 'control' };
		case 'clipboard-write-decision':
			return { operation: 'clipboard', requestSequence: command.payload.sequence };
		case 'selection-copy':
			return { operation: 'copy', requestSequence: command.payload.requestSequence };
		case 'link-open':
			return { operation: 'link', requestSequence: command.payload.requestSequence };
		case 'read-rows':
			return { operation: 'history', requestSequence: command.payload.requestSequence };
		case 'rows-applied':
		case 'history-observed':
		case 'set-history-demand':
			return { operation: 'history' };
		case 'selection-command':
		case 'selection-gesture':
			return { operation: 'selection' };
		case 'resize-terminal':
			return { operation: 'resize' };
		case 'focus-input':
		case 'key-input':
		case 'mouse-input':
		case 'paste-input':
		case 'text-input':
			return { operation: 'input' };
	}
}

/**
 * Whether frame feedback left this projection without a viewer it can use. After `host-rejected`
 * the Server has released the viewer. Feedback still busy after every retry stays unacknowledged,
 * and the viewer delivers no frame past an unacknowledged one, so the pane would stay frozen on a
 * viewer the Server keeps. Either way the projection retires and its surface attaches again.
 */
function feedbackLostViewer(
	command: ProjectedTerminalCommand,
	outcome: ClientServerViewerOutcome,
): boolean {
	if (command.kind !== 'frame-applied' && command.kind !== 'need-snapshot') return false;
	return (
		(outcome.kind === 'rejected' && outcome.reason === 'host-rejected') ||
		(outcome.kind === 'unavailable' && outcome.reason === 'server-busy')
	);
}

class ServerProjectedTerminalTransport implements ProjectedTerminalTransport {
	readonly projectionBufferTrust = 'external' as const;
	readonly #bootstrap: ProjectedAttachmentBootstrap;
	readonly #connection: ServerConnection;
	readonly #controlSteps = new SerialSteps();
	readonly #effects: ServerTerminalEffects;
	readonly #hostColors: ServerHostColorsReport | null;
	readonly #laneId: bigint;
	readonly #onSettled: ((settlement: ServerTerminalSettlement) => void) | undefined;
	readonly #selectionCopy: ServerSelectionCopy;
	readonly #viewerSteps = new SerialSteps();
	readonly #unsubscribeEnded: () => void;
	readonly #unwatchViewerReady: () => void;
	readonly #controlBusyListeners = new Set<() => void>();
	#capabilityRevision = 1n;
	#closed = false;
	#closing: Promise<void> | null = null;
	#fileTransfers: Promise<unknown> = Promise.resolve();
	#subscriberReadyResolve: (() => void) | null = null;
	readonly #subscriberReady = new Promise<void>((resolve) => {
		this.#subscriberReadyResolve = resolve;
	});

	#controllerId: string | null;
	/**
	 * The geometry the surface sizes the terminal to, which its resizes update; null for a view,
	 * which never sizes the terminal, even while it holds the terminal's input.
	 */
	readonly #sizing: { geometry: TerminalGeometry } | null;
	#observingControl = false;
	#observeDue = 0;
	#latestOutcomeRevision: bigint | null = null;
	#listener: ((event: ProjectedTerminalEvent) => void) | null = null;
	#nextControlSequence = 1n;
	#owedFullFrame = true;
	#paused = false;
	#pollInFlight = false;
	#pollTimer: ReturnType<typeof setTimeout> | null = null;
	#recordReady = false;
	#refusedRecords = 0;
	/** Present while the terminal waits for room on its machine: its next try and the tries so far. */
	#roomWait: { tries: number; timer: ReturnType<typeof setTimeout> | null } | null = null;
	#unavailable: (() => void) | null = null;

	constructor(
		connection: ServerConnection,
		laneId: bigint,
		bootstrap: ProjectedAttachmentBootstrap,
		controllerId: string | null,
		geometry: TerminalGeometry | null,
		hostColors: ServerHostColorsSource | undefined,
		onSettled: ((settlement: ServerTerminalSettlement) => void) | undefined,
	) {
		this.#bootstrap = bootstrap;
		this.#connection = connection;
		this.#controllerId = controllerId;
		this.#sizing = geometry === null ? null : { geometry };
		this.#effects = new ServerTerminalEffects(bootstrap.attachmentId, (event) => this.#post(event));
		this.#hostColors =
			hostColors === undefined
				? null
				: new ServerHostColorsReport({
						enqueue: (step) => this.#enqueueHostColors(step),
						source: hostColors,
						submit: (colors) => this.#submitHostColors(colors),
					});
		this.#laneId = laneId;
		this.#onSettled = onSettled;
		this.#selectionCopy = new ServerSelectionCopy({
			attachmentId: bootstrap.attachmentId,
			exchange: (action) => this.#viewerResponseWithRetry(action),
			onChunkAcknowledged: () => this.#pollAfterProgress(),
			post: (event) => this.#post(event),
		});
		this.#unsubscribeEnded = connection.onEnded(() => this.#retire(true));
		this.#unwatchViewerReady = connection.watchViewerReady(
			BigInt(`0x${bootstrap.attachmentId}`),
			() => {
				this.#recordReady = true;
				this.#pollNow();
			},
		);
		if (controllerId !== null) this.#hostColors?.granted();
	}

	subscribe(listener: (value: unknown) => void, unavailable: () => void): () => void {
		this.#listener = listener;
		this.#unavailable = unavailable;
		this.#subscriberReadyResolve?.();
		this.#subscriberReadyResolve = null;
		this.#pollNow();
		return () => {
			this.#listener = null;
			this.#unavailable = null;
		};
	}

	send(command: ProjectedTerminalCommand): void {
		if (this.#closed || this.#closing !== null) return;
		const attachmentId = this.#bootstrap.attachmentId;
		switch (command.kind) {
			case 'frame-applied':
				this.#refusedRecords = 0;
				this.#viewerStep(command, { ...command.payload, kind: 'frame-applied' }, true);
				return;
			case 'need-snapshot':
				this.#owedFullFrame = true;
				this.#viewerStep(command, { ...command.payload, kind: 'need-snapshot' }, true);
				return;
			case 'rows-applied':
				this.#viewerStep(command, { ...command.payload, kind: 'rows-applied' }, false);
				return;
			case 'history-observed':
				this.#viewerStep(command, { ...command.payload, kind: 'history-observed' }, false);
				return;
			case 'set-history-demand':
				this.#viewerStep(command, { ...command.payload, kind: 'set-history-demand' }, false);
				return;
			case 'set-projection-demand':
				this.#paused = command.payload.demand === 'paused';
				this.#viewerStep(command, { ...command.payload, kind: 'set-projection-demand' }, true);
				return;
			case 'read-rows':
				this.#readRows(command);
				return;
			case 'focus-input':
			case 'key-input':
			case 'mouse-input':
			case 'text-input':
				this.#semanticInput(command);
				return;
			case 'paste-input':
				this.#paste(command);
				return;
			case 'resize-terminal': {
				const sizing = this.#sizing;
				// A view's renderer never holds the resize lease, so it asks for no size; one that
				// arrives anyway goes nowhere, and the terminal keeps the size its controller gave it.
				if (sizing === null) return;
				const { cellPixelHeight, cellPixelWidth, columns, rows } = command.payload;
				sizing.geometry = { cellPixelHeight, cellPixelWidth, columns, rows };
				this.#controlAction(command, (controllerId, sequence) => ({
					attachmentId,
					controllerId,
					geometry: { cellPixelHeight, cellPixelWidth, columns, rows },
					kind: 'resize',
					sequence,
				}));
				return;
			}
			case 'clear-terminal':
				this.#screenAction(command, 'clear');
				return;
			case 'reset-terminal':
				this.#screenAction(command, 'reset');
				return;
			case 'clipboard-write-decision':
				if (!this.#effects.decide(command.payload)) {
					this.#fail(
						command,
						'clipboard-decision-mismatch',
						'The clipboard decision does not answer the waiting request.',
						false,
					);
				}
				return;
			case 'selection-gesture':
				this.#selectionChange(command, { ...command.payload, kind: 'selection-gesture' });
				return;
			case 'selection-command':
				this.#selectionChange(command, { ...command.payload, kind: 'selection-command' });
				return;
			case 'selection-copy':
				// Behind any queued gesture, so it copies what the user last selected.
				this.#enqueueViewerStep(command, () =>
					this.#selectionCopy.start(command.payload.requestSequence),
				);
				return;
			default:
				this.#fail(
					command,
					'unsupported-message',
					`The Server client does not handle ${command.kind} yet.`,
					false,
				);
		}
	}

	/**
	 * Nothing more comes from or goes to the surface. What it already accepted still goes, one step at
	 * a time as ever, and the lane holding control closes behind it: a person typing as a layout
	 * changes is typing into a surface about to be replaced.
	 */
	close(): Promise<void> {
		this.#subscriberReadyResolve?.();
		this.#subscriberReadyResolve = null;
		this.#closing ??= new Promise((resolve) => {
			this.#listener = null;
			this.#unavailable = null;
			this.#viewerSteps.clear();
			const finish = (): void => {
				clearTimeout(limit);
				this.#retire(false);
				resolve();
			};
			const limit = setTimeout(finish, INPUT_DELIVERY_LIMIT_MILLISECONDS);
			this.#controlSteps.whenIdle(finish);
		});
		return this.#closing;
	}

	activateFocus(initial: boolean, signal: AbortSignal): Promise<void> {
		const sizing = this.#sizing;
		// A view's control moves only at the person's request; focus never takes it.
		if (sizing === null) return Promise.resolve();
		this.#observingControl = true;
		return new Promise((resolve) => {
			this.#controlSteps.push(async () => {
				try {
					await this.#subscriberReady;
					if (signal.aborted || this.#closed || this.#closing !== null) return;
					const outcome = this.#controlOutcome(
						await this.#exchange({
							kind: 'terminal.control',
							requestId: createClientServerRequestId(),
							action:
								initial && this.#controllerId !== null
									? { attachmentId: this.#bootstrap.attachmentId, kind: 'observe' }
									: {
											attachmentId: this.#bootstrap.attachmentId,
											kind: 'activate',
											geometry: sizing.geometry,
										},
						}),
					);
					if (outcome.kind !== 'observed' || this.#closed || this.#closing !== null) return;
					this.#adoptController(outcome.state);
					this.#observeDue = Date.now() + 250;
					if (signal.aborted || this.#controllerId !== null) return;
					// One mutation at most, never a retry of an uncertain or refused gesture.
					if ((await this.takeControl()) === 'busy' && !signal.aborted) {
						for (const listener of this.#controlBusyListeners) listener();
					}
				} catch {
					/* Ownership remains whatever was last confirmed; a new gesture may try again. */
				} finally {
					resolve();
				}
			});
		});
	}

	#adoptController(
		state: Extract<ClientServerControlOutcome, { kind: 'observed' }>['state'],
	): void {
		this.#setController(state.controllerId);
		const next = BigInt(state.sequence) + 1n;
		if (next > this.#nextControlSequence) this.#nextControlSequence = next;
	}

	#observeController(): void {
		if (!this.#observingControl || Date.now() < this.#observeDue) return;
		this.#observeDue = Date.now() + 250;
		this.#controlSteps.push(async () => {
			if (this.#closed || this.#closing !== null) return;
			try {
				const outcome = this.#controlOutcome(
					await this.#exchange({
						kind: 'terminal.control',
						requestId: createClientServerRequestId(),
						action: { kind: 'observe', attachmentId: this.#bootstrap.attachmentId },
					}),
				);
				if (!this.#closed && this.#closing === null && outcome.kind === 'observed')
					this.#adoptController(outcome.state);
			} catch {
				/* A later bounded observation can read the Server again, never transfer control. */
			}
		});
	}

	subscribeControlBusy(listener: () => void): () => void {
		this.#controlBusyListeners.add(listener);
		return () => {
			this.#controlBusyListeners.delete(listener);
		};
	}

	/**
	 * Nothing here repeats a takeover: a busy Server read nothing and the person may ask again, and
	 * one that may have taken effect is theirs to repeat. A machine with no room for another
	 * controller leaves the terminal waiting for room instead, which asks again by itself. An
	 * attachment the Server no longer has retires, and the surface's next attachment views until
	 * asked again.
	 */
	async takeControl(): Promise<ProjectedTerminalTakeControlOutcome> {
		if (this.#closed || this.#closing !== null) return 'refused';
		let outcome: ClientServerControlOutcome;
		try {
			outcome = this.#controlOutcome(
				await this.#exchange({
					action: { attachmentId: this.#bootstrap.attachmentId, kind: 'takeover' },
					kind: 'terminal.control',
					requestId: createClientServerRequestId(),
				}),
			);
		} catch {
			return this.#closed ? 'refused' : 'unknown';
		}
		if (this.#closed) return 'refused';
		switch (outcome.kind) {
			case 'acquired':
				// A view has no focus gesture to start it watching the control, so the person's request
				// does: it then sees another surface take the input back.
				if (this.#sizing === null) {
					this.#observingControl = true;
					this.#observeDue = Date.now() + 250;
				}
				this.#setController(outcome.controllerId);
				return 'acquired';
			case 'outcome-unknown':
				return 'unknown';
			case 'rejected':
				if (outcome.reason === 'viewer-unavailable') this.#retire(true);
				// A takeover finds the terminal held only while another is under way, so busy is in
				// practice the machine already giving windows every controller it allows.
				if (outcome.reason !== 'controller-busy') return 'refused';
				this.waitForRoom();
				return 'busy';
			default:
				return 'refused';
		}
	}

	/**
	 * Asks for the terminal's input and size again as room frees on its machine, with the ordinary
	 * request that never takes a terminal another window holds. Waiting ends once this attachment
	 * holds them, another window does, or the Server refuses for any other reason.
	 */
	waitForRoom(): void {
		if (this.#roomWait !== null || this.#closed || this.#closing !== null) return;
		this.#roomWait = { timer: null, tries: 0 };
		this.#scheduleRoomTry();
	}

	roomFreed(): void {
		const wait = this.#roomWait;
		if (wait === null) return;
		if (wait.timer !== null) clearTimeout(wait.timer);
		wait.timer = null;
		wait.tries = 0;
		this.#tryForRoom();
	}

	#scheduleRoomTry(): void {
		const wait = this.#roomWait;
		if (wait === null) return;
		if (wait.timer !== null) clearTimeout(wait.timer);
		const after = ROOM_RETRY_DELAYS_MILLISECONDS[wait.tries] ?? ROOM_RETRY_INTERVAL_MILLISECONDS;
		wait.tries += 1;
		wait.timer = setTimeout(() => {
			wait.timer = null;
			this.#tryForRoom();
		}, after);
	}

	#stopWaitingForRoom(): void {
		const timer = this.#roomWait?.timer;
		if (timer !== null && timer !== undefined) clearTimeout(timer);
		this.#roomWait = null;
	}

	#tryForRoom(): void {
		this.#controlSteps.push(async () => {
			await this.#subscriberReady;
			if (this.#roomWait === null || this.#closed || this.#closing !== null) return;
			const { attachmentId } = this.#bootstrap;
			try {
				const outcome = this.#controlOutcome(
					await this.#exchange({
						action: { attachmentId, kind: 'acquire' },
						kind: 'terminal.control',
						requestId: createClientServerRequestId(),
					}),
				);
				if (this.#roomWait === null || this.#closed || this.#closing !== null) return;
				if (outcome.kind === 'acquired') {
					this.#setController(outcome.controllerId);
					return;
				}
				const busy = outcome.kind === 'rejected' && outcome.reason === 'controller-busy';
				if (!busy && outcome.kind !== 'outcome-unknown') {
					this.#stopWaitingForRoom();
					if (outcome.kind === 'rejected' && outcome.reason === 'viewer-unavailable') {
						this.#retire(true);
					}
					return;
				}
				// Busy also answers for a terminal another window now holds, which no room frees, and an
				// unknown answer may have left this attachment holding it.
				const observed = this.#controlOutcome(
					await this.#exchange({
						action: { attachmentId, kind: 'observe' },
						kind: 'terminal.control',
						requestId: createClientServerRequestId(),
					}),
				);
				if (this.#roomWait === null || this.#closed || this.#closing !== null) return;
				if (observed.kind === 'observed') this.#adoptController(observed.state);
				if (busy && observed.kind === 'observed' && observed.state.controller === null) {
					this.#scheduleRoomTry();
				} else {
					this.#stopWaitingForRoom();
				}
			} catch {
				// A lost connection retires the projection; anything else ends the wait as unknown.
				this.#stopWaitingForRoom();
			}
		});
	}

	/**
	 * One paste's files go one chunk at a time, each answered before the next, so a transfer never
	 * holds more than a chunk of the lane's way; the person's typing goes between chunks. A chunk the
	 * Server was too busy to take goes again; any other refusal ends the transfer, and a later paste
	 * on that machine deletes the partial copy once it is an hour old.
	 */
	transferFiles(files: readonly File[]): Promise<ProjectedTerminalFileTransfer> {
		let total = 0;
		for (const file of files) total += file.size;
		if (total > MAXIMUM_FILE_TRANSFER_BYTES) {
			return Promise.resolve({ kind: 'failed', reason: 'too-large' });
		}
		const transfer = this.#fileTransfers.then(async (): Promise<ProjectedTerminalFileTransfer> => {
			const paths: string[] = [];
			let pathStyle: 'posix' | 'windows' | null = null;
			for (const file of files) {
				let stored: StoredFile;
				try {
					stored = await this.#transferFile(file);
				} catch {
					return FILE_TRANSFER_UNAVAILABLE;
				}
				if (stored.kind === 'failed') return stored;
				paths.push(stored.path);
				pathStyle = stored.pathStyle;
			}
			return pathStyle === null ? FILE_TRANSFER_UNAVAILABLE : { kind: 'stored', pathStyle, paths };
		});
		this.#fileTransfers = transfer.catch(() => undefined);
		return transfer;
	}

	async #transferFile(file: File): Promise<StoredFile> {
		const record = {
			attachmentId: this.#bootstrap.attachmentId,
			mediaType: recordMediaType(file.type),
			name: recordFileName(file.name),
			size: file.size,
			transferId: createClientServerRequestId(),
		};
		for (let offset = 0; ;) {
			if (this.#closed || this.#closing !== null) return FILE_TRANSFER_UNAVAILABLE;
			const end = Math.min(record.size, offset + MAXIMUM_FILE_CHUNK_BYTES);
			let content: Uint8Array;
			try {
				content = new Uint8Array(await file.slice(offset, end).arrayBuffer());
			} catch {
				return FILE_TRANSFER_UNREADABLE;
			}
			// A file that changed while it was read is not sent as part old and part new.
			if (content.byteLength !== end - offset) return FILE_TRANSFER_UNREADABLE;
			const outcome = await this.#submitFileChunk({ ...record, content, offset, requestId: '' });
			const last = end === record.size;
			if (outcome.kind === 'accepted' && !last) {
				offset = end;
				continue;
			}
			if (outcome.kind === 'stored' && last) {
				return { kind: 'stored', path: outcome.path, pathStyle: outcome.pathStyle };
			}
			if (outcome.kind === 'failed' && outcome.reason === 'no-space') {
				return { kind: 'failed', reason: 'no-space' };
			}
			return FILE_TRANSFER_UNAVAILABLE;
		}
	}

	/** A busy Server took nothing, so each retry sends the chunk again with a new request ID. */
	async #submitFileChunk(record: ClientServerFileRecord): Promise<ClientServerFileOutcome> {
		const submit = async (): Promise<ClientServerFileOutcome> => {
			const response = await this.#exchange(
				encodeClientServerFile({ ...record, requestId: createClientServerRequestId() }),
			);
			if (response.kind !== 'terminal.file.result') {
				throw new Error('The Server answered a file chunk with another message.');
			}
			return response.outcome;
		};
		for (const wait of BUSY_RETRY_DELAYS_MILLISECONDS) {
			const outcome = await submit();
			if (outcome.kind !== 'unavailable' || outcome.reason !== 'server-busy') return outcome;
			await delay(wait);
			if (this.#closed) return outcome;
		}
		return await submit();
	}

	/**
	 * Hands a file stored on the terminal's machine to its program as a paste, in order behind the
	 * input before it. Settles `false` when nothing reached the program because it no longer takes
	 * paste events, the Worker holds no such file, or this window has no control; any other refusal
	 * reports as an input's does and settles `true`, so the paste never goes twice.
	 */
	async pasteFile(path: string, mediaType: ProjectedTerminalPasteFileMediaType): Promise<boolean> {
		const { attachmentId } = this.#bootstrap;
		const settlement = await this.#submitPaste((controllerId, sequence) => ({
			attachmentId,
			controllerId,
			kind: 'paste-file',
			mediaType,
			path,
			sequence,
		}));
		return settlement !== 'declined';
	}

	/**
	 * Pastes text only while the terminal's program has bracketed paste on. The Host decides that as
	 * it takes the text, so a program that turned it off since the last frame gets nothing. Settles
	 * `false` whenever nothing was typed.
	 */
	async pasteBracketed(text: string): Promise<boolean> {
		const { attachmentId } = this.#bootstrap;
		const encoded = encodeInputRequest(MessageKind.pasteInput, {
			attachmentId,
			bracketed: true,
			capabilityRevision: CanonicalUint64TextSchema.parse(this.#capabilityRevision.toString()),
			text,
		});
		if (!encoded.ok || encoded.value.byteLength > MAXIMUM_SEMANTIC_INPUT_BYTES) return false;
		const payload = bytesToLowercaseHex(encoded.value);
		const settlement = await this.#submitPaste((controllerId, sequence) => ({
			attachmentId,
			controllerId,
			inputKind: 'checked-paste',
			kind: 'semantic-input',
			payload,
			sequence,
		}));
		return settlement === 'taken';
	}

	/**
	 * Submits a paste that no renderer command carries, in order behind the input before it.
	 * `declined` means that nothing was typed and nobody was told: this window has no control, or the
	 * terminal's Host turned down this paste. `refused` means that nothing was typed for another
	 * reason, which reported as an input's does. `taken` means that it was typed, or that it may have
	 * been, which reported too.
	 */
	#submitPaste(
		action: (controllerId: string, sequence: string) => ClientServerControlAction,
	): Promise<'declined' | 'refused' | 'taken'> {
		return new Promise((resolve) => {
			const decline = (): void => resolve('declined');
			if (
				this.#closed ||
				this.#closing !== null ||
				this.#controlSteps.length >= MAXIMUM_QUEUED_COMMANDS
			) {
				decline();
				return;
			}
			this.#controlSteps.push(async () => {
				const controllerId = this.#controllerId;
				if (this.#closed || controllerId === null) {
					decline();
					return;
				}
				try {
					const outcome = await this.#submitControl(() =>
						encodeClientServerRequest({
							action: action(controllerId, (this.#nextControlSequence++).toString()),
							kind: 'terminal.control',
							requestId: createClientServerRequestId(),
						}),
					);
					if (
						outcome.kind === 'rejected' &&
						(outcome.reason === 'host-input-unavailable' || outcome.reason === 'host-input-invalid')
					) {
						decline();
						return;
					}
					this.#settleControlIn(PASTE_FAILURE, true, outcome);
					resolve(
						outcome.kind === 'rejected' || outcome.kind === 'unavailable' ? 'refused' : 'taken',
					);
				} catch (error) {
					this.#reportIn(PASTE_FAILURE, error);
					resolve(error instanceof ServerStreamRefusedError ? 'refused' : 'taken');
				}
				this.#pollAfterProgress();
			}, decline);
		});
	}

	#retire(notify: boolean): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#stopWaitingForRoom();
		this.#controlBusyListeners.clear();
		this.#subscriberReadyResolve?.();
		this.#subscriberReadyResolve = null;
		this.#unsubscribeEnded();
		this.#unwatchViewerReady();
		this.#hostColors?.dispose();
		if (this.#pollTimer !== null) clearTimeout(this.#pollTimer);
		this.#pollTimer = null;
		this.#viewerSteps.clear();
		this.#controlSteps.clear();
		this.#selectionCopy.retire();
		this.#connection.closeLane(this.#laneId);
		const unavailable = this.#unavailable;
		this.#unavailable = null;
		if (notify) unavailable?.();
	}

	#post(event: ProjectedTerminalEvent): void {
		if (!this.#closed) this.#listener?.(event);
	}

	/** The renderer learns the end first, so an observer that fails cannot hide it from the person. */
	#settle(settlement: ServerTerminalSettlement): void {
		this.#post(settlement);
		this.#onSettled?.(settlement);
	}

	#fail(
		command: ProjectedTerminalCommand,
		code: string,
		message: string,
		retryable: boolean,
	): void {
		this.#failIn(failureContext(command), code, message, retryable);
	}

	#failIn(context: FailureContext, code: string, message: string, retryable: boolean): void {
		this.#post({ failure: { code, message, ...context, retryable }, kind: 'failure' });
	}

	#protocolFailure(code: string, message: string): void {
		this.#post({
			failure: { code, message, operation: 'protocol', retryable: false },
			kind: 'failure',
		});
	}

	#selectionEventFailure(message: string): void {
		this.#post({
			failure: {
				code: 'invalid-selection-event',
				message,
				operation: 'selection',
				retryable: false,
			},
			kind: 'failure',
		});
	}

	/**
	 * A connection that ended retires this transport through its own listener. A refused stream
	 * never ran its request, so the command did not happen; any other failure leaves it unknown.
	 */
	#report(command: ProjectedTerminalCommand, error: unknown): void {
		this.#reportIn(failureContext(command), error);
	}

	#reportIn(context: FailureContext, error: unknown): void {
		if (error instanceof ServerConnectionEndedError) return;
		if (error instanceof ServerStreamRefusedError) {
			this.#failIn(context, error.reason, error.message, error.retryable);
			return;
		}
		this.#failIn(
			context,
			'outcome-unknown',
			error instanceof Error ? error.message : 'The Server exchange failed.',
			false,
		);
	}

	async #exchange(request: ClientServerRequest | Uint8Array): Promise<ClientServerResponse> {
		const frame = request instanceof Uint8Array ? request : encodeClientServerRequest(request);
		return decodeClientServerResponse(
			await this.#connection.exchange(frame, { laneId: this.#laneId }),
		);
	}

	#controlOutcome(response: ClientServerResponse): ClientServerControlOutcome {
		if (response.kind !== 'terminal.control.result') {
			throw new Error('The Server answered a control action with another message.');
		}
		return response.outcome;
	}

	#viewerResponse(action: ClientServerViewerAction): Promise<ClientServerResponse> {
		return this.#exchange({
			action,
			kind: 'terminal.viewer',
			requestId: createClientServerRequestId(),
		});
	}

	#enqueueViewerStep(command: ProjectedTerminalCommand, step: () => Promise<void>): void {
		if (this.#viewerSteps.length >= MAXIMUM_QUEUED_COMMANDS) {
			this.#fail(command, 'renderer-backpressure', 'Too many terminal commands are queued.', true);
			return;
		}
		this.#viewerSteps.push(step);
	}

	#viewerStep(
		command: ProjectedTerminalCommand,
		action: ClientServerViewerAction,
		wakesPoll: boolean,
	): void {
		this.#enqueueViewerStep(command, async () => {
			if (this.#closed) return;
			try {
				const outcome = await this.#viewerWithRetry(action);
				if (feedbackLostViewer(command, outcome)) {
					this.#retire(true);
					return;
				}
				if (outcome.kind === 'rejected' || outcome.kind === 'rows-rejected') {
					this.#fail(command, outcome.reason, `The Server refused: ${outcome.reason}.`, false);
				} else if (outcome.kind === 'unavailable') {
					this.#fail(command, outcome.reason, `Unavailable: ${outcome.reason}.`, true);
				}
			} catch (error) {
				this.#report(command, error);
			}
			if (wakesPoll) this.#pollAfterProgress();
		});
	}

	/** A busy Server took nothing, so each retry is a new request. */
	async #viewerResponseWithRetry(action: ClientServerViewerAction): Promise<ClientServerResponse> {
		for (const wait of BUSY_RETRY_DELAYS_MILLISECONDS) {
			const response = await this.#viewerResponse(action);
			const busy =
				response.kind === 'terminal.viewer.result' &&
				response.outcome.kind === 'unavailable' &&
				response.outcome.reason === 'server-busy';
			if (!busy) return response;
			await delay(wait);
			if (this.#closed) return response;
		}
		return this.#viewerResponse(action);
	}

	async #viewerWithRetry(action: ClientServerViewerAction): Promise<ClientServerViewerOutcome> {
		const response = await this.#viewerResponseWithRetry(action);
		if (response.kind !== 'terminal.viewer.result') {
			throw new Error('The Server answered a viewer action with another message.');
		}
		return response.outcome;
	}

	/**
	 * The renderer keeps one gesture in flight until it hears back, so every path here must answer.
	 * A Host failure keeps its own code: the renderer retires a gesture on `stale-generation` or
	 * `history-evicted` without telling the user.
	 */
	#selectionChange(command: ProjectedTerminalCommand, action: ClientServerViewerAction): void {
		this.#enqueueViewerStep(command, async () => {
			if (this.#closed) return;
			try {
				this.#settleSelectionChange(command, await this.#viewerResponseWithRetry(action));
			} catch (error) {
				this.#report(command, error);
			}
		});
	}

	#settleSelectionChange(command: ProjectedTerminalCommand, response: ClientServerResponse): void {
		const answer = readSelectionAnswer(response);
		if (answer.kind === 'refused') {
			this.#fail(command, answer.code, answer.message, answer.retryable);
			return;
		}
		const changed =
			answer.kind === 'record' && answer.envelope.kind === MessageKind.selectionChanged
				? decodeControlJson(answer.envelope.payload, SelectionChangedSchema)
				: null;
		if (changed?.ok !== true || changed.value.attachmentId !== this.#bootstrap.attachmentId) {
			this.#fail(
				command,
				'invalid-selection-response',
				'The Host answered a selection change with another record.',
				false,
			);
			return;
		}
		this.#post({ event: changed.value, kind: 'selection-changed' });
	}

	#readRows(command: Extract<ProjectedTerminalCommand, { readonly kind: 'read-rows' }>): void {
		const { payload } = command;
		const shared = {
			attachmentId: this.#bootstrap.attachmentId,
			generation: payload.generation,
			maximumBytes: Math.max(
				MINIMUM_ROW_READ_BYTES,
				Math.min(payload.maximumBytes, MAXIMUM_ROW_READ_BYTES),
			),
			requestSequence: payload.requestSequence,
			revision: payload.revision,
			rowCount: payload.rowCount,
			...(payload.detail === 'render' ? { detail: 'render' as const } : {}),
		};
		let action: ClientServerViewerAction;
		if (payload.origin.kind === 'committed' || payload.origin.kind === 'tail') {
			action = { ...shared, kind: 'read-viewport-rows', origin: payload.origin };
		} else if (payload.origin.kind === 'absolute') {
			// A viewport read, such as the one revealing a find match, pins the window its rows-applied
			// acknowledges; any other purpose reads buffer rows.
			action =
				payload.purpose === 'viewport'
					? { ...shared, kind: 'read-viewport-rows', origin: payload.origin }
					: { ...shared, kind: 'read-rows', startRow: payload.origin.row };
		} else {
			this.#fail(command, 'unsupported-message', 'This row origin is unavailable.', false);
			return;
		}
		this.#viewerSteps.push(async () => {
			if (this.#closed) return;
			try {
				this.#settleRows(command, await this.#viewerResponseWithRetry(action));
			} catch (error) {
				this.#report(command, error);
			}
		});
	}

	#settleRows(command: ProjectedTerminalCommand, response: ClientServerResponse): void {
		if (response.kind === 'terminal.viewer.record') {
			const envelope = decodeProtocolEnvelope(response.hostRecord);
			if (envelope.ok && envelope.value.payloadEncoding === PayloadEncoding.rowWindow) {
				this.#post({ kind: 'rows', rows: envelope.value.payload.slice() });
				return;
			}
		} else if (response.kind === 'terminal.viewer.result' && 'reason' in response.outcome) {
			const { reason } = response.outcome;
			// The Server released the viewer whose read the Host answered this way.
			if (response.outcome.kind === 'rejected' && reason === 'host-rejected') {
				this.#retire(true);
				return;
			}
			this.#fail(command, reason, `Terminal rows are unavailable: ${reason}.`, false);
			return;
		}
		this.#fail(command, 'invalid-row-window', 'The Server returned no row window.', false);
	}

	#semanticInput(command: SemanticInputCommand): void {
		const route = SEMANTIC_INPUT_ROUTES[command.kind];
		const encoded = encodeInputRequest(route.messageKind, command.payload);
		if (!encoded.ok) {
			this.#fail(command, encoded.code, encoded.detail, false);
			return;
		}
		if (encoded.value.byteLength > MAXIMUM_SEMANTIC_INPUT_BYTES) {
			this.#fail(command, 'limit-exceeded', 'The input record exceeds its limit.', false);
			return;
		}
		const payload = bytesToLowercaseHex(encoded.value);
		this.#controlAction(command, (controllerId, sequence) => ({
			attachmentId: this.#bootstrap.attachmentId,
			controllerId,
			inputKind: route.inputKind,
			kind: 'semantic-input',
			payload,
			sequence,
		}));
	}

	#paste(command: Extract<ProjectedTerminalCommand, { readonly kind: 'paste-input' }>): void {
		const content = utf8Encoder.encode(command.payload.text);
		if (content.byteLength === 0 || content.byteLength > MAXIMUM_PASTE_CONTENT_BYTES) {
			this.#fail(command, 'limit-exceeded', 'The pasted text exceeds its limit.', false);
			return;
		}
		this.#controlStep(command, (controllerId, sequence) =>
			encodeClientServerPaste({
				attachmentId: this.#bootstrap.attachmentId,
				content,
				controllerId,
				requestId: createClientServerRequestId(),
				sequence,
			}),
		);
	}

	#controlAction(
		command: ProjectedTerminalCommand,
		action: (controllerId: string, sequence: string) => ClientServerControlAction,
	): void {
		this.#controlStep(command, (controllerId, sequence) =>
			encodeClientServerRequest({
				action: action(controllerId, sequence.toString()),
				kind: 'terminal.control',
				requestId: createClientServerRequestId(),
			}),
		);
	}

	#controlStep(
		command: ProjectedTerminalCommand,
		encode: (controllerId: string, sequence: bigint) => Uint8Array,
	): void {
		this.#queueControl(command, () => {
			const controllerId = this.#controllerId;
			// Input raced a capability change that the renderer has not applied yet.
			if (controllerId === null) return null;
			return () => encode(controllerId, this.#nextControlSequence++);
		});
	}

	/**
	 * Clear and Reset are screen operations the Server runs for any viewer before it checks
	 * control, so they carry no controller identity or sequence and run without control.
	 */
	#screenAction(command: ProjectedTerminalCommand, kind: 'clear' | 'reset'): void {
		const { attachmentId } = this.#bootstrap;
		this.#queueControl(
			command,
			() => () =>
				encodeClientServerRequest({
					action: { attachmentId, kind },
					kind: 'terminal.control',
					requestId: createClientServerRequestId(),
				}),
		);
	}

	/** Runs one control-lane request in order; `prepare` returns `null` when it no longer applies. */
	#queueControl(command: ProjectedTerminalCommand, prepare: () => (() => Uint8Array) | null): void {
		if (this.#controlSteps.length >= MAXIMUM_QUEUED_COMMANDS) {
			this.#fail(command, 'renderer-backpressure', 'Too many terminal commands are queued.', true);
			return;
		}
		this.#controlSteps.push(async () => {
			if (this.#closed) return;
			const encode = prepare();
			if (encode === null) return;
			try {
				this.#settleControl(command, await this.#submitControl(encode));
			} catch (error) {
				this.#report(command, error);
			}
			this.#pollAfterProgress();
		});
	}

	/** A busy Server consumed any sequence, so each retry encodes again with a new request ID. */
	async #submitControl(encode: () => Uint8Array): Promise<ClientServerControlOutcome> {
		for (const wait of BUSY_RETRY_DELAYS_MILLISECONDS) {
			const outcome = this.#controlOutcome(await this.#exchange(encode()));
			if (outcome.kind !== 'unavailable' || outcome.reason !== 'server-busy') return outcome;
			await delay(wait);
			if (this.#closed) return outcome;
		}
		return this.#controlOutcome(await this.#exchange(encode()));
	}

	#settleControl(command: ProjectedTerminalCommand, outcome: ClientServerControlOutcome): void {
		// Clear and reset act through the viewer; every other control action spends the grant, which
		// the Server releases on an unknown outcome and on losing the terminal's runtime.
		this.#settleControlIn(
			failureContext(command),
			command.kind !== 'clear-terminal' && command.kind !== 'reset-terminal',
			outcome,
		);
	}

	#settleControlIn(
		context: FailureContext,
		spendsGrant: boolean,
		outcome: ClientServerControlOutcome,
	): void {
		switch (outcome.kind) {
			case 'rejected':
				// Another Client took over; the renderer only needs to become read-only.
				if (outcome.reason === 'not-controller') {
					this.#setController(null);
				} else if (outcome.reason === 'viewer-unavailable') {
					this.#retire(true);
				} else {
					this.#failIn(
						context,
						outcome.reason,
						`The terminal refused this action: ${outcome.reason}.`,
						outcome.reason === 'host-input-backpressure',
					);
				}
				return;
			case 'unavailable':
				if (spendsGrant && outcome.reason === 'terminal-runtime-unavailable') {
					this.#setController(null);
				}
				this.#failIn(context, outcome.reason, `Unavailable: ${outcome.reason}.`, true);
				return;
			case 'outcome-unknown':
				if (spendsGrant) this.#setController(null);
				this.#failIn(context, 'outcome-unknown', 'The action may or may not have applied.', false);
				return;
			default:
		}
	}

	/**
	 * The renderer requires each capability change to advance its revision by exactly one. Each new
	 * grant reports the window's colors, even one that leaves the capabilities as they were. A view's
	 * grant carries the input alone, so its renderer never measures itself to size the terminal.
	 */
	#setController(controllerId: string | null): void {
		const previous = this.#controllerId;
		const hasControl = controllerId !== null;
		this.#controllerId = controllerId;
		if (hasControl) this.#stopWaitingForRoom();
		if (controllerId !== previous && hasControl) this.#nextControlSequence = 1n;
		if ((previous !== null) !== hasControl) {
			if (!hasControl) this.#controlSteps.clear();
			this.#capabilityRevision += 1n;
			const { attachmentId, terminalId } = this.#bootstrap;
			const sizes = hasControl && this.#sizing !== null;
			this.#post({
				capabilities: {
					attachmentId,
					capabilities: { input: hasControl, read: true, resize: sizes },
					capabilityRevision: CanonicalUint64TextSchema.parse(this.#capabilityRevision.toString()),
					resizeLease: sizes,
					terminalId,
				},
				kind: 'attachment-input-capability-changed',
			});
			if (this.#sizing !== null) {
				this.#post({
					event: { attachmentId, resizeLease: hasControl, terminalId },
					kind: 'resize-lease-changed',
				});
			}
		}
		if (hasControl && controllerId !== previous) this.#hostColors?.granted();
	}

	#enqueueHostColors(step: () => Promise<void>): boolean {
		if (
			this.#closed ||
			this.#closing !== null ||
			this.#controlSteps.length >= MAXIMUM_QUEUED_COMMANDS
		) {
			return false;
		}
		this.#controlSteps.push(step);
		return true;
	}

	/** Losing control or the attachment matters here; any other answer settles the colors. */
	async #submitHostColors({
		background,
		foreground,
		cursor,
		palette,
	}: ServerHostColors): Promise<boolean> {
		const controllerId = this.#controllerId;
		if (this.#closed || controllerId === null) return false;
		const { attachmentId } = this.#bootstrap;
		let outcome: ClientServerControlOutcome;
		try {
			outcome = await this.#submitControl(() =>
				encodeClientServerRequest({
					action: {
						attachmentId,
						background,
						controllerId,
						foreground,
						cursor,
						palette,
						kind: 'host-colors',
						sequence: (this.#nextControlSequence++).toString(),
					},
					kind: 'terminal.control',
					requestId: createClientServerRequestId(),
				}),
			);
		} catch {
			return false;
		}
		if (outcome.kind === 'outcome-unknown') return false;
		if (outcome.kind === 'rejected' && outcome.reason === 'not-controller') {
			this.#setController(null);
		} else if (outcome.kind === 'rejected' && outcome.reason === 'viewer-unavailable') {
			this.#retire(true);
		}
		this.#pollAfterProgress();
		return true;
	}

	/**
	 * Hints replace the poll timer once they have proved themselves, except for a viewer owed a full
	 * frame: its hint can arrive before this transport's watch would recognize it.
	 */
	get #pollsFollowHints(): boolean {
		return this.#connection.viewerHintsSeen && !this.#owedFullFrame;
	}

	#emptyPollDelay(): number {
		// A paused viewer receives no frames, so it has nothing to hurry for.
		return this.#paused || this.#pollsFollowHints
			? FALLBACK_POLL_DELAY_MILLISECONDS
			: UNHINTED_POLL_DELAY_MILLISECONDS;
	}

	#schedulePoll(milliseconds: number): void {
		if (this.#closed || this.#pollInFlight || this.#pollTimer !== null) return;
		this.#pollTimer = setTimeout(() => {
			this.#pollTimer = null;
			this.#pollNow();
		}, milliseconds);
	}

	/** Progress can free a record. A viewer on hints hears about it; any other looks for it now. */
	#pollAfterProgress(): void {
		if (!this.#pollsFollowHints) this.#pollNow();
	}

	#pollNow(): void {
		// Poll moves the record, so one taken before anyone subscribed would be lost.
		if (this.#closed || this.#pollInFlight || this.#listener === null) return;
		if (this.#pollTimer !== null) {
			clearTimeout(this.#pollTimer);
			this.#pollTimer = null;
		}
		this.#observeController();
		this.#pollInFlight = true;
		this.#recordReady = false;
		this.#exchange({
			action: { attachmentId: this.#bootstrap.attachmentId, kind: 'poll' },
			kind: 'terminal.viewer',
			requestId: createClientServerRequestId(),
		}).then(
			(response) => {
				this.#pollInFlight = false;
				try {
					this.#receivePoll(response);
				} catch (error) {
					this.#refuseRecord(error);
				}
			},
			() => {
				this.#pollInFlight = false;
				this.#retire(true);
			},
		);
	}

	/**
	 * A record this transport or its renderer could not take is dropped, as the TUI drops one. A
	 * dropped frame leaves a gap the renderer answers with NeedSnapshot, so the Server resyncs it from
	 * a snapshot; any other record was only itself. The third refusal with no frame applied since
	 * stops only this pane, as Disconnected, and nothing reopens it on its own.
	 */
	#refuseRecord(error: unknown): void {
		reportContainedClientFault(new ContainedClientFault('terminal-poll-record', error));
		if (this.#closed) return;
		this.#refusedRecords += 1;
		if (this.#refusedRecords < MAXIMUM_REFUSED_RECORDS) {
			this.#pollNow();
			return;
		}
		reportContainedClientFault(new ContainedClientFault('terminal-record-stop', error));
		try {
			this.#protocolFailure(
				'records-refused',
				'The window refused records with no frame applied between them.',
			);
		} catch {
			// A renderer that refuses every record may refuse this one too; the pane stops either way.
		}
		this.#retire(false);
	}

	#receivePoll(response: ClientServerResponse): void {
		if (this.#closed) return;
		if (response.kind === 'terminal.viewer.record') {
			this.#routeRecord(response.hostRecord);
			// The Worker hints again when a Poll leaves anything behind.
			if (this.#recordReady || !this.#pollsFollowHints) this.#pollNow();
			else this.#schedulePoll(FALLBACK_POLL_DELAY_MILLISECONDS);
			return;
		}
		if (response.kind !== 'terminal.viewer.result') {
			this.#retire(true);
			return;
		}
		const { outcome } = response;
		if (outcome.kind === 'empty') {
			if (this.#recordReady) this.#pollNow();
			else this.#schedulePoll(this.#emptyPollDelay());
		} else if (outcome.kind === 'unavailable' && outcome.reason === 'server-busy') {
			this.#schedulePoll(FALLBACK_POLL_DELAY_MILLISECONDS);
		} else {
			this.#retire(true);
		}
	}

	#routeRecord(hostRecord: Uint8Array): void {
		const decoded = decodeProtocolEnvelope(hostRecord);
		if (!decoded.ok) {
			this.#protocolFailure('invalid-host-record', decoded.detail);
			return;
		}
		const envelope = decoded.value;
		switch (envelope.kind) {
			case MessageKind.snapshotFrame:
			case MessageKind.deltaFrame:
				if (envelope.payloadEncoding === PayloadEncoding.terminalFrame) {
					// Before the post: applying this frame can synchronously ask for another full one.
					if (envelope.kind === MessageKind.snapshotFrame) this.#owedFullFrame = false;
					this.#post({ frame: envelope.payload.slice(), kind: 'frame' });
				} else {
					this.#protocolFailure('invalid-host-frame', 'A frame used the wrong encoding.');
				}
				return;
			case MessageKind.historyChanged: {
				const event = decodeControlJson(envelope.payload, HistoryChangedSchema);
				if (event.ok) this.#post({ event: event.value, kind: 'history-changed' });
				else this.#protocolFailure('invalid-history-event', event.detail);
				return;
			}
			case MessageKind.terminalExited: {
				const event = decodeControlJson(envelope.payload, TerminalExitedSchema);
				if (!event.ok) this.#protocolFailure('invalid-terminal-exit', event.detail);
				else if (this.#admitOutcome(event.value)) {
					this.#settle({ event: event.value, kind: 'terminal-exited' });
				}
				return;
			}
			case MessageKind.terminalFailed: {
				const event = decodeControlJson(envelope.payload, TerminalFailedSchema);
				if (!event.ok) this.#protocolFailure('invalid-terminal-failure', event.detail);
				else if (this.#admitOutcome(event.value)) {
					this.#settle({ event: event.value, kind: 'terminal-failed' });
				}
				return;
			}
			case MessageKind.selectionChanged: {
				const event = decodeControlJson(envelope.payload, SelectionChangedSchema);
				if (!event.ok) {
					this.#selectionEventFailure(event.detail);
				} else if (event.value.attachmentId === this.#bootstrap.attachmentId) {
					this.#post({ event: event.value, kind: 'selection-changed' });
				} else {
					this.#selectionEventFailure('A selection event named another attachment.');
				}
				return;
			}
			case MessageKind.terminalBell:
			case MessageKind.terminalClipboardWriteRequest: {
				const refusal = this.#effects.receive(envelope);
				if (refusal !== null) this.#protocolFailure('invalid-host-effect', refusal);
				return;
			}
			case MessageKind.selectionExportChunk:
				this.#selectionCopy.receiveChunk(envelope);
				return;
			case MessageKind.selectionExportFinished:
				this.#selectionCopy.receiveFinished(envelope);
				return;
			default:
				this.#protocolFailure('unsupported-message', `Unexpected Host record ${envelope.kind}.`);
		}
	}

	#admitOutcome(event: {
		readonly finalRevision: string;
		readonly identity: {
			readonly creationId: string;
			readonly hostEpoch: string;
			readonly terminalId: string;
		};
	}): boolean {
		const { identity } = event;
		if (
			identity.creationId !== this.#bootstrap.creationId ||
			identity.hostEpoch !== this.#bootstrap.hostEpoch ||
			identity.terminalId !== this.#bootstrap.terminalId
		) {
			return false;
		}
		const revision = BigInt(event.finalRevision);
		if (this.#latestOutcomeRevision !== null && revision <= this.#latestOutcomeRevision) {
			return false;
		}
		this.#latestOutcomeRevision = revision;
		return true;
	}
}

async function exchangeOnLane(
	connection: ServerConnection,
	laneId: bigint,
	request: ClientServerRequest,
): Promise<ClientServerResponse> {
	return decodeClientServerResponse(
		await connection.exchange(encodeClientServerRequest(request), { laneId }),
	);
}

/** The same refusals the TUI treats as read-only rather than as a failed attach. */
function acquireMeansReadOnly(outcome: ClientServerControlOutcome): boolean {
	return (
		(outcome.kind === 'rejected' &&
			(outcome.reason === 'controller-busy' || outcome.reason === 'host-rejected')) ||
		(outcome.kind === 'unavailable' && outcome.reason === 'terminal-runtime-unavailable')
	);
}

type AttachedServerTerminal = Extract<ClientServerViewerOutcome, { readonly kind: 'attached' }>;

/** Attaches a viewer of the bound terminal on the lane, or throws why the Server refused it. */
async function attachServerTerminal(
	connection: ServerConnection,
	laneId: bigint,
	binding: ServerTerminalBinding,
): Promise<AttachedServerTerminal> {
	const attach = await exchangeOnLane(connection, laneId, {
		action: { kind: 'attach-binding', ...binding },
		kind: 'terminal.viewer',
		requestId: createClientServerRequestId(),
	});
	if (attach.kind !== 'terminal.viewer.result') {
		throw new ServerTerminalProjectionError('invalid-attach-result', false);
	}
	const attached = attach.outcome;
	if (attached.kind === 'unavailable') {
		throw new ServerTerminalProjectionError(attached.reason, true);
	}
	if (attached.kind === 'rejected' || attached.kind === 'rows-rejected') {
		throw new ServerTerminalProjectionError(attached.reason, false);
	}
	if (attached.kind !== 'attached') {
		throw new ServerTerminalProjectionError('invalid-attach-result', false);
	}
	return attached;
}

function attachedBootstrap(
	attached: AttachedServerTerminal,
	canInput: boolean,
	canResize: boolean,
): ProjectedAttachmentBootstrap {
	return ProjectedAttachmentBootstrapSchema.parse({
		attachmentId: attached.attachmentId,
		canInput,
		canResize,
		// The Worker replaces this on every input record, so only the renderer reads this revision.
		capabilityRevision: '1',
		creationId: attached.creationId,
		hostEpoch: attached.hostEpoch,
		terminalId: attached.hostTerminalId,
		terminalOutcome: null,
		theme: { operationId: null, revision: '0', terminal: UNREAD_BOOTSTRAP_THEME },
	});
}

/**
 * Attaches a viewer, tries to take input and resize, and resizes to the caller's geometry. A
 * terminal another Client controls opens read-only. A controlling projection reports the window's
 * colors first when it has any. `onSettled` hears each end of this exact terminal the renderer is
 * told of.
 */
export async function openServerTerminalProjection(
	connection: ServerConnection,
	binding: ServerTerminalBinding,
	geometry: TerminalGeometry,
	hostColors?: ServerHostColorsSource,
	onSettled?: (settlement: ServerTerminalSettlement) => void,
): Promise<ServerTerminalProjection> {
	const laneId = connection.openLane();
	try {
		const attached = await attachServerTerminal(connection, laneId, binding);
		const acquire = await exchangeOnLane(connection, laneId, {
			action: { attachmentId: attached.attachmentId, kind: 'acquire' },
			kind: 'terminal.control',
			requestId: createClientServerRequestId(),
		});
		if (acquire.kind !== 'terminal.control.result') {
			throw new ServerTerminalProjectionError('invalid-acquire-result', false);
		}
		const controllerId = acquire.outcome.kind === 'acquired' ? acquire.outcome.controllerId : null;
		if (controllerId === null && !acquireMeansReadOnly(acquire.outcome)) {
			throw new ServerTerminalProjectionError(acquire.outcome.kind, true);
		}
		const bootstrap = attachedBootstrap(attached, controllerId !== null, controllerId !== null);
		const transport = new ServerProjectedTerminalTransport(
			connection,
			laneId,
			bootstrap,
			controllerId,
			geometry,
			hostColors,
			onSettled,
		);
		if (controllerId !== null) {
			transport.send({
				kind: 'resize-terminal',
				payload: { attachmentId: bootstrap.attachmentId, ...geometry },
			});
		} else if (
			acquire.outcome.kind === 'rejected' &&
			acquire.outcome.reason === 'controller-busy'
		) {
			// The machine may have had no room for this window to type here, which frees in time.
			transport.waitForRoom();
		}
		return {
			bootstrap,
			close: () => transport.close(),
			activateFocus: (initial, signal) => transport.activateFocus(initial, signal),
			roomFreed: () => transport.roomFreed(),
			transport,
		};
	} catch (error) {
		connection.closeLane(laneId);
		throw error;
	}
}

/**
 * Attaches a viewer that shows the terminal at the size its controller gave it and never sizes it,
 * as a terminal shown inside another view needs. Opening takes no control. With `takesInput`, the
 * person's request takes the terminal's input from its controller, never its size; without it,
 * there is no request to make. It reports no window colors, so the terminal's program sees no change
 * at all. `onSettled` hears each end of this exact terminal the renderer is told of.
 */
export async function openServerTerminalView(
	connection: ServerConnection,
	binding: ServerTerminalBinding,
	takesInput: boolean,
	onSettled?: (settlement: ServerTerminalSettlement) => void,
): Promise<ServerTerminalView> {
	const laneId = connection.openLane();
	try {
		const attached = await attachServerTerminal(connection, laneId, binding);
		const bootstrap = attachedBootstrap(attached, false, false);
		const transport = new ServerProjectedTerminalTransport(
			connection,
			laneId,
			bootstrap,
			null,
			null,
			undefined,
			onSettled,
		);
		return {
			bootstrap,
			close: () => transport.close(),
			// A view never asks for a terminal's input and size, so it waits for no room.
			roomFreed: () => undefined,
			transport: takesInput
				? transport
				: {
						close: () => transport.close(),
						projectionBufferTrust: transport.projectionBufferTrust,
						send: (command) => transport.send(command),
						subscribe: (listener, unavailable) => transport.subscribe(listener, unavailable),
					},
		};
	} catch (error) {
		connection.closeLane(laneId);
		throw error;
	}
}
