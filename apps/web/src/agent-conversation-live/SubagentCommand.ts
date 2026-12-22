import type {
	AgentConversation,
	ConversationLink,
	ConversationSubagent,
	ConversationSubagentState,
} from '../agent-conversation-model';
import type { LiveInterfaceReading } from './live-interface-contract';
import { readSubagentRecord, type SubagentRecordReader } from './readSubagentRecord';

/** The command a subagent waits with, and what the Agent calls the subagent; null for one without a name. */
export interface UnshownCommand {
	readonly command: string;
	readonly subagent: string | null;
}

/** The states in which a subagent may ask for something: each but those it has ended in. */
const MAY_ASK: ReadonlySet<ConversationSubagentState> = new Set([
	'running',
	'starting',
	'unknown',
	'waiting',
]);

/** The type of the subagent whose request the screen shows without its command; null for no such request. */
function asksUnshown(reading: LiveInterfaceReading): string | null {
	if (reading.kind !== 'read' || reading.surface.kind !== 'main') return null;
	const { subagent } = reading.surface;
	return subagent?.tool === 'RunCommand' && subagent.call === 'RunCommand()' ? subagent.name : null;
}

/** The subagents of a conversation that may ask for something. */
function askers(conversation: AgentConversation): readonly ConversationSubagent[] {
	return conversation.entries.flatMap((entry) =>
		entry.kind === 'turn'
			? entry.items.flatMap((item) =>
					item.kind === 'tool' && item.subagent !== null && MAY_ASK.has(item.subagent.state)
						? [item.subagent]
						: [],
				)
			: [],
	);
}

/**
 * The command a subagent waits with by its own record: the one call without a result in the turn under
 * way. Null where it has several, and where a subagent of its own may be the one that asks.
 */
function waitingCommand(own: AgentConversation): string | null {
	const last = own.entries.at(-1);
	if (last?.kind !== 'turn' || askers(own).length > 0) return null;
	if (last.ending !== null && last.ending !== 'unfinished') return null;
	const open = last.items.flatMap((item) =>
		item.kind === 'tool' && item.status === 'running' ? [item] : [],
	);
	return open.length === 1 ? (open[0]?.command?.commandLine ?? null) : null;
}

/**
 * The command a subagent waits for the person to allow where Antigravity CLI's screen names only the
 * tool, as `RunCommand()`. The screen gives the subagent's type, so the command is told only where one
 * subagent alone can be the one that asks, and its own record has one call alone it can ask for.
 */
export class SubagentCommand {
	/** The record followed now, of the subagent that asks. */
	#followed: { readonly id: string; stop: () => void } | null = null;
	readonly #reader: SubagentRecordReader;
	#told: UnshownCommand | null = null;
	readonly #tell: (command: UnshownCommand | null) => void;

	/** `tell` takes the command whenever it changes; null once there is none to tell. */
	constructor(reader: SubagentRecordReader, tell: (command: UnshownCommand | null) => void) {
		this.#reader = reader;
		this.#tell = tell;
	}

	/** What the Agent's screen asks now, and the conversation whose subagents may ask it. */
	watch(reading: LiveInterfaceReading, conversation: AgentConversation): void {
		// A screen that cannot be read for a moment may still show what it did.
		if (reading.kind === 'pending' || reading.kind === 'unknown') return;
		const type = asksUnshown(reading);
		const able =
			type === null ? [] : askers(conversation).filter(({ agentType }) => agentType === type);
		const asker = able.length === 1 ? able[0] : undefined;
		const link = asker?.conversation ?? null;
		if (link?.id === this.#followed?.id) return;
		this.#end();
		if (link !== null) this.#follow(link, asker?.name ?? null);
	}

	dispose(): void {
		this.#followed?.stop();
		this.#followed = null;
	}

	#follow(link: ConversationLink, name: string | null): void {
		const followed = { id: link.id, stop: (): void => undefined };
		this.#followed = followed;
		followed.stop = readSubagentRecord(this.#reader, link, (own) => {
			if (this.#followed !== followed) return;
			const command = own === null ? null : waitingCommand(own);
			this.#say(command === null ? null : { command, subagent: name });
		});
	}

	#end(): void {
		this.dispose();
		this.#say(null);
	}

	#say(command: UnshownCommand | null): void {
		if (command?.command === this.#told?.command && command?.subagent === this.#told?.subagent) {
			return;
		}
		this.#told = command;
		this.#tell(command);
	}
}
