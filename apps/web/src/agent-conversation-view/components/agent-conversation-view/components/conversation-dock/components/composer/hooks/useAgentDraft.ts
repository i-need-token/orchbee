import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, useState } from 'react';

import type {
	ConversationHandedBack,
	ConversationSnapshot,
} from '../../../../../../../agent-conversation-view-ports';
import { draftKey, followAgentDraft, NO_DRAFT_COPY } from '../utils/agent-draft';
import { joinBefore } from '../utils/composer-text';

interface AgentDraftBox {
	/** What the Agent's own input box holds, as the conversation has it. */
	readonly agentDraft: ConversationSnapshot['agentDraft'];
	/** The texts that came out of the Agent's box and queue, which the box takes. */
	readonly handedBack: readonly ConversationHandedBack[];
	/** Whether the box takes text, and holds what the conversation kept for it. */
	readonly ready: boolean;
	readonly text: string;
	/** Whether the box holds nothing at all: no text, no piece pasted, and no file. */
	readonly empty: boolean;
	/** Shows a text of the Agent's box as it stands there, which is not a draft of the person's. */
	readonly show: (text: string) => void;
	/** Puts a text back into the box, before what the person typed there. */
	readonly restore: (text: string) => void;
	/** The box has the text with this id. */
	readonly taken: (id: string) => void;
	/** Texts came back into the box; `asked` where the person asked for them all. */
	readonly cameBack: (asked: boolean) => void;
}

/**
 * Keeps the view's input box the one place for what the person has yet to send: it takes over what
 * the Agent's own box holds while it is empty itself, and every text that comes back out of the
 * Agent's box or queue, but for one it had before, which the person went on with or dropped.
 */
export function useAgentDraft({
	agentDraft,
	cameBack,
	empty,
	handedBack,
	ready,
	restore,
	show,
	taken,
	text,
}: AgentDraftBox): {
	/** Whether the box shows the Agent's text as it stands there, untouched by the person. */
	readonly copied: boolean;
} {
	const [copy, setCopy] = useState(NO_DRAFT_COPY);
	if (ready) {
		const next = followAgentDraft(copy, agentDraft, { empty, text });
		if (next.copy !== copy) setCopy(next.copy);
		if (next.text !== null) show(next.text);
	}
	const had = useRef<ReadonlySet<string>>(new Set());
	const take = useMemoizedFn(() => {
		const fresh = handedBack.filter(({ id }) => !had.current.has(id));
		if (fresh.length === 0) return;
		had.current = new Set(handedBack.map(({ id }) => id));
		const inBox = draftKey(text);
		const back = fresh.filter((one) => draftKey(one.text) !== copy.had);
		const lost = back.filter((one) => draftKey(one.text) !== inBox);
		if (lost.length > 0) restore(lost.map((one) => one.text).reduce(joinBefore));
		// One the box shows again already, as a message that never went, is still worth its word.
		const shown = fresh.filter((one) => back.includes(one) || draftKey(one.text) === inBox);
		if (shown.length > 0) cameBack(shown.every(({ asked }) => asked));
		for (const { id } of fresh) taken(id);
	});
	useEffect(() => {
		if (ready && handedBack.length > 0) take();
	}, [handedBack, ready, take]);
	return { copied: copy.copied !== null && copy.copied === text };
}
