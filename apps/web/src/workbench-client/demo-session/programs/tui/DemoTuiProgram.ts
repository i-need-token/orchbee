import { KeyAction, MessageKind, encodeInputRequest } from '@orchbee/terminal-protocol';
import type { Tui } from '@orchbee/web-tui';
import type { ProjectedTerminalCommand } from '@orchbee/workbench-client-protocol';

import { DEMO_MACHINE_CATALOG } from '../../demo-machines';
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
	DemoProgram,
	DemoProgramHost,
	DemoProgramStatus,
	DemoRenderContext,
	DemoTerminalInput,
} from '../../terminal';
import type {
	DemoTuiPageHandle,
	DemoTuiPlace,
	DemoTuiSession,
	DemoTuiSidebarRow,
} from './demo-terminal-interface';
import { rasterizeTuiFrame, tuiInteraction } from './tui-frame-raster';

type KeyPayload = Extract<ProjectedTerminalCommand, { readonly kind: 'key-input' }>['payload'];
/** The input records the program hands the interface: the keys it presses and the text it types. */
type InputKind = (typeof MessageKind)['keyInput' | 'textInput'];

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
/**
 * The keys that unfold a main Agent row in the interface's Sidebar, as a person presses them: Tab
 * after the prefix takes the Sidebar's focus, the arrows move it and unfold the row, and Escape
 * leaves the Sidebar.
 */
const SIDEBAR_KEYS = {
	down: { code: 'ArrowDown' },
	focus: { code: 'Tab' },
	leave: { code: 'Escape' },
	unfold: { code: 'ArrowRight' },
	up: { code: 'ArrowUp' },
} as const satisfies Readonly<Record<string, DemoTuiKey>>;
/**
 * How long the program waits after each key it presses in the Sidebar, a person's pace: the
 * Sidebar takes no key that comes with the ones that gave it the keyboard, and the interface holds
 * a lone Escape a moment, for a key that would follow it, before it reads it.
 */
const SIDEBAR_KEY_MILLISECONDS = 150;
/** Enter, the one key a demo program answers. */
const ENTER: DemoTuiKey = { code: 'Enter' };

/** The terminal interface ships English and Simplified Chinese; every other locale reads English. */
function interfaceLocale(locale: string): 'en-US' | 'zh-CN' {
	return locale === 'zh-CN' ? 'zh-CN' : 'en-US';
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
 * screen, and takes the keys the tour presses as a person's. It starts once the page has loaded it
 * and the Session has published, and until then shows nothing, as a full-screen program that has
 * yet to draw. Where the tour wants it on another Tab, or a main Agent row of its Sidebar
 * unfolded, it presses the keys a person would.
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
	/**
	 * Where this run of the interface left its Sidebar's focus; null before it first took it, which
	 * then starts on the row of the Workspace shown.
	 */
	#sidebarFocus: DemoTuiSidebarRow | null = null;
	/**
	 * The keys this run of the interface still presses in its Sidebar, one at a time, and when it
	 * pressed the last; null while it presses none there.
	 */
	#sidebarKeys: { readonly at: number; readonly keys: readonly DemoTuiKey[] } | null = null;
	#size: DemoScreenSize | null = null;
	/** How far the interface's clock runs ahead of the page's, from the turns a start skipped. */
	#skew = 0;
	#text: readonly string[] = [];
	#timer: ReturnType<typeof setTimeout> | null = null;
	#tui: Tui | null = null;
	/** The main Agent rows this run of the interface unfolded, or found its Sidebar does not show. */
	readonly #unfolded = new Set<string>();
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

	public input(input: DemoTerminalInput): void {
		if (input.kind === 'text') {
			this.#send(MessageKind.textInput, {
				attachmentId: INPUT_ATTACHMENT,
				capabilityRevision: INPUT_CAPABILITY,
				text: input.text,
			});
			return;
		}
		this.#press(ENTER);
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
				machineCatalog: DEMO_MACHINE_CATALOG,
				now: this.#now(),
				pixelHeight: size.rows * cell.height,
				pixelWidth: size.columns * cell.width,
				rows: size.rows,
				session: page.session,
				...(this.#session.sessionName === null ? {} : { sessionName: this.#session.sessionName }),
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
		this.#sidebarFocus = null;
		this.#sidebarKeys = null;
		this.#unfolded.clear();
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
		// A key due in the Sidebar comes at its time, however long the interface would wait.
		const pressing = this.#sidebarKeys;
		const due =
			pressing === null ? next : Math.max(0, pressing.at + SIDEBAR_KEY_MILLISECONDS - this.#now());
		this.#timer = setTimeout(() => this.#turn(false), Math.min(next, due));
		if (drawn && !this.#drawing) this.#host.screenChanged();
	}

	/**
	 * Presses the keys that take the interface one step toward where the tour wants it: on the Tab
	 * it wants, with the Sidebar's main Agent rows it wants unfolded unfolded. 'arrived' once it
	 * stands there, or nothing wants it elsewhere.
	 */
	#steer(): 'arrived' | 'moving' {
		const page = this.#page;
		if (page === null) return 'arrived';
		if (this.#pressSidebarKey() === 'moving') return 'moving';
		const target = this.#session.target();
		if (target !== null && this.#steerTo(page, target) === 'moving') return 'moving';
		return this.#unfold(page);
	}

	/**
	 * Presses the keys that take the interface one step toward the Tab `target`; 'arrived' once it
	 * stands there.
	 */
	#steerTo(page: DemoTuiPageHandle, target: DemoTuiPlace): 'arrived' | 'moving' {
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

	/**
	 * Presses the next key under way in the Sidebar once its time has come; 'arrived' once none is,
	 * and the last has had its time.
	 */
	#pressSidebarKey(): 'arrived' | 'moving' {
		const pressing = this.#sidebarKeys;
		if (pressing === null) return 'arrived';
		const now = this.#now();
		if (now - pressing.at < SIDEBAR_KEY_MILLISECONDS) return 'moving';
		const [key, ...rest] = pressing.keys;
		if (key === undefined) {
			this.#sidebarKeys = null;
			return 'arrived';
		}
		this.#press(key);
		this.#sidebarKeys = { at: now, keys: rest };
		return 'moving';
	}

	/**
	 * Starts the keys that unfold the next main Agent row the tour wants unfolded in the Sidebar,
	 * as a person presses them: the prefix and Tab give the Sidebar the keyboard, the arrows take
	 * its focus from the row it starts on to that row, the right arrow unfolds it, and Escape leaves
	 * the Sidebar. 'arrived' once each row the tour wants unfolded is, or is left folded where the
	 * Sidebar does not show it.
	 */
	#unfold(page: DemoTuiPageHandle): 'arrived' | 'moving' {
		const wanted = this.#session.unfolded().find((row) => !this.#unfolded.has(row));
		if (wanted === undefined) return 'arrived';
		const shown = page.shownTab();
		if (shown === null) return 'moving';
		const from = this.#sidebarFocus ?? { kind: 'workspace', workspaceId: shown.workspaceId };
		const moves = this.#session.sidebarMoves(from, wanted, this.#unfolded);
		this.#unfolded.add(wanted);
		if (moves === null) return 'moving';
		const arrow = moves < 0 ? SIDEBAR_KEYS.up : SIDEBAR_KEYS.down;
		this.#press(PREFIX);
		this.#press(SIDEBAR_KEYS.focus);
		this.#sidebarKeys = {
			at: this.#now(),
			keys: [
				...Array.from({ length: Math.abs(moves) }, () => arrow),
				SIDEBAR_KEYS.unfold,
				SIDEBAR_KEYS.leave,
			],
		};
		this.#sidebarFocus = { kind: 'agent', presentationId: wanted };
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
	#send(kind: InputKind, payload: unknown): void {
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
