import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, useState } from 'react';

import type {
	ConversationActions,
	ConversationReturnedMessage,
} from '../../../../../../../agent-conversation-view-ports';
import { joinBefore } from '../utils/composer-text';

/** How long typing pauses before the input box writes its draft. */
const WRITE_DELAY_MS = 400;

interface ComposerDraft {
	/** Whether what the conversation kept is in the box, before which nothing else goes into it. */
	readonly read: boolean;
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
 * written at once when the box goes, so switching away and back keeps it. A message that came back
 * before the box showed goes before the draft, but for one that may have gone all the same, which only
 * `returned` hears of.
 */
export function useComposerDraft(
	actions: Pick<Partial<ConversationActions>, 'readDraft' | 'takeReturned' | 'writeDraft'>,
	restore: (text: string) => void,
	returned: (message: ConversationReturnedMessage) => void,
): ComposerDraft {
	const [isRead, setIsRead] = useState(false);
	const waiting = useRef<{ readonly timer: number; readonly text: string } | null>(null);
	const write = useMemoizedFn((text: string) => {
		// A draft that is not kept has nothing to say to the person, who still has the text.
		actions.writeDraft?.(text).catch(() => undefined);
	});
	const drop = useMemoizedFn(() => {
		if (waiting.current !== null) window.clearTimeout(waiting.current.timer);
		waiting.current = null;
	});
	const flush = useMemoizedFn(() => {
		const pending = waiting.current;
		drop();
		if (pending !== null) write(pending.text);
	});
	const change = useMemoizedFn((text: string) => {
		if (actions.writeDraft === undefined) return;
		drop();
		waiting.current = {
			text,
			timer: window.setTimeout(() => {
				waiting.current = null;
				write(text);
			}, WRITE_DELAY_MS),
		};
	});
	const read = useMemoizedFn(() => actions.readDraft?.() ?? Promise.resolve(''));
	const takeReturned = useMemoizedFn(() => actions.takeReturned?.() ?? null);
	const cameBack = useMemoizedFn((message: ConversationReturnedMessage) => returned(message));
	const keep = useMemoizedFn((text: string) => {
		if (actions.writeDraft === undefined) return;
		read()
			.then((saved) => write(joinBefore(text, saved)))
			// A draft that cannot be read is not written over.
			.catch(() => undefined);
	});
	useEffect(() => {
		let shown = true;
		read()
			.then((text) => {
				if (!shown) return;
				const back = takeReturned();
				const kept = back === null || back.unsure ? text : joinBefore(back.text, text);
				if (kept !== '') restore(kept);
				if (back !== null) cameBack(back);
			})
			// A draft that cannot be read leaves the box empty, as a new one is.
			.catch(() => undefined)
			.finally(() => {
				if (shown) setIsRead(true);
			});
		return () => {
			shown = false;
			flush();
		};
	}, [cameBack, flush, read, restore, takeReturned]);
	return { change, drop, keep, read: isRead };
}
