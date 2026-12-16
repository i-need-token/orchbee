import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef } from 'react';

import type { ConversationActions } from '../../../../../../../agent-conversation-view-ports';

/** How long typing pauses before the input box writes its draft to the Agent's. */
const WRITE_DELAY_MS = 400;

interface ComposerDraft {
	/** Writes `text` to the Agent's draft once typing pauses. */
	readonly change: (text: string) => void;
	/** Drops a write still waiting, as for text just sent, which leaves the Agent's own box empty. */
	readonly drop: () => void;
}

/**
 * The input box's draft, which is the Agent's own: read once the box shows, unless the person typed
 * first, written once typing pauses, and written at once when the box goes, so switching away and back
 * keeps it.
 */
export function useComposerDraft(
	actions: Pick<Partial<ConversationActions>, 'readDraft' | 'writeDraft'>,
	restore: (text: string) => void,
): ComposerDraft {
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
	useEffect(() => {
		let shown = true;
		read()
			.then((text) => {
				if (shown && text !== '') restore(text);
			})
			// A draft that cannot be read leaves the box empty, as a new one is.
			.catch(() => undefined);
		return () => {
			shown = false;
			flush();
		};
	}, [flush, read, restore]);
	return { change, drop };
}
