import {
	WORKBENCH_PROTOCOL_VERSION,
	type TerminalPresentationId,
	type WorkbenchResponse,
} from '@orchbee/workbench-client-protocol';

import type { LiveRecordFile } from '../../agent-transcripts';
import type {
	WorkbenchAgentConversationFollow,
	WorkbenchAgentConversations,
	WorkbenchAgentConversationState,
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

type AgentConversation = Extract<
	ServerPanelAgentOutcome,
	{ readonly kind: 'conversation' }
>['conversation'];
type ConversationConnection = Pick<
	ServerConnection,
	'closeLane' | 'exchange' | 'onEnded' | 'openLane' | 'subscribe'
>;

/** What following an Agent's record says: the file as it stands, or that it cannot be read. */
export type ServerAgentRecordState =
	| { readonly file: LiveRecordFile; readonly kind: 'file'; readonly size: number }
	| { readonly kind: 'lost' }
	| { readonly kind: 'unreadable' };

/**
 * Follows an Agent's record over one Server connection while a conversation view shows it, until
 * `close`: the files process on the terminal's machine admits reads of the record only meanwhile.
 */
export type FollowServerAgentRecord = (options: {
	readonly connection: ConversationConnection;
	/** The record's path on the machine of the Presentation's terminal, as the Session named it. */
	readonly path: string;
	/** The Presentation whose terminal runs the Agent, which the files process knows it by. */
	readonly presentationId: string;
	/** Whether the Session's Server runs on another computer, which reads in smaller chunks. */
	readonly remote: boolean;
	readonly changed: (state: ServerAgentRecordState) => void;
}) => { close(): void };

/** A stream the Server closed for capacity is opened again after this long. */
const CAPACITY_RETRY_MILLISECONDS = 5000;

const LOCATING: WorkbenchAgentConversationState = { kind: 'locating' };
const UNAVAILABLE: WorkbenchAgentConversationState = { kind: 'unavailable' };

/** The record a follow reads, and the follow of it. */
interface FollowedRecord {
	readonly conversationId: string;
	readonly follow: { close(): void };
	readonly path: string;
}

/**
 * One Panel's follow of its Agent's conversation, or of a subagent's that conversation started: the
 * Session's answer to which record it is now, which it streams only while the follow lasts, and the
 * record's file as the files process follows it. Nothing here keeps any of the record.
 */
class ServerConversationFollow implements WorkbenchAgentConversationFollow {
	#closed = false;
	readonly #connection: ConversationConnection;
	readonly #followRecord: FollowServerAgentRecord;
	readonly #listeners = new Set<() => void>();
	readonly #onClose: () => void;
	readonly #presentationId: TerminalPresentationId;
	#record: FollowedRecord | null = null;
	readonly #remote: boolean;
	#requestId = '';
	#retry: ReturnType<typeof setTimeout> | null = null;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot'>;
	#state = LOCATING;
	/** The subagent whose conversation this follows instead of the Agent's own; null for none. */
	readonly #subagentId: string | null;
	#subscription: ServerSubscription | null = null;

	constructor(
		connection: ConversationConnection,
		session: Pick<ServerWorkbenchSession, 'snapshot'>,
		followRecord: FollowServerAgentRecord,
		remote: boolean,
		presentationId: TerminalPresentationId,
		subagentId: string | null,
		onClose: () => void,
	) {
		this.#connection = connection;
		this.#followRecord = followRecord;
		this.#onClose = onClose;
		this.#presentationId = presentationId;
		this.#remote = remote;
		this.#session = session;
		this.#subagentId = subagentId;
		this.#open();
	}

	readonly getSnapshot = (): WorkbenchAgentConversationState => this.#state;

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
		this.#endRecord();
		this.#listeners.clear();
		this.#onClose();
	}

	/** Opens the Session's answer again where the Server closed it, as after replacing a Worker. */
	reopenClosed(): void {
		if (!this.#closed && this.#subscription === null && this.#retry === null) this.#open();
	}

	#open(): void {
		const requestId = createWorkbenchRequestId();
		this.#requestId = requestId;
		const subagentId = this.#subagentId;
		try {
			this.#subscription = this.#connection.subscribe(
				'state',
				encodeWorkbenchRequest({
					action: {
						kind: 'conversation',
						presentationId: this.#presentationId,
						...(subagentId === null ? {} : { subagentId }),
					},
					kind: 'workbench.panel-agent',
					protocolVersion: WORKBENCH_PROTOCOL_VERSION,
					requestId,
					sessionId: this.#session.snapshot.sessionId,
				}),
				{
					onClosed: (reason) => this.#closedBy(requestId, reason),
					onFrame: (_kind, record) => this.#frame(requestId, record),
					// Every frame holds the whole answer, so a gap loses nothing.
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
			this.#fail();
			return;
		}
		if (response.kind !== 'workbench.panel-agent.result' || response.requestId !== requestId) {
			this.#fail();
			return;
		}
		const { outcome } = response;
		if (outcome.kind === 'conversation' && outcome.presentationId === this.#presentationId) {
			this.#answer(outcome.conversation);
		} else {
			// The Session refused the read, or cannot answer it now.
			this.#fail();
		}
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
		if (reason !== 'stopping' && reason !== 'outcome-unknown') this.#fail();
	}

	#answer(conversation: AgentConversation): void {
		if (conversation.kind === 'absent') {
			this.#endRecord();
			this.#publish({ kind: 'absent', reason: conversation.reason });
			return;
		}
		const current = this.#record;
		if (
			current?.path === conversation.record &&
			current.conversationId === conversation.conversationId
		) {
			return;
		}
		this.#endRecord();
		const followed: { record: FollowedRecord | null } = { record: null };
		const base = {
			conversationId: conversation.conversationId,
			kind: 'located',
			provider: conversation.provider,
		} as const;
		this.#publish({ ...base, record: null, unreadable: false });
		const follow = this.#followRecord({
			changed: (state: ServerAgentRecordState) => {
				if (this.#closed || this.#record !== followed.record) return;
				if (state.kind === 'file') {
					this.#publish({
						...base,
						record: { file: state.file, size: state.size },
						unreadable: false,
					});
				} else {
					this.#publish({ ...base, record: null, unreadable: state.kind === 'unreadable' });
				}
			},
			connection: this.#connection,
			path: conversation.record,
			presentationId: this.#presentationId,
			remote: this.#remote,
		});
		followed.record = {
			conversationId: conversation.conversationId,
			follow,
			path: conversation.record,
		};
		this.#record = followed.record;
	}

	#fail(): void {
		this.#endRecord();
		this.#publish(UNAVAILABLE);
	}

	#endRecord(): void {
		const record = this.#record;
		this.#record = null;
		record?.follow.close();
	}

	#publish(state: WorkbenchAgentConversationState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}

/**
 * The conversations of the Agents in this Session's terminals, which a Panel reads only while its
 * conversation view shows: the Session locates the record the Agent writes now on the terminal's
 * machine, and the files process there follows it and serves its bytes for as long as the view
 * stays open. Only a Session whose handshake lists `agent-conversation` serves it, so the window's
 * composition creates this only there.
 */
export class ServerAgentConversations implements WorkbenchAgentConversations {
	readonly #connection: ConversationConnection;
	readonly #followRecord: FollowServerAgentRecord;
	readonly #follows = new Set<ServerConversationFollow>();
	readonly #remote: boolean;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot'>;

	/** `remote` when the Session's Server runs on another computer, whose reads take smaller chunks. */
	constructor(
		connection: ConversationConnection,
		session: Pick<ServerWorkbenchSession, 'snapshot'>,
		followRecord: FollowServerAgentRecord,
		remote: boolean,
	) {
		this.#connection = connection;
		this.#followRecord = followRecord;
		this.#remote = remote;
		this.#session = session;
	}

	follow(
		presentationId: TerminalPresentationId,
		subagentId: string | null,
	): WorkbenchAgentConversationFollow {
		const follow: ServerConversationFollow = new ServerConversationFollow(
			this.#connection,
			this.#session,
			this.#followRecord,
			this.#remote,
			presentationId,
			subagentId,
			() => this.#follows.delete(follow),
		);
		this.#follows.add(follow);
		return follow;
	}

	/** Opens again every answer the Server closed, as it does after replacing a lost Worker. */
	reopenClosed(): void {
		for (const follow of this.#follows) follow.reopenClosed();
	}

	dispose(): void {
		// Each follow leaves the set as it closes, which iterating it allows.
		for (const follow of this.#follows) follow.close();
	}
}
