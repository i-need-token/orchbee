import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

import type { TurnChanges } from '../../../../../../agent-conversation-policy';
import type { AskedChanges } from '../../../../../ShownChanges';

/** How far below the top a file starts, in pixels, that the person has come to. */
const REACHED = 48;

/** Where in the changes the person is, and how they go on. */
interface AskedPlace {
	/** The place asked for last. */
	readonly asked: AskedChanges;
	/** Holds the files, whose height changes as they are read and colored. */
	readonly content: RefObject<HTMLDivElement | null>;
	readonly goTo: (path: string) => void;
	/** Takes any sign that the person moves on by themselves. */
	readonly moved: () => void;
	/** Goes to the file before or after the one at the top; nowhere past the first and the last. */
	readonly step: (direction: 'next' | 'previous') => void;
}

function sections(content: HTMLElement): readonly HTMLElement[] {
	return [...content.querySelectorAll<HTMLElement>('[data-changed-file]')];
}

/** How far below the top of all the files a part of them starts, however the window is drawn. */
function startOf(part: HTMLElement, content: HTMLElement): number {
	return part.offsetTop - content.offsetTop;
}

/** The file at the top of what scrolls, by its path; null for none. */
function fileAtTop(room: HTMLElement, content: HTMLElement): string | null {
	let reached: string | null = null;
	for (const section of sections(content)) {
		if (reached !== null && startOf(section, content) > room.scrollTop + REACHED) break;
		reached = section.dataset['changedFile'] ?? null;
	}
	return reached;
}

/**
 * Brings the place the person asked for, `opened` at first, to the top of the part `room` that
 * scrolls, and keeps it there while what stands above and in it takes its height, until they scroll.
 */
export function useAskedPlace(
	room: RefObject<HTMLElement | null>,
	opened: AskedChanges,
	{ files }: TurnChanges,
): AskedPlace {
	const [asked, setAsked] = useState(opened);
	const content = useRef<HTMLDivElement>(null);
	const keeps = useRef(true);
	const place = useMemoizedFn(({ change: asks, path }: AskedChanges) => {
		const scrolls = room.current;
		const all = content.current;
		if (scrolls === null || all === null) return;
		const file = path ?? files[0]?.path;
		const section = sections(all).find(({ dataset }) => dataset['changedFile'] === file);
		if (section === undefined) return;
		// The first change stands right under the file's name, which stays above any other.
		const change =
			asks === null || asks === 0
				? null
				: section.querySelector<HTMLElement>(`[data-change="${String(asks)}"]`);
		const name = section.querySelector<HTMLElement>('[data-changed-file-name]');
		scrolls.scrollTop =
			change === null
				? startOf(section, all)
				: startOf(change, all) - (name === null ? 0 : name.offsetHeight);
	});
	// Only the person moves it, not a turn that goes on.
	useLayoutEffect(() => {
		keeps.current = true;
		place(asked);
	}, [asked, place]);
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
	const goTo = useMemoizedFn((path: string) => setAsked({ change: null, path }));
	const step = useMemoizedFn((direction: 'next' | 'previous') => {
		if (room.current === null || content.current === null) return;
		const reached = fileAtTop(room.current, content.current);
		const at = files.findIndex(({ path }) => path === reached);
		const file = at < 0 ? undefined : files[at + (direction === 'next' ? 1 : -1)];
		if (file !== undefined) goTo(file.path);
	});
	return { asked, content, goTo, moved, step };
}
