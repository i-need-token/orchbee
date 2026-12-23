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
import { roomForUnshownTerminal } from './unshown-terminal';

type InterfaceOutcome = Extract<ServerPanelAgentOutcome, { readonly kind: 'interface' }>;
type AgentInterface = InterfaceOutcome['interface'];
type AgentInterfaceStart = InterfaceOutcome['start'];
type AgentSurface = Extract<AgentInterface, { readonly kind: 'read' }>['surface'];
type InterfaceConnection = Pick<ServerConnection, 'subscribe'>;
type InterfaceBinding = NonNullable<InterfaceOutcome['binding']>;
/** Resizes the terminal of a watched Agent; false where that is not to be had now. */
type ResizeTerminal = (
	presentationId: TerminalPresentationId,
	binding: InterfaceBinding,
	geometry: TerminalGeometry,
) => Promise<boolean>;

/** A stream the Server closed for capacity is opened again after this long. */
const CAPACITY_RETRY_MILLISECONDS = 5000;
/** A terminal too small to read whole, which another Client controls, is asked for again after this. */
const ROOM_RETRY_MILLISECONDS = 5000;

const PENDING: LiveInterfaceReading = { kind: 'pending' };
const NONE: LiveInterfaceReading = { kind: 'none' };
const UNKNOWN: LiveInterfaceReading = { kind: 'unknown' };

/** What a conversation takes of a surface: what the person can answer or change there, and nothing else. */
function surfaceOf(surface: AgentSurface): LiveInterfaceSurface {
	switch (surface.kind) {
		case 'main':
			return {
				atWork: surface.atWork ?? null,
				busy: surface.busy,
				draft: surface.draft,
				ended: surface.ended ?? null,
				kind: 'main',
				mode: surface.mode,
				model: surface.model,
				models: surface.models,
				queued: surface.queued,
				retry: surface.retry ?? null,
				reviews: surface.reviews,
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

function readingOf(read: AgentInterface): LiveInterfaceReading {
	switch (read.kind) {
		case 'read':
			return { kind: 'read', surface: surfaceOf(read.surface) };
		case 'unknown':
			return UNKNOWN;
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
	#closed = false;
	readonly #connection: InterfaceConnection;
	readonly #listeners = new Set<() => void>();
	readonly #onClose: () => void;
	readonly #presentationId: TerminalPresentationId;
	#reading = PENDING;
	#requestId = '';
	readonly #resize: ResizeTerminal;
	/** Whether the terminal is being given room, or waits to be. */
	#resizing = false;
	#retry: ReturnType<typeof setTimeout> | null = null;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot'>;
	#start: WorkbenchAgentStartProgress | null = null;
	/** Where the last reading was read. */
	#latest: Pick<InterfaceOutcome, 'binding' | 'size'> | null = null;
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
		this.#resize = resize;
		this.#presentationId = presentationId;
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
			this.#publish(NONE);
			return;
		}
		if (response.kind !== 'workbench.panel-agent.result' || response.requestId !== requestId) {
			this.#publish(NONE);
			return;
		}
		const { outcome } = response;
		// The Session refused the reading, or cannot give it now, which reads as none.
		if (outcome.kind !== 'interface' || outcome.presentationId !== this.#presentationId) {
			this.#publish(NONE);
			return;
		}
		this.#start = startOf(outcome.start);
		this.#latest = { binding: outcome.binding, size: outcome.size };
		this.#publish(readingOf(outcome.interface));
		this.#giveRoom(this.#latest);
	}

	/**
	 * Gives the terminal the room its Agent needs to draw what the conversation reads, for as long as
	 * its readings say it has less.
	 */
	#giveRoom({ binding, size }: Pick<InterfaceOutcome, 'binding' | 'size'>): void {
		const room = size === null || size === undefined ? null : roomForUnshownTerminal(size);
		if (binding === null || room === null || this.#resizing) return;
		this.#resizing = true;
		void this.#resize(this.#presentationId, binding, room).then(async (resized) => {
			if (!resized) await new Promise((resolve) => setTimeout(resolve, ROOM_RETRY_MILLISECONDS));
			this.#resizing = false;
			if (!resized && !this.#closed && this.#latest !== null) this.#giveRoom(this.#latest);
		});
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
		this.#publish(reason === 'stopping' || reason === 'outcome-unknown' ? PENDING : NONE);
	}

	#publish(reading: LiveInterfaceReading): void {
		this.#reading = reading;
		for (const listener of this.#listeners) listener();
	}
}

/**
 * What this Session reads of the screens of the Agents in its terminals, for a conversation view to
 * show what they ask of the person, while the view shows. Only a Session whose handshake lists
 * `agent-interface-surface` serves it, so the window's composition creates this only there.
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
