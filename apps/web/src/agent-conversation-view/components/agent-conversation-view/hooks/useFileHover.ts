import { useEffect, type RefObject } from 'react';

import { markdownLinkRange, markdownLinkTarget } from '../../../../markdown-preview';
import type { AgentConversationViewPorts } from '../../../agent-conversation-view-ports';
import { linkPieceAt } from '../utils/linkPieceAt';

/** A link to a file, which carries the address the application opens it by. */
const FILE_LINK = '[data-file-link]';

/** The link rested on, by what, and what ends that. */
interface RestedLink {
	readonly by: 'keys' | 'pointer';
	readonly leave: () => void;
	readonly link: HTMLElement;
}

/**
 * Tells the application which link to a file the pointer went to, or the person by Tab, wherever in
 * the view it stands, and when they are off it, for a look into the file. A finger rests on none, and
 * neither does a pointer that drags or that a link only came under as the conversation moved.
 */
export function useFileHover(
	frame: RefObject<HTMLElement | null>,
	{ hoverFile, openLink }: Pick<AgentConversationViewPorts, 'hoverFile' | 'openLink'>,
): void {
	useEffect(() => {
		const root = frame.current;
		if (root === null || hoverFile === undefined) return undefined;
		let rested: RestedLink | null = null;
		/** Whether Tab was the last key, which is how the keys go to a link rather than come back to it. */
		let tabbed = false;
		let turn = 0;
		const leave = (): void => {
			cancelAnimationFrame(turn);
			rested?.leave();
			rested = null;
		};
		const rest = (link: HTMLElement, pointer: PointerEvent | null): void => {
			leave();
			const address = link.dataset['fileLink'] ?? '';
			const target = markdownLinkTarget(address);
			const piece = linkPieceAt(
				link,
				pointer === null ? null : { x: pointer.clientX, y: pointer.clientY },
			);
			if (target.kind !== 'path' || piece === null) return;
			const range = markdownLinkRange(target.fragment);
			const { bottom, top } = link.getBoundingClientRect();
			const by = pointer === null ? 'keys' : 'pointer';
			rested = {
				by,
				leave: hoverFile({
					box: { bottom, left: piece.left, right: piece.right, top },
					by,
					inside: link,
					lines: range === null ? null : { from: range.startLineNumber, to: range.endLineNumber },
					open: () => openLink(address),
					path: target.path,
					pointerX: pointer?.clientX ?? null,
				}),
				link,
			};
		};
		const listening = new AbortController();
		const { signal } = listening;
		root.addEventListener(
			'pointermove',
			(event) => {
				const { buttons, pointerType, target } = event;
				if (pointerType === 'touch') return;
				const link = target instanceof Element ? target.closest<HTMLElement>(FILE_LINK) : null;
				if (link !== null && link === rested?.link) return;
				if (link !== null && buttons === 0) rest(link, event);
				else if (rested?.by === 'pointer') leave();
			},
			{ passive: true, signal },
		);
		root.addEventListener(
			'pointerout',
			({ relatedTarget }) => {
				if (rested?.by !== 'pointer') return;
				if (relatedTarget instanceof Node && rested.link.contains(relatedTarget)) return;
				leave();
			},
			{ signal },
		);
		const onKeyDown = ({ key }: KeyboardEvent): void => {
			tabbed = key === 'Tab';
		};
		window.addEventListener('keydown', onKeyDown, { capture: true, signal });
		root.addEventListener(
			'focusin',
			({ target }) => {
				if (!tabbed || !(target instanceof HTMLElement) || !target.matches(FILE_LINK)) return;
				// The list brings the link into sight first, which would end the look.
				turn = requestAnimationFrame(() => {
					if (document.activeElement === target) rest(target, null);
				});
			},
			{ signal },
		);
		root.addEventListener(
			'focusout',
			() => {
				cancelAnimationFrame(turn);
				if (rested?.by === 'keys') leave();
			},
			{ signal },
		);
		return () => {
			listening.abort();
			leave();
		};
	}, [frame, hoverFile, openLink]);
}
