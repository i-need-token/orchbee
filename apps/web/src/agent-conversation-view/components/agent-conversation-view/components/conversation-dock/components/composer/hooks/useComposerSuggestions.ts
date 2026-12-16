import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { ConversationSuggestion } from '../../../../../../../../agent-conversation-model';
import type { ConversationActions } from '../../../../../../../agent-conversation-view-ports';
import type { SuggestionTrigger } from '../utils/composer-text';
import { rankSuggestions, typedInFull } from '../utils/suggestion-ranking';

/** The suggestions received so far for one trigger and query. */
interface ReceivedSuggestions {
	readonly key: string;
	readonly suggestions: readonly ConversationSuggestion[];
	readonly more: boolean;
}

/** The suggestion the person moved to for one trigger and query, by keyboard or pointer. */
interface SuggestionChoice {
	readonly key: string;
	readonly chosen: string;
}

interface ComposerSuggestions {
	/** What the menu answers; null while it does not show. */
	readonly trigger: SuggestionTrigger | null;
	/** The suggestions as ranked, the best first. */
	readonly suggestions: readonly ConversationSuggestion[];
	/** Whether more may still arrive. */
	readonly more: boolean;
	/** The suggestion Enter takes. */
	readonly highlight: ConversationSuggestion | null;
	/** Moves the highlight by `step` places, as the arrow keys do. */
	readonly move: (step: number) => void;
	/** Moves the highlight to a suggestion, as the pointer does. */
	readonly point: (id: string) => void;
	/**
	 * Takes the highlighted suggestion; while more may arrive and the person has not moved, waits for
	 * the name typed in full, or for the last batch.
	 */
	readonly accept: () => void;
	/** Closes the menu until the text before the caret changes. */
	readonly dismiss: () => void;
}

function triggerKey(trigger: SuggestionTrigger | null): string | null {
	return trigger === null ? null : `${trigger.trigger}${String(trigger.start)}:${trigger.query}`;
}

/** The highlighted suggestion: the one the person moved to while it is listed, the best otherwise. */
function highlighted(
	ranked: readonly ConversationSuggestion[],
	chosen: string | null,
): ConversationSuggestion | null {
	return (
		(chosen === null ? undefined : ranked.find(({ id }) => id === chosen)) ?? ranked[0] ?? null
	);
}

/**
 * The files after `@` or the commands after `/` that the Agent suggests, which arrive in batches. The
 * highlight stays on the best name, so a later batch with the name typed in full takes it over, until
 * the person moves it; from then on it stays where they put it.
 */
export function useComposerSuggestions(
	suggest: ConversationActions['suggest'] | undefined,
	trigger: SuggestionTrigger | null,
	take: (trigger: SuggestionTrigger, suggestion: ConversationSuggestion) => void,
): ComposerSuggestions {
	const key = triggerKey(trigger);
	const [received, setReceived] = useState<ReceivedSuggestions | null>(null);
	const [choice, setChoice] = useState<SuggestionChoice | null>(null);
	const [dismissed, setDismissed] = useState<string | null>(null);
	// The trigger the person pressed Enter on before the name they typed in full arrived, which a
	// batch arriving before the next render still answers.
	const accepting = useRef<string | null>(null);
	const shown = received?.key === key ? received : null;
	const chosen = choice?.key === key ? choice.chosen : null;
	const query = trigger?.query ?? '';
	const ranked = useMemo(
		() => (shown === null ? [] : rankSuggestions(shown.suggestions, query)),
		[query, shown],
	);
	const highlight = highlighted(ranked, chosen);
	const settle = useMemoizedFn((next: ReceivedSuggestions) => {
		if (trigger === null || accepting.current !== next.key) return;
		const best = rankSuggestions(next.suggestions, trigger.query)[0];
		const ready = !next.more || (best !== undefined && typedInFull(best, trigger.query));
		if (!ready) return;
		accepting.current = null;
		if (best !== undefined) take(trigger, best);
	});
	const kind = trigger?.trigger ?? null;
	useEffect(() => {
		if (suggest === undefined || key === null || kind === null) return undefined;
		let next: ReceivedSuggestions = { key, more: true, suggestions: [] };
		return suggest(kind, query, (batch) => {
			next = { key, more: batch.more, suggestions: [...next.suggestions, ...batch.suggestions] };
			setReceived(next);
			settle(next);
		});
	}, [key, kind, query, settle, suggest]);
	const move = useMemoizedFn((step: number) => {
		if (key === null || ranked.length === 0) return;
		accepting.current = null;
		const index = highlight === null ? -1 : ranked.indexOf(highlight);
		const target = ranked[(index + step + ranked.length) % ranked.length];
		if (target !== undefined) setChoice({ chosen: target.id, key });
	});
	const point = useMemoizedFn((id: string) => {
		if (key === null || chosen === id) return;
		accepting.current = null;
		setChoice({ chosen: id, key });
	});
	const accept = useMemoizedFn(() => {
		if (trigger === null || key === null) return;
		const waits =
			(shown?.more ?? true) &&
			chosen === null &&
			(highlight === null || !typedInFull(highlight, trigger.query));
		if (waits) accepting.current = key;
		else if (highlight !== null) take(trigger, highlight);
	});
	const dismiss = useMemoizedFn(() => setDismissed(key));
	const open = suggest !== undefined && key !== null && dismissed !== key;
	return {
		accept,
		dismiss,
		highlight,
		more: shown?.more ?? true,
		move,
		point,
		suggestions: ranked,
		trigger: open ? trigger : null,
	};
}
