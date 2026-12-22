import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, useState } from 'react';

import type { AgentPageStep } from '../../../../../../../../agent-conversation-model';
import type { ConversationActions } from '../../../../../../../agent-conversation-view-ports';

/** Why what the person did last on a page is not done, or not known to be. */
export type PageTrouble =
	| { readonly kind: 'failed'; readonly reason: string | null }
	| { readonly kind: 'unconfirmed' };

export interface PageSteps {
	/** What is under way; null for nothing. */
	readonly running: AgentPageStep | null;
	/** Whether that takes long enough to say so. */
	readonly slow: boolean;
	readonly trouble: PageTrouble | null;
	/** The title of the page the person last did something on, as the Agent showed it; null for none. */
	readonly stepped: string | null;
	/** Does the steps one after another, once those before them are done; the first that fails ends them. */
	readonly run: (...steps: AgentPageStep[]) => void;
}

/** How long a step may take before the page says that it is under way. */
const SLOW_MS = 400;

function sameStep(one: AgentPageStep, other: AgentPageStep): boolean {
	if (one.kind === 'press' && other.kind === 'press') {
		return (
			one.key === other.key &&
			one.page === other.page &&
			one.row?.text === other.row?.text &&
			one.row?.above === other.row?.above
		);
	}
	if (one.kind === 'tab' && other.kind === 'tab') {
		return one.page === other.page && one.tab === other.tab;
	}
	// While the conversation goes back, going back again would go further than the person asked.
	return one.kind === other.kind && one.kind !== 'fill';
}

/**
 * What the person does on a page of the Agent's, a step at a time, as the Agent takes it. A second
 * press on what is already under way counts as one, and a step for a page that has made way for
 * another one since is dropped without a word: the page that shows is what the person sees.
 */
export function usePageSteps(act: ConversationActions['actOnPage'], title: string): PageSteps {
	const [running, setRunning] = useState<AgentPageStep | null>(null);
	const [slow, setSlow] = useState(false);
	const [stepped, setStepped] = useState<string | null>(null);
	const [trouble, setTrouble] = useState<PageTrouble | null>(null);
	const waiting = useRef<readonly AgentPageStep[]>([]);
	const last = useRef(Promise.resolve());
	const settle = useMemoizedFn((step: AgentPageStep, failed: PageTrouble | null) => {
		waiting.current = waiting.current.filter((one) => one !== step);
		setRunning(waiting.current[0] ?? null);
		if (failed !== null && (step.kind === 'close' || step.page === title)) setTrouble(failed);
	});
	const run = useMemoizedFn((...steps: AgentPageStep[]) => {
		const asked = steps.at(-1);
		if (asked === undefined || waiting.current.some((step) => sameStep(step, asked))) return;
		waiting.current = [...waiting.current, ...steps];
		setRunning(waiting.current[0] ?? null);
		setStepped(title);
		setTrouble(null);
		let ended = false;
		for (const step of steps) {
			last.current = last.current.then(async () => {
				if (ended) {
					settle(step, null);
					return;
				}
				const result = await act(step).catch(() => ({ kind: 'failed', reason: null }) as const);
				ended = result.kind !== 'done';
				settle(step, result.kind === 'done' ? null : result);
			});
		}
	});
	const busy = running !== null;
	useEffect(() => {
		if (!busy) return undefined;
		const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
		return () => {
			window.clearTimeout(timer);
			setSlow(false);
		};
	}, [busy]);
	return { run, running, slow, stepped, trouble };
}
