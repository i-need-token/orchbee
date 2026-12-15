import { codeEditorCompactness } from './code-editor-compactness';
import type { editor } from './monaco-entry';

/**
 * Makes `side` show its lines from their start while the page is compact, whatever a cursor or a
 * reveal would scroll into view, and gives it back the sideways scroll it had as the page stops being
 * compact. Its compact parts leave its text more room, which can hold less scroll, so it takes the
 * scroll back once more as it lays out with the parts it shows.
 */
function followSide(side: editor.ICodeEditor): () => void {
	// The sideways scroll the side had as the page turned compact; null for a text it never had.
	let kept: number | null = null;
	// Whether the side has yet to lay out with its shown parts since the page stopped being compact.
	let returning = false;
	const follow = (): void => {
		if (codeEditorCompactness.isCompact(side.getContainerDomNode())) {
			// A side that has yet to lay out with its shown parts keeps what it was to take back.
			if (!returning) kept = side.getScrollLeft();
			returning = false;
			side.setScrollLeft(0);
			return;
		}
		if (kept === null) return;
		returning = true;
		side.setScrollLeft(kept);
	};
	const stopCompactness = codeEditorCompactness.subscribe(follow);
	follow();
	const scrolled = side.onDidScrollChange(({ scrollLeft, scrollLeftChanged }) => {
		const compact = codeEditorCompactness.isCompact(side.getContainerDomNode());
		if (scrollLeftChanged && scrollLeft !== 0 && compact) {
			side.setScrollLeft(0);
		}
	});
	const laidOut = side.onDidLayoutChange(() => {
		if (!returning || kept === null) return;
		side.setScrollLeft(kept);
		kept = null;
		returning = false;
	});
	const changed = side.onDidChangeModel(() => {
		kept = null;
		returning = false;
	});
	return () => {
		stopCompactness();
		scrolled.dispose();
		laidOut.dispose();
		changed.dispose();
	};
}

/**
 * Makes each of `sides` show its lines from their start while the page is compact, and gives each
 * back the sideways scroll it had before. Returns what ends it. Called before
 * `followCodeEditorDisplay`, it reads a side's scroll before the parts the side shows change its width.
 */
export function followCompactScroll(sides: readonly editor.ICodeEditor[]): () => void {
	const stops = sides.map(followSide);
	return () => {
		for (const stop of stops) stop();
	};
}
