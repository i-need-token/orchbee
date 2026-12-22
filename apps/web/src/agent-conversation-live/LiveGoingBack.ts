import type {
	AgentConversation,
	AgentPage,
	AgentPageChoice,
	ConversationUserMessage,
} from '../agent-conversation-model';
import {
	listsMessages,
	messageRow,
	messagesAfter,
	rewindLoss,
	textAtHand,
	type RewoundFiles,
} from '../agent-conversation-policy';
import { actResult } from './actResult';
import type { LiveActResult } from './agent-conversation-live-contract';
import type { LiveInterfaceReading } from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import { LiveWaits } from './LiveWaits';
import { withoutSpace } from './withoutSpace';

/** How long the Session's reading may lag behind the list as it opens, or shows other rows. */
const LIST_MS = 3_000;
/** How long the message's words may take to show in the Agent's input box once it went back. */
const WORDS_MS = 1_000;
/** How many times the list shows rows further up at most, on the way to a message. */
const TURNS = 60;

const DONE: LiveActResult = { kind: 'done' };
const NO_EFFECT: LiveActResult = { kind: 'refused', reason: 'no-effect' };

/** The Agent's list of the person's messages, where its screen shows that. */
function listOn(reading: LiveInterfaceReading): AgentPage | null {
	if (reading.kind !== 'read' || reading.surface.kind !== 'page') return null;
	const { page } = reading.surface;
	return listsMessages(page) ? page : null;
}

/** The whole of what the Agent's box holds of `message`, `held` as it reads there; null where neither tells. */
function wordsOf({ text }: ConversationUserMessage, held: string | null): string | null {
	const said = text.kind === 'inline' ? text.text : null;
	if (held === null) return said;
	return said !== null && withoutSpace(said) === withoutSpace(held) ? said : held;
}

/**
 * Takes a conversation back to before one of the person's messages. With the files the Agent changed
 * since, the Agent's own list of the messages does it: Orchbee opens it, goes to the message and picks
 * it, and the list never shows. Where the list does not tell which row is that message, or says more
 * goes with it than the person was told, it stays for them to pick there. With files left as they are
 * the Session finds the message itself.
 */
export class LiveGoingBack {
	readonly #driver: LiveDriver;
	#reading: LiveInterfaceReading = { kind: 'pending' };
	readonly #waits = new LiveWaits();
	readonly #went: (message: ConversationUserMessage) => void;

	/** `went` hears of the message the Agent went back to. */
	constructor(driver: LiveDriver, went: (message: ConversationUserMessage) => void) {
		this.#driver = driver;
		this.#went = went;
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		this.#reading = reading;
		this.#waits.look();
	}

	/** Goes back to before `message` of `conversation`; done too where the Agent's list stays instead. */
	to(
		message: ConversationUserMessage,
		conversation: AgentConversation,
		files: RewoundFiles,
	): Promise<LiveActResult> {
		return this.#driver.through(() =>
			files === 'stay' ? this.#goAlone(message, conversation) : this.#go(message, conversation),
		);
	}

	/**
	 * Hands the person the words of `message`, which going back to it put into the Agent's input box:
	 * they come out of there, so that they are the person's to go on with beside any others they
	 * typed. They stay in the Agent's box where it does not let go of them.
	 */
	words(message: ConversationUserMessage): Promise<void> {
		return this.#driver.through(async () => {
			const box = (): { readonly text: string | null } | null =>
				this.#reading.kind === 'read' && this.#reading.surface.kind === 'main'
					? this.#reading.surface.draft
					: null;
			await this.#waits.until(() => box() !== null, WORDS_MS);
			const held = box();
			const words = held === null ? null : wordsOf(message, held.text);
			if (words === null) return;
			const cleared = await this.#driver.act({ kind: 'clear-input' });
			if (cleared.kind === 'confirmed') this.#driver.handBack([words], true);
		});
	}

	dispose(): void {
		this.#waits.end();
	}

	/** Goes back with the conversation alone. */
	async #goAlone(
		message: ConversationUserMessage,
		conversation: AgentConversation,
	): Promise<LiveActResult> {
		const { text } = message;
		const went = await this.#driver.act({
			...messagesAfter(conversation, message),
			kind: 'go-back',
			message: textAtHand(text),
			whole: text.kind === 'inline',
		});
		if (went.kind === 'confirmed') await this.#arrived(message);
		return actResult(went);
	}

	async #arrived(message: ConversationUserMessage): Promise<void> {
		this.#went(message);
		await this.words(message);
	}

	async #go(
		message: ConversationUserMessage,
		conversation: AgentConversation,
	): Promise<LiveActResult> {
		const opened = await this.#driver.act({ arguments: null, kind: 'command', name: 'rewind' });
		if (opened.kind !== 'confirmed') return actResult(opened);
		/** The first row of the list as it showed before it was to show those further up. */
		let turnedFrom: number | null = null;
		for (let turns = 0; turns < TURNS; turns += 1) {
			const page = await this.#listed(turnedFrom);
			if (page === null) return NO_EFFECT;
			const row = messageRow(conversation, page, message.id);
			if (row !== null) return this.#pick(message, conversation, page, row);
			const first = page.window?.first ?? 1;
			if (first <= 1) return DONE;
			const turned = await this.#driver.act({
				key: 'pgup',
				kind: 'press-key',
				page: page.title,
				row: null,
			});
			if (turned.kind !== 'confirmed') return actResult(turned);
			turnedFrom = first;
		}
		return DONE;
	}

	/** The list once it reads, with other rows than those from `turnedFrom` on; null where it does not. */
	async #listed(turnedFrom: number | null): Promise<AgentPage | null> {
		const list = (): AgentPage | null => {
			const page = listOn(this.#reading);
			return page === null || page.window?.first === turnedFrom ? null : page;
		};
		await this.#waits.until(() => list() !== null, LIST_MS);
		return list();
	}

	async #pick(
		message: ConversationUserMessage,
		conversation: AgentConversation,
		page: AgentPage,
		row: AgentPageChoice,
	): Promise<LiveActResult> {
		// The conversation names every file it knows to change back before the person says yes.
		if (rewindLoss(conversation, page, row)?.files.length === 0) return DONE;
		const picked = await this.#driver.act({
			key: 'enter',
			kind: 'press-key',
			page: page.title,
			row,
		});
		if (picked.kind === 'confirmed') await this.#arrived(message);
		return actResult(picked);
	}
}
