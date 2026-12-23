import type {
	AgentConversation,
	ConversationFileChange,
	ConversationSubagent,
	ConversationSubagentState,
	ConversationToolStep,
} from '../agent-conversation-model';
import { changingFile } from './drawn-files';
import type { LiveInterfaceReading, LiveInterfaceSubagentRequest } from './live-interface-contract';
import {
	readSubagentRecord,
	type SubagentContentReader,
	type SubagentRecordReader,
} from './readSubagentRecord';
import { subagentRequestWords } from './subagentRequestWords';

/** What a subagent waits for the person to allow, as its own record has it. */
export type SubagentOwnCall =
	| { readonly change: ConversationFileChange; readonly kind: 'change' }
	| { readonly command: string; readonly kind: 'command' };

/** The record followed now, of the subagent that asks, and what was read of it last. */
interface Followed {
	content: SubagentContentReader | null;
	readonly id: string;
	own: AgentConversation | null;
	stop: () => void;
}

/** The states in which a subagent may ask for something: each but those it has ended in. */
const MAY_ASK: ReadonlySet<ConversationSubagentState> = new Set([
	'running',
	'starting',
	'unknown',
	'waiting',
]);
/** The tools of which the Agent's screen names only the file they change. */
const CHANGES_FILE: ReadonlySet<string> = new Set(['Create', 'Edit']);

/** The request on the screen that leaves out what it is for; null for no such request. */
function askedUnshown(
	reading: Exclude<LiveInterfaceReading, { readonly kind: 'pending' | 'unknown' }>,
): LiveInterfaceSubagentRequest | null {
	if (reading.kind !== 'read') return null;
	const { surface } = reading;
	let asked: LiveInterfaceSubagentRequest | null = null;
	if (surface.kind === 'main') asked = surface.subagent;
	else if (surface.kind === 'subagent') asked = surface.request;
	if (asked === null) return null;
	return asked.call === 'RunCommand()' || CHANGES_FILE.has(asked.tool) ? asked : null;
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

/** Whether the Agent's screen calls a subagent `called`: by its type, with its name after it since 1.6. */
function isCalled({ agentType, name }: ConversationSubagent, called: string): boolean {
	return called === agentType || called === `${String(agentType)}: ${String(name)}`;
}

/** The calls without a result in the turn under way of a subagent's own record. */
function openCalls(own: AgentConversation): readonly ConversationToolStep[] {
	const last = own.entries.at(-1);
	if (last?.kind !== 'turn' || (last.ending !== null && last.ending !== 'unfinished')) return [];
	return last.items.flatMap((item) =>
		item.kind === 'tool' && item.status === 'running' ? [item] : [],
	);
}

/**
 * What `asked` is for by the subagent's own record: the one call that changes the file it names, or
 * for a command the one call without a result. Null where there are several, and for a command where a
 * subagent of its own may be the one that asks.
 */
function waitingCall(
	own: AgentConversation,
	asked: LiveInterfaceSubagentRequest,
): SubagentOwnCall | null {
	const open = openCalls(own);
	if (CHANGES_FILE.has(asked.tool)) {
		const calls = changingFile(open, subagentRequestWords(asked).path);
		const change = calls.length === 1 ? calls[0]?.changes[0] : undefined;
		return change === undefined ? null : { change, kind: 'change' };
	}
	if (askers(own).length > 0 || open.length !== 1) return null;
	const command = open[0]?.command?.commandLine;
	return command === undefined ? null : { command, kind: 'command' };
}

/**
 * What a subagent waits for the person to allow where Antigravity CLI's screen leaves it out: the
 * command of one it draws as `RunCommand()`, and what an edit or a new file would change, of which it
 * names only the file. The screen gives the subagent's type and name, so its call is told only where
 * one subagent alone can be the one that asks.
 */
export class SubagentCall {
	#asked: LiveInterfaceSubagentRequest | null = null;
	#followed: Followed | null = null;
	/** The call found last, whose change may still have to be read. */
	#found: SubagentOwnCall | null = null;
	readonly #reader: SubagentRecordReader;
	/** The call told last, as one text. */
	#told = 'null';
	readonly #tell: (call: SubagentOwnCall | null) => void;

	/** `tell` takes the call whenever it changes; null once there is none to tell. */
	constructor(reader: SubagentRecordReader, tell: (call: SubagentOwnCall | null) => void) {
		this.#reader = reader;
		this.#tell = tell;
	}

	/** What the Agent's screen asks now, and the conversation whose subagents may ask it. */
	watch(reading: LiveInterfaceReading, conversation: AgentConversation): void {
		// A screen that cannot be read for a moment may still show what it did.
		if (reading.kind === 'pending' || reading.kind === 'unknown') return;
		const asked = askedUnshown(reading);
		const able =
			asked === null ? [] : askers(conversation).filter((one) => isCalled(one, asked.name));
		const link = (able.length === 1 ? able[0]?.conversation : null) ?? null;
		const same = asked?.call === this.#asked?.call && asked?.tool === this.#asked?.tool;
		if (link?.id === this.#followed?.id && same) return;
		this.#asked = asked;
		if (link?.id !== this.#followed?.id) {
			this.dispose();
			if (link !== null) this.#follow(link.id);
		}
		void this.#look();
	}

	dispose(): void {
		this.#followed?.stop();
		this.#followed = null;
		this.#found = null;
	}

	#follow(id: string): void {
		const followed: Followed = { content: null, id, own: null, stop: () => undefined };
		this.#followed = followed;
		followed.stop = readSubagentRecord(this.#reader, { id }, (own, content) => {
			if (this.#followed !== followed) return;
			followed.own = own;
			followed.content = content;
			void this.#look();
		});
	}

	/** Tells the call the subagent waits with, once all of its change is read. */
	async #look(): Promise<void> {
		const own = this.#followed?.own ?? null;
		const content = this.#followed?.content ?? null;
		const found = own === null || this.#asked === null ? null : waitingCall(own, this.#asked);
		this.#found = found;
		const diff = found?.kind === 'change' ? found.change.diff : null;
		if (found?.kind !== 'change' || diff?.kind !== 'deferred' || content === null) {
			this.#say(found);
			return;
		}
		// The conversation's own view cannot read what a subagent's record names.
		const read = await content(diff.reference);
		if (this.#found !== found) return;
		this.#say(
			read.kind === 'read'
				? { change: { ...found.change, diff: { kind: 'inline', text: read.text } }, kind: 'change' }
				: null,
		);
	}

	#say(call: SubagentOwnCall | null): void {
		const told = JSON.stringify(call);
		if (told === this.#told) return;
		this.#told = told;
		this.#tell(call);
	}
}
