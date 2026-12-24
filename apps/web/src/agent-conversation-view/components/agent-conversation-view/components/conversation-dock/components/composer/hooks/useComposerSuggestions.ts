import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { ConversationSuggestion } from '../../../../../../../../agent-conversation-model';
import type { ConversationActions } from '../../../../../../../agent-conversation-view-ports';
import type { SuggestionTrigger } from '../utils/composer-text';
import {
	inSections,
	rankSuggestions,
	startsAsTyped,
	typedInFull,
} from '../utils/suggestion-ranking';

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
	/** The suggestion Enter takes; null where Enter sends what the box holds. */
	readonly highlight: ConversationSuggestion | null;
	/** Moves the highlight by `step` places, as the arrow keys do. */
	readonly move: (step: number) => void;
	/** Moves the highlight to a suggestion, as the pointer does. */
	readonly point: (id: string) => void;
	/**
	 * Takes the highlighted suggestion, or the best where none is; while more may arrive and the person
	 * has not moved, waits for the name typed in full, or for the last batch, and where that brings
	 * none to take does what the key does without the menu, `otherwise`.
	 */
	readonly accept: (otherwise: () => void) => void;
	/** Closes the menu until the text before the caret changes. */
	readonly dismiss: () => void;
}

const NONE: readonly ConversationSuggestion[] = [];

function triggerKey(trigger: SuggestionTrigger | null): string | null {
	return trigger === null ? null : `${trigger.trigger}${String(trigger.start)}:${trigger.query}`;
}

/**
 * `first`, then those of `rest` whose names `first` does not have. One the menu lists goes before one
 * it leaves out, as a command of the person's own that is called like another name of the Agent's.
 */
function merged(
	first: readonly ConversationSuggestion[],
	rest: readonly ConversationSuggestion[],
): readonly ConversationSuggestion[] {
	if (rest.length === 0) return first;
	const named = ({ kind, name }: ConversationSuggestion): string => `${kind}:${name}`;
	const listed = new Set(rest.filter(({ typedOnly }) => typedOnly !== true).map(named));
	const kept = first.filter((one) => one.typedOnly !== true || !listed.has(named(one)));
	const names = new Set(kept.map(named));
	return [...kept, ...rest.filter((one) => !names.has(named(one)))];
}

/**
 * The highlighted suggestion: the one the person moved to while it is listed, the best otherwise. A
 * command that has what they typed only further on in its name waits for them to move there, as they
 * may mean one of the Agent's that is not listed, which then goes as they typed it.
 */
function highlighted(
	ranked: readonly ConversationSuggestion[],
	chosen: string | null,
	query: string,
): ConversationSuggestion | null {
	const moved = chosen === null ? undefined : ranked.find(({ id }) => id === chosen);
	const best = moved ?? ranked[0];
	if (best === undefined) return null;
	const waits = moved === undefined && best.kind === 'command' && !startsAsTyped(best, query);
	return waits ? null : best;
}

/**
 * The files after `@` or the commands after `/` that the Agent suggests, which arrive in batches, the
 * commands the conversation does itself first. With nothing typed after the `/`, the commands come in
 * the menu's sections, those used lately first. The highlight stays on the best name, so a later
 * batch with the name typed in full takes it over, until the person moves it; from then on it stays
 * where they put it.
 */
export function useComposerSuggestions(
	suggest: ConversationActions['suggest'] | undefined,
	trigger: SuggestionTrigger | null,
	take: (trigger: SuggestionTrigger, suggestion: ConversationSuggestion) => void,
	/** The commands the conversation does itself, which no source needs to answer. */
	own: readonly ConversationSuggestion[],
	/** The names of the commands used lately, the latest first. */
	recent: readonly string[],
): ComposerSuggestions {
	const key = triggerKey(trigger);
	const [received, setReceived] = useState<ReceivedSuggestions | null>(null);
	const [choice, setChoice] = useState<SuggestionChoice | null>(null);
	const [dismissed, setDismissed] = useState<string | null>(null);
	// The trigger the person pressed Enter on before the name they typed in full arrived, which a
	// batch arriving before the next render still answers, and what the key does where none comes.
	const accepting = useRef<{ readonly key: string; readonly otherwise: () => void } | null>(null);
	const kind = trigger?.trigger ?? null;
	const local = kind === '/' ? own : NONE;
	const asked = suggest !== undefined;
	const shown = useMemo(
		(): ReceivedSuggestions =>
			received?.key === key ? received : { key: key ?? '', more: asked, suggestions: NONE },
		[asked, key, received],
	);
	const chosen = choice?.key === key ? choice.chosen : null;
	const query = trigger?.query ?? '';
	const all = useMemo(() => {
		const listed = merged(local, shown.suggestions);
		return kind === '/' && query === '' ? inSections(listed, recent) : listed;
	}, [kind, local, query, recent, shown]);
	const ranked = useMemo(() => rankSuggestions(all, query, shown.more), [all, query, shown.more]);
	const highlight = highlighted(ranked, chosen, query);
	const settle = useMemoizedFn((next: ReceivedSuggestions) => {
		const waiting = accepting.current;
		if (trigger === null || waiting?.key !== next.key) return;
		const listed = rankSuggestions(merged(local, next.suggestions), trigger.query, next.more);
		const best = highlighted(listed, null, trigger.query);
		const ready = !next.more || (best !== null && typedInFull(best, trigger.query));
		if (!ready) return;
		accepting.current = null;
		if (best === null) waiting.otherwise();
		else take(trigger, best);
	});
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
	const accept = useMemoizedFn((otherwise: () => void) => {
		if (trigger === null || key === null) return;
		const waits =
			shown.more &&
			chosen === null &&
			(highlight === null || !typedInFull(highlight, trigger.query));
		const best = highlight ?? ranked[0];
		if (waits) accepting.current = { key, otherwise };
		else if (best !== undefined) take(trigger, best);
	});
	const dismiss = useMemoizedFn(() => setDismissed(key));
	const open = (asked || local.length > 0) && key !== null && dismissed !== key;
	return {
		accept,
		dismiss,
		highlight,
		more: shown.more,
		move,
		point,
		suggestions: ranked,
		trigger: open ? trigger : null,
	};
}
