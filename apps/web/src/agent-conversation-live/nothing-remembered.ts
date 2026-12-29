import type { LiveConversationOptions } from './agent-conversation-live-contract';

/** What a conversation is given by a window that remembers nothing of it, and is told nothing more. */
export const NOTHING_REMEMBERED = {
	commands: [],
	endings: [],
	handBack: () => undefined,
	inAgentBox: null,
	kept: null,
	models: null,
	noteCommands: () => undefined,
	noteEnding: () => undefined,
	noteModels: () => undefined,
	noteRewind: () => undefined,
	noteTurnEnd: () => undefined,
	rewinds: [],
	showTerminal: () => undefined,
	turnEnds: new Map(),
} satisfies Partial<LiveConversationOptions>;
