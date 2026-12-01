import { showsSideBySide } from './diff-editor-layout';
import type { editor } from './monaco-entry';

type WordWrap = 'off' | 'on';

/**
 * VS Code's transient word wrap: whether each model's lines wrap once Toggle Word Wrap said so, over
 * what its language and Monaco choose, in every editor that shows it until it goes.
 */
class WordWraps {
	readonly #byModel = new WeakMap<editor.ITextModel, WordWrap>();
	readonly #listeners = new Set<() => void>();

	public get(model: editor.ITextModel): WordWrap | null {
		return this.#byModel.get(model) ?? null;
	}

	public set(model: editor.ITextModel, wrap: WordWrap | null): void {
		if (wrap === null) this.#byModel.delete(model);
		else this.#byModel.set(model, wrap);
		for (const listener of this.#listeners) listener();
	}

	public subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}
}

const wordWraps = new WordWraps();

/**
 * Makes `instance` wrap as Toggle Word Wrap last had it for the model it shows, where it is
 * `togglable`.
 */
export function followWordWrap(
	instance: editor.ICodeEditor,
	togglable: () => boolean = () => true,
): { dispose(): void } {
	const apply = (): void => {
		const model = instance.getModel();
		if (model === null || !togglable()) return;
		const wordWrapOverride2 = wordWraps.get(model) ?? 'inherit';
		// Monaco's own change of it, as of the side that an inline diff hides, gives way as well.
		if ((instance.getRawOptions().wordWrapOverride2 ?? 'inherit') === wordWrapOverride2) return;
		instance.updateOptions({ wordWrapOverride2 });
	};
	const unsubscribe = wordWraps.subscribe(apply);
	const listeners = [instance.onDidChangeModel(apply), instance.onDidChangeConfiguration(apply)];
	return {
		dispose: () => {
			unsubscribe();
			for (const listener of listeners) listener.dispose();
		},
	};
}

/** Toggle Word Wrap: first away from how the lines wrap now, then back to what chose that. */
function toggle(instance: editor.ICodeEditor, others: readonly editor.ICodeEditor[]): void {
	const model = instance.getModel();
	if (model === null) return;
	const chosen = instance.getLayoutInfo().wrappingColumn === -1 ? 'on' : 'off';
	const next = wordWraps.get(model) === null ? chosen : null;
	wordWraps.set(model, next);
	for (const other of others) {
		const shown = other.getModel();
		if (shown !== null) wordWraps.set(shown, next);
	}
}

/** Toggle Word Wrap in an editor of one text. */
export function toggleWordWrap(instance: editor.ICodeEditor): void {
	toggle(instance, []);
}

/** A diff editor's wrapping, where both sides wrap alike. */
export interface DiffWordWrap {
	dispose(): void;
	/** Toggle Word Wrap in the side that is current, and in the other one with it. */
	toggle(current: editor.ICodeEditor): void;
}

/**
 * Makes both sides of a diff editor wrap as Toggle Word Wrap last had it for either text. A diff that
 * shows inline never wraps its left side, which is out of sight.
 */
export function followDiffWordWrap(instance: editor.IStandaloneDiffEditor): DiffWordWrap {
	const original = instance.getOriginalEditor();
	const modified = instance.getModifiedEditor();
	const togglable = (side: editor.ICodeEditor): boolean =>
		side !== original || showsSideBySide(instance);
	const share = (from: editor.ICodeEditor, to: editor.ICodeEditor): void => {
		const model = from.getModel();
		const shown = to.getModel();
		if (model === null || shown === null || wordWraps.get(shown) !== null) return;
		const wrap = wordWraps.get(model);
		if (wrap !== null && togglable(from)) wordWraps.set(shown, wrap);
	};
	const listeners = [
		followWordWrap(original, () => togglable(original)),
		followWordWrap(modified),
		instance.onDidChangeModel(() => {
			share(original, modified);
			share(modified, original);
		}),
	];
	return {
		dispose: () => {
			for (const listener of listeners) listener.dispose();
		},
		toggle: (current) => {
			if (!togglable(current)) return;
			const other = current === original ? modified : original;
			toggle(current, togglable(other) ? [other] : []);
		},
	};
}
