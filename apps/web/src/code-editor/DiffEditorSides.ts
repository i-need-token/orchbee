import type { LineChangeDiff } from './lineChangeRanges';
import type { editor } from './monaco-entry';

/** The two models a diff compares. */
interface DiffModels {
	readonly modified: editor.ITextModel;
	readonly original: editor.ITextModel;
}

/** The models an editor holds, with what ends its watch of them and tells it let go. */
interface HeldModels {
	readonly release: () => void;
	readonly released: Promise<void>;
	readonly viewModel: editor.IDiffEditorViewModel;
}

/**
 * The models one diff editor compares, which belong to their documents and outlive the editor.
 * Monaco reports a model disposed of while a diff editor still compares it as a bug, so the editor
 * watches the models it holds, even behind a placeholder, and lets go of both before either goes.
 */
export class DiffEditorSides {
	private held: HeldModels | null = null;
	private readonly instance: editor.IStandaloneDiffEditor;

	public constructor(instance: editor.IStandaloneDiffEditor) {
		this.instance = instance;
	}

	/**
	 * Compares two models in place of any the editor holds, until others replace them. `onLetGo` runs
	 * just before the editor lets go of them because one of them goes.
	 */
	public show(models: DiffModels, onLetGo?: () => void): void {
		// Added before Monaco's own listeners, these run first. The editor lets go before it stops
		// watching, as Monaco's emitter still calls a listener removed during its delivery once that
		// listener is the only one left, and Monaco's own would then report the side as a bug.
		const viewModel = this.instance.createViewModel(models);
		const letGo = (): void => {
			if (this.held?.viewModel !== viewModel) return;
			onLetGo?.();
			this.instance.setModel(null);
			this.release();
		};
		const watches = [models.original.onWillDispose(letGo), models.modified.onWillDispose(letGo)];
		let tellReleased = (): void => undefined;
		const released = new Promise<void>((resolve) => {
			tellReleased = resolve;
		});
		this.instance.setModel(viewModel);
		this.release();
		this.held = {
			release: () => {
				for (const watch of watches) watch.dispose();
				viewModel.dispose();
				tellReleased();
			},
			released,
			viewModel,
		};
	}

	/** Whether the editor compares these models now. */
	public shows({ modified, original }: DiffModels): boolean {
		const model = this.held?.viewModel.model;
		return model !== undefined && model.modified === modified && model.original === original;
	}

	/** What the editor compares, once its diff is computed for both texts as they stand. */
	public async settled(): Promise<LineChangeDiff | null> {
		const { held } = this;
		if (held === null) return null;
		// A view model disposed of meanwhile computes no diff to wait for.
		await Promise.race([held.viewModel.waitForDiff(), held.released]);
		if (this.held !== held) return null;
		const changes = this.instance.getLineChanges();
		return changes === null ? null : { ...held.viewModel.model, changes };
	}

	/** Compares nothing, and lets go of the models the editor holds. */
	public clear(): void {
		if (this.held === null) return;
		this.instance.setModel(null);
		this.release();
	}

	/** Forgets the models, which the editor no longer compares, as a disposed one does not. */
	public release(): void {
		const { held } = this;
		if (held === null) return;
		this.held = null;
		held.release();
	}
}
