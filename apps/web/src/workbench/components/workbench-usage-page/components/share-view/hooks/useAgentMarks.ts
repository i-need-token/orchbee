import * as React from 'react';

import type { AgentMarks } from '../utils/drawLimits';

/** Large enough for the largest picture that shows a mark, in pixels. */
const MARK_PIXELS = 256;

/**
 * The marks that stand in `source`, each in an element that names its Agent, as images a picture can
 * hold. They come a moment later, and again in the colors of another `look`.
 */
export function useAgentMarks(
	source: React.RefObject<HTMLElement | null>,
	agents: string,
	look: string,
): AgentMarks {
	const [marks, setMarks] = React.useState<AgentMarks>(() => new Map());
	React.useEffect(() => {
		let left = false;
		const elements = [...(source.current?.querySelectorAll('[data-mark-of]') ?? [])];
		const loading = elements.map(async (element) => {
			const image = new Image();
			image.src = addressOf(element);
			await image.decode();
			return [element.getAttribute('data-mark-of') ?? '', image] as const;
		});
		void Promise.allSettled(loading).then((loaded) => {
			if (left) return;
			setMarks(
				new Map(loaded.flatMap((mark) => (mark.status === 'fulfilled' ? [mark.value] : []))),
			);
		});
		return () => {
			left = true;
		};
	}, [agents, look, source]);
	return marks;
}

/** The mark in `element` as the address of an image: a drawing with its color, or its own. */
function addressOf(element: Element): string {
	const drawing = element.querySelector('svg');
	if (drawing === null) return element.querySelector('img')?.src ?? '';
	const copy = drawing.cloneNode(true);
	if (!(copy instanceof SVGElement)) return '';
	copy.setAttribute('width', String(MARK_PIXELS));
	copy.setAttribute('height', String(MARK_PIXELS));
	copy.setAttribute('color', getComputedStyle(element).color);
	const written = new XMLSerializer().serializeToString(copy);
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(written)}`;
}
