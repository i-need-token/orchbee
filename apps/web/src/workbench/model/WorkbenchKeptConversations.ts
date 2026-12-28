import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { LiveKeptConversation } from '../../agent-conversation-live';
import { contentLength } from '../../agent-conversation-model';
import type { ConversationSight } from '../../agent-conversation-view';
import type { KeptText } from '../../agent-transcripts';
import type {
	WorkbenchConversationPlace,
	WorkbenchConversationProvider,
} from '../types/workbench-agent-conversations';

/** A conversation as the window keeps it once it shows no more. */
interface KeptPanelConversation {
	readonly conversation: LiveKeptConversation;
	/** Where another run of its Agent had it open too; null for nowhere. */
	readonly elsewhere: WorkbenchConversationPlace | null;
	/** Its ID; null for one before the Agent's first message. */
	readonly id: string | null;
	readonly provider: WorkbenchConversationProvider;
	/** What was in sight of it that it does not hold itself; null for nothing. */
	readonly sight: ConversationSight | null;
	/** The folder it names its files from. */
	readonly workspace: string | null;
}

/**
 * How much of one conversation the window keeps, in characters of its text, a million of which take
 * about 1.3 MB of memory: its end, which holds all of most conversations, and more only for one very
 * long turn, or for the person who reads further up to come back to the same line.
 */
const KEPT_TEXT: KeptText = { end: 1_000_000, most: 4_000_000 };
/** How much it keeps of the long outputs and pictures that were in sight in one, which show with it. */
const KEPT_SIGHT = 2_000_000;
/** How much it keeps of all of them together, about 10 MB of memory. */
const KEPT_LENGTH = 8_000_000;

/** The contents among `texts` that fit in `room`, by `contentLength`, and how long they are together. */
function fitting(
	texts: ConversationSight['contents'],
	room: number,
): { readonly length: number; readonly texts: ConversationSight['contents'] } {
	const fit = new Map(texts);
	let length = 0;
	for (const [token, content] of texts) {
		const more = contentLength(content);
		if (length + more > room) fit.delete(token);
		else length += more;
	}
	return { length, texts: fit };
}

/**
 * The conversations the window showed last, one for each terminal, as they stood when they showed no
 * more, so that a Panel shows one again in its first frame. They are in memory only. One that shows
 * again leaves here until it shows no more; those that showed longest ago go first once all together
 * hold more than the window keeps, and each goes with its terminal.
 */
export class WorkbenchKeptConversations {
	/** By the terminals they are of, the one that showed last at the end, each with how long it is. */
	readonly #kept = new Map<
		TerminalPresentationId,
		{ readonly kept: KeptPanelConversation; readonly length: number }
	>();
	/** Which terminals stand, once the window said. */
	#stands: (presentationId: TerminalPresentationId) => boolean = () => true;
	/** How much text of each is to be kept. */
	readonly text = KEPT_TEXT;

	keep(presentationId: TerminalPresentationId, { sight, ...shown }: KeptPanelConversation): void {
		// A terminal that closes while its conversation shows is gone before that shows no more.
		if (!this.#stands(presentationId)) return;
		const contents = fitting(sight?.contents ?? new Map(), KEPT_SIGHT);
		const pictures = fitting(sight?.pictures ?? new Map(), KEPT_SIGHT - contents.length);
		const seen =
			sight === null ? null : { ...sight, contents: contents.texts, pictures: pictures.texts };
		this.#kept.delete(presentationId);
		this.#kept.set(presentationId, {
			kept: { ...shown, sight: seen },
			length: shown.conversation.length + contents.length + pictures.length,
		});
		let held = 0;
		for (const { length } of this.#kept.values()) held += length;
		for (const [oldest, { length }] of this.#kept) {
			if (held <= KEPT_LENGTH) return;
			this.#kept.delete(oldest);
			held -= length;
		}
	}

	/** Takes out the conversation that a terminal's Agent showed last; null for none. */
	take(presentationId: TerminalPresentationId): KeptPanelConversation | null {
		const kept = this.#kept.get(presentationId)?.kept ?? null;
		this.#kept.delete(presentationId);
		return kept;
	}

	/** Drops the conversations of the terminals that do not stand any more, and keeps none of theirs. */
	retain(stands: (presentationId: TerminalPresentationId) => boolean): void {
		this.#stands = stands;
		for (const presentationId of this.#kept.keys()) {
			if (!stands(presentationId)) this.#kept.delete(presentationId);
		}
	}

	clear(): void {
		this.#kept.clear();
	}
}
