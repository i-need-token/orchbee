import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, useState } from 'react';

import { joinedTexts } from '../../../../../../../../agent-conversation-model';
import type {
	ConversationHandedBack,
	ConversationSnapshot,
	ConversationUnsentDraft,
} from '../../../../../../../agent-conversation-view-ports';
import {
	cameOutOfAgent,
	draftKey,
	followAgentDraft,
	keptCopy,
	type AgentDraftCopy,
} from '../utils/agent-draft';

interface AgentDraftBox {
	/** What the Agent's own input box holds, as the conversation has it. */
	readonly agentDraft: ConversationSnapshot['agentDraft'];
	/** Whether the Agent exited, and its own input box with it. */
	readonly gone: boolean;
	/** The texts that came out of the Agent's box and queue, which the box takes. */
	readonly handedBack: readonly ConversationHandedBack[];
	/** What the conversation kept for the box, once it holds that and shows text; null before. */
	readonly kept: ConversationUnsentDraft | null;
	readonly text: string;
	/** The whole message the box holds, as it goes to the Agent and comes back from there. */
	readonly whole: () => string;
	/** Whether the box holds nothing at all: no text, no piece pasted, no quote, and no file. */
	readonly empty: boolean;
	/** Whether a text of the Agent's box quotes texts or attaches files, which the box shows apart. */
	readonly attaches: (text: string) => boolean;
	/** Shows a text of the Agent's box as it stands there, which is not a draft of the person's. */
	readonly show: (text: string) => void;
	/** The text the box shows, until now the Agent's as it stood there, is a draft of the person's. */
	readonly own: () => void;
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
 * Agent's box or queue, but for one it had before, which the person went on with or dropped, unless
 * they asked for it back. A text that quotes others or attaches files is theirs from the start, as the
 * box shows those apart and not as the text writes them, and so is one whose Agent exited, as only the
 * box has it then.
 */
export function useAgentDraft({
	agentDraft,
	attaches,
	cameBack,
	empty,
	gone,
	handedBack,
	kept,
	own,
	restore,
	show,
	taken,
	text,
	whole,
}: AgentDraftBox): {
	/** Whether the box shows the Agent's text as it stands there, untouched by the person. */
	readonly copied: boolean;
	/** The Agent's text the box had last, which the person may have gone on with or dropped since. */
	readonly over: string | null;
} {
	const [followed, setFollowed] = useState<AgentDraftCopy | null>(null);
	const [attached, setAttached] = useState<string | null>(null);
	const [left, setLeft] = useState(false);
	const copy = followed ?? keptCopy(kept?.over ?? null);
	const copied = copy.copied !== null && copy.copied === text;
	const ready = kept !== null;
	if (ready) {
		if (gone && copied) setLeft(true);
		const next = followAgentDraft(copy, agentDraft, { empty, text });
		if (empty && next.text !== null && attaches(next.text)) {
			setFollowed({ ...next.copy, copied: null });
			setAttached(next.text);
		} else {
			if (next.copy !== copy) setFollowed(next.copy);
			if (next.text !== null) show(next.text);
		}
	}
	const attach = useMemoizedFn((named: string) => {
		setAttached(null);
		restore(named);
	});
	useEffect(() => {
		if (attached !== null) attach(attached);
	}, [attach, attached]);
	const keepLeft = useMemoizedFn(() => {
		setLeft(false);
		own();
	});
	useEffect(() => {
		if (left) keepLeft();
	}, [keepLeft, left]);
	const seen = useRef<ReadonlySet<string>>(new Set());
	const take = useMemoizedFn(() => {
		const fresh = handedBack.filter(({ id }) => !seen.current.has(id));
		if (fresh.length === 0) return;
		seen.current = new Set(handedBack.map(({ id }) => id));
		const after = cameOutOfAgent(
			copy,
			fresh.map((one) => one.text),
		);
		const untouched = copied;
		if (after !== copy) {
			setFollowed(after);
			if (untouched) own();
		}
		const inBox = draftKey(whole());
		const had = copy.had === null ? null : draftKey(copy.had);
		const back = fresh.filter((one) => one.asked || draftKey(one.text) !== had);
		const lost = back.filter((one) => draftKey(one.text) !== inBox);
		if (lost.length > 0) restore(lost.map((one) => one.text).reduce(joinedTexts));
		// One the box shows again already, as a message that never went, is still worth its word, but not
		// one it showed all along.
		const shown = fresh.filter((one) =>
			draftKey(one.text) === inBox ? !untouched : back.includes(one),
		);
		if (shown.length > 0) cameBack(shown.every(({ asked }) => asked));
		for (const { id } of fresh) taken(id);
	});
	useEffect(() => {
		if (ready && handedBack.length > 0) take();
	}, [handedBack, ready, take]);
	return { copied, over: copy.had };
}
