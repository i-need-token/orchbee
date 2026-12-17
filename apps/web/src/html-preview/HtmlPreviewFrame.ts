import { z } from 'zod';

/** The page a frame loads first, which becomes the one it previews. */
const HOST_PAGE = new URL('./html-preview.html', import.meta.url).href;

/** How long a page may take to say where the person is in it; one that is busy may never say. */
const PLACE_WAIT_MS = 250;

/** How long a page loads out of sight, as what it takes from the web may keep it loading. */
const LOAD_WAIT_MS = 1000;

const StorageSchema = z.array(z.tuple([z.string(), z.string()]));

const HtmlPagePlaceSchema = z.strictObject({
	hash: z.string(),
	left: z.number(),
	localStorage: StorageSchema,
	sessionStorage: StorageSchema,
	top: z.number(),
});

/** What the page says over its port. */
const HtmlPageMessageSchema = z.discriminatedUnion('kind', [
	/** The person pressed Escape, which the page had no use for. */
	z.strictObject({ kind: z.literal('escape') }),
	z.strictObject({ href: z.string(), kind: z.literal('link') }),
	z.strictObject({ kind: z.literal('place'), place: HtmlPagePlaceSchema }),
]);

/** Where the person is in a page, and what it keeps, which the next one takes over as a reload does. */
export type HtmlPagePlace = z.infer<typeof HtmlPagePlaceSchema>;

interface HtmlPreviewFrameOptions {
	readonly html: string;
	/** The page's accessible name. */
	readonly label: string;
	/** Told when the frame no longer holds the page, as a browser that loads a moved frame anew leaves it. */
	readonly onLeft: () => void;
	readonly onLink: (href: string) => void;
	/** Where the page starts; null for its own start. */
	readonly place: HtmlPagePlace | null;
}

/**
 * The frame of one page: its scripts run, but with no origin, so that they reach neither Orchbee's
 * page nor the machine, and its links and the keys it leaves come back to the overlay.
 */
export class HtmlPreviewFrame {
	public readonly element: HTMLIFrameElement;
	/** Settles once the page is loaded, or has taken its time. */
	public readonly loaded: Promise<void>;
	private answer: ((place: HtmlPagePlace) => void) | null = null;
	private readonly onLink: (href: string) => void;
	private readonly port: MessagePort;

	public constructor({ html, label, onLeft, onLink, place }: HtmlPreviewFrameOptions) {
		const { port1, port2 } = new MessageChannel();
		const element = document.createElement('iframe');
		this.element = element;
		this.onLink = onLink;
		this.port = port1;
		port1.addEventListener('message', ({ data }) => this.receive(data));
		port1.start();
		element.setAttribute('sandbox', 'allow-forms allow-scripts');
		element.src = `${HOST_PAGE}${place?.hash ?? ''}`;
		element.title = label;
		this.loaded = new Promise((resolve) => {
			const become = (): void => {
				element.contentWindow?.postMessage({ html, place }, '*', [port2]);
				// The page it became loads a second time in the same frame.
				element.addEventListener(
					'load',
					() => {
						resolve();
						element.addEventListener('load', () => {
							void this.place().then((shown) => {
								if (shown === null) onLeft();
							});
						});
					},
					{ once: true },
				);
				setTimeout(resolve, LOAD_WAIT_MS);
			};
			element.addEventListener('load', become, { once: true });
		});
	}

	/** Where the person is in the page; null from one that does not say. */
	public place(): Promise<HtmlPagePlace | null> {
		return new Promise((resolve) => {
			this.answer = resolve;
			this.port.postMessage('place');
			setTimeout(() => resolve(null), PLACE_WAIT_MS);
		});
	}

	public remove(): void {
		this.port.close();
		this.element.remove();
	}

	private receive(data: unknown): void {
		const { data: message } = HtmlPageMessageSchema.safeParse(data);
		switch (message?.kind) {
			case undefined:
				return;
			case 'escape':
				this.element.dispatchEvent(
					new KeyboardEvent('keydown', {
						bubbles: true,
						cancelable: true,
						code: 'Escape',
						key: 'Escape',
					}),
				);
				return;
			case 'link':
				this.onLink(message.href);
				return;
			case 'place':
				this.answer?.(message.place);
		}
	}
}
