import type { Input, MouseInputEvent, WebContents } from 'electron';
import { z } from 'zod';

import { keptFileAddress } from './page-files';
import type { PageDebugger } from './PageDebugger';

/** What a selection holds in the page, let go of once it ends. */
const OBJECT_GROUP = 'orchbee-pick';
/** The script world of a selection, apart from the page's own, which cannot reach it. */
const WORLD_NAME = 'orchbee-pick';
/** The tint over the element a selection is on. */
const TINT = { a: 0.2, b: 246, g: 130, r: 59 };
/**
 * How Chromium's inspect overlay marks the element a selection is on: its whole box, whose content
 * and padding the overlay paints apart, its tag and its size.
 */
const HIGHLIGHT_CONFIG = {
	borderColor: { a: 1, b: 246, g: 130, r: 59 },
	contentColor: TINT,
	paddingColor: TINT,
	showInfo: true,
};
/** The most characters of an element's text a reference carries. */
const MAXIMUM_NAME_CHARACTERS = 80;
/** The longest address a pick names; a longer one names the site alone. */
const MAXIMUM_ADDRESS_LENGTH = 512;
/** Roles that tell less than the element's tag, which a pick names instead. */
const GENERIC_ROLES = new Set([
	'',
	'generic',
	'none',
	'presentation',
	'InlineTextBox',
	'LabelText',
	'LineBreak',
	'RootWebArea',
	'Section',
	'StaticText',
	'Unknown',
	'WebArea',
]);
const ROLE = /^[A-Za-z][A-Za-z0-9-]{0,39}$/u;
const TAG = /^[a-z][a-z0-9-]{0,31}$/u;
/** What never reaches a reference: control and format characters, surrogates and separators. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;
const ESC = 0x1b;
const BEL = 0x07;
/** The 8-bit control sequence introducer and string terminator. */
const C1_CSI = 0x9b;
const C1_ST = 0x9c;
/** The 8-bit controls that open a string up to its terminator: DCS, SOS, OSC, PM and APC. */
const C1_STRINGS = new Set([0x90, 0x98, 0x9d, 0x9e, 0x9f]);
/** What follows ESC to open such a string: `P`, `X`, `]`, `^` and `_`. */
const ESC_STRINGS = new Set([0x50, 0x58, 0x5d, 0x5e, 0x5f]);

/**
 * The selection in the page's script world of its own: Tab steps between the elements a person acts
 * on in document order, from the last one it stepped to, or from the element under the pointer
 * after the pointer moved, and gives the middle of the element it reaches, scrolled into view.
 */
const PICKER_EXPRESSION = `(() => {
	const roles = ['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option',
		'combobox', 'textbox', 'searchbox', 'slider', 'spinbutton', 'treeitem'];
	const selector = ['a[href]', 'area[href]', 'button', 'input:not([type="hidden"])', 'select',
		'textarea', 'summary', 'iframe', '[contenteditable]:not([contenteditable="false"])',
		'[tabindex]:not([tabindex="-1"])', ...roles.map((role) => '[role="' + role + '"]')].join(', ');
	const shown = (element) => {
		if (element.getClientRects().length === 0) return false;
		const visibility = getComputedStyle(element).visibility;
		return visibility !== 'hidden' && visibility !== 'collapse';
	};
	const picker = {
		current: null,
		step(forward, x, y, fromPointer) {
			const elements = Array.from(document.querySelectorAll(selector)).filter(shown);
			if (elements.length === 0) return null;
			let anchor = fromPointer ? document.elementFromPoint(x, y) : picker.current;
			if (anchor !== null && !anchor.isConnected) anchor = null;
			const own = anchor === null ? -1 : elements.indexOf(anchor.closest(selector));
			let index;
			if (own !== -1) {
				index = (own + (forward ? 1 : elements.length - 1)) % elements.length;
			} else if (anchor === null) {
				index = forward ? 0 : elements.length - 1;
			} else {
				const after = elements.findIndex((element) =>
					(anchor.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
				if (forward) index = after === -1 ? 0 : after;
				else index = (after === -1 ? elements.length : after) - 1;
				if (index < 0) index = elements.length - 1;
			}
			const element = elements[index];
			picker.current = element;
			element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
			const box = element.getBoundingClientRect();
			return {
				x: Math.min(Math.max(box.left + box.width / 2, 0), Math.max(innerWidth - 1, 0)),
				y: Math.min(Math.max(box.top + box.height / 2, 0), Math.max(innerHeight - 1, 0)),
			};
		},
	};
	return picker;
})()`;

/** Steps the selection, called on the picker. */
const STEP_FUNCTION = `function (forward, x, y, fromPointer) {
	return this.step(forward, x, y, fromPointer);
}`;

/** The element the selection last stepped to, called on the picker. */
const CURRENT_FUNCTION = `function () {
	return this.current;
}`;

/**
 * A picked element's tag, up to three enclosing landmarks or else its two nearest parents, and its
 * text unless a person types into it, whose value stays out; null for the document and its body.
 */
const DESCRIBE_FUNCTION = `function () {
	if (!(this instanceof Element)) return null;
	const tag = this.localName;
	if (tag === 'html' || tag === 'body') return null;
	const landmarks = new Set(['main', 'nav', 'header', 'footer', 'aside', 'form', 'section',
		'article', 'dialog', 'table', 'ul', 'ol', 'menu', 'fieldset']);
	const found = [];
	const near = [];
	for (let parent = this.parentElement; parent !== null && found.length < 3;
		parent = parent.parentElement) {
		const name = parent.localName;
		if (name === 'body' || name === 'html') break;
		if (near.length < 2) near.push(name);
		if (landmarks.has(name)) found.push(name);
	}
	const field = this instanceof HTMLInputElement || this instanceof HTMLTextAreaElement ||
		this instanceof HTMLSelectElement || this.isContentEditable === true;
	const text = field ? '' : String(this.innerText ?? this.textContent ?? '').slice(0, 400);
	return { path: (found.length > 0 ? found : near).reverse(), tag, text };
}`;

const FrameTreeSchema = z.object({ frameTree: z.object({ frame: z.object({ id: z.string() }) }) });
const WorldSchema = z.object({ executionContextId: z.number().int() });
const HandleSchema = z.object({ result: z.object({ objectId: z.string().optional() }) });
const PointSchema = z.object({ x: z.number(), y: z.number() }).nullable();
const DescribedNodeSchema = z.object({
	node: z.object({ backendNodeId: z.number().int(), localName: z.string(), nodeType: z.number() }),
});
const LocatedSchema = z.object({ backendNodeId: z.number().int() });
const ResolvedSchema = z.object({ object: z.object({ objectId: z.string().optional() }) });
const DescriptionSchema = z
	.object({ path: z.array(z.string()), tag: z.string(), text: z.string() })
	.nullable();
const PartialTreeSchema = z.object({
	nodes: z.array(
		z.object({
			backendDOMNodeId: z.number().int().optional(),
			name: z.object({ value: z.unknown().optional() }).optional(),
			role: z.object({ value: z.unknown().optional() }).optional(),
		}),
	),
});
const InspectedSchema = z.object({ backendNodeId: z.number().int() });

/** An element the person picked, named for a reference, its page's text safe to type anywhere. */
export interface PickedElement {
	/** The page's address without its query, fragment or credentials, or its site alone. */
	readonly address: string;
	readonly backendNodeId: number;
	/** The element's accessible name, else its text: one line of at most 80 characters. */
	readonly name: string;
	/** Up to three enclosing landmarks, else its nearest parents, and its tag, joined by ` > `. */
	readonly path: string;
	/** The element's role, else its tag. */
	readonly role: string;
}

/** `text` without its terminal escape sequences, each removed whole as ECMA-48 delimits it. */
function withoutEscapes(text: string): string {
	const points = Array.from(text, (character) => character.codePointAt(0) ?? 0);
	const at = (index: number): number => points[index] ?? -1;
	const within = (index: number, low: number, high: number): boolean =>
		at(index) >= low && at(index) <= high;
	let kept = '';
	let index = 0;
	while (index < points.length) {
		const point = at(index);
		const next = at(index + 1);
		if (point === C1_CSI || (point === ESC && next === 0x5b)) {
			index += point === ESC ? 2 : 1;
			while (within(index, 0x20, 0x3f)) index += 1;
			if (within(index, 0x40, 0x7e)) index += 1;
		} else if (C1_STRINGS.has(point) || (point === ESC && ESC_STRINGS.has(next))) {
			index += point === ESC ? 2 : 1;
			while (index < points.length && at(index) !== BEL && at(index) !== C1_ST) {
				if (at(index) === ESC && at(index + 1) === 0x5c) break;
				index += 1;
			}
			index += at(index) === ESC ? 2 : 1;
		} else if (point === ESC) {
			index += 1;
			while (within(index, 0x20, 0x2f)) index += 1;
			if (within(index, 0x30, 0x7e)) index += 1;
		} else {
			kept += String.fromCodePoint(point);
			index += 1;
		}
	}
	return kept;
}

/**
 * A page's `text` on one line of at most `limit` characters, which can press no key in a terminal:
 * no control or format characters, no line breaks and no escape sequences.
 */
function oneLine(text: string, limit: number): string {
	const line = withoutEscapes(text).replaceAll(/\s+/gu, ' ').replaceAll(UNPRINTABLE, '').trim();
	const characters = Array.from(line);
	if (characters.length <= limit) return line;
	return `${characters
		.slice(0, limit - 1)
		.join('')
		.trimEnd()}…`;
}

/** The address a pick names: the page's without query, fragment or credentials, as layouts do. */
function pickAddress(url: string): string | null {
	if (!URL.canParse(url)) return null;
	const parsed = new URL(url);
	if (parsed.protocol === 'file:') return keptFileAddress(`file://${parsed.pathname}`) ?? null;
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
	const address = `${parsed.origin}${parsed.pathname}`;
	return address.length <= MAXIMUM_ADDRESS_LENGTH ? address : parsed.origin;
}

/**
 * A person's selection of an element of one page, as DevTools selects one: Chromium's inspect
 * overlay marks the element under the pointer with its tag and size, and a click picks it without
 * reaching the page. `Tab` and `Shift+Tab` step between the elements a person acts on, `Enter`
 * picks the marked one, and `Escape` ends the selection without a pick. What it runs in the page
 * runs in a script world of its own through the DevTools protocol, with no way into Orchbee, and
 * what it reads of the element is the page's untrusted text, made safe before it leaves. Operations
 * that send input hold it, as the overlay would take their clicks for picks.
 */
export class PagePicker {
	readonly #contents: WebContents;
	readonly #debug: PageDebugger;
	readonly #ended: (element: PickedElement | null) => void;
	#done = false;
	#held = false;
	#queue: Promise<void> = Promise.resolve();
	/** The picker in the selection's script world, once it runs. */
	#picker: string | null = null;
	#world: number | null = null;
	/** Where the selection is, in the page's CSS pixels, and whether the keyboard put it there. */
	#point: { readonly x: number; readonly y: number } | null = null;
	#byKeyboard = false;
	/** Whether the selection moves the pointer itself, which then tells nothing of the person's. */
	#moving = false;

	/** `ended` hears how the selection ended: with the element picked, or none. */
	constructor(
		contents: WebContents,
		debug: PageDebugger,
		ended: (element: PickedElement | null) => void,
	) {
		this.#contents = contents;
		this.#debug = debug;
		this.#ended = ended;
	}

	/** Starts the selection, held while operations send input. */
	start(held: boolean): void {
		this.#held = held;
		this.#contents.on('before-mouse-event', this.#pointerMoved);
		this.#enqueue(async () => {
			try {
				await this.#open();
			} catch {
				this.end();
			}
		});
	}

	/** Ends the selection without a pick. */
	end(): void {
		this.#finish(null);
	}

	/**
	 * Holds the selection while operations send input, or lets it go on; the last call decides. The
	 * page meanwhile takes clicks as its own.
	 */
	async hold(held: boolean): Promise<void> {
		this.#held = held;
		if (this.#done || this.#picker === null) return;
		await this.#mode();
	}

	/** Whether the person's key `input` belongs to the selection, which the page then never sees. */
	key(input: Input): boolean {
		if (this.#done || input.control || input.alt || input.meta) return false;
		switch (input.key) {
			case 'Tab':
				this.#enqueue(() => this.#step(!input.shift));
				return true;
			case 'Enter':
				if (input.shift) return false;
				this.#enqueue(() => this.#pickMarked());
				return true;
			case 'Escape':
				if (input.shift) return false;
				this.end();
				return true;
			default:
				return false;
		}
	}

	/** An event of the page's DevTools protocol session: the overlay's pick of a clicked element. */
	event(method: string, params: unknown): void {
		if (method !== 'Overlay.inspectNodeRequested' || this.#done) return;
		const inspected = InspectedSchema.safeParse(params);
		if (inspected.success) this.#enqueue(() => this.#pick(inspected.data.backendNodeId));
	}

	readonly #pointerMoved = (_event: unknown, mouse: MouseInputEvent): void => {
		if (this.#moving || mouse.type !== 'mouseMove') return;
		const zoom = this.#contents.getZoomFactor();
		this.#point = { x: mouse.x / zoom, y: mouse.y / zoom };
		this.#byKeyboard = false;
	};

	#enqueue(task: () => Promise<void>): void {
		this.#queue = this.#queue.then(task).catch(() => undefined);
	}

	async #open(): Promise<void> {
		await this.#debug.send('DOM.enable');
		await this.#debug.send('Overlay.enable');
		const tree = FrameTreeSchema.parse(await this.#debug.send('Page.getFrameTree'));
		const { executionContextId } = WorldSchema.parse(
			await this.#debug.send('Page.createIsolatedWorld', {
				frameId: tree.frameTree.frame.id,
				worldName: WORLD_NAME,
			}),
		);
		const handle = HandleSchema.parse(
			await this.#debug.send('Runtime.evaluate', {
				contextId: executionContextId,
				expression: PICKER_EXPRESSION,
				objectGroup: OBJECT_GROUP,
			}),
		);
		if (handle.result.objectId === undefined) throw new Error('The selection did not start.');
		if (this.#done) return;
		this.#world = executionContextId;
		this.#picker = handle.result.objectId;
		await this.#mode();
	}

	#mode(): Promise<unknown> {
		return this.#debug.send('Overlay.setInspectMode', {
			highlightConfig: HIGHLIGHT_CONFIG,
			mode: this.#held ? 'none' : 'searchForNode',
		});
	}

	async #step(forward: boolean): Promise<void> {
		const picker = this.#picker;
		if (picker === null || this.#done) return;
		const point = this.#point;
		const fromPointer = point !== null && !this.#byKeyboard;
		const reached = PointSchema.parse(
			await this.#debug.call(picker, STEP_FUNCTION, [
				forward,
				point?.x ?? 0,
				point?.y ?? 0,
				fromPointer,
			]),
		);
		if (reached === null || this.#done) return;
		this.#point = reached;
		this.#byKeyboard = true;
		// The overlay marks what the pointer is over, so the selection moves the page's pointer there;
		// a held selection marks nothing, and the page would take the move as the person's.
		if (this.#held) return;
		this.#moving = true;
		try {
			await this.#debug.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...reached });
		} finally {
			this.#moving = false;
		}
	}

	async #pickMarked(): Promise<void> {
		const picker = this.#picker;
		const point = this.#point;
		if (picker === null || point === null || this.#done) return;
		let backendNodeId: number;
		if (this.#byKeyboard) {
			const current = HandleSchema.parse(
				await this.#debug.send('Runtime.callFunctionOn', {
					functionDeclaration: CURRENT_FUNCTION,
					objectGroup: OBJECT_GROUP,
					objectId: picker,
				}),
			).result.objectId;
			if (current === undefined) return;
			backendNodeId = DescribedNodeSchema.parse(
				await this.#debug.send('DOM.describeNode', { objectId: current }),
			).node.backendNodeId;
		} else {
			backendNodeId = LocatedSchema.parse(
				await this.#debug.send('DOM.getNodeForLocation', {
					ignorePointerEventsNone: true,
					x: Math.round(point.x),
					y: Math.round(point.y),
				}),
			).backendNodeId;
		}
		await this.#pick(backendNodeId);
	}

	/** Picks element `backendNodeId`; the selection goes on from the document or its body. */
	async #pick(backendNodeId: number): Promise<void> {
		if (this.#done) return;
		const element = await this.#describe(backendNodeId).catch(() => null);
		if (element !== null) this.#finish(element);
	}

	async #describe(backendNodeId: number): Promise<PickedElement | null> {
		const world = this.#world;
		const address = pickAddress(this.#contents.getURL());
		if (world === null || address === null) return null;
		const { node } = DescribedNodeSchema.parse(
			await this.#debug.send('DOM.describeNode', { backendNodeId }),
		);
		if (node.nodeType !== 1 || node.localName === 'html' || node.localName === 'body') return null;
		// The selection's own world reads the element, so the page's scripts cannot change what it sees;
		// an element of another frame is not that world's, and gives its tag and accessible name alone.
		let description: z.infer<typeof DescriptionSchema> = null;
		const resolved = ResolvedSchema.safeParse(
			await this.#debug
				.send('DOM.resolveNode', {
					backendNodeId,
					executionContextId: world,
					objectGroup: OBJECT_GROUP,
				})
				.catch(() => null),
		);
		const objectId = resolved.success ? resolved.data.object.objectId : undefined;
		if (objectId !== undefined) {
			description = DescriptionSchema.parse(await this.#debug.call(objectId, DESCRIBE_FUNCTION));
			if (description === null) return null;
		}
		const tree = PartialTreeSchema.safeParse(
			await this.#debug
				.send('Accessibility.getPartialAXTree', { backendNodeId, fetchRelatives: false })
				.catch(() => null),
		);
		const accessible = tree.success
			? (tree.data.nodes.find((candidate) => candidate.backendDOMNodeId === backendNodeId) ??
				tree.data.nodes[0])
			: undefined;
		const accessibleRole = accessible?.role?.value;
		const accessibleName = accessible?.name?.value;
		const tag = TAG.test(node.localName) ? node.localName : null;
		const specific =
			typeof accessibleRole === 'string' && ROLE.test(accessibleRole) ? accessibleRole : null;
		const role =
			(specific !== null && !GENERIC_ROLES.has(specific) ? specific : tag) ?? specific ?? 'generic';
		const name =
			typeof accessibleName === 'string' && accessibleName.trim() !== '' ? accessibleName : '';
		const path = [
			...(description?.path ?? []).filter((parent) => TAG.test(parent)),
			tag ?? 'element',
		];
		return {
			address,
			backendNodeId,
			name: oneLine(name === '' ? (description?.text ?? '') : name, MAXIMUM_NAME_CHARACTERS),
			path: path.join(' > '),
			role,
		};
	}

	#finish(element: PickedElement | null): void {
		if (this.#done) return;
		this.#done = true;
		this.#contents.off('before-mouse-event', this.#pointerMoved);
		// The page's session keeps none of the selection: the overlay, its domain and the world's picker.
		this.#enqueue(async () => {
			const send = (method: string, params: Readonly<Record<string, unknown>> = {}): unknown =>
				this.#debug.send(method, params).catch(() => undefined);
			await Promise.all([
				send('Overlay.setInspectMode', { highlightConfig: HIGHLIGHT_CONFIG, mode: 'none' }),
				send('Overlay.hideHighlight'),
				send('Overlay.disable'),
				send('DOM.disable'),
				send('Runtime.releaseObjectGroup', { objectGroup: OBJECT_GROUP }),
			]);
		});
		this.#ended(element);
	}
}
