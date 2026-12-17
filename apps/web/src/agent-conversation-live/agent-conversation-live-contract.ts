import type { ReactNode } from 'react';

import type { AgentConversationSource } from '../agent-conversation-model';
import type { ConversationIsland } from '../agent-conversation-island';
import type {
	AgentConversationViewPorts,
	ConversationFeed,
	ConversationOutgoingMessage,
} from '../agent-conversation-view';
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
	| { readonly kind: 'shown'; readonly feed: LiveConversationFeed };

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

/** What the person asks Orchbee to do on the Agent's screen in its terminal, as they decided it. */
export type LiveInterfaceIntent =
	/** Types the message into the Agent's input box and presses Enter. */
	| { readonly kind: 'send'; readonly text: string }
	/** Sends the message the Agent queued with this text into the turn under way. */
	| { readonly kind: 'send-now'; readonly text: string }
	/** Stops the turn under way. */
	| { readonly kind: 'stop' };

/**
 * Why Orchbee did not do it, or stopped partway: the Session's reasons, the terminal no longer the
 * one the person saw, the Session out of reach, or text the terminal does not take, which is too long
 * or holds a control character.
 */
export type LiveInterfaceRefusal =
	| 'agent-gone'
	| 'busy'
	| 'draft-present'
	| 'no-effect'
	| 'not-delivered'
	| 'person-typed'
	| 'state-changed'
	| 'terminal-changed'
	| 'too-long'
	| 'unavailable'
	| 'unknown-screen'
	| 'unsendable'
	| 'unsupported';

/**
 * What came of an intent: the Agent's screen showed it done, Orchbee refused before a key that
 * mattered, or the keys went and their effect never showed, so it may or may not have happened.
 */
export type LiveInterfaceOutcome =
	| { readonly kind: 'confirmed' }
	| { readonly kind: 'refused'; readonly reason: LiveInterfaceRefusal }
	| { readonly kind: 'unknown' };

/** Carries out one intent on the screen of the Agent whose conversation this is. */
export type LiveInterfaceAct = (intent: LiveInterfaceIntent) => Promise<LiveInterfaceOutcome>;

export interface LiveConversationOptions {
	readonly activity: LiveConversationActivity;
	/** The conversation's ID, and the folder its Agent works in, from which it names files. */
	readonly context: { readonly id: string; readonly workspace: string | null };
	readonly source: AgentConversationSource;
	/**
	 * Acts on the Agent's screen for the person where the Session reads it; null where nothing can, so
	 * the conversation is only read. Only Antigravity CLI's conversation takes it.
	 */
	readonly act: LiveInterfaceAct | null;
}

/** What became of what the person asked through the Agent's terminal: done, or refused and why. */
export type LiveActResult =
	| { readonly kind: 'done' }
	| { readonly kind: 'refused'; readonly reason: LiveInterfaceRefusal };

/**
 * What became of a message: sent, waiting in the Agent's queue until its turn ends where it was to go
 * into the turn under way, or refused, so it is not in the conversation.
 */
export type LiveSendResult =
	| LiveActResult
	| { readonly kind: 'queued'; readonly reason: LiveInterfaceRefusal | null };

/** What the person does in a live conversation through the Agent's terminal, answered in reasons. */
export interface LiveTerminalActions {
	send(message: ConversationOutgoingMessage): Promise<LiveSendResult>;
	stop(): Promise<LiveActResult>;
	sendQueuedNow(messageId: string): Promise<LiveActResult>;
}

/** The feed of a live conversation, with what the person can do through the Agent's terminal. */
export interface LiveConversationFeed extends ConversationFeed {
	/** Null where the conversation is only read. */
	readonly terminal: LiveTerminalActions | null;
}

/** What the window does with a message's files, links and code, whichever conversation shows. */
export type LiveConversationPorts = Pick<
	AgentConversationViewPorts,
	'copyPath' | 'highlight' | 'openFile' | 'openLink' | 'revealFile' | 'shortcutPlatform'
>;

export interface AgentConversationLiveProps {
	readonly conversation: LiveConversation;
	readonly feed: LiveConversationFeed;
	/** Gives the conversation the keys: each number larger than the last asks again. */
	readonly focusRequest: number;
	/** Shows what shows on hover at all times, as on a touch screen. */
	readonly hoverless: boolean;
	/** Takes the input box's place where the conversation is only read. */
	readonly input: ReactNode;
	/** The Agent's terminal shown above what the Agent asks of the person; null for none. */
	readonly island: ConversationIsland | null;
	readonly ports: LiveConversationPorts;
	/** Shows the Agent's terminal in the conversation's place. */
	readonly switchToTerminal: () => void;
	/**
	 * Shows the Agent's terminal inside the conversation for a screen Orchbee could not read, as a
	 * screen the Agent waits on shows: it takes the keys only once the person presses on it. Null where
	 * the terminal cannot show there.
	 */
	readonly showTerminal: (() => void) | null;
	/** Shows the Agent's terminal inside the conversation to type in; null where it cannot show there. */
	readonly typeInTerminal: (() => void) | null;
}

/** The root of the live conversation's chunk, which loads the first time a conversation shows. */
export interface AgentConversationLiveModule {
	readonly AgentConversationLive: (props: AgentConversationLiveProps) => ReactNode;
	readonly openLiveConversation: (options: LiveConversationOptions) => LiveConversation;
}
