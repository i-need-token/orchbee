import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardEvent } from 'react';

/**
 * The keys of a group of choices laid out in rows: ← and → move to the neighbor, ↑ and ↓ to the
 * choice above and below, Home and End to the ends, and the choice a key reaches is taken at once,
 * as a radio group takes it. Tab enters the group at its taken choice and leaves it whole.
 */
export function useChoiceKeys(columns: number): (event: KeyboardEvent<HTMLElement>) => void {
	return useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const choices = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
		const current = choices.findIndex((choice) => choice === event.target);
		if (current < 0) return;
		let next: number;
		switch (event.key) {
			case 'ArrowLeft':
				next = current - 1;
				break;
			case 'ArrowRight':
				next = current + 1;
				break;
			case 'ArrowUp':
				next = current - columns;
				break;
			case 'ArrowDown':
				next = current + columns;
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = choices.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		const choice = choices[next];
		if (choice === undefined) return;
		choice.focus();
		choice.click();
	});
}
