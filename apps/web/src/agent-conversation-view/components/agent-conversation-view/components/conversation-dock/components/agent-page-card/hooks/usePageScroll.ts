import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, type RefObject } from 'react';

import type { AgentPage } from '../../../../../../../../agent-conversation-model';

export interface PageScroll {
	readonly body: RefObject<HTMLDivElement | null>;
	/** The person asked for the rows before or after those that show, which then show from the first. */
	readonly turn: () => void;
}

/** How close to its end what a page shows still counts as read to the end, in pixels. */
const NEAR_END = 8;

/** The choice whose options show, by its place among the rows; null while none is open. */
function openedAt({ rows }: AgentPage): number | null {
	const first = rows.findIndex(({ nested }) => nested);
	return first === -1 ? null : first;
}

/**
 * Where a page's rows are scrolled to: another page shows from its start, or where its mark stands,
 * a choice that opens shows what it offers, and what a background task prints stays in sight at its
 * end as it comes, until the person scrolls away from there.
 */
export function usePageScroll(page: AgentPage): PageScroll {
	const body = useRef<HTMLDivElement>(null);
	const last = useRef<AgentPage | null>(null);
	const turned = useRef(false);
	/** How far down the end of what showed was, when the person last scrolled or it last changed. */
	const atEnd = useRef(false);
	const turn = useMemoizedFn(() => {
		turned.current = true;
	});
	useLayoutEffect(() => {
		const element = body.current;
		if (element === null) return undefined;
		const note = (): void => {
			atEnd.current = element.scrollTop + element.clientHeight >= element.scrollHeight - NEAR_END;
		};
		element.addEventListener('scroll', note);
		return () => element.removeEventListener('scroll', note);
	}, []);
	useLayoutEffect(() => {
		const element = body.current;
		const before = last.current;
		last.current = page;
		if (element === null) return;
		const prints = page.title === 'Task Details';
		if (before?.title !== page.title && page.title !== '') {
			turned.current = false;
			element.scrollTop = prints ? element.scrollHeight : 0;
			if (!prints) {
				element.querySelector('[data-page-marked]')?.scrollIntoView({ block: 'nearest' });
			}
			atEnd.current = prints;
		} else if (turned.current && before?.window?.first !== page.window?.first) {
			turned.current = false;
			element.scrollTop = 0;
		} else if (before !== null && openedAt(page) !== null && openedAt(before) !== openedAt(page)) {
			element.querySelector('[data-page-marked]')?.scrollIntoView({ block: 'nearest' });
		} else if (prints && atEnd.current) element.scrollTop = element.scrollHeight;
	}, [page]);
	return { body, turn };
}
