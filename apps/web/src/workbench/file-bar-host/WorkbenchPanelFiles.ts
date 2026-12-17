import { LastingElements } from '../../lasting-elements';
import type { WorkbenchPanelFile, WorkbenchPanelFileViews } from '../types/workbench-panel-file';

/**
 * The Panels that show a file content now, with an element for each content's view that goes from Panel
 * to Panel with it.
 */
export class WorkbenchPanelFiles implements WorkbenchPanelFileViews {
	private attached: readonly WorkbenchPanelFile[] = [];
	private readonly elements = new LastingElements<string>({ restsWithoutKeys: true });
	private files: readonly WorkbenchPanelFile[] = [];
	private readonly listeners = new Set<() => void>();

	/** Attaches the element, out of sight, where a view rests between two Panels. */
	public readonly attachRest = this.elements.attachRest;

	public readonly attach: WorkbenchPanelFileViews['attach'] = (file) => {
		this.attached = [...this.attached, file];
		this.follow();
		return () => {
			this.attached = this.attached.filter((each) => each !== file);
			this.follow();
		};
	};

	public readonly stand: WorkbenchPanelFileViews['stand'] = (contentId, body, waits) => {
		const leave = this.elements.of(contentId).standIn(body, waits);
		this.follow();
		return () => {
			leave?.();
			this.follow();
		};
	};

	/** What the view of a content is drawn into. */
	public readonly elementOf = (contentId: string): HTMLElement =>
		this.elements.of(contentId).element;

	/** The Panels that have the view of their content, one for each content that shows. */
	public readonly getFiles = (): readonly WorkbenchPanelFile[] => this.files;

	/** Drops the elements of the contents that show in no Panel. */
	public readonly dropUnshown = (): void => {
		this.elements.retain(new Set(this.files.map(({ content }) => content.contentId)));
	};

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	private follow(): void {
		const files = this.attached.filter(
			({ body, content }) => this.elementOf(content.contentId).parentNode === body,
		);
		if (
			files.length === this.files.length &&
			files.every((file, index) => file === this.files[index])
		) {
			return;
		}
		this.files = files;
		for (const listener of this.listeners) listener();
	}
}
