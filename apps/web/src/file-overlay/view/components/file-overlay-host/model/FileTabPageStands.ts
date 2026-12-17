import type { HtmlPreviewHandle } from '../../../../../html-preview';
import { LastingElements } from '../../../../../lasting-elements';

/**
 * Where the pages stand that tabs show of HTML files, PDF files and videos, each by its id. A page
 * loads anew each time it is made, so it has an element of its own, which goes to the view that shows
 * its tab and rests out of sight while none does.
 */
export class FileTabPageStands {
	private readonly elements = new LastingElements<number>({ restsWithoutKeys: true });
	private readonly handles = new Map<number, HtmlPreviewHandle>();
	private readonly listeners = new Set<() => void>();
	/** How many views show each page: for a moment two, as its tab moves from one to another. */
	private readonly views = new Map<number, number>();

	/** Attaches the element, out of sight, where the pages that no view shows rest. */
	public readonly attachRest = this.elements.attachRest;

	/** What a page is drawn into. */
	public readonly elementOf = (id: number): HTMLElement => this.elements.of(id).element;

	/** What an HTML file's page answers to; null until it shows, and for other files. */
	public readonly handleOf = (id: number): HtmlPreviewHandle | null => this.handles.get(id) ?? null;

	/** Whether a view shows the page. */
	public readonly isShown = (id: number): boolean => this.views.has(id);

	public readonly publishHandle = (id: number, handle: HtmlPreviewHandle | null): void => {
		if (handle === null) this.handles.delete(id);
		else this.handles.set(id, handle);
		this.notify();
	};

	/** Drops the elements of the pages that are not kept. */
	public readonly retain = (ids: ReadonlySet<number>): void => this.elements.retain(ids);

	/** Shows a page in a view's place, as the person left it, until the returned function runs. */
	public readonly stand = (id: number, place: HTMLElement): (() => void) => {
		const leave = this.elements.of(id).standIn(place);
		this.views.set(id, (this.views.get(id) ?? 0) + 1);
		this.notify();
		return () => {
			leave?.();
			const others = (this.views.get(id) ?? 1) - 1;
			if (others === 0) this.views.delete(id);
			else this.views.set(id, others);
			this.notify();
		};
	};

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
