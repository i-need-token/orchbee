import { codeEditorTokenization } from './code-editor-tokenization';
import { showsSideBySide } from './diff-editor-layout';
import type { editor } from './monaco-entry';

/** What drawing a diff's deleted lines needs of Monaco, from what `loadCodeEditor` resolves to. */
interface DiffDeletedLinesRuntime {
	readonly editor: Pick<typeof editor, 'colorizeModelLine'>;
}

/** The lines tokenized at a time, between which tokenizing can stop for the page. */
const LINES_PER_STEP = 250;

/** How long tokenizing may hold the page in one task, past which it goes on in the next. */
const TOKENIZING_BUDGET_MS = 8;

/** The left side's text, and how far the deleted lines were drawn and its tokens reach for them. */
interface Drawn {
	readonly model: editor.ITextModel | null;
	/** The line through which the deleted lines were drawn again with the left side's tokens. */
	readonly through: number;
	/** The line through which the left side was tokenized for them. */
	readonly tokenized: number;
	readonly version: number;
}

const NOTHING_DRAWN: Drawn = { model: null, through: 0, tokenized: 0, version: 0 };

/**
 * Has a diff's inline view draw the lines a change deleted again once the left side has their tokens.
 * Monaco draws them with the tokens the left side has as the diff arrives, and again only when, at a
 * change of the left side's tokens, its tokenization has turned complete since the last change, which
 * its tokenizer tells only after the last. Without this, a diff that arrives before the left side is
 * tokenized, or before the tokenizer of its language loads, shows those lines without colors, as do
 * they after another theme. Colorizing the last deleted line tokenizes the left side through it, a
 * few lines at a time for a long side, and a change of a side's view zones has the diff editor lay
 * out its own again.
 */
export function followDiffDeletedLines(
	instance: editor.IStandaloneDiffEditor,
	runtime: DiffDeletedLinesRuntime,
): { dispose(): void } {
	const originalEditor = instance.getOriginalEditor();
	let drawn = NOTHING_DRAWN;
	let frame: number | undefined;
	let later: ReturnType<typeof setTimeout> | undefined;
	const draw = (): void => {
		const original = instance.getModel()?.original;
		const changes = instance.getLineChanges();
		if (original === undefined || changes === null || showsSideBySide(instance)) return;
		const version = original.getVersionId();
		if (drawn.model !== original || drawn.version !== version) {
			drawn = { model: original, through: 0, tokenized: 0, version };
		}
		let last = 0;
		for (const change of changes) last = Math.max(last, change.originalEndLineNumber);
		// The changes of a diff not yet computed again for the text may reach past it.
		last = Math.min(last, original.getLineCount());
		// Tokenizing that goes on in a later task draws them once it is through.
		if (last <= drawn.through || later !== undefined) return;
		const end = performance.now() + TOKENIZING_BUDGET_MS;
		let { tokenized } = drawn;
		while (tokenized < last) {
			if (performance.now() > end) {
				drawn = { ...drawn, tokenized };
				later = setTimeout(() => {
					later = undefined;
					draw();
				}, 0);
				return;
			}
			tokenized = Math.min(last, tokenized + LINES_PER_STEP);
			runtime.editor.colorizeModelLine(original, tokenized);
		}
		drawn = { ...drawn, through: last, tokenized };
		const domNode = originalEditor.getContainerDomNode().ownerDocument.createElement('div');
		originalEditor.changeViewZones((accessor) => {
			accessor.removeZone(accessor.addZone({ afterLineNumber: 0, domNode, heightInPx: 0 }));
		});
	};
	const again = (): void => {
		drawn = NOTHING_DRAWN;
		draw();
	};
	const listeners = [
		instance.onDidUpdateDiff(draw),
		// The view turns inline as the editor narrows, once Monaco has laid it out.
		instance.getModifiedEditor().onDidLayoutChange(() => {
			frame ??= requestAnimationFrame(() => {
				frame = undefined;
				draw();
			});
		}),
		originalEditor.onDidChangeModelLanguage(again),
	];
	const stopTokenization = codeEditorTokenization.subscribe(again);
	return {
		dispose: () => {
			stopTokenization();
			if (frame !== undefined) cancelAnimationFrame(frame);
			if (later !== undefined) clearTimeout(later);
			for (const listener of listeners) listener.dispose();
		},
	};
}
