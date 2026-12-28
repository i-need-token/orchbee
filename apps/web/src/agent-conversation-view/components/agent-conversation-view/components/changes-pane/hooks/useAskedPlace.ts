import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, type RefObject } from 'react';

import type { TurnChanges } from '../../../../../../agent-conversation-policy';
import type { AskedChanges, ShownChanges } from '../../../../../ShownChanges';

/** How far below the top a file starts, in pixels, that the pane has come to. */
const REACHED = 48;

interface AskedPlace {
	/** Holds the files, whose height changes as they are read and colored. */
	readonly content: RefObject<HTMLDivElement | null>;
	/** Takes any sign that the person moves on by themselves. */
	readonly moved: () => void;
	readonly scrolled: () => void;
}

function sections(room: HTMLElement): readonly HTMLElement[] {
	return [...room.querySelectorAll<HTMLElement>('[data-changed-file]')];
}

/**
 * Brings the place the person asked for to the top of the pane, and keeps it there while what stands
 * above and in it takes its height, until they scroll. Tells the changes which file the pane has come
 * to: the one asked for, and then the one at the top as the person reads on.
 */
export function useAskedPlace(
	room: RefObject<HTMLElement | null>,
	asked: AskedChanges,
	told: TurnChanges,
	changes: ShownChanges,
): AskedPlace {
	const content = useRef<HTMLDivElement>(null);
	const keeps = useRef(true);
	const place = useMemoizedFn(({ change: asks, past, path }: AskedChanges) => {
		const element = room.current;
		if (element === null) return;
		const file = path ?? told.files[0]?.path;
		const section = sections(element).find(({ dataset }) => dataset['changedFile'] === file);
		if (section === undefined) return;
		// The first change stands right under the file's name, which stays above any other.
		const change =
			asks === null || asks === 0 ? null : section.querySelector(`[data-change="${String(asks)}"]`);
		const name = section.firstElementChild?.getBoundingClientRect().height ?? 0;
		const top = (change ?? section).getBoundingClientRect().top - (change === null ? 0 : name);
		element.scrollTop += top + past - element.getBoundingClientRect().top;
	});
	const arrive = useMemoizedFn((at: AskedChanges) => {
		keeps.current = true;
		place(at);
		changes.see(at.path ?? told.files[0]?.path ?? null, null);
	});
	// Only a new request moves the pane, not a turn that goes on.
	useLayoutEffect(() => arrive(asked), [arrive, asked]);
	useLayoutEffect(() => {
		const element = content.current;
		if (element === null) return undefined;
		const observer = new ResizeObserver(() => {
			if (keeps.current) place(asked);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [asked, place]);
	const moved = useMemoizedFn(() => {
		keeps.current = false;
	});
	const scrolled = useMemoizedFn(() => {
		const element = room.current;
		if (element === null || keeps.current) return;
		const { top } = element.getBoundingClientRect();
		let past = 0;
		let reached: string | null = null;
		for (const section of sections(element)) {
			const start = section.getBoundingClientRect().top;
			if (reached !== null && start > top + REACHED) break;
			past = top - start;
			reached = section.dataset['changedFile'] ?? null;
		}
		changes.see(reached, past);
	});
	return { content, moved, scrolled };
}
