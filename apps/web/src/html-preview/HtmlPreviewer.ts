import type { HtmlPreviewPorts, HtmlPreviewText } from './html-preview-ports';
import { HtmlPreviewFiles } from './HtmlPreviewFiles';
import { HtmlPreviewFrame } from './HtmlPreviewFrame';

/** How long the preview waits after a change, as a file is often written in several steps. */
const CHANGE_WAIT_MS = 300;

interface HtmlPreviewerOptions {
	/** Holds the frame of the page, and for a moment that of the one that replaces it. */
	readonly container: HTMLElement;
	/** The page's accessible name. */
	readonly label: string;
	/** Told once the first page shows. */
	readonly onShown: () => void;
	readonly ports: HtmlPreviewPorts;
	readonly text: HtmlPreviewText;
}

/**
 * Shows a text as a page and follows it and the page's files: each change loads the page anew out of
 * sight, which then takes the place of the one before where the person is in it, so that it never
 * shows empty in between. Out of sight itself, it waits to be shown again.
 */
export class HtmlPreviewer {
	private busy = false;
	private disposed = false;
	private readonly files: HtmlPreviewFiles;
	private frame: HtmlPreviewFrame | null = null;
	private readonly options: HtmlPreviewerOptions;
	private shown = false;
	/** Whether the text or a file holds something else than the page shows. */
	private stale = true;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private readonly unfollow: () => void;

	public constructor(options: HtmlPreviewerOptions) {
		const change = (): void => {
			this.stale = true;
			this.renderIn(CHANGE_WAIT_MS);
		};
		this.files = new HtmlPreviewFiles(options.ports, change);
		this.options = options;
		this.unfollow = options.text.subscribe(change);
	}

	public focus(options?: FocusOptions): void {
		this.frame?.element.focus(options);
	}

	/** Says whether the preview is in sight. */
	public setShown(shown: boolean): void {
		this.shown = shown;
		if (this.stale) this.renderIn(0);
	}

	public refresh(): void {
		this.stale = true;
		this.renderIn(0);
	}

	public dispose(): void {
		this.disposed = true;
		clearTimeout(this.timer);
		this.unfollow();
		this.files.dispose();
		this.frame?.remove();
		this.options.container.replaceChildren();
	}

	/** Shows the page as it is after the time given, or after the one being made shows. */
	private renderIn(wait: number): void {
		if (!this.shown || this.busy || this.disposed) return;
		// A file that never stops changing still shows, so a change leaves the one before its time.
		if (this.timer !== undefined && wait > 0) return;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			this.timer = undefined;
			void this.render();
		}, wait);
	}

	private async render(): Promise<void> {
		const { container, label, onShown, ports, text } = this.options;
		this.busy = true;
		this.stale = false;
		const html = await this.files.inline(text.get());
		const left = this.frame;
		const place = left === null ? null : await left.place();
		if (this.disposed) return;
		const next = new HtmlPreviewFrame({
			html,
			label,
			onLeft: () => {
				if (this.frame === next) this.refresh();
			},
			onLink: ports.openLink,
			place,
		});
		next.element.toggleAttribute('data-loading', left !== null);
		container.append(next.element);
		await next.loaded;
		if (this.disposed) {
			next.remove();
			return;
		}
		next.element.removeAttribute('data-loading');
		this.frame = next;
		if (left === null) onShown();
		// Before the frame with the keys goes, which would leave them nowhere.
		else if (document.activeElement === left.element) next.element.focus();
		left?.remove();
		this.busy = false;
		if (this.stale) this.renderIn(CHANGE_WAIT_MS);
	}
}
