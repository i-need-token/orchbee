import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

import type {
	AgentPage,
	AgentPageChoice,
	AgentPageStep,
} from '../../../../../../../../agent-conversation-model';
import type { RewindLoss, RewoundFiles } from '../../../../../../../../agent-conversation-policy';

interface AskedRewind {
	readonly loss: RewindLoss;
	readonly page: string;
	readonly row: AgentPageChoice;
	readonly step: AgentPageStep;
}

export interface PageRewind {
	/** What the person is asked before the conversation goes back; null for nothing. */
	readonly asked: { readonly loss: RewindLoss; readonly message: string } | null;
	/** Does a step at once, or asks first where the conversation would go back past changed files. */
	readonly take: (step: AgentPageStep) => void;
	/** Goes back with the files or without them, or, for null, not at all. */
	readonly answer: (files: RewoundFiles | null) => void;
}

/** What a step takes back besides the conversation; null for one that goes back past nothing. */
export type RewindLossOf = (page: AgentPage, row: AgentPageChoice) => RewindLoss | null;

const CUT = /\.{3}$/u;

/**
 * The question before the conversation goes back to a message after which the Agent changed files,
 * which the Agent itself does not ask. Focus moves into it from the row the person pressed, and back
 * to that row where they think better of it. A page that has made way for another asks nothing.
 */
export function usePageRewind(
	page: AgentPage,
	/** What holds the page's rows, and the question in their place. */
	body: RefObject<HTMLElement | null>,
	lossOf: RewindLossOf,
	run: (step: AgentPageStep) => void,
): PageRewind {
	const [asked, setAsked] = useState<AskedRewind | null>(null);
	/** Which of the rows' buttons the person pressed; null once focus is back on it. */
	const pressed = useRef<number | null>(null);
	const stands =
		asked !== null &&
		asked.page === page.title &&
		page.rows.some(({ kind, text }) => kind === 'choice' && text === asked.row.text);
	const buttons = useMemoizedFn((): HTMLElement[] => [
		...(body.current?.querySelectorAll<HTMLElement>('[data-page-stop]') ?? []),
	]);
	useLayoutEffect(() => {
		if (stands) body.current?.querySelector<HTMLElement>('[data-page-ask]')?.focus();
		else if (pressed.current !== null) {
			buttons()[pressed.current]?.focus();
			pressed.current = null;
		}
	}, [body, buttons, stands]);
	const take = useMemoizedFn((step: AgentPageStep) => {
		const row = step.kind === 'press' ? step.row : null;
		const loss = row === null ? null : lossOf(page, row);
		if (row === null || loss === null) {
			run(step);
			return;
		}
		pressed.current = buttons().findIndex((button) => button === document.activeElement);
		setAsked({ loss, page: page.title, row, step });
	});
	const answer = useMemoizedFn((files: RewoundFiles | null) => {
		if (asked === null) return;
		if (files === null) setAsked(null);
		else if (files === 'stay') run({ kind: 'go-back', page: asked.page, row: asked.row });
		else run(asked.step);
	});
	return {
		answer,
		asked: stands ? { loss: asked.loss, message: asked.row.text.replace(CUT, '…') } : null,
		take,
	};
}
