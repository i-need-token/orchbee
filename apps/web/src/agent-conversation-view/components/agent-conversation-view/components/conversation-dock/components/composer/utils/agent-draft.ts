/** What the Agent's own input box holds: its text, null where only a part of it can be read. */
type AgentDraft = { readonly text: string | null } | null | undefined;

/** How the view's input box stands to a text in the Agent's own. */
export interface AgentDraftCopy {
	/** The Agent's text the box shows as it stands there, which follows it; null for none. */
	readonly copied: string | null;
	/**
	 * The Agent's text the box came across last, by `draftKey`: copied, or passed over for the
	 * person's own words, so that it comes into the box once.
	 */
	readonly met: string | null;
	/**
	 * The Agent's text the box had last, which the person has gone on with or dropped since, for as long
	 * as the Agent's own box may hold it.
	 */
	readonly had: string | null;
}

/** What the view's input box holds. */
interface Box {
	readonly text: string;
	/** Whether it holds nothing at all: no text, no piece pasted, no quote, and no file. */
	readonly empty: boolean;
}

/** Two texts are the same where only their white space differs, as the Agent's screen wraps its own. */
export function draftKey(text: string): string {
	return text.replace(/\s+/gu, '');
}

/** How a box stands that comes back with what it kept, which took the place of `over`. */
export function keptCopy(over: string | null): AgentDraftCopy {
	return { copied: null, had: over, met: over === null ? null : draftKey(over) };
}

function next(copy: AgentDraftCopy, changed: Partial<AgentDraftCopy>): AgentDraftCopy {
	const made = { ...copy, ...changed };
	return made.copied === copy.copied && made.had === copy.had && made.met === copy.met
		? copy
		: made;
}

/**
 * How the box stands once `texts` came out of the Agent's own: one it showed as it stood there is the
 * person's own text from then on, which no longer goes with the Agent's.
 */
export function cameOutOfAgent(copy: AgentDraftCopy, texts: readonly string[]): AgentDraftCopy {
	if (copy.copied === null) return copy;
	const key = draftKey(copy.copied);
	return texts.some((text) => draftKey(text) === key) ? next(copy, { copied: null }) : copy;
}

/**
 * Takes over what the Agent's own input box holds, so that a text left there is the person's to go on
 * with: into an empty box, once, which follows it from then on, as the person types it on another
 * device or clears it there, until they change it here. Words of their own in the box stay as they
 * are. The box's text to set, or null to leave it.
 */
export function followAgentDraft(
	copy: AgentDraftCopy,
	held: AgentDraft,
	box: Box,
): { readonly copy: AgentDraftCopy; readonly text: string | null } {
	const follows = copy.copied !== null && box.text === copy.copied;
	if (held === undefined) return { copy: next(copy, { copied: null, met: null }), text: null };
	if (held === null) {
		return {
			// The same words may come back from there later, as a message that waited, and are news then.
			copy: next(copy, { copied: null, had: null, met: null }),
			text: follows ? '' : null,
		};
	}
	if (held.text === null) return { copy: next(copy, { copied: null }), text: null };
	const key = draftKey(held.text);
	if (follows && box.text === held.text) return { copy, text: null };
	if (!follows && draftKey(box.text) === key) {
		return { copy: next(copy, { copied: null, had: held.text, met: key }), text: null };
	}
	if (follows || (box.empty && copy.met !== key)) {
		return { copy: { copied: held.text, had: held.text, met: key }, text: held.text };
	}
	return { copy: next(copy, { copied: null, met: key }), text: null };
}
