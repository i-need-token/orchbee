import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { LiveRecordFile } from '../../agent-transcripts';
import type { WorkbenchAgentState } from './workbench-agent-observation';

/** The Agents whose conversations a Panel shows from their own records. */
export type WorkbenchConversationProvider = 'antigravity' | 'claude-code' | 'codex';

/** The Agent in a terminal whose conversation its Panel can show, and what it does now. */
export interface WorkbenchConversationAgent {
	readonly provider: WorkbenchConversationProvider;
	readonly state: WorkbenchAgentState;
}

/**
 * Why a Panel's Agent has no conversation to show: no Agent runs there, one whose records Orchbee
 * does not read, one that has no conversation yet, one whose record is not found, another run of
 * the same Agent in the same folder that leaves it unclear which record is this one's, or a terminal
 * on another machine.
 */
export type WorkbenchConversationAbsence =
	| 'no-agent'
	| 'not-found'
	| 'not-started'
	| 'other-machine'
	| 'shared-directory'
	| 'unsupported-agent';

/** The record of a conversation as it stands: the file to read, and how many bytes it holds. */
interface WorkbenchConversationRecord {
	/** The same object while the same file holds the record; another file starts the reading over. */
	readonly file: LiveRecordFile;
	readonly size: number;
}

/** What the Session says of the conversation the Agent in a Presentation's terminal holds now. */
export type WorkbenchAgentConversationState =
	| { readonly kind: 'locating' }
	| { readonly kind: 'absent'; readonly reason: WorkbenchConversationAbsence }
	/** The Session could not say, as when it refused to read the Agent's files. */
	| { readonly kind: 'unavailable' }
	| {
			readonly kind: 'located';
			readonly provider: WorkbenchConversationProvider;
			/** Tells one conversation from the next, as when the person clears it or resumes another. */
			readonly conversationId: string;
			/** Null until the Session reports the file, and while it cannot follow it. */
			readonly record: WorkbenchConversationRecord | null;
			/** The Session stopped following the record and cannot read it. */
			readonly unreadable: boolean;
	  };

/** One Panel's follow of its Agent's conversation, which lasts while its view shows. */
export interface WorkbenchAgentConversationFollow {
	readonly getSnapshot: () => WorkbenchAgentConversationState;
	readonly subscribe: (listener: () => void) => () => void;
	/** Ends the follow, and with it the Session's reads of the Agent's files for it. */
	close(): void;
}

/**
 * The conversations of the Agents in the Session's terminals, read from the Agents' own records on
 * the terminals' machines only while a view shows them; nothing keeps a copy.
 */
export interface WorkbenchAgentConversations {
	follow(presentationId: TerminalPresentationId): WorkbenchAgentConversationFollow;
}
