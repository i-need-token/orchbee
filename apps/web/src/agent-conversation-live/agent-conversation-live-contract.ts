import type { ReactNode } from 'react';

import type { AgentConversationSource } from '../agent-conversation-model';
import type { ConversationIsland } from '../agent-conversation-island';
import type { AgentConversationViewPorts, ConversationFeed } from '../agent-conversation-view';
import type { LiveRecordFile } from '../agent-transcripts';

/** What the Agent does now, which says whether the turn its record ends with still goes on. */
export type LiveConversationActivity = 'idle' | 'unknown' | 'waiting' | 'working';

/**
 * How far the conversation is read: its first view is still being read, it shows, or its record
 * could not be read into a conversation.
 */
export type LiveConversationReading =
	| { readonly kind: 'failed' }
	| { readonly kind: 'opening' }
	| { readonly kind: 'shown'; readonly feed: ConversationFeed };

/**
 * One conversation of an Agent read from its record as the record grows, on a reader of its own.
 * What it reads stays in memory while it lasts; nothing keeps it after.
 */
export interface LiveConversation {
	readonly getSnapshot: () => LiveConversationReading;
	readonly subscribe: (listener: () => void) => () => void;
	/** The record's file and how many bytes it holds now; another file reads it again from the start. */
	update(file: LiveRecordFile, size: number): void;
	setActivity(activity: LiveConversationActivity): void;
	/**
	 * Leaves a line in the conversation, where it stands now, that a screen it does not show was dealt
	 * with in the Agent's terminal; the line lasts as long as the conversation shows.
	 */
	noteHandledInTerminal(): void;
	readContent: AgentConversationViewPorts['readContent'];
	dispose(): void;
}

export interface LiveConversationOptions {
	readonly activity: LiveConversationActivity;
	/** The conversation's ID, and the folder its Agent works in, from which it names files. */
	readonly context: { readonly id: string; readonly workspace: string | null };
	readonly source: AgentConversationSource;
}

/** What the window does with a message's files, links and code, whichever conversation shows. */
export type LiveConversationPorts = Pick<
	AgentConversationViewPorts,
	'copyPath' | 'highlight' | 'openFile' | 'openLink' | 'revealFile' | 'shortcutPlatform'
>;

export interface AgentConversationLiveProps {
	readonly conversation: LiveConversation;
	readonly feed: ConversationFeed;
	/** Gives the conversation the keys: each number larger than the last asks again. */
	readonly focusRequest: number;
	/** Shows what shows on hover at all times, as on a touch screen. */
	readonly hoverless: boolean;
	/** Takes the input box's place, as the conversation here is only read. */
	readonly input: ReactNode;
	/** The Agent's terminal shown above what the Agent asks of the person; null for none. */
	readonly island: ConversationIsland | null;
	readonly ports: LiveConversationPorts;
}

/** The root of the live conversation's chunk, which loads the first time a conversation shows. */
export interface AgentConversationLiveModule {
	readonly AgentConversationLive: (props: AgentConversationLiveProps) => ReactNode;
	readonly openLiveConversation: (options: LiveConversationOptions) => LiveConversation;
}
