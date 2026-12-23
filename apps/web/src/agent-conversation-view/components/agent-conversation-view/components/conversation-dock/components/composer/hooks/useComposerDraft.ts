import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, useState } from 'react';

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
	/** Puts `text` before the draft, as for a message taken back once the box has gone. */
	readonly keep: (text: string) => void;
}

/**
 * The input box's draft, which the conversation keeps while the box does not show: read once the box
 * shows, for `restore` to put before anything the person typed first, written once typing pauses, and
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
	const read = useMemoizedFn(() => actions.readDraft?.() ?? Promise.resolve(NOTHING));
	const takeReturned = useMemoizedFn(() => actions.takeReturned?.() ?? null);
	const cameBack = useMemoizedFn((message: ConversationReturnedMessage) => returned(message));
	const keep = useMemoizedFn((text: string) => {
		if (actions.writeDraft === undefined) return;
		read()
			.then((saved) => write({ ...saved, text: joinedTexts(text, saved.text) }))
			// A draft that cannot be read is not written over.
			.catch(() => undefined);
	});
	useEffect(() => {
		let shown = true;
		let found = NOTHING;
		read()
			.then((draft) => {
				if (!shown) return;
				found = draft;
				const back = takeReturned();
				const text = back === null || back.unsure ? draft.text : joinedTexts(back.text, draft.text);
				if (text !== '') restore(text);
				if (back !== null) cameBack(back);
			})
			// A draft that cannot be read leaves the box empty, as a new one is.
			.catch(() => undefined)
			.finally(() => {
				if (shown) setKept(found);
			});
		return () => {
			shown = false;
			flush();
		};
	}, [cameBack, flush, read, restore, takeReturned]);
	return { change, drop, keep, kept };
}
