import { useMemo, useState, useSyncExternalStore } from 'react';

import {
	currentMermaidTheme,
	mermaidDrawing,
	subscribeMermaidDrawing,
	subscribeMermaidTheme,
	type MermaidDrawing,
} from '../../../../mermaid-diagram';

/** A drawing that came to an end: drawn, or failed. */
type SettledDrawing = Exclude<MermaidDrawing, { readonly kind: 'drawing' }>;

const NOT_DRAWING: MermaidDrawing = { kind: 'drawing' };

function subscribeNothing(): () => void {
	return () => undefined;
}

function nothingDrawn(): MermaidDrawing {
	return NOT_DRAWING;
}

/**
 * The drawing of `source` in the document's theme, or null while none shows: for no source, where
 * the page cannot draw, and until the first drawing settles. While another is drawn, after the theme
 * or the source changed, the last one stays, so the diagram never falls back to its code meanwhile.
 */
export function useMermaidDrawing(source: string | null): SettledDrawing | null {
	const theme = useSyncExternalStore(subscribeMermaidTheme, currentMermaidTheme);
	const store = useMemo(
		() =>
			source === null || theme === null
				? null
				: {
						read: () => mermaidDrawing(source, theme),
						subscribe: (listener: () => void) => subscribeMermaidDrawing(source, theme, listener),
					},
		[source, theme],
	);
	const drawing = useSyncExternalStore(
		store?.subscribe ?? subscribeNothing,
		store?.read ?? nothingDrawn,
	);
	const [settled, setSettled] = useState<SettledDrawing | null>(null);
	if (drawing.kind !== 'drawing' && drawing !== settled) setSettled(drawing);
	if (store === null) return null;
	return drawing.kind === 'drawing' ? settled : drawing;
}
