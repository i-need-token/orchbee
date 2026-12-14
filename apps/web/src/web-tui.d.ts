// The browser build of the Orchbee terminal interface, which only the website demo loads: the
// `web-tui` crate under this application builds it to Cargo's target directory, where the demo's
// build finds it under this name. The `web_tui.d.ts` that wasm-bindgen writes beside it is the
// authority; this declares the part of it the demo uses, so the application type-checks while the
// module is not built, and `scripts/check-web-tui-declarations.mjs` holds it to that file each time
// the demo's scripts build the module.

export type TuiEffectKind = 'bell' | 'clipboard' | 'notification' | 'sound';
export type TuiEnded = 'left' | 'stopped' | 'failed';
export type TuiMouseFormat = 'default' | 'utf8' | 'sgr' | 'urxvt' | 'sgr-pixels';
export type TuiMouseTracking = 'none' | 'x10' | 'normal' | 'button' | 'any';
export type TuiRefusal = 'paste-mode-changed' | 'unsupported';
export type TuiStreamMode = 'request' | 'state' | 'events' | 'invalidations';
export type TuiHostEffect =
	| 'clipboard'
	| 'browser'
	| 'saved-machines'
	| 'directory-input'
	| 'worktrees'
	| 'agent-launch'
	| 'position-storage'
	| 'configuration-file'
	| 'system-notification'
	| 'window-title'
	| 'graphics';

export interface TuiPage {
	workbench(request: string): string;
	subscribe(request: string, mode: TuiStreamMode): TuiPageStream | undefined;
	attach(terminal: string, attachment: string, hostEpoch: string): TuiPageViewer | undefined;
}

export interface TuiPageStream {
	next(): string | undefined;
	close(): void;
}

export interface TuiPageViewer {
	poll(): Uint8Array | undefined;
	frameApplied(sequence: bigint): void;
	needSnapshot(): void;
	setPaused(paused: boolean): void;
	input(bytes: Uint8Array): void;
	paste(bytes: Uint8Array): void;
	resize(columns: number, rows: number, cellWidth: number, cellHeight: number): void;
	detach(): void;
}

export interface TuiOptions {
	columns: number;
	rows: number;
	pixelWidth: number;
	pixelHeight: number;
	now: number;
	unixMillis?: number;
	locale: 'en-US' | 'zh-CN';
	homeFolder?: string;
	macKeyboard: boolean;
	identitySeed: Uint8Array;
	session: readonly string[];
	sessionName?: string;
	machineCatalog?: string;
	hostEpoch?: string;
	effects: readonly TuiHostEffect[];
}

export declare class Tui {
	constructor(page: TuiPage, options: TuiOptions);
	command(kind: number, payload: Uint8Array, now: number): TuiRefusal | undefined;
	frame(): TuiFrame;
	resize(columns: number, rows: number, pixelWidth: number, pixelHeight: number): void;
	takeEffects(): TuiEffect[];
	turn(now: number): TuiTurn;
	readonly interaction: TuiInteraction;
	readonly title: string | undefined;
	free(): void;
}

export declare class TuiEffect {
	private constructor();
	readonly body: string | undefined;
	readonly kind: TuiEffectKind;
	readonly text: string | undefined;
	readonly title: string | undefined;
	free(): void;
}

export declare class TuiFrame {
	private constructor();
	readonly columns: number;
	readonly cursorColumn: number | undefined;
	readonly cursorRow: number | undefined;
	readonly graphemes: string[];
	readonly rows: number;
	readonly styleIndices: Uint16Array;
	readonly styles: Uint32Array;
	readonly widths: Uint8Array;
	free(): void;
}

export declare class TuiInteraction {
	private constructor();
	readonly bracketedPaste: boolean;
	readonly focusReporting: boolean;
	readonly mouseFormat: TuiMouseFormat;
	readonly mouseTracking: TuiMouseTracking;
	free(): void;
}

export declare class TuiTurn {
	private constructor();
	readonly drawn: boolean;
	readonly ended: TuiEnded | undefined;
	readonly failure: string | undefined;
	readonly next: number | undefined;
	free(): void;
}
