import type { ProcessesPageModel } from '../components/workbench-processes-page/model/ProcessesPageModel';

/**
 * What a window keeps of each page of ports and processes while the page is in its layout, so that one
 * that moves to another Panel looks as it did, and how the ones it shows take the keyboard.
 */
export class ProcessesPageKeeper {
	readonly #focuses = new Map<string, () => void>();
	readonly #models = new Map<string, ProcessesPageModel>();

	readonly bindFocus = (contentId: string, focus: () => void): (() => void) => {
		this.#focuses.set(contentId, focus);
		return () => {
			if (this.#focuses.get(contentId) === focus) this.#focuses.delete(contentId);
		};
	};

	readonly focus = (contentId: string): void => {
		this.#focuses.get(contentId)?.();
	};

	readonly modelOf = (contentId: string, create: () => ProcessesPageModel): ProcessesPageModel => {
		const known = this.#models.get(contentId);
		if (known !== undefined) return known;
		const model = create();
		this.#models.set(contentId, model);
		return model;
	};

	/** Drops what is kept of the pages that left the layout. */
	retain(contentIds: ReadonlySet<string>): void {
		for (const contentId of this.#models.keys()) {
			if (!contentIds.has(contentId)) this.#models.delete(contentId);
		}
	}
}
