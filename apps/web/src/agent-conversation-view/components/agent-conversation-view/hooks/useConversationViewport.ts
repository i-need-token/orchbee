import { useLayoutEffect, useReducer, useSyncExternalStore, type RefObject } from 'react';

import type { ConversationRow } from '../../../../agent-conversation-policy';
import type { ConversationRowsView, ConversationViewport } from '../../../ConversationViewport';

/**
 * What a conversation's list draws, which settles each time it is drawn: the rows drawn are
 * measured, and the list scrolled to keep what shows in its place, before the browser paints.
 */
export function useConversationViewport(
	listReference: RefObject<HTMLElement | null>,
	viewport: ConversationViewport,
	rows: readonly ConversationRow[],
): ConversationRowsView {
	const view = useSyncExternalStore(viewport.subscribe, () => viewport.viewOf(rows));
	const [, redraw] = useReducer((count: number) => count + 1, 0);
	useLayoutEffect(() => {
		const list = listReference.current;
		return list === null ? undefined : viewport.attach(list);
	}, [listReference, viewport]);
	useLayoutEffect(() => {
		viewport.settle();
		if (viewport.viewOf(rows) !== view) redraw();
	}, [rows, view, viewport]);
	return view;
}
