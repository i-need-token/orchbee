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
	WorkbenchConversationName,
	WorkbenchConversationPlace,
	WorkbenchConversationPresence,
	WorkbenchConversationProvider,
	WorkbenchConversationReach,
	WorkbenchConversationSubagent,
} from '../../workbench';
import {
	decodeWorkbenchResponse,
	encodeWorkbenchRequest,
	type ServerConnection,
	type ServerSubscription,
} from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { findServerPresentationMachine } from './server-presentation-lookup';
import type { ServerPanelAgentOutcome } from './ServerPresentationRowSource';
import type { ServerTerminalRuntime } from './ServerTerminalRuntime';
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
	| {
			/** How many of its bytes come before the conversation's own record, as where it was forked. */
			readonly before: number;
			readonly file: LiveRecordFile;
			readonly kind: 'file';
			readonly size: number;
	  }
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
	/** Goes on at once where it was lost, as once the machine that keeps the record is back. */
	retry(): void;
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

export interface ServerAgentConversationsOptions {
	readonly connection: ConversationConnection;
	readonly followRecord: FollowServerAgentRecord;
	/**
	 * Whether the Session reads the conversations of the Agents on other machines too, as its handshake
	 * answer lists `agent-conversation-machines`.
	 */
	readonly machines: boolean;
	/** Whether the Session's Server runs on another computer, whose reads take smaller chunks. */
	readonly remote: boolean;
	/** Tells which machines are out of reach; absent where the Session does not. */
	readonly runtime: Pick<ServerTerminalRuntime, 'getMachineState' | 'subscribe'> | undefined;
	readonly session: Pick<ServerWorkbenchSession, 'snapshot'>;
}

/** A stream the Server closed for capacity is opened again after this long. */
const CAPACITY_RETRY_MILLISECONDS = 5000;

/** The ID of one of Claude Code's subagents, which names a file and never a way to another folder. */
const CLAUDE_CODE_SUBAGENT = /^[\w-]{1,128}$/u;

const LOCATING: WorkbenchAgentConversationState = { kind: 'locating' };
const UNAVAILABLE: WorkbenchAgentConversationState = { kind: 'unavailable' };

/** The record a follow reads, and the follow of it. */
interface FollowedRecord {
	/** Whether its Agent is in the conversation, which changes as that one exits and comes back. */
	agent: WorkbenchConversationPresence;
	/** When the Agent that writes it started, which changes once it starts again on the same record. */
	agentStartedAt: number | null;
	/** Where another run of its Agent has it open too, which changes as that one leaves it. */
	alsoOpenIn: WorkbenchConversationPlace | null;
	readonly conversationId: string;
	readonly earlier: readonly ServerEarlierRecord[];
	/**
	 * Where the conversation ends before its record tells so: the last step it has, and the bytes its
	 * own record held then.
	 */
	endsAt: { readonly bytes: number; readonly step: number } | null;
	readonly follow: ServerAgentRecordFollow;
	/** The conversation's own record; null while a forked conversation has none. */
	path: string | null;
	readonly provider: WorkbenchConversationProvider;
	/** What the follow said last; null before it has. */
	state: ServerAgentRecordState | null;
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

/** Whether two answers name the same place. */
function samePlace(
	one: WorkbenchConversationPlace | null,
	other: WorkbenchConversationPlace | null,
): boolean {
	if (one?.kind !== 'presentation' || other?.kind !== 'presentation') {
		return one?.kind === other?.kind;
	}
	return one.presentationId === other.presentationId;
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
	/** Whether the machine is out of reach, which says nothing of the record it keeps. */
	#away: boolean;
	#closed = false;
	readonly #connection: ConversationConnection;
	readonly #followRecord: FollowServerAgentRecord;
	/** The conversation the terminal's Agent held last, which the Session names once that one is gone. */
	#last: WorkbenchConversationName | null;
	readonly #listeners = new Set<() => void>();
	readonly #onClose: () => void;
	readonly #onUnread: () => void;
	readonly presentationId: TerminalPresentationId;
	#record: FollowedRecord | null = null;
	readonly #remote: boolean;
	#requestId = '';
	#retry: ReturnType<typeof setTimeout> | null = null;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot'>;
	#state = LOCATING;
	/** The subagent whose conversation this follows instead of the Agent's own; null for none. */
	readonly #subagent: WorkbenchConversationSubagent | null;
	#subscription: ServerSubscription | null = null;

	/** `onUnread` hears that the machine reads no conversations, of which this then says nothing. */
	constructor(
		{ connection, followRecord, remote, session }: ServerAgentConversationsOptions,
		presentationId: TerminalPresentationId,
		subagent: WorkbenchConversationSubagent | null,
		last: WorkbenchConversationName | null,
		away: boolean,
		onClose: () => void,
		onUnread: () => void,
	) {
		this.#away = away;
		this.#connection = connection;
		this.#followRecord = followRecord;
		this.#last = last;
		this.#onClose = onClose;
		this.#onUnread = onUnread;
		this.presentationId = presentationId;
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
		this.#endRecord();
		this.#listeners.clear();
		this.#onClose();
	}

	/** Takes whether the machine is out of reach now; the record goes on at once as it is back. */
	reachChanged(away: boolean): void {
		if (away === this.#away) return;
		this.#away = away;
		if (!away) this.#record?.follow.retry();
	}

	/** Opens the Session's answer again where the Server closed it, as after replacing a Worker. */
	reopenClosed(): void {
		if (this.#closed || this.#subscription !== null || this.#retry !== null) return;
		this.#open();
	}

	#open(): void {
		const requestId = createWorkbenchRequestId();
		this.#requestId = requestId;
		// The Session names the record of every Agent's subagent but Claude Code's, which lies in the
		// folder it names for the conversation.
		const named = this.#subagent?.provider === 'claude-code' ? null : this.#subagent;
		const last = this.#last;
		try {
			this.#subscription = this.#connection.subscribe(
				'state',
				encodeWorkbenchRequest({
					action: {
						kind: 'conversation',
						presentationId: this.presentationId,
						...(last === null ? {} : { last }),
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
		if (outcome.kind === 'conversation' && outcome.presentationId === this.presentationId) {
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

	/** Takes the answer; what an earlier one said stands while the Session sees no Agent for certain. */
	#answer(conversation: AgentConversation): void {
		if (conversation.kind === 'absent') {
			const { reason } = conversation;
			if (reason === 'unsettled') return;
			if (reason === 'other-machine') {
				this.#onUnread();
				return;
			}
			this.#endRecord();
			this.#publish({ kind: 'absent', reason });
			return;
		}
		const unsettled = conversation.agent === 'unsettled';
		if (unsettled && this.#state.kind !== 'locating') return;
		const agent = conversation.agent === 'unsettled' ? 'returning' : conversation.agent;
		const { conversationId, directory, provider, record: own } = conversation;
		const agentStartedAt = agent === 'here' ? conversation.agentStartedAt : Infinity;
		const alsoOpenIn = conversation.alsoOpenIn ?? null;
		const endsAt = conversation.endsAt ?? null;
		const subagent = this.#subagent;
		if (subagent === null) this.#last = { conversationId, provider };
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
			if (
				current.agent === agent &&
				current.agentStartedAt === agentStartedAt &&
				samePlace(current.alsoOpenIn, alsoOpenIn) &&
				current.endsAt?.bytes === endsAt?.bytes &&
				current.endsAt?.step === endsAt?.step
			) {
				return;
			}
			current.agent = agent;
			current.agentStartedAt = agentStartedAt;
			current.alsoOpenIn = alsoOpenIn;
			current.endsAt = endsAt;
			this.#show(current);
			return;
		}
		this.#endRecord();
		const followed: { record: FollowedRecord | null } = { record: null };
		const follow = this.#followRecord({
			changed: (state: ServerAgentRecordState) => {
				const { record } = followed;
				if (this.#closed || record === null || this.#record !== record) return;
				record.state = state;
				this.#show(record);
			},
			connection: this.#connection,
			earlier,
			path,
			presentationId: this.presentationId,
			remote: this.#remote,
		});
		followed.record = {
			agent,
			agentStartedAt,
			alsoOpenIn,
			conversationId,
			earlier,
			endsAt,
			follow,
			path,
			provider,
			state: null,
		};
		this.#record = followed.record;
		this.#show(followed.record);
	}

	/** Says how the conversation of `record` stands now. */
	#show(record: FollowedRecord): void {
		const { agent, agentStartedAt, alsoOpenIn, conversationId, earlier, provider, state } = record;
		const endsAt = record.endsAt;
		this.#publish({
			agent,
			alsoOpenIn,
			conversationId,
			forkedFrom: earlier.at(-1)?.conversationId ?? null,
			kind: 'located',
			provider,
			record:
				state?.kind === 'file'
					? {
							agentStartedAt,
							endsAt:
								endsAt === null ? null : { size: state.before + endsAt.bytes, step: endsAt.step },
							file: state.file,
							size: state.size,
						}
					: null,
			unreadable: state?.kind === 'unreadable' && !this.#away,
		});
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
 * stays open. Only a Session whose handshake lists `agent-conversation-record` serves it, so the
 * window's composition creates this only there.
 */
export class ServerAgentConversations implements WorkbenchAgentConversations {
	readonly #follows = new Set<ServerConversationFollow>();
	readonly #options: ServerAgentConversationsOptions;
	#reach: WorkbenchConversationReach;
	readonly #reachListeners = new Set<() => void>();
	readonly #stopRuntime: (() => void) | undefined;
	/**
	 * The terminals whose machines turned out to read no conversations, and whether each machine was
	 * out of reach since: it may read them once it is back.
	 */
	readonly #unread = new Map<string, boolean>();

	constructor(options: ServerAgentConversationsOptions) {
		this.#options = options;
		this.#reach = this.#reachNow();
		this.#stopRuntime = options.runtime?.subscribe(() => this.#machinesChanged());
	}

	follow(
		presentationId: TerminalPresentationId,
		subagent: WorkbenchConversationSubagent | null,
		last: WorkbenchConversationName | null,
	): WorkbenchAgentConversationFollow {
		const follow: ServerConversationFollow = new ServerConversationFollow(
			this.#options,
			presentationId,
			subagent,
			last,
			this.#isAway(presentationId),
			() => this.#follows.delete(follow),
			() => {
				if (this.#unread.has(presentationId)) return;
				this.#unread.set(presentationId, false);
				this.#reachChanged();
			},
		);
		this.#follows.add(follow);
		return follow;
	}

	readonly getReach = (): WorkbenchConversationReach => this.#reach;

	readonly subscribeReach = (listener: () => void): (() => void) => {
		this.#reachListeners.add(listener);
		return () => {
			this.#reachListeners.delete(listener);
		};
	};

	/** Opens again every answer the Server closed, as it does after replacing a lost Worker. */
	reopenClosed(): void {
		for (const follow of this.#follows) follow.reopenClosed();
	}

	dispose(): void {
		this.#stopRuntime?.();
		this.#reachListeners.clear();
		// Each follow leaves the set as it closes, which iterating it allows.
		for (const follow of this.#follows) follow.close();
	}

	/** The other machine that runs the terminal; null for one on this computer. */
	#machineOf(presentationId: string): string | null {
		return findServerPresentationMachine(this.#options.session.snapshot, presentationId);
	}

	#isAway(presentationId: string): boolean {
		const machine = this.#machineOf(presentationId);
		return machine !== null && (this.#options.runtime?.getMachineState(machine) ?? null) !== null;
	}

	#reachNow(): WorkbenchConversationReach {
		return {
			isAway: (presentationId) => this.#isAway(presentationId),
			reads: (presentationId) =>
				!this.#unread.has(presentationId) &&
				(this.#options.machines || this.#machineOf(presentationId) === null),
		};
	}

	#machinesChanged(): void {
		for (const [presentationId, wasAway] of this.#unread) {
			if (this.#isAway(presentationId)) this.#unread.set(presentationId, true);
			else if (wasAway) this.#unread.delete(presentationId);
		}
		for (const follow of this.#follows) {
			follow.reachChanged(this.#isAway(follow.presentationId));
		}
		this.#reachChanged();
	}

	#reachChanged(): void {
		this.#reach = this.#reachNow();
		for (const listener of this.#reachListeners) listener();
	}
}
