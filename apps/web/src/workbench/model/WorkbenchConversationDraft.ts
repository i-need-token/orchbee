import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { joinedTexts } from '../../agent-conversation-model';
import type {
	LiveConversationDraft,
	LiveInterfaceAct,
	LiveInterfaceIntent,
	LiveReturnedMessage,
} from '../../agent-conversation-live';
import type { ConversationUnsentDraft } from '../../agent-conversation-view';

/** A draft on its way into the Agent's own input box. */
interface LeavingDraft {
	readonly text: string;
}

/**
 * What the window remembers of the texts the person typed and has not sent while no input box shows
 * them. It is in memory only: nothing stores it, and it goes with the window.
 */
export interface WorkbenchConversationDraftMemory {
	/** What each conversation's input box holds, by the conversation's key. */
	readonly drafts: Map<string, ConversationUnsentDraft>;
	/**
	 * What the person typed and has not sent on the page each terminal's Agent started from, which
	 * the conversation that next shows there takes into its draft.
	 */
	readonly handed: Map<TerminalPresentationId, string>;
	/**
	 * The text each terminal's Agent holds in its own input box, whole, as the window last knew it,
	 * since that box may show only a part of it.
	 */
	readonly inAgentBox: Map<TerminalPresentationId, string>;
	/** The drafts on their way into the Agent's own input box, but for one an input box took again. */
	readonly leaving: Map<string, LeavingDraft>;
	/** A message that came back in each terminal before its conversation showed, until one takes it. */
	readonly returned: Map<TerminalPresentationId, LiveReturnedMessage>;
}

const NOTHING: ConversationUnsentDraft = { over: null, text: '' };

/** Whether both are the same text but for their white space, as the Agent's screen wraps its own. */
function same(one: string | null, other: string | null): boolean {
	const bare = (text: string): string => text.replace(/\s+/gu, '');
	return one !== null && other !== null && bare(one) === bare(other);
}

/**
 * What has the Agent's own input box hold what the person has in theirs, where it holds `held` now:
 * their text in the place of the one they went on with, after one they never saw, or nothing where
 * they dropped it. Null leaves the box as it is.
 */
function handedOver(
	{ over, text }: ConversationUnsentDraft,
	held: string | null,
): Extract<LiveInterfaceIntent, { readonly kind: 'clear-input' | 'draft' }> | null {
	if (text.trim() === '') return same(held, over) ? { kind: 'clear-input' } : null;
	const unseen = held !== null && !same(held, over) && !same(held, text);
	return { kind: 'draft', text: unseen ? joinedTexts(held, text) : text };
}

/** The draft of one conversation's input box, which can go along to another conversation. */
export class WorkbenchConversationDraft implements LiveConversationDraft {
	/** What the draft this one went along to held already and the input box does not show. */
	#before = '';
	#key: string;
	readonly #memory: WorkbenchConversationDraftMemory;
	/** Whether it is the draft of the conversation that opened, whose input box reads it next. */
	#opened = false;
	readonly #presentationId: TerminalPresentationId;
	/** Whether the person sent it to the conversation that is opening. */
	#sends = false;

	constructor(
		memory: WorkbenchConversationDraftMemory,
		presentationId: TerminalPresentationId,
		key: string,
	) {
		this.#memory = memory;
		this.#presentationId = presentationId;
		this.#key = key;
	}

	takeReturned(): LiveReturnedMessage | null {
		const { returned } = this.#memory;
		const message = returned.get(this.#presentationId) ?? null;
		returned.delete(this.#presentationId);
		return message;
	}

	read(): ConversationUnsentDraft {
		// An input box that shows all of it writes all of it.
		this.#before = '';
		const { handed, leaving } = this.#memory;
		// The person came back before it got into the Agent's box.
		this.#putAfter(leaving.get(this.#key)?.text);
		leaving.delete(this.#key);
		// What they typed on the page the Agent started from goes after what the draft held.
		this.#putAfter(handed.get(this.#presentationId));
		handed.delete(this.#presentationId);
		return this.#kept();
	}

	write({ over, sends, text }: ConversationUnsentDraft): void {
		const { drafts } = this.#memory;
		const whole = joinedTexts(this.#before, text);
		this.#sends = sends === true;
		// What the draft there held already the person has yet to see again.
		const goes = this.#sends && this.#opened && this.#before === '';
		if (whole === '' && over === null) drafts.delete(this.#key);
		else drafts.set(this.#key, { over, text: whole, ...(goes ? { sends: true } : {}) });
	}

	/** Puts a text that came back before what the draft holds, for an input box that shows later. */
	putBefore(back: string): void {
		const { over, text } = this.#kept();
		this.#memory.drafts.set(this.#key, { over, text: joinedTexts(back, text) });
	}

	/**
	 * Goes on as the draft `key` names, after what that one holds, as does what is written later;
	 * `opened` says that its conversation is another one.
	 */
	moveTo(key: string, opened: boolean): void {
		const sends = this.#sends ? true : undefined;
		const draft = this.read();
		const { drafts } = this.#memory;
		drafts.delete(this.#key);
		this.#key = key;
		this.#opened = opened;
		this.#before = this.#kept().text;
		this.write({ ...draft, sends });
	}

	/**
	 * Takes the draft into the Agent's own input box, which holds `held` now, as the person goes to
	 * its terminal: there it is theirs to go on with. Where it does not get there it is here again as
	 * they come back, and so is any other text that had to make room for it.
	 */
	async handOver(act: LiveInterfaceAct, held: string | null): Promise<void> {
		const draft = this.read();
		const { drafts, inAgentBox, leaving } = this.#memory;
		const key = this.#key;
		const intent = handedOver(draft, held);
		// The person sees what the Agent's box holds from now on, so nothing here stands for it.
		drafts.delete(key);
		if (intent === null) return;
		const going: LeavingDraft = { text: draft.text };
		leaving.set(key, going);
		const { displaced, outcome } = await act(intent, held === null ? [] : [held]);
		const there = outcome.kind === 'confirmed';
		if (leaving.get(key) === going) {
			leaving.delete(key);
			if (!there) this.#putAfter(going.text);
		}
		if (there && intent.kind === 'draft') inAgentBox.set(this.#presentationId, intent.text);
		else if (there) inAgentBox.delete(this.#presentationId);
		for (const text of displaced) {
			if (![draft.over, draft.text, held].some((known) => same(known, text))) this.putBefore(text);
		}
	}

	#kept(): ConversationUnsentDraft {
		return this.#memory.drafts.get(this.#key) ?? NOTHING;
	}

	#putAfter(more: string | undefined): void {
		if (more === undefined || more === '') return;
		const { over, text } = this.#kept();
		this.#memory.drafts.set(this.#key, { over, text: joinedTexts(text, more) });
	}
}
