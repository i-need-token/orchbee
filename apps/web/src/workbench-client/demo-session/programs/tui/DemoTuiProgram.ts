import { KeyAction, MessageKind, encodeInputRequest } from '@orchbee/terminal-protocol';
import type { Tui } from '@orchbee/web-tui';

import {
	span,
	type DemoInteraction,
	type DemoRaster,
	type DemoScreenContent,
	type DemoScreenSize,
	type DemoStyleTable,
} from '../../screen';
import type {
	DemoCellSize,
	DemoKey,
	DemoProgram,
	DemoProgramHost,
	DemoProgramStatus,
	DemoRenderContext,
	DemoTerminalCommand,
	DemoTerminalInput,
} from '../../terminal';
import type { DemoTuiPageHandle, DemoTuiPlace, DemoTuiSession } from './demo-terminal-interface';
import { rasterizeTuiFrame, tuiInteraction } from './tui-frame-raster';

type KeyPayload = Extract<DemoTerminalCommand, { readonly kind: 'key-input' }>['payload'];

/** A key the program presses as the person would: its code, the text it types, and Control. */
interface DemoTuiKey {
	readonly code: KeyPayload['key'];
	readonly control?: boolean;
	readonly text?: string;
}

/** How many turns the interface takes at once before it lets the page go on. */
const MAXIMUM_TURNS = 64;
/** How many turns a start takes at most to stand where the tour wants it before it first shows. */
const MAXIMUM_START_TURNS = 400;
/** How long a press that should move the interface waits for it before the next. */
const PRESS_PATIENCE_MILLISECONDS = 1_000;
/** How many presses the interface gets to reach one place before the tour leaves it where it is. */
const MAXIMUM_PRESSES = 8;
/** The attachment and capability the interface's input names, which the interface reads neither of. */
const INPUT_ATTACHMENT = '00000000000000000000000000000001';
const INPUT_CAPABILITY = '1';
const NO_MODIFIERS = {
	alt: false,
	altRight: false,
	capsLock: false,
	control: false,
	controlRight: false,
	meta: false,
	metaRight: false,
	numLock: false,
	shift: false,
	shiftRight: false,
} as const;
const COMMAND_KINDS = {
	'focus-input': MessageKind.focusInput,
	'key-input': MessageKind.keyInput,
	'mouse-input': MessageKind.mouseInput,
	'paste-input': MessageKind.pasteInput,
	'text-input': MessageKind.textInput,
} as const;
/** The interface's prefix, which the key that follows it names an action of. */
const PREFIX: DemoTuiKey = { code: 'KeyB', control: true, text: 'b' };
const ROUTE_KEYS: Readonly<Record<string, DemoTuiKey>> = {
	'1': { code: 'Digit1', text: '1' },
	'2': { code: 'Digit2', text: '2' },
	'3': { code: 'Digit3', text: '3' },
	'4': { code: 'Digit4', text: '4' },
	'5': { code: 'Digit5', text: '5' },
	'6': { code: 'Digit6', text: '6' },
	'7': { code: 'Digit7', text: '7' },
	'8': { code: 'Digit8', text: '8' },
	'9': { code: 'Digit9', text: '9' },
	']': { code: 'BracketRight', text: ']' },
	n: { code: 'KeyN', text: 'n' },
};
const DEMO_KEYS: Readonly<Record<DemoKey, DemoTuiKey>> = {
	backspace: { code: 'Backspace' },
	'clear-screen': { code: 'KeyL', control: true, text: 'l' },
	delete: { code: 'Delete' },
	down: { code: 'ArrowDown' },
	end: { code: 'End' },
	'end-of-input': { code: 'KeyD', control: true, text: 'd' },
	enter: { code: 'Enter' },
	escape: { code: 'Escape' },
	home: { code: 'Home' },
	interrupt: { code: 'KeyC', control: true, text: 'c' },
	'kill-line': { code: 'KeyU', control: true, text: 'u' },
	left: { code: 'ArrowLeft' },
	right: { code: 'ArrowRight' },
	tab: { code: 'Tab' },
	up: { code: 'ArrowUp' },
};

function interfaceLocale(locale: string): 'en-US' | 'zh-CN' {
	return locale.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US';
}

function samePlace(left: DemoTuiPlace, right: DemoTuiPlace): boolean {
	return left.tabId === right.tabId && left.workspaceId === right.workspaceId;
}

function blankRaster(size: DemoScreenSize): DemoRaster {
	const cells = Array.from({ length: size.columns }, () => ({
		grapheme: ' ',
		style: 0,
		width: 'narrow' as const,
	}));
	const row = { cells, key: `${size.columns}:blank` };
	return {
		columns: size.columns,
		cursor: { column: 0, row: 0, visible: false },
		rows: Array.from({ length: size.rows }, () => row),
		title: null,
	};
}

/**
 * The real terminal interface, built for the browser, as a bare `orchbee` runs it in a terminal
 * outside the Session: it reaches the Session through a page that plays its Server, draws its own
 * screen, and reads every key, the mouse and focus its terminal sends it. It starts once the page
 * has loaded it and the Session has published, and until then shows nothing, as a full-screen
 * program that has yet to draw. Where the tour wants it on another Tab, it presses the keys a
 * person would, unless the visitor holds it.
 */
export class DemoTuiProgram implements DemoProgram {
	readonly #directory: string;
	readonly #host: DemoProgramHost;
	readonly #session: DemoTuiSession;
	readonly #stopListening: () => void;
	#cell: DemoCellSize = { height: 16, width: 8 };
	#disposed = false;
	#drawing = false;
	/** Whether a call into the interface is under way, which no other call may interrupt. */
	#busy = false;
	#interaction: { readonly key: string; readonly value: DemoInteraction } | null = null;
	#last = 0;
	#locale: 'en-US' | 'zh-CN' = 'en-US';
	#page: DemoTuiPageHandle | null = null;
	/** The press that should move the interface, while it has yet to. */
	#pressed: { readonly at: number; readonly from: DemoTuiPlace } | null = null;
	/** The place the interface is being moved to, and how many presses it took so far. */
	#steering: { readonly place: DemoTuiPlace; presses: number } | null = null;
	#raster: DemoRaster | null = null;
	#size: DemoScreenSize | null = null;
	/** How far the interface's clock runs ahead of the page's, from the turns a start skipped. */
	#skew = 0;
	#text: readonly string[] = [];
	#timer: ReturnType<typeof setTimeout> | null = null;
	#tui: Tui | null = null;
	#woken = false;

	public constructor(host: DemoProgramHost, session: DemoTuiSession, directory: string) {
		this.#host = host;
		this.#session = session;
		this.#directory = directory;
		this.#stopListening = session.subscribe(() => {
			if (this.#tui === null) this.#host.screenChanged();
			else this.#wake();
		});
	}

	public dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#stopListening();
		this.#stop();
	}

	/** Starts the interface over, as it starts again where the tour wants it. */
	public restart(): void {
		if (this.#disposed) return;
		this.#stop();
		this.#host.screenChanged();
	}

	public command(command: DemoTerminalCommand): void {
		this.#send(COMMAND_KINDS[command.kind], command.payload);
	}

	public input(input: DemoTerminalInput): void {
		if (input.kind === 'text') {
			this.#send(MessageKind.textInput, {
				attachmentId: INPUT_ATTACHMENT,
				capabilityRevision: INPUT_CAPABILITY,
				text: input.text,
			});
			return;
		}
		this.#press(DEMO_KEYS[input.key]);
	}

	public raster(
		size: DemoScreenSize,
		cell: DemoCellSize,
		context: DemoRenderContext,
		styles: DemoStyleTable,
	): DemoRaster {
		const locale = interfaceLocale(context.intl.locale);
		// Reached while the interface turns, the screen stays as it was, and draws again after.
		if (this.#busy) {
			queueMicrotask(() => this.#host.screenChanged());
			return this.#raster ?? blankRaster(size);
		}
		if (this.#tui !== null && this.#locale !== locale) this.#stop();
		const resized =
			this.#size?.columns !== size.columns ||
			this.#size.rows !== size.rows ||
			this.#cell.width !== cell.width ||
			this.#cell.height !== cell.height;
		this.#size = size;
		this.#cell = cell;
		this.#drawing = true;
		try {
			if (this.#tui === null) this.#start(locale);
			else if (resized) {
				this.#tui.resize(
					size.columns,
					size.rows,
					size.columns * cell.width,
					size.rows * cell.height,
				);
				this.#turn(false);
			}
		} finally {
			this.#drawing = false;
		}
		const tui = this.#tui;
		if (tui === null) return blankRaster(size);
		const frame = tui.frame();
		try {
			const raster = rasterizeTuiFrame(frame, size, styles, {
				interaction: this.#readInteraction(tui),
				title: tui.title ?? null,
			});
			this.#raster = raster;
			this.#text = raster.rows.map((row) =>
				row.cells
					.map((each) => each.grapheme)
					.join('')
					.trimEnd(),
			);
			return raster;
		} finally {
			frame.free();
		}
	}

	public render(): DemoScreenContent {
		return { cursor: null, lines: this.#text.map((line) => [span(line)]), title: null };
	}

	public status(): DemoProgramStatus {
		return { agent: null, directory: this.#directory, title: 'orchbee' };
	}

	/** Starts the interface at the size it shows at, once the page loaded it and the Session published. */
	#start(locale: 'en-US' | 'zh-CN'): void {
		const module = this.#session.module();
		const size = this.#size;
		if (module === null || size === null || this.#disposed) return;
		const page = this.#session.openPage(() => this.#wake());
		if (page === null) return;
		const cell = this.#cell;
		try {
			this.#tui = new module.Tui(page.page, {
				columns: size.columns,
				effects: [],
				homeFolder: this.#session.homeFolder,
				hostEpoch: page.hostEpoch,
				identitySeed: crypto.getRandomValues(new Uint8Array(16)),
				locale,
				macKeyboard: this.#session.macKeyboard,
				now: this.#now(),
				pixelHeight: size.rows * cell.height,
				pixelWidth: size.columns * cell.width,
				rows: size.rows,
				session: page.session,
				unixMillis: Date.now(),
			});
		} catch (error) {
			page.dispose();
			reportError(error);
			return;
		}
		this.#page = page;
		this.#locale = locale;
		this.#pressed = null;
		this.#steering = null;
		this.#turn(true);
	}

	#stop(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		this.#tui?.free();
		this.#tui = null;
		this.#page?.dispose();
		this.#page = null;
		this.#interaction = null;
		this.#raster = null;
		this.#text = [];
	}

	/** The interface's clock: the page's, ahead by the waits a start skipped, and never back. */
	#now(): number {
		this.#last = Math.max(this.#last, performance.now() + this.#skew);
		return this.#last;
	}

	#wake(): void {
		if (this.#woken || this.#disposed) return;
		this.#woken = true;
		queueMicrotask(() => {
			this.#woken = false;
			this.#turn(false);
		});
	}

	/**
	 * Lets the interface take its turns until it waits: for time to pass, or for news from the
	 * page. Starting, it skips the waits until it stands where the tour wants it, so it first shows
	 * there.
	 */
	#turn(starting: boolean): void {
		const tui = this.#tui;
		if (tui === null || this.#busy || this.#disposed) return;
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		let drawn = false;
		let next: number | undefined = 0;
		let ended: string | undefined;
		let failure: string | undefined;
		try {
			const limit = starting ? MAXIMUM_START_TURNS : MAXIMUM_TURNS;
			for (let count = 0; count < limit; count += 1) {
				this.#busy = true;
				const turn = tui.turn(this.#now());
				this.#busy = false;
				drawn ||= turn.drawn;
				next = turn.next;
				ended = turn.ended;
				failure = turn.failure;
				turn.free();
				if (ended !== undefined || next === undefined) break;
				if (next === 0) continue;
				if (this.#steer() === 'arrived' || !starting) break;
				this.#skew += next;
			}
			for (const effect of tui.takeEffects()) effect.free();
		} catch (error) {
			ended = 'failed';
			failure = String(error);
		} finally {
			this.#busy = false;
		}
		if (ended !== undefined || next === undefined) {
			if (ended === 'failed') {
				reportError(new Error(`The terminal interface failed: ${failure ?? ''}`));
			}
			this.#stop();
			// The terminal shows the shell again once the screen that ended has been drawn.
			queueMicrotask(() => this.#host.exit());
			return;
		}
		this.#timer = setTimeout(() => this.#turn(false), next);
		if (drawn && !this.#drawing) this.#host.screenChanged();
	}

	/**
	 * Presses the keys that take the interface one step toward the Tab the tour wants it on;
	 * 'arrived' once it stands there or nothing wants it elsewhere.
	 */
	#steer(): 'arrived' | 'moving' {
		const target = this.#session.target();
		const page = this.#page;
		if (target === null || page === null) return 'arrived';
		if (this.#steering === null || !samePlace(this.#steering.place, target)) {
			this.#steering = { place: target, presses: 0 };
			this.#pressed = null;
		}
		const steering = this.#steering;
		const shown = page.shownTab();
		if (shown === null) return steering.presses < MAXIMUM_PRESSES ? 'moving' : 'arrived';
		const step = this.#session.route(shown, target);
		if (step.kind !== 'key') {
			this.#pressed = null;
			return 'arrived';
		}
		const now = this.#now();
		const pressed = this.#pressed;
		if (
			pressed !== null &&
			samePlace(pressed.from, shown) &&
			now - pressed.at < PRESS_PATIENCE_MILLISECONDS
		) {
			return 'moving';
		}
		const key = ROUTE_KEYS[step.key];
		// A place the presses never reach is left be, rather than pressed for without end.
		if (key === undefined || steering.presses >= MAXIMUM_PRESSES) return 'arrived';
		steering.presses += 1;
		this.#pressed = { at: now, from: shown };
		this.#press(PREFIX);
		this.#press(key);
		return 'moving';
	}

	#press(key: DemoTuiKey): void {
		const text = key.text ?? '';
		this.#send(MessageKind.keyInput, {
			action: KeyAction.press,
			attachmentId: INPUT_ATTACHMENT,
			capabilityRevision: INPUT_CAPABILITY,
			composing: false,
			consumedModifiers: NO_MODIFIERS,
			key: key.code,
			modifiers: key.control === true ? { ...NO_MODIFIERS, control: true } : NO_MODIFIERS,
			optionAsAlt: false,
			text,
			unshiftedCodepoint: text.codePointAt(0) ?? 0,
		});
	}

	/** Hands the interface one input record, as its terminal's emulator reports what the person did. */
	#send(kind: (typeof COMMAND_KINDS)[keyof typeof COMMAND_KINDS], payload: unknown): void {
		const tui = this.#tui;
		if (tui === null || this.#busy) return;
		const encoded = encodeInputRequest(kind, payload);
		if (!encoded.ok) return;
		this.#busy = true;
		try {
			tui.command(kind, encoded.value, this.#now());
		} finally {
			this.#busy = false;
		}
		this.#wake();
	}

	/** The modes the interface asks of its terminal, the same object while they stay the same. */
	#readInteraction(tui: Tui): DemoInteraction {
		const interaction = tui.interaction;
		try {
			const { bracketedPaste, focusReporting, mouseFormat, mouseTracking } = interaction;
			const key = `${mouseTracking}:${mouseFormat}:${bracketedPaste}:${focusReporting}`;
			if (this.#interaction?.key !== key) {
				this.#interaction = { key, value: tuiInteraction(interaction) };
			}
			return this.#interaction.value;
		} finally {
			interaction.free();
		}
	}
}
