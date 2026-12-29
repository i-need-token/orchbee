import * as React from 'react';

interface ElementSize {
	readonly height: number;
	readonly width: number;
}

const UNKNOWN: ElementSize = { height: 0, width: 0 };

/** The size of an element in whole pixels, followed as it changes; 0 before it is laid out. */
export function useElementSize(reference: React.RefObject<HTMLElement | null>): ElementSize {
	const [size, setSize] = React.useState(UNKNOWN);
	React.useLayoutEffect(() => {
		const element = reference.current;
		if (element === null) return undefined;
		const measure = (): void => {
			const { clientHeight: height, clientWidth: width } = element;
			// An element out of sight has no size, and what was drawn for the last one stays.
			if (width === 0) return;
			setSize((last) =>
				last.height === height && last.width === width ? last : { height, width },
			);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [reference]);
	return size;
}
