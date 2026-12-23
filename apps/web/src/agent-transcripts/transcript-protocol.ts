import type { CensusEntry } from '../agent-conversation-coverage';
import type { ConversationFormCount } from '../agent-conversation-policy';
import type {
	AgentConversation,
	AgentConversationSource,
	ConversationContent,
	ConversationItem,
	ConversationSeparator,
	ConversationTurn,
} from '../agent-conversation-model';
import type { TranscriptEnd } from './transcript-reader';
import type { TranscriptSummary } from './transcript-summaries';
import type { TranscriptFileRole } from './transcriptFileRoles';

/** A file the person picked, with the id the page knows it by and what it is. */
export interface PickedTranscriptFile {
	readonly fileId: number;
	readonly file: File;
	readonly role: TranscriptFileRole;
}

/** What the page knows of a transcript it opens besides the file. */
export interface TranscriptOpenContext {
	readonly id: string | null;
	readonly title: string | null;
	readonly workspace: string | null;
}

/**
 * How far an opened transcript has been read: `provisional` holds only the end of a large file,
 * shown while the whole file is read; `final` holds all of it.
 */
export type ConversationStage = 'final' | 'provisional';

/** A conversation without its entries, which follow as pieces. */
export type ConversationHeader = Omit<AgentConversation, 'entries'>;

/**
 * A part of a conversation small enough to pass between threads without holding either up: a
 * separator, whose rewound turns follow it; a turn with its first items; or more items of the turn
 * before.
 */
export type ConversationPiece =
	| { readonly kind: 'items'; readonly items: readonly ConversationItem[] }
	| { readonly kind: 'separator'; readonly separator: ConversationSeparator }
	| { readonly kind: 'turn'; readonly rewound: boolean; readonly turn: ConversationTurn };

export type TranscriptRequest =
	| { readonly kind: 'cancel'; readonly requestId: number }
	| {
			readonly file: File;
			readonly kind: 'census';
			readonly requestId: number;
			readonly source: AgentConversationSource;
	  }
	| {
			readonly context: TranscriptOpenContext;
			readonly file: File;
			/** Whether to count the forms the view shows of the whole conversation, after it is sent. */
			readonly forms: boolean;
			readonly kind: 'open';
			readonly requestId: number;
			readonly source: AgentConversationSource;
	  }
	| {
			/** The end of a large record that grows, read on its own while the rest is read. */
			readonly bytes: Uint8Array;
			readonly context: TranscriptOpenContext;
			readonly endsAt: TranscriptEnd | null;
			readonly kind: 'live-tail';
			readonly offset: number;
			readonly requestId: number;
			readonly source: AgentConversationSource;
	  }
	| {
			/**
			 * The next bytes of a record that grows, in order from its start; `caughtUp` once they reach
			 * its end as it stood when they were read. There are none where only `endsAt`, where the
			 * conversation ends before the record tells so, is new.
			 */
			readonly bytes: Uint8Array;
			readonly caughtUp: boolean;
			readonly context: TranscriptOpenContext;
			readonly endsAt: TranscriptEnd | null;
			readonly kind: 'live-bytes';
			readonly offset: number;
			readonly requestId: number;
			readonly source: AgentConversationSource;
	  }
	| {
			/** The record, or a copy of only the bytes the token names. */
			readonly file: Blob;
			readonly kind: 'read-content';
			readonly requestId: number;
			readonly token: string;
	  }
	| {
			readonly files: readonly PickedTranscriptFile[];
			readonly kind: 'summarize';
			readonly requestId: number;
	  };

export type TranscriptResponse =
	| {
			readonly census: readonly CensusEntry[];
			readonly forms: readonly ConversationFormCount[];
			readonly kind: 'census';
			readonly requestId: number;
	  }
	| { readonly kind: 'content'; readonly requestId: number; readonly result: ConversationContent }
	| {
			/** What the reader met in the whole record; null for a stage that read only part of it. */
			readonly census: readonly CensusEntry[] | null;
			readonly kind: 'conversation-end';
			readonly requestId: number;
			readonly stage: ConversationStage;
	  }
	| {
			readonly kind: 'conversation-pieces';
			readonly pieces: readonly ConversationPiece[];
			readonly requestId: number;
	  }
	| {
			readonly header: ConversationHeader;
			/**
			 * How many entries of the conversation sent before this one keeps as they were, which the
			 * pieces follow; none where the conversation is sent whole.
			 */
			readonly keep: number;
			readonly kind: 'conversation-start';
			readonly requestId: number;
			readonly stage: ConversationStage;
	  }
	| { readonly kind: 'failed'; readonly message: string; readonly requestId: number }
	| {
			/** How far into a record that grows the reader has read the bytes it was sent. */
			readonly kind: 'live-read';
			readonly offset: number;
			readonly requestId: number;
	  }
	| {
			/**
			 * A compressed record's content, unpacked before its conversation is read, which later
			 * reads of the conversation's content take in the record's place.
			 */
			readonly file: File;
			readonly kind: 'unpacked';
			readonly requestId: number;
	  }
	| {
			/** The forms the view shows of an opened conversation, after its final stage. */
			readonly forms: readonly ConversationFormCount[];
			readonly kind: 'forms';
			readonly requestId: number;
	  }
	| {
			readonly kind: 'progress';
			readonly read: number;
			readonly requestId: number;
			readonly total: number;
	  }
	| {
			readonly done: number;
			readonly kind: 'summaries';
			readonly requestId: number;
			readonly summaries: readonly TranscriptSummary[];
			readonly total: number;
	  };
