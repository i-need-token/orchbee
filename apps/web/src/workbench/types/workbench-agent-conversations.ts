import type {
	TerminalPresentationId,
	WorkbenchAgentLookup,
	WorkbenchAgentLookupOutcome,
} from '@orchbee/workbench-client-protocol';

import type { LiveInterfaceReading } from '../../agent-conversation-live';
import type { LiveRecordFile, TranscriptEnd } from '../../agent-transcripts';
import type { WorkbenchAgentState } from './workbench-agent-observation';

/** The Agents whose conversations a Panel shows from their own records. */
export type WorkbenchConversationProvider = 'antigravity' | 'claude-code' | 'codex';

/**
 * The Agent in a terminal whose conversation its Panel can show, and what it does now, or that it
 * exited there and its conversation goes on showing.
 */
export interface WorkbenchConversationAgent {
	readonly provider: WorkbenchConversationProvider;
	readonly state: WorkbenchAgentState | 'ended';
}

/** A conversation by its Agent and the ID that Agent knows it by. */
export interface WorkbenchConversationName {
	readonly conversationId: string;
	readonly provider: WorkbenchConversationProvider;
}

/**
 * Why a Panel's Agent has no conversation to show: no Agent runs there, one that comes back to a
 * conversation no record is found of yet, one whose records Orchbee does not read, one that has no
 * conversation yet, one that stays in a conversation the person deleted, one whose record is not
 * found, or another run of the same Agent in the same folder that leaves it unclear which record is
 * this one's.
 */
export type WorkbenchConversationAbsence =
	| 'deleted'
	| 'no-agent'
	| 'not-found'
	| 'not-started'
	| 'returning'
	| 'shared-directory'
	| 'unsupported-agent';

/**
 * Whether the Agent is in the conversation the Session names: it is `here`, comes back to it as after
 * a restart, also while the Session has yet to see whether it runs, or `left` it as it exited.
 */
export type WorkbenchConversationPresence = 'here' | 'left' | 'returning';

/**
 * Where another run of the Agent has a conversation open too: in the terminal of a Presentation, or
 * in none the Session holds.
 */
export type WorkbenchConversationPlace =
	| { readonly kind: 'outside' }
	| { readonly kind: 'presentation'; readonly presentationId: TerminalPresentationId };

/**
 * The record of a conversation as it stands: the file to read, how many bytes it holds, and the run
 * of the Agent that writes it.
 */
interface WorkbenchConversationRecord {
	/**
	 * When the run started, by the clock that times the record; null where the Session cannot tell, and
	 * infinite while none is in the conversation, as whatever its record leaves running ended.
	 */
	readonly agentStartedAt: number | null;
	/**
	 * Where the conversation ends while nothing came in it since the person went back in it, which its
	 * file tells only with the next step; null for one that ends where its file does.
	 */
	readonly endsAt: TranscriptEnd | null;
	/** The same object while the same file holds the record; another file starts the reading over. */
	readonly file: LiveRecordFile;
	readonly size: number;
}

/**
 * What the Session says of the conversation the Agent in a Presentation's terminal holds now, comes
 * back to, or held last.
 */
export type WorkbenchAgentConversationState =
	| { readonly kind: 'locating' }
	| { readonly kind: 'absent'; readonly reason: WorkbenchConversationAbsence }
	/** The Session could not say, as when it refused to read the Agent's files. */
	| { readonly kind: 'unavailable' }
	| {
			readonly agent: WorkbenchConversationPresence;
			/**
			 * Where another run of the Agent had it open first and still has, so that neither knows what
			 * the other is sent; null for none, and where that cannot be told.
			 */
			readonly alsoOpenIn: WorkbenchConversationPlace | null;
			readonly kind: 'located';
			readonly provider: WorkbenchConversationProvider;
			/** Tells one conversation from the next, as when the person clears it or resumes another. */
			readonly conversationId: string;
			/** The conversation it was forked from, which it starts as; null for one that starts by itself. */
			readonly forkedFrom: string | null;
			/** Null until the Session reports the file, and while it cannot follow it. */
			readonly record: WorkbenchConversationRecord | null;
			/** The Session stopped following the record and cannot read it. */
			readonly unreadable: boolean;
	  };

/**
 * One Panel's follow of its Agent's conversation, which lasts while its view shows, and after that
 * until the Session names a record of one that took messages and had none yet.
 */
export interface WorkbenchAgentConversationFollow {
	readonly getSnapshot: () => WorkbenchAgentConversationState;
	readonly subscribe: (listener: () => void) => () => void;
	/** Ends the follow, and with it the Session's reads of the Agent's files for it. */
	close(): void;
}

/** A subagent that works for a conversation, its own or one of theirs, by the ID its card links. */
export interface WorkbenchConversationSubagent {
	readonly id: string;
	/** The Agent whose conversation it works for, which says where its record lies. */
	readonly provider: WorkbenchConversationProvider;
}

/** What the Session reads of the Agents in its terminals now, by their Presentations. */
export interface WorkbenchConversationReach {
	/**
	 * Whether the machine that runs a terminal is out of reach, where its Agent's conversation stands as
	 * it was last read until that machine is back.
	 */
	isAway(presentationId: string): boolean;
	/**
	 * Whether the Session reads the conversation of an Agent in a terminal. One on another machine that
	 * it reads none on has its terminal alone to show.
	 */
	reads(presentationId: string): boolean;
}

/**
 * The conversations of the Agents in the Session's terminals, read from the Agents' own records on
 * the terminals' machines only while a view shows them. Nothing stores a copy; the window keeps what
 * it showed last in its memory, within a bound.
 */
export interface WorkbenchAgentConversations {
	/**
	 * Follows the conversation the Agent in a Presentation's terminal holds now, or that of a
	 * `subagent` that works for it, whose record is found only among the files of that conversation.
	 * `last` is the one the window knows its Agent held there last, which it follows while no Agent
	 * runs there; null for none.
	 */
	follow(
		presentationId: TerminalPresentationId,
		subagent: WorkbenchConversationSubagent | null,
		last: WorkbenchConversationName | null,
	): WorkbenchAgentConversationFollow;
	/** The same object until what it says of a terminal changes. */
	readonly getReach: () => WorkbenchConversationReach;
	readonly subscribeReach: (listener: () => void) => () => void;
}

/** Why the first message of an Agent's start did not go, as the Session tells it. */
type WorkbenchAgentStartFailure =
	| 'draft-present'
	| 'exited'
	| 'not-delivered'
	| 'not-found'
	| 'person-typed'
	| 'prompt-unconfirmed'
	| 'state-changed'
	| 'stopped'
	| 'terminal-too-old'
	| 'unsupported'
	| 'unsupported-shell';

/**
 * How the first message of the Agent's start in a terminal stands: on its way, with the Agent
 * starting, waiting for the person, or being typed; taken; perhaps taken; or not taken, and why.
 */
export interface WorkbenchAgentStartProgress {
	/** What the Agent printed for a delivered message that was a command and opened nothing; else null. */
	readonly answer: string | null;
	/** Whether the message was to be sent, or only left in the Agent's input box. */
	readonly kind: 'draft' | 'send';
	readonly reason: WorkbenchAgentStartFailure | null;
	/**
	 * While the command that starts the Agent runs without it, the rows its terminal shows, as where
	 * it asks something first; after a start that went back to its draft because the Agent stopped or
	 * never ran, those it showed last; null for none.
	 */
	readonly rows: readonly string[] | null;
	readonly state: 'delivered' | 'failed' | 'starting' | 'typing' | 'unsure' | 'waiting';
}

/** One Panel's watch of what the Session reads of its Agent's screen, which lasts while its view shows. */
export interface WorkbenchAgentInterfaceWatch {
	readonly getSnapshot: () => LiveInterfaceReading;
	/** How the first message of the start in the terminal stands; null while it holds none. */
	readonly getStart: () => WorkbenchAgentStartProgress | null;
	readonly subscribe: (listener: () => void) => () => void;
	/** Ends the watch, and with it the Session's reading of the Agent's screen for it. */
	close(): void;
}

/**
 * What the Session reads of the screens of the Agents in its terminals, only while a conversation
 * view shows them, for what they ask of the person to show there. Nothing stores a copy, and what the
 * window keeps of one with its conversation only shows until the screen is read again.
 */
export interface WorkbenchAgentInterfaces {
	watch(presentationId: TerminalPresentationId): WorkbenchAgentInterfaceWatch;
}

/**
 * What a conversation view asks the Session of an Agent, before a run or beside one: its start
 * options, its commands and its earlier conversations in a folder, each read from the Agent or its
 * own files for that one request. A view asks only while it is open; nothing keeps the answers.
 */
export interface WorkbenchAgentLookups {
	/** The lookups the Session answers. */
	readonly serves: Readonly<Record<WorkbenchAgentLookup['kind'], boolean>>;
	/** Asks once; null where no answer came. */
	lookup(lookup: WorkbenchAgentLookup): Promise<WorkbenchAgentLookupOutcome | null>;
}
