import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState } from 'react';

import { joinedTexts } from '../../../../../../../../agent-conversation-model';
import type {
	ConversationActions,
	ConversationReturnedMessage,
	ConversationUnsentDraft,
} from '../../../../../../../agent-conversation-view-ports';

/** How long typing pauses before the input box writes its draft. */
const WRITE_DELAY_MS = 400;
const NOTHING: ConversationUnsentDraft = { over: null, text: '' };

interface ComposerDraft {
	/** What the conversation kept, once it is in the box, before which nothing else goes into it. */
	readonly kept: ConversationUnsentDraft | null;
	/** Writes `text` as the draft once typing pauses. */
	readonly change: (text: string) => void;
	/** Drops a write still waiting, as for text just sent, which leaves the draft empty. */
	readonly drop: () => void;
}

/**
 * The input box's draft, which the conversation keeps while the box does not show: read as the box
 * shows, for `restore` to put into it before it is first painted, written once typing pauses, and
 * written at once when the box goes, so switching away and back keeps it. It goes with the text of
 * the Agent's own box it took the place of, which `over` tells. A message that came back before the
 * box showed goes before the draft, but for one that may have gone all the same, which only `returned`
 * hears of.
 */
export function useComposerDraft(
	actions: Pick<Partial<ConversationActions>, 'readDraft' | 'takeReturned' | 'writeDraft'>,
	over: () => string | null,
	restore: (text: string) => void,
	returned: (message: ConversationReturnedMessage) => void,
): ComposerDraft {
	const [kept, setKept] = useState<ConversationUnsentDraft | null>(null);
	const waiting = useRef<{ readonly timer: number; readonly text: string } | null>(null);
	const write = useMemoizedFn((draft: ConversationUnsentDraft) => {
		// A draft that is not kept has nothing to say to the person, who still has the text.
		actions.writeDraft?.(draft).catch(() => undefined);
	});
	const writeText = useMemoizedFn((text: string) => write({ over: over(), text }));
	const drop = useMemoizedFn(() => {
		if (waiting.current !== null) window.clearTimeout(waiting.current.timer);
		waiting.current = null;
	});
	const flush = useMemoizedFn(() => {
		const pending = waiting.current;
		drop();
		if (pending !== null) writeText(pending.text);
	});
	const change = useMemoizedFn((text: string) => {
		if (actions.writeDraft === undefined) return;
		drop();
		waiting.current = {
			text,
			timer: window.setTimeout(() => {
				waiting.current = null;
				writeText(text);
			}, WRITE_DELAY_MS),
		};
	});
	const had = useRef(false);
	const read = useMemoizedFn(() => {
		if (had.current) return;
		had.current = true;
		const draft = actions.readDraft?.() ?? NOTHING;
		const back = actions.takeReturned?.() ?? null;
		const text = back === null || back.unsure ? draft.text : joinedTexts(back.text, draft.text);
		if (text !== '') restore(text);
		if (back !== null) returned(back);
		setKept(draft);
	});
	useLayoutEffect(() => {
		read();
		return flush;
	}, [flush, read]);
	return { change, drop, kept };
}
