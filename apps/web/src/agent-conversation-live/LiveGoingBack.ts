import {
	asMessage,
	type AgentConversation,
	type AgentPage,
	type AgentPageChoice,
} from '../agent-conversation-model';
import {
	keptAfter,
	listsMessages,
	messageRow,
	rewindLoss,
	textAtHand,
	type RewindPoint,
	type RewoundFiles,
} from '../agent-conversation-policy';
import { actResult } from './actResult';
import type { LiveActResult } from './agent-conversation-live-contract';
import type { LiveInterfaceMain, LiveInterfaceReading } from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import { LiveWaits } from './LiveWaits';
import { withoutSpace } from './withoutSpace';

/** How long the Session's reading may lag behind the list as it opens, or shows other rows. */
const LIST_MS = 3_000;
/** How long the words the Agent kept may take to show in the Agent's input box once it went back. */
const WORDS_MS = 1_000;
/** How many times the list shows rows further up at most, on the way to a message. */
const TURNS = 60;

/** What the Agent's input box holds, as far as its screen tells, and the mode it is in. */
interface AgentBox {
	readonly held: string | null;
	readonly mode: LiveInterfaceMain['mode'];
}

const DONE: LiveActResult = { kind: 'done' };
const NO_EFFECT: LiveActResult = { kind: 'refused', reason: 'no-effect' };

/** The Agent's list of the person's messages, where its screen shows that. */
function listOn(reading: LiveInterfaceReading): AgentPage | null {
	if (reading.kind !== 'read' || reading.surface.kind !== 'page') return null;
	const { page } = reading.surface;
	return listsMessages(page) ? page : null;
}

/**
 * What the person is to have back of what the Agent put into its input box for `point`, by how that
 * reads now: a message as they sent it, with the command for Plan mode where the Agent is in another
 * mode now, and nothing of a decision about files, which they make anew. Undefined where nothing tells.
 */
function wordsOf({ kept, message, whole }: RewindPoint, box: AgentBox): string | null | undefined {
	if (message === null) return null;
	if (!whole || (box.held !== null && withoutSpace(box.held) !== withoutSpace(kept))) {
		return box.held ?? undefined;
	}
	return message.planned && box.mode === 'plan' ? textAtHand(message.text) : kept;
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
	readonly #went: (point: RewindPoint) => void;

	/** `went` hears of the point the Agent went back to. */
	constructor(driver: LiveDriver, went: (point: RewindPoint) => void) {
		this.#driver = driver;
		this.#went = went;
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		this.#reading = reading;
		this.#waits.look();
	}

	/** Goes back to `point` of `conversation`; done too where the Agent's list stays instead. */
	to(
		point: RewindPoint,
		conversation: AgentConversation,
		files: RewoundFiles,
	): Promise<LiveActResult> {
		return this.#driver.through(() =>
			files === 'stay' ? this.#goAlone(point, conversation) : this.#go(point, conversation),
		);
	}

	/**
	 * Hands the person the words that going back to `point` put into the Agent's input box: they come
	 * out of there, so that they are the person's to go on with beside any others they typed. They
	 * stay in the Agent's box where it does not let go of them.
	 */
	words(point: RewindPoint): Promise<void> {
		return this.#driver.through(async () => {
			const box = (): AgentBox | null => {
				if (this.#reading.kind !== 'read' || this.#reading.surface.kind !== 'main') return null;
				const { draft, mode } = this.#reading.surface;
				return draft === null ? null : { held: draft.text, mode };
			};
			await this.#waits.until(() => box() !== null, WORDS_MS);
			const now = box();
			const words = now === null ? undefined : wordsOf(point, now);
			if (words === undefined) return;
			const cleared = await this.#driver.act({ kind: 'clear-input' });
			if (cleared.kind !== 'confirmed' || words === null) return;
			this.#driver.handBack([asMessage(words)], true);
		});
	}

	dispose(): void {
		this.#waits.end();
	}

	/** Goes back with the conversation alone. */
	async #goAlone(point: RewindPoint, conversation: AgentConversation): Promise<LiveActResult> {
		const went = await this.#driver.act({
			...keptAfter(conversation, point),
			kind: 'go-back',
			message: point.kept,
			whole: point.whole,
		});
		if (went.kind === 'confirmed') await this.#arrived(point);
		return actResult(went);
	}

	async #arrived(point: RewindPoint): Promise<void> {
		this.#went(point);
		await this.words(point);
	}

	async #go(point: RewindPoint, conversation: AgentConversation): Promise<LiveActResult> {
		const opened = await this.#driver.act({ arguments: null, kind: 'command', name: 'rewind' });
		if (opened.kind !== 'confirmed') return actResult(opened);
		/** The first row of the list as it showed before it was to show those further up. */
		let turnedFrom: number | null = null;
		for (let turns = 0; turns < TURNS; turns += 1) {
			const page = await this.#listed(turnedFrom);
			if (page === null) return NO_EFFECT;
			const row = messageRow(conversation, page, point.id);
			if (row !== null) return this.#pick(point, conversation, page, row);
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
		point: RewindPoint,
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
		if (picked.kind === 'confirmed') await this.#arrived(point);
		return actResult(picked);
	}
}
