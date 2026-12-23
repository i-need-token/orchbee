import type { ConversationCapabilities } from '../agent-conversation-model';

/**
 * What the input box offers where the person sends through Antigravity CLI's terminal: while the Agent
 * works, Enter there queues a message until the turn ends, and a queued message can go into the turn
 * under way at once. It reads any file of its computer, images too, that a message names as
 * `@path`, which is how the input box sends every file: those there already, and those the Session
 * stores there for it, which takes no larger one than this; of its commands, only
 * those the conversation does itself go from the input box where the Session takes no others.
 */
const TERMINAL_CAPABILITIES: ConversationCapabilities = {
	answersAfterTurn: false,
	attachesFiles: true,
	attachesImages: true,
	attachmentBytes: 64 * 1024 * 1024,
	busySendModes: ['after-turn', 'into-turn'],
	commands: true,
	mentions: true,
	messagesSubagents: false,
	readsPaths: true,
	sendsCommands: false,
	shellCommands: false,
	sideQuestions: false,
};
/**
 * The same where the Session runs the Agent's commands for the person, a question on the side and what
 * runs in their own shell among them.
 */
const COMMAND_CAPABILITIES: ConversationCapabilities = {
	...TERMINAL_CAPABILITIES,
	sendsCommands: true,
	shellCommands: true,
	sideQuestions: true,
};

/**
 * What the input box takes for Antigravity CLI, `commands` saying whether the Session runs its
 * commands: the same object for the same answer.
 */
export function inputCapabilities(commands: boolean): ConversationCapabilities {
	return commands ? COMMAND_CAPABILITIES : TERMINAL_CAPABILITIES;
}
