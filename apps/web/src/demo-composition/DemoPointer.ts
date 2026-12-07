import { DEMO_ACTIVE_MARK, DEMO_HOVER_MARK, styleDemoPointerMarks } from './demo-pointer-marks';

/** The pointer a mouse is, as browsers number it. */
const MOUSE_POINTER_ID = 1;
/** The page the demo draws around its windows, which the Desktop window's popups stand outside. */
const DEMO_PAGE_SELECTOR = '[data-slot="demo-page"]';
/** The terminal window, which may cover the Desktop window and is no part of it. */
const TERMINAL_WINDOW_SELECTOR = '[data-slot="demo-terminal-window"]';

interface DemoPointerPoint {
	readonly x: number;
	readonly y: number;
}

interface DemoPointerPress {
	/** Where a press out of the pointer's reach went down, or null for one under the pointer. */
	readonly at: DemoPointerPoint | null;
	/** Whether the window let the mouse events follow the pointer's going down. */
	readonly mouse: boolean;
	readonly target: Element;
}

/** What an event carries beside its type, its target and where the pointer stands. */
interface DemoPointerEventParts {
	readonly bubbles?: boolean | undefined;
	readonly button?: number | undefined;
	readonly buttons?: number | undefined;
	readonly detail?: number | undefined;
	/** How far the pointer went since the event before, for a move. */
	readonly movement?: DemoPointerPoint | undefined;
	readonly relatedTarget?: Element | null | undefined;
}

/**
 * The tour's mouse in the Desktop window, which the window hears as a person's: wherever the tour's
 * cursor stands, the pointer is over what the window shows there, so the window's hover states,
 * tooltips and hover-only controls show as under a person's mouse, and a click is the pointer's
 * button going down and up there. The window stays inert, so nothing of the visitor's own reaches
 * it; to find what lies under the cursor, the pointer lifts that for the moment it looks. Popups
 * the window opens into the page's body count as the window's; the terminal window, which a
 * visitor may hold, does not. The pointer marks what it is over and what it presses, which the
 * page's styles read as `:hover` and `:active`.
 */
export class DemoPointer {
	readonly #stopStyling: () => void;
	readonly #view: Window;
	#at: DemoPointerPoint | null = null;
	/** What the pointer is over, and its ancestors up to the window, nearest first. */
	#over: readonly Element[] = [];
	#press: DemoPointerPress | null = null;
	#window: HTMLElement | null = null;

	public constructor(view: Window) {
		this.#view = view;
		this.#stopStyling = styleDemoPointerMarks(view.document);
	}

	/** The Desktop window the pointer moves over, or null while none shows. */
	public attach(window: HTMLElement | null): void {
		if (window === this.#window) return;
		this.leave();
		this.#window = window;
	}

	/** Moves the pointer to `x` and `y` in the page's viewport. */
	public moveTo(x: number, y: number): void {
		const from = this.#at;
		this.#at = { x, y };
		const over = this.#hit(x, y);
		if (over !== (this.#over[0] ?? null)) this.#cross(over);
		if ((from?.x === x && from.y === y) || over === null) return;
		const buttons = this.#press === null ? 0 : 1;
		const movement = from === null ? undefined : { x: x - from.x, y: y - from.y };
		this.#pointer('pointermove', over, { button: -1, buttons, movement });
		// While the window holds a press it cancelled, the mouse's moves stay unheard.
		if (this.#press?.mouse !== false) this.#mouse('mousemove', over, { buttons, movement });
	}

	/** Takes the pointer off the window, as a person's mouse leaves it. */
	public leave(): void {
		this.#endPress();
		this.#cross(null);
		this.#at = null;
	}

	/**
	 * Presses the primary button where the pointer stands, dropping a press never let go. Aimed at a
	 * `target` the pointer is not over, as one the window shows only past a narrow stage's edge, it
	 * presses the middle of `target` itself.
	 */
	public press(target: Element | null = null): void {
		this.#endPress();
		const over = this.#over[0];
		const reached = over !== undefined && (target === null || target.contains(over));
		const pressed = reached ? over : target;
		if (pressed === null) return;
		const at = reached ? null : middleOf(pressed);
		this.#mark(DEMO_ACTIVE_MARK, this.#chainOf(pressed), true);
		const mouse = this.#pointer('pointerdown', pressed, { button: 0, buttons: 1 }, at ?? this.#at);
		if (mouse) {
			this.#mouse('mousedown', pressed, { button: 0, buttons: 1, detail: 1 }, at ?? this.#at);
		}
		this.#press = { at, mouse, target: pressed };
	}

	/** Lets the button go where the pointer stands, which clicks what both ends of the press share. */
	public release(): void {
		const press = this.#endPress();
		if (press === null) return;
		if (press.at !== null) {
			this.#pointer('pointerup', press.target, { button: 0, buttons: 0 }, press.at);
			if (press.mouse) {
				this.#mouse('mouseup', press.target, { button: 0, buttons: 0, detail: 1 }, press.at);
			}
			this.#pointer('click', press.target, { button: 0, buttons: 0, detail: 1 }, press.at);
			return;
		}
		const target = this.#over[0] ?? press.target;
		this.#pointer('pointerup', target, { button: 0, buttons: 0 });
		if (press.mouse) this.#mouse('mouseup', target, { button: 0, buttons: 0, detail: 1 });
		const clicked = sharedAncestor(press.target, target);
		if (clicked !== null) this.#pointer('click', clicked, { button: 0, buttons: 0, detail: 1 });
	}

	/**
	 * Clicks `element` where the tour's cursor did not go, to leave the window as the tour's clicks
	 * did: under the pointer should it stand there, or else in its middle.
	 */
	public clickOn(element: Element): void {
		this.press(element);
		this.release();
	}

	public dispose(): void {
		this.leave();
		this.#window = null;
		this.#stopStyling();
	}

	/** Ends the press, if any, without a word to the window: its marks go, and it is returned. */
	#endPress(): DemoPointerPress | null {
		const press = this.#press;
		this.#press = null;
		if (press !== null) this.#mark(DEMO_ACTIVE_MARK, this.#chainOf(press.target), false);
		return press;
	}

	/** What of the window lies at `x` and `y`, or null where the window shows nothing there. */
	#hit(x: number, y: number): Element | null {
		const window = this.#window;
		if (window === null || !window.isConnected) return null;
		const inert = window.inert;
		window.inert = false;
		let hit: Element | null;
		try {
			hit = window.ownerDocument.elementFromPoint(x, y);
		} finally {
			window.inert = inert;
		}
		return hit !== null && this.#reaches(hit) ? hit : null;
	}

	/** Whether `element` is the window's: in it, or in a popup it opened into the page's body. */
	#reaches(element: Element): boolean {
		const window = this.#window;
		if (window === null || element.closest(TERMINAL_WINDOW_SELECTOR) !== null) return false;
		if (window.contains(element)) return element !== window;
		const page = window.closest(DEMO_PAGE_SELECTOR) ?? window;
		return !page.contains(element) && !element.contains(page);
	}

	/** `element` and its ancestors up to the window, or up to the page's body for a popup. */
	#chainOf(element: Element): Element[] {
		const window = this.#window;
		const { body } = element.ownerDocument;
		const chain: Element[] = [];
		for (let at: Element | null = element; at !== null; at = at.parentElement) {
			if (at === window || at === body) break;
			chain.push(at);
		}
		return chain;
	}

	/**
	 * Moves the pointer from what it was over onto `next`, or off the window: what it leaves hears it
	 * go, then what it enters hears it come, as pointer events and then as mouse events. What the
	 * window took away meanwhile hears nothing: the pointer leaves from what remains of it, as a
	 * browser's does.
	 */
	#cross(next: Element | null): void {
		const before = this.#over.filter((element) => element.isConnected);
		const previous = before[0] ?? null;
		const after = next === null ? [] : this.#chainOf(next);
		const left = before.filter((element) => !after.includes(element));
		const entered = after.filter((element) => !before.includes(element)).reverse();
		const buttons = this.#press === null ? 0 : 1;
		for (const kind of ['pointer', 'mouse'] as const) {
			const send = kind === 'pointer' ? this.#pointer.bind(this) : this.#mouse.bind(this);
			// A pointer event says no button changed; the mouse event beside it names the primary one.
			const button = kind === 'pointer' ? -1 : 0;
			const leaving = { button, buttons, relatedTarget: next };
			const entering = { button, buttons, relatedTarget: previous };
			if (previous !== null) send(`${kind}out`, previous, leaving);
			for (const element of left) send(`${kind}leave`, element, { ...leaving, bubbles: false });
			if (next !== null) send(`${kind}over`, next, entering);
			for (const element of entered) send(`${kind}enter`, element, { ...entering, bubbles: false });
		}
		const gone = this.#over.filter((element) => !after.includes(element));
		this.#mark(DEMO_HOVER_MARK, gone, false);
		this.#mark(DEMO_HOVER_MARK, entered, true);
		this.#over = after;
	}

	#mark(name: string, elements: readonly Element[], marked: boolean): void {
		for (const element of elements) element.toggleAttribute(name, marked);
	}

	/** Sends a pointer event of the mouse; false once the window cancels it. */
	#pointer(
		type: string,
		target: Element,
		parts: DemoPointerEventParts,
		at: DemoPointerPoint | null = this.#at,
	): boolean {
		const pressed = (parts.buttons ?? 0) !== 0;
		const event = new PointerEvent(type, {
			...this.#eventInit(parts, at),
			height: 1,
			isPrimary: true,
			pointerId: MOUSE_POINTER_ID,
			pointerType: 'mouse',
			pressure: pressed ? 0.5 : 0,
			width: 1,
		});
		return target.dispatchEvent(event);
	}

	/** Sends the mouse event a browser sends beside a pointer event; false once the window cancels. */
	#mouse(
		type: string,
		target: Element,
		parts: DemoPointerEventParts,
		at: DemoPointerPoint | null = this.#at,
	): boolean {
		return target.dispatchEvent(new MouseEvent(type, this.#eventInit(parts, at)));
	}

	#eventInit(parts: DemoPointerEventParts, at: DemoPointerPoint | null): MouseEventInit {
		const bubbles = parts.bubbles ?? true;
		return {
			bubbles,
			button: parts.button ?? 0,
			buttons: parts.buttons ?? 0,
			cancelable: bubbles,
			clientX: at?.x ?? 0,
			clientY: at?.y ?? 0,
			composed: bubbles,
			detail: parts.detail ?? 0,
			movementX: parts.movement?.x ?? 0,
			movementY: parts.movement?.y ?? 0,
			relatedTarget: parts.relatedTarget ?? null,
			view: this.#view,
		};
	}
}

/** Where the middle of `element` stands in the page's viewport. */
function middleOf(element: Element): DemoPointerPoint {
	const rect = element.getBoundingClientRect();
	return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** The nearest element that holds both `first` and `second`, either of them included. */
function sharedAncestor(first: Element, second: Element): Element | null {
	for (let at: Element | null = first; at !== null; at = at.parentElement) {
		if (at.contains(second)) return at;
	}
	return null;
}
