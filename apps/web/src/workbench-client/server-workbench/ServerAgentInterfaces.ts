import type { TerminalGeometry } from '@orchbee/terminal-protocol';
import {
	WORKBENCH_PROTOCOL_VERSION,
	type TerminalPresentationId,
	type WorkbenchResponse,
} from '@orchbee/workbench-client-protocol';

import type { LiveInterfaceReading, LiveInterfaceSurface } from '../../agent-conversation-live';
import type {
	WorkbenchAgentInterfaces,
	WorkbenchAgentInterfaceWatch,
	WorkbenchAgentStartProgress,
} from '../../workbench';
import {
	decodeWorkbenchResponse,
	encodeWorkbenchRequest,
	type ServerConnection,
	type ServerSubscription,
} from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import type { ServerPanelAgentOutcome } from './ServerPresentationRowSource';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';
import { UnshownTerminalRoom, type UnshownTerminalResize } from './UnshownTerminalRoom';

type InterfaceOutcome = Extract<ServerPanelAgentOutcome, { readonly kind: 'interface' }>;
type AgentInterface = InterfaceOutcome['interface'];
type AgentInterfaceStart = InterfaceOutcome['start'];
type AgentSurface = Extract<AgentInterface, { readonly kind: 'read' }>['surface'];
type InterfaceConnection = Pick<ServerConnection, 'subscribe'>;
type InterfaceBinding = NonNullable<InterfaceOutcome['binding']>;
type InterfaceSize = NonNullable<InterfaceOutcome['size']> | null;
/** Resizes the terminal of a watched Agent, where that is to be had now. */
type ResizeTerminal = (
	presentationId: TerminalPresentationId,
	binding: InterfaceBinding,
	geometry: TerminalGeometry,
) => Promise<UnshownTerminalResize>;

/** A stream the Server closed for capacity is opened again after this long. */
const CAPACITY_RETRY_MILLISECONDS = 5000;

const PENDING: LiveInterfaceReading = { kind: 'pending' };
const NONE: LiveInterfaceReading = { kind: 'none' };

/** What a conversation takes of a surface: what the person can answer or change there, and nothing else. */
function surfaceOf(surface: AgentSurface): LiveInterfaceSurface {
	switch (surface.kind) {
		case 'main':
			return {
				atWork: surface.atWork ?? null,
				busy: surface.busy,
				compactsAt: surface.compactsAt ?? null,
				draft: surface.draft,
				ended: surface.ended ?? null,
				kind: 'main',
				mode: surface.mode,
				model: surface.model,
				models: surface.models,
				queued: surface.queued,
				reply: surface.reply ?? null,
				retry: surface.retry ?? null,
				reviews: surface.reviews,
				shells: surface.shells ?? [],
				sideQuestion: surface.sideQuestion ?? null,
				subagent: surface.subagent,
			};
		case 'dialog':
			return {
				detail: surface.detail,
				dialog: surface.dialog,
				kind: 'dialog',
				options: surface.options,
				question: surface.question,
				reason: surface.reason ?? null,
				subject: surface.subject,
				title: surface.title,
			};
		case 'question':
			return {
				index: surface.index,
				kind: 'question',
				multiple: surface.multiple,
				options: surface.options,
				question: surface.question,
				sideQuestion: surface.sideQuestion ?? null,
				skippable: surface.skippable,
				total: surface.total,
				writing: surface.writing,
			};
		case 'trust':
			return { kind: 'trust', options: surface.options, subject: surface.subject };
		case 'page':
			return { kind: 'page', page: surface.page };
		case 'subagent':
			return { kind: 'subagent', name: surface.name, request: surface.request };
	}
}

/** How the first message of the start in the terminal stands, as the window takes it. */
function startOf(
	start: AgentInterfaceStart | null | undefined,
): WorkbenchAgentStartProgress | null {
	if (start === null || start === undefined) return null;
	const { answer = null, kind, reason, rows = null, state } = start;
	return { answer, kind, reason, rows, state };
}

/** What the Server read, in a terminal of this `size`; null where it does not tell that. */
function readingOf(read: AgentInterface, size: InterfaceSize): LiveInterfaceReading {
	switch (read.kind) {
		case 'read':
			return {
				exitArmed: read.exitArmed,
				kind: 'read',
				statusLine: read.statusLine,
				surface: surfaceOf(read.surface),
			};
		case 'unknown': {
			const { exitArmed, request, screen: rows, version = null } = read;
			const screen = rows === undefined ? undefined : { rows, size, version };
			return { exitArmed, kind: 'unknown', request, screen };
		}
		case 'pending':
			return PENDING;
		case 'absent':
			return NONE;
	}
}

/**
 * One Panel's watch of its Agent's screen: the Session's reading of it, which it streams only while
 * the watch lasts and holds the terminal for meanwhile. Nothing here keeps any of it.
 */
class ServerInterfaceWatch implements WorkbenchAgentInterfaceWatch {
	/** The terminal that was read last. */
	#binding: InterfaceBinding | null = null;
	#closed = false;
	readonly #connection: InterfaceConnection;
	readonly #listeners = new Set<() => void>();
	readonly #onClose: () => void;
	readonly #presentationId: TerminalPresentationId;
	#reading = PENDING;
	#requestId = '';
	#retry: ReturnType<typeof setTimeout> | null = null;
	readonly #room: UnshownTerminalRoom;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot'>;
	#start: WorkbenchAgentStartProgress | null = null;
	#subscription: ServerSubscription | null = null;

	constructor(
		connection: InterfaceConnection,
		session: Pick<ServerWorkbenchSession, 'snapshot'>,
		presentationId: TerminalPresentationId,
		resize: ResizeTerminal,
		onClose: () => void,
	) {
		this.#connection = connection;
		this.#onClose = onClose;
		this.#presentationId = presentationId;
		this.#room = new UnshownTerminalRoom(
			(reading) => {
				this.#reading = reading;
				this.#tell();
			},
			(geometry) =>
				this.#binding === null
					? Promise.resolve('refused')
					: resize(presentationId, this.#binding, geometry),
		);
		this.#session = session;
		this.#open();
	}

	readonly getSnapshot = (): LiveInterfaceReading => this.#reading;

	readonly getStart = (): WorkbenchAgentStartProgress | null => this.#start;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#subscription?.close();
		this.#subscription = null;
		if (this.#retry !== null) clearTimeout(this.#retry);
		this.#retry = null;
		this.#room.close();
		this.#listeners.clear();
		this.#onClose();
	}

	/** Opens the Session's reading again where the Server closed it, as after replacing a Worker. */
	reopenClosed(): void {
		if (!this.#closed && this.#subscription === null && this.#retry === null) this.#open();
	}

	#open(): void {
		const requestId = createWorkbenchRequestId();
		this.#requestId = requestId;
		try {
			this.#subscription = this.#connection.subscribe(
				'state',
				encodeWorkbenchRequest({
					action: { kind: 'interface', presentationId: this.#presentationId },
					kind: 'workbench.panel-agent',
					protocolVersion: WORKBENCH_PROTOCOL_VERSION,
					requestId,
					sessionId: this.#session.snapshot.sessionId,
				}),
				{
					onClosed: (reason) => this.#closedBy(requestId, reason),
					onFrame: (_kind, record) => this.#frame(requestId, record),
					// Every frame holds the whole reading, so a gap loses nothing.
					onGap: () => undefined,
				},
			);
		} catch {
			// Only an ending connection refuses a stream, and the window ends with it.
			this.#subscription = null;
		}
	}

	#frame(requestId: string, record: Uint8Array): void {
		if (this.#closed || requestId !== this.#requestId) return;
		let response: WorkbenchResponse;
		try {
			response = decodeWorkbenchResponse(record);
		} catch {
			this.#room.take(NONE, null);
			return;
		}
		if (response.kind !== 'workbench.panel-agent.result' || response.requestId !== requestId) {
			this.#room.take(NONE, null);
			return;
		}
		const { outcome } = response;
		// The Session refused the reading, or cannot give it now, which reads as none.
		if (outcome.kind !== 'interface' || outcome.presentationId !== this.#presentationId) {
			this.#room.take(NONE, null);
			return;
		}
		const { binding, size = null } = outcome;
		this.#binding = binding;
		this.#start = startOf(outcome.start);
		const reading = readingOf(outcome.interface, size);
		const counts = this.#room.take(reading, binding === null ? null : size);
		// How the start stands may have changed all the same.
		if (!counts) this.#tell();
	}

	#closedBy(requestId: string, reason: string): void {
		if (this.#closed || requestId !== this.#requestId) return;
		this.#subscription = null;
		if (reason === 'capacity') {
			this.#retry = setTimeout(() => {
				this.#retry = null;
				if (!this.#closed && this.#subscription === null) this.#open();
			}, CAPACITY_RETRY_MILLISECONDS);
			return;
		}
		// The Server stops answering while it replaces a lost Worker, and reopening asks again.
		this.#room.take(reason === 'stopping' || reason === 'outcome-unknown' ? PENDING : NONE, null);
	}

	#tell(): void {
		for (const listener of this.#listeners) listener();
	}
}

/**
 * What this Session reads of the screens of the Agents in its terminals, for a conversation view to
 * show what they ask of the person, while the view shows. Only a Session whose handshake lists
 * `agent-interface` serves it, so the window's composition creates this only there.
 */
export class ServerAgentInterfaces implements WorkbenchAgentInterfaces {
	readonly #connection: InterfaceConnection;
	readonly #resize: ResizeTerminal;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot'>;
	readonly #watches = new Set<ServerInterfaceWatch>();

	constructor(
		connection: InterfaceConnection,
		session: Pick<ServerWorkbenchSession, 'snapshot'>,
		resize: ResizeTerminal,
	) {
		this.#connection = connection;
		this.#resize = resize;
		this.#session = session;
	}

	watch(presentationId: TerminalPresentationId): WorkbenchAgentInterfaceWatch {
		const watch: ServerInterfaceWatch = new ServerInterfaceWatch(
			this.#connection,
			this.#session,
			presentationId,
			this.#resize,
			() => this.#watches.delete(watch),
		);
		this.#watches.add(watch);
		return watch;
	}

	/** Opens again every reading the Server closed, as it does after replacing a lost Worker. */
	reopenClosed(): void {
		for (const watch of this.#watches) watch.reopenClosed();
	}

	dispose(): void {
		// Each watch leaves the set as it closes, which iterating it allows.
		for (const watch of this.#watches) watch.close();
	}
}
