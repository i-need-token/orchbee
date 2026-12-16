import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { PendingRequest } from '../../../../../../../../agent-conversation-model';
import type { RequestDraft } from '../types/request-draft';
import { draftOf, typedText } from '../utils/request-drafts';

export interface RequestDrafts {
	/** By request id. */
	readonly drafts: ReadonlyMap<string, RequestDraft>;
	/** Changes what the person did with a request that is still asked; one that is not stays gone. */
	readonly change: (requestId: string, change: (draft: RequestDraft) => RequestDraft) => void;
	/** Whether a request is still asked. */
	readonly asked: (requestId: string) => boolean;
}

const NO_DRAFTS: ReadonlyMap<string, RequestDraft> = new Map();

/**
 * What the person did with each request that is asked, kept while it is: the card that shows it may
 * come and go. A request that ends before its answer was sent hands what the person typed into it to
 * the end of the input box's draft, so no words are lost.
 */
export function useRequestDrafts(
	pending: readonly PendingRequest[],
	appendToDraft: (text: string) => void,
): RequestDrafts {
	const [drafts, setDrafts] = useState(NO_DRAFTS);
	const latest = useRef(drafts);
	const askedIds = useRef<ReadonlySet<string>>(new Set());
	useLayoutEffect(() => {
		latest.current = drafts;
	}, [drafts]);
	useLayoutEffect(() => {
		askedIds.current = new Set(pending.map(({ id }) => id));
	}, [pending]);
	useEffect(() => {
		const ended = [...latest.current.keys()].filter((id) => !askedIds.current.has(id));
		if (ended.length === 0) return;
		for (const id of ended) {
			const text = typedText(draftOf(latest.current, id));
			if (text !== null) appendToDraft(text);
		}
		setDrafts((current) => {
			const next = new Map(current);
			for (const id of ended) next.delete(id);
			return next;
		});
	}, [appendToDraft, pending]);
	const asked = useMemoizedFn((requestId: string) => askedIds.current.has(requestId));
	const change = useMemoizedFn(
		(requestId: string, update: (draft: RequestDraft) => RequestDraft) => {
			if (!askedIds.current.has(requestId)) return;
			setDrafts((current) => new Map(current).set(requestId, update(draftOf(current, requestId))));
		},
	);
	return { asked, change, drafts };
}
