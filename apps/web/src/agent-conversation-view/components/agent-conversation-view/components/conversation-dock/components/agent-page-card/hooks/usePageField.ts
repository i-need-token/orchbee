import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, useState } from 'react';

import type { AgentPage, AgentPageStep } from '../../../../../../../../agent-conversation-model';

/** The field of a page as the person types in it, ahead of the Agent's own. */
export interface PageFieldText {
	readonly text: string;
	readonly change: (text: string) => void;
	/** The step that gives the Agent what the person typed; none where it has that. */
	readonly unsent: () => AgentPageStep[];
	/** Searches for what the person typed at once, rather than once they pause. */
	readonly search: () => void;
}

/** How long the person pauses before the Agent searches for what they typed. */
const PAUSE_MS = 300;

/** A field of the page: a form shows one of its fields at a time, each under its own name. */
function fieldKey({ field, title }: AgentPage): string {
	return field === null || field.search ? title : `${title}\n${field.hint ?? ''}`;
}

/**
 * What a page's field holds, as the person typed it, until the Agent's own holds that; from then on
 * it follows the Agent's. A search goes to the Agent once the person pauses.
 */
export function usePageField(
	page: AgentPage,
	run: (...steps: AgentPageStep[]) => void,
): PageFieldText {
	const [typed, setTyped] = useState<{ readonly key: string; readonly text: string } | null>(null);
	const pause = useRef<number | null>(null);
	const { field, title } = page;
	const key = fieldKey(page);
	if (typed !== null && (typed.key !== key || typed.text === field?.text)) setTyped(null);
	const text = typed?.key === key ? typed.text : (field?.text ?? '');
	const unsent = useMemoizedFn((): AgentPageStep[] =>
		field?.fillable === true && text !== field.text
			? [{ field: null, kind: 'fill', page: title, text }]
			: [],
	);
	const endPause = useMemoizedFn(() => {
		if (pause.current !== null) window.clearTimeout(pause.current);
		pause.current = null;
	});
	const search = useMemoizedFn(() => {
		endPause();
		run(...unsent());
	});
	const change = useMemoizedFn((next: string) => {
		setTyped({ key, text: next });
		if (field?.search !== true) return;
		endPause();
		pause.current = window.setTimeout(search, PAUSE_MS);
	});
	useEffect(() => endPause, [endPause]);
	return { change, search, text, unsent };
}
