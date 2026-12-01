import { describe, expect, it } from 'vitest';

import { CodeEditorMultiDiffModels } from '../CodeEditorMultiDiffModels';
import type { editor } from '../monaco-entry';
import { MonacoEmitter } from './MonacoEmitter';

class FakeModel {
	private readonly disposal = new MonacoEmitter();

	dispose(): void {
		this.disposal.fire();
	}

	onWillDispose(listener: () => void): { dispose(): void } {
		return this.disposal.subscribe(listener);
	}
}

interface FakeViewModel {
	readonly model: { readonly modified: FakeModel; readonly original: FakeModel };
}

/** Monaco's diff editor reduced to its report of a side disposed of while it still compares it. */
class FakeDiffEditor {
	bugs = 0;
	model: FakeViewModel['model'] | null = null;
	private watches: { dispose(): void }[] = [];

	createViewModel(model: FakeViewModel['model']): FakeViewModel & {
		readonly dispose: () => void;
		readonly waitForDiff: () => Promise<void>;
	} {
		return { dispose: () => undefined, model, waitForDiff: () => Promise.resolve() };
	}

	setModel(viewModel: FakeViewModel | null): void {
		for (const watch of this.watches) watch.dispose();
		this.model = viewModel?.model ?? null;
		this.watches =
			this.model === null
				? []
				: [this.model.original, this.model.modified].map((side) =>
						side.onWillDispose(() => {
							this.bugs += 1;
							this.setModel(null);
						}),
					);
	}
}

describe('CodeEditorMultiDiffModels', () => {
	it.each(['original', 'modified'] as const)(
		'takes a diff out of the editor that shows it before its %s side goes',
		async (side) => {
			const models = new CodeEditorMultiDiffModels();
			const target = new FakeDiffEditor();
			const sides = { modified: new FakeModel(), original: new FakeModel() };
			await models.show(
				'a.txt',
				sides as unknown as Parameters<CodeEditorMultiDiffModels['show']>[1],
				target as unknown as editor.IStandaloneDiffEditor,
			);
			expect(target.model).toEqual(sides);

			sides[side].dispose();

			expect(target.model).toBeNull();
			expect(target.bugs).toBe(0);
		},
	);
});
