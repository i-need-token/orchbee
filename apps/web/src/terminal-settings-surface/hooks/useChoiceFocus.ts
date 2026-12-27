import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type FocusEvent, type KeyboardEvent } from 'react';

interface ChoiceFocus {
	readonly onBlur: (event: FocusEvent<HTMLElement>) => void;
	readonly onFocus: (event: FocusEvent<HTMLElement>) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
	/** The choice Tab enters the group at; every other one is out of the Tab order. */
	readonly stop: string | undefined;
}

/**
 * The keys of a group of radios that fill as many rows as the width asks for: ← and → move to the
 * neighbor, ↑ and ↓ to the choice above and below, Home and End to the ends. They move the focus
 * alone, so that passing a choice takes nothing; Enter or Space takes the one in focus, as a press
 * does. Tab enters the group at its taken choice and leaves it whole. `choices` names the radios in
 * their order on the page.
 */
export function useChoiceFocus(choices: readonly string[], taken: string | null): ChoiceFocus {
	const [focused, setFocused] = useState<string | null>(null);
	return {
		onBlur: useMemoizedFn((event) => {
			const next = event.relatedTarget;
			if (!(next instanceof Node) || !event.currentTarget.contains(next)) setFocused(null);
		}),
		onFocus: useMemoizedFn((event) => {
			const index = radios(event.currentTarget).findIndex((radio) => radio === event.target);
			setFocused(choices[index] ?? null);
		}),
		onKeyDown: useMemoizedFn((event) => {
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			const all = radios(event.currentTarget);
			const current = all.findIndex((radio) => radio === event.target);
			const from = all[current];
			if (from === undefined) return;
			let next: HTMLElement | undefined;
			switch (event.key) {
				case 'ArrowLeft':
					next = all[current - 1];
					break;
				case 'ArrowRight':
					next = all[current + 1];
					break;
				case 'ArrowUp':
					next = inNextRow(all, from, -1);
					break;
				case 'ArrowDown':
					next = inNextRow(all, from, 1);
					break;
				case 'Home':
					next = all[0];
					break;
				case 'End':
					next = all.at(-1);
					break;
				default:
					return;
			}
			event.preventDefault();
			next?.focus();
		}),
		stop: focused ?? (taken !== null && choices.includes(taken) ? taken : choices[0]),
	};
}

function radios(group: HTMLElement): readonly HTMLElement[] {
	return [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
}

/** The radio of the nearest row above (-1) or below (1) that stands closest to `from`'s column. */
function inNextRow(
	all: readonly HTMLElement[],
	from: HTMLElement,
	direction: -1 | 1,
): HTMLElement | undefined {
	const start = from.getBoundingClientRect();
	let nearest: {
		readonly away: number;
		readonly aside: number;
		readonly radio: HTMLElement;
	} | null = null;
	for (const radio of all) {
		const { left, top } = radio.getBoundingClientRect();
		const away = Math.round((top - start.top) * direction);
		const aside = Math.abs(left - start.left);
		if (away <= 0) continue;
		if (
			nearest === null ||
			away < nearest.away ||
			(away === nearest.away && aside < nearest.aside)
		) {
			nearest = { aside, away, radio };
		}
	}
	return nearest?.radio;
}
