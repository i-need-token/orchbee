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
	WorkbenchConversationSubagent,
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

/** The start of another conversation's record that a forked conversation goes on from. */
interface ServerEarlierRecord {
	readonly bytes: number;
	readonly conversationId: string;
	readonly path: string;
}

export interface ServerConversationRecordOptions {
	readonly connection: ConversationConnection;
	/** What the conversation goes on from where the Agent forked it from others, the oldest first. */
	readonly earlier: readonly ServerEarlierRecord[];
	/**
	 * The record's path on the machine of the Presentation's terminal, as the Session named it; null
	 * while a forked conversation has none of its own.
	 */
	readonly path: string | null;
	/** The Presentation whose terminal runs the Agent, which the files process knows it by. */
	readonly presentationId: string;
	/** Whether the Session's Server runs on another computer, which reads in smaller chunks. */
	readonly remote: boolean;
	readonly changed: (state: ServerAgentRecordState) => void;
}

export interface ServerAgentRecordFollow {
	/** Goes on in the conversation's own record, which the Agent has now started. */
	starts(path: string): void;
	close(): void;
}

/**
 * Follows an Agent's record over one Server connection while a conversation view shows it, until
 * `close`: the files process on the terminal's machine admits reads of the record only meanwhile.
 */
export type FollowServerAgentRecord = (
	options: ServerConversationRecordOptions,
) => ServerAgentRecordFollow;

/** A stream the Server closed for capacity is opened again after this long. */
const CAPACITY_RETRY_MILLISECONDS = 5000;
/** How long a Session that lost its Worker may take to see again which Agents run in its terminals. */
const SEES_AGAIN_MILLISECONDS = 5000;

/** The ID of one of Claude Code's subagents, which names a file and never a way to another folder. */
const CLAUDE_CODE_SUBAGENT = /^[\w-]{1,128}$/u;

const LOCATING: WorkbenchAgentConversationState = { kind: 'locating' };
const UNAVAILABLE: WorkbenchAgentConversationState = { kind: 'unavailable' };

/** The record a follow reads, and the follow of it. */
interface FollowedRecord {
	/** When the Agent that writes it started, which changes once it starts again on the same record. */
	agentStartedAt: number | null;
	readonly conversationId: string;
	readonly earlier: readonly ServerEarlierRecord[];
	readonly follow: ServerAgentRecordFollow;
	/** The conversation's own record; null while a forked conversation has none. */
	path: string | null;
}

/** Whether two answers name the same parts before a conversation's own record. */
function samePast(
	one: readonly ServerEarlierRecord[],
	other: readonly ServerEarlierRecord[],
): boolean {
	return (
		one.length === other.length &&
		one.every(({ bytes, path }, index) => {
			const part = other[index];
			return part?.path === path && part.bytes === bytes;
		})
	);
}

/**
 * The record of one of Claude Code's subagents, which lies in the folder the Session names beside the
 * conversation's own, whichever subagent started it; null where that folder can hold none by this ID.
 */
function claudeCodeRecord(directory: string | null, id: string): string | null {
	if (directory === null || !CLAUDE_CODE_SUBAGENT.test(id)) return null;
	const separator = directory.startsWith('/') ? '/' : '\\';
	return [directory, 'subagents', `agent-${id}.jsonl`].join(separator);
}

/**
 * One Panel's follow of its Agent's conversation, or of a subagent's that works for it: the
 * Session's answer to which record it is now, which it streams only while the follow lasts, and the
 * record's file as the files process follows it. Nothing here keeps any of the record.
 */
class ServerConversationFollow implements WorkbenchAgentConversationFollow {
	/** Whether the answer was opened again and has yet to see an Agent in the terminal. */
	#anew = false;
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
	/** Runs out where the Session goes on seeing no Agent after the answer was opened again. */
	#seesNone: ReturnType<typeof setTimeout> | null = null;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot'>;
	#state = LOCATING;
	/** The subagent whose conversation this follows instead of the Agent's own; null for none. */
	readonly #subagent: WorkbenchConversationSubagent | null;
	#subscription: ServerSubscription | null = null;

	constructor(
		connection: ConversationConnection,
		session: Pick<ServerWorkbenchSession, 'snapshot'>,
		followRecord: FollowServerAgentRecord,
		remote: boolean,
		presentationId: TerminalPresentationId,
		subagent: WorkbenchConversationSubagent | null,
		onClose: () => void,
	) {
		this.#connection = connection;
		this.#followRecord = followRecord;
		this.#onClose = onClose;
		this.#presentationId = presentationId;
		this.#remote = remote;
		this.#session = session;
		this.#subagent = subagent;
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
		this.#endSeesNone();
		this.#endRecord();
		this.#listeners.clear();
		this.#onClose();
	}

	/** Opens the Session's answer again where the Server closed it, as after replacing a Worker. */
	reopenClosed(): void {
		if (this.#closed || this.#subscription !== null || this.#retry !== null) return;
		this.#anew = true;
		this.#open();
	}

	#open(): void {
		const requestId = createWorkbenchRequestId();
		this.#requestId = requestId;
		// The Session names the record of every Agent's subagent but Claude Code's, which lies in the
		// folder it names for the conversation.
		const named = this.#subagent?.provider === 'claude-code' ? null : this.#subagent;
		try {
			this.#subscription = this.#connection.subscribe(
				'state',
				encodeWorkbenchRequest({
					action: {
						kind: 'conversation',
						presentationId: this.#presentationId,
						...(named === null ? {} : { subagentId: named.id }),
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
		this.#endSeesNone();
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
		this.#endSeesNone();
		if (conversation.kind === 'absent') {
			const { reason } = conversation;
			// It says so of an Agent that went on running too, until it sees that one again.
			if (this.#anew && reason === 'no-agent') {
				this.#seesNone = setTimeout(() => {
					this.#seesNone = null;
					this.#absent(reason);
				}, SEES_AGAIN_MILLISECONDS);
			} else this.#absent(reason);
			return;
		}
		this.#anew = false;
		const { agentStartedAt, conversationId, directory, provider, record: own } = conversation;
		const subagent = this.#subagent;
		const path =
			subagent?.provider === 'claude-code' ? claudeCodeRecord(directory, subagent.id) : own;
		const earlier = conversation.earlier.map(
			({ bytes, conversationId: id, record }): ServerEarlierRecord => ({
				bytes,
				conversationId: id,
				path: record,
			}),
		);
		if (path === null && earlier.length === 0) {
			this.#endRecord();
			this.#publish({ kind: 'absent', reason: 'not-found' });
			return;
		}
		const current = this.#record;
		if (
			current !== null &&
			current.conversationId === conversationId &&
			(current.path === path || current.path === null) &&
			samePast(current.earlier, earlier)
		) {
			if (path !== null && current.path === null) {
				current.path = path;
				current.follow.starts(path);
			}
			if (current.agentStartedAt === agentStartedAt) return;
			current.agentStartedAt = agentStartedAt;
			const state = this.#state;
			if (state.kind === 'located' && state.record !== null) {
				this.#publish({ ...state, record: { ...state.record, agentStartedAt } });
			}
			return;
		}
		this.#endRecord();
		const followed: { record: FollowedRecord | null } = { record: null };
		const forkedFrom = earlier.at(-1)?.conversationId ?? null;
		const base = { conversationId, forkedFrom, kind: 'located', provider } as const;
		this.#publish({ ...base, record: null, unreadable: false });
		const follow = this.#followRecord({
			changed: (state: ServerAgentRecordState) => {
				const { record } = followed;
				if (this.#closed || record === null || this.#record !== record) return;
				if (state.kind === 'file') {
					this.#publish({
						...base,
						record: {
							agentStartedAt: record.agentStartedAt,
							file: state.file,
							size: state.size,
						},
						unreadable: false,
					});
				} else {
					this.#publish({ ...base, record: null, unreadable: state.kind === 'unreadable' });
				}
			},
			connection: this.#connection,
			earlier,
			path,
			presentationId: this.#presentationId,
			remote: this.#remote,
		});
		followed.record = { agentStartedAt, conversationId, earlier, follow, path };
		this.#record = followed.record;
	}

	#absent(reason: Extract<AgentConversation, { readonly kind: 'absent' }>['reason']): void {
		this.#anew = false;
		this.#endRecord();
		this.#publish({ kind: 'absent', reason });
	}

	#fail(): void {
		this.#endSeesNone();
		this.#endRecord();
		this.#publish(UNAVAILABLE);
	}

	#endSeesNone(): void {
		if (this.#seesNone !== null) clearTimeout(this.#seesNone);
		this.#seesNone = null;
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
		subagent: WorkbenchConversationSubagent | null,
	): WorkbenchAgentConversationFollow {
		const follow: ServerConversationFollow = new ServerConversationFollow(
			this.#connection,
			this.#session,
			this.#followRecord,
			this.#remote,
			presentationId,
			subagent,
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
