import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useState } from 'react';

import type { ConversationRow } from '../../../../agent-conversation-policy';
import type { ConversationListPlace, ConversationViewport } from '../../../ConversationViewport';

/** How long a row someone jumped to stands out, in milliseconds. */
const FLASH_MS = 1500;

/** The row someone just jumped to; each jump has its own serial, even to the same row. */
interface Flash {
	readonly key: string;
	readonly serial: number;
}

/** Where the list showed before the jumps, and how far the person had scrolled by then. */
interface Back {
	readonly place: ConversationListPlace;
	readonly travelled: number;
}

/** Jumps within a conversation, and the way back from them. */
interface ConversationJumps {
	/** Whether there is a way back to where the list showed before the person jumped. */
	readonly canGoBack: boolean;
	/** The row someone just jumped to, which stands out a moment; null for none. */
	readonly flashed: string | null;
	/** Jumps to the row `key` through `go`, which brings it into sight, and marks it. */
	readonly jump: (key: string, go: () => void) => void;
	/** Marks the row `key` where it stands, in sight already. */
	readonly mark: (key: string) => void;
	/** Keeps the way back to where the list shows, before a jump that marks its own target. */
	readonly keepBack: () => void;
	/** Goes back to where the list showed before the jumps. */
	readonly goBack: () => void;
	/** Forgets the way back, as once the person sends a message. */
	readonly forgetBack: () => void;
	/** Jumps to the person's message before or after the one in sight. */
	readonly toMessage: (direction: 'next' | 'previous') => void;
}

/**
 * Jumps to a row bring it into sight and mark it a moment; the way back keeps where the list showed
 * before the first of a run of jumps, until the person scrolls more than a screen themselves.
 */
export function useConversationJumps(
	viewport: ConversationViewport,
	rows: readonly ConversationRow[],
): ConversationJumps {
	const [back, setBack] = useState<Back | null>(null);
	const [flash, setFlash] = useState<Flash | null>(null);
	useEffect(() => {
		if (flash === null) return undefined;
		const timer = setTimeout(() => setFlash(null), FLASH_MS);
		return () => clearTimeout(timer);
	}, [flash]);
	useEffect(() => {
		if (back === null) return undefined;
		return viewport.subscribe(() => {
			if (viewport.travelled - back.travelled > viewport.screen) setBack(null);
		});
	}, [back, viewport]);
	const keepBack = useMemoizedFn(() => {
		if (back === null) setBack({ place: viewport.place(), travelled: viewport.travelled });
	});
	const mark = useMemoizedFn((key: string) => setFlash({ key, serial: (flash?.serial ?? 0) + 1 }));
	const jump = useMemoizedFn((key: string, go: () => void) => {
		keepBack();
		go();
		mark(key);
	});
	const goBack = useMemoizedFn(() => {
		if (back === null) return;
		viewport.restore(back.place);
		setBack(null);
	});
	const forgetBack = useMemoizedFn(() => setBack(null));
	const toMessage = useMemoizedFn((direction: 'next' | 'previous') => {
		const at = viewport.atRevealLine();
		if (at < 0) return;
		const step = direction === 'next' ? 1 : -1;
		for (let index = at + step; index >= 0 && index < rows.length; index += step) {
			const row = rows[index];
			if (row?.kind !== 'message') continue;
			jump(row.key, () => viewport.reveal(row.key));
			return;
		}
	});
	return {
		canGoBack: back !== null,
		flashed: flash?.key ?? null,
		forgetBack,
		goBack,
		jump,
		keepBack,
		mark,
		toMessage,
	};
}
