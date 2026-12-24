import { setTimeout as delay } from 'node:timers/promises';

import type { Input } from 'electron';
import { z } from 'zod';

import {
	MAXIMUM_READ_BYTES,
	OperationFailure,
	OperationRun,
	utf8Prefix,
	wellFormed,
	type PageHostState,
	type PageInput,
	type PageDialogNote,
	type PageNavigationTarget,
	type PageOperation,
	type PageOperationAnswer,
	type PageFailedOutcome,
	type PageOperationOutcome,
	type PageOperator,
	type PageWaitCondition,
} from './page-operations';
import { holdsTextExpression, TEXT_EXPRESSION } from './page-scripts';
import { PageDebugger } from './PageDebugger';
import { PageInteraction } from './PageInteraction';
import { PageLeaveForecast } from './PageLeaveForecast';
import { PagePicker, type PickedElement } from './PagePicker';
import { PageReferences } from './PageReferences';
import { PageRelay, type MachinePort } from './PageRelay';
import type { PageDialog, PageSurface } from './PageSurface';

const MAXIMUM_CONSOLE_ENTRIES = 500;
const MAXIMUM_CONSOLE_TEXT_BYTES = 2 * 1024;
const MAXIMUM_SCREENSHOT_BYTES = 16 * 1024 * 1024;
const MAXIMUM_SCREENSHOT_EXTENT = 16_384;
/** How often a screenshot tries to capture the page, and how long it waits between tries. */
const CAPTURE_ATTEMPTS = 5;
const CAPTURE_RETRY_MILLISECONDS = 100;
/** How long a console read waits for the network failures the page logged before it was asked. */
const LOG_REPLAY_MILLISECONDS = 1_000;
/** How often a wait for text reads the page again. */
const TEXT_POLL_MILLISECONDS = 200;
/** How long a leave check waits for a page that does not answer before it closes it anyway. */
const LEAVE_CHECK_MILLISECONDS = 5_000;
/** How long a page may leave a check of whether it answers unanswered before it counts as not answering. */
const ANSWER_MILLISECONDS = 5_000;
/** Chromium's `net::ERR_ABORTED`: another navigation, or a download, replaced the load. */
const ERR_ABORTED = -3;
const DONE: PageOperationOutcome = { kind: 'done' };
/** How many of its last picks a page keeps for the references the document asks of them. */
const KEPT_PICKS = 16;

const LogEntrySchema = z.object({
	entry: z.object({
		level: z.string(),
		source: z.string(),
		text: z.string(),
		timestamp: z.number(),
		url: z.string().optional(),
	}),
});

/** The last load id handed out, from the clock at first, so that the loads of Desktop runs differ. */
let lastLoadId = Date.now() * 1000;

function nextLoadId(): string {
	lastLoadId += 1;
	return String(lastLoadId);
}

/** The last pick id handed out: the picks of every page differ, as the document names them. */
let lastPickId = 0;

function failed(reason: OperationFailure['reason']): PageFailedOutcome {
	return { kind: 'failed', reason };
}

/** Whose references an operation uses: each terminal's Agent reads its own. */
function operatorKey(operator: PageOperator): string {
	return operator.kind === 'terminal' ? terminalKey(operator.presentationId) : 'external';
}

/** The references of the Agent of terminal `presentationId`. */
function terminalKey(presentationId: string): string {
	return `terminal:${presentationId}`;
}

/** A PNG image's size, from its header. */
function pngSize(png: Buffer): { readonly height: number; readonly width: number } | null {
	if (png.length < 24 || png.toString('latin1', 12, 16) !== 'IHDR') return null;
	return { height: png.readUInt32BE(20), width: png.readUInt32BE(16) };
}

/** A whole address `pattern` matches, where `*` stands for any characters but `/`, `**` for any. */
function urlPattern(pattern: string): RegExp {
	const characters = [...pattern];
	let source = '';
	for (let index = 0; index < characters.length; index += 1) {
		const character = characters[index] ?? '';
		if (character !== '*') {
			source += character.replaceAll(/[$()*+.?[\\\]^{|}]/gu, '\\$&');
		} else if (characters[index + 1] === '*') {
			source += '.*';
			index += 1;
		} else {
			source += '[^/]*';
		}
	}
	return new RegExp(`^${source}$`, 'u');
}

interface ConsoleRecord {
	readonly at: number;
	readonly level: 'error' | 'warning';
	readonly text: string;
}

/** An element the person picked in the page, as the document hears of it. */
type PagePick = Omit<PickedElement, 'backendNodeId'> & { readonly pickId: number };

/** What the operations need of the page they run on. */
export interface PageOperationsOwner {
	/** Navigates the page as the document's address bar does, opening a page that closed itself again. */
	navigate(target: PageNavigationTarget | { readonly kind: 'stop' }): void;
	/** Something the page host reports of the page changed. */
	changed(): void;
	/** The page's debug connection opened or closed. */
	debugConnectionChanged(): void;
	/** The page closed its JavaScript dialog, as a debug connection's program answered it. */
	dialogClosed(): void;
	/** The JavaScript dialog of the page that waits for the person, if one does. */
	heldDialog(): PageDialogNote | null;
	/**
	 * Opens a port on remote machine `machine` whose connections reach port `near` here, and calls
	 * `ended` once it is gone; null when the machine opens none.
	 */
	machinePort(machine: string, near: number, ended: () => void): Promise<MachinePort | null>;
	/** The person's selection of an element of the page ended: with the element picked, or none. */
	picked(pick: PagePick | null): void;
}

/**
 * The operations of one page instance, run one at a time on its own surface, each within its
 * deadline: reads of its snapshot, text and console, a screenshot of what it shows, a person's
 * input, navigation and waits, over the page's own DevTools protocol session. It names each load
 * of the page, which references bind to, keeps the errors and warnings of the current load, and
 * knows whether the page asked before it was left, which only a person then decides.
 */
export class PageOperations {
	readonly #owner: PageOperationsOwner;
	readonly #references = new PageReferences();
	#surface: PageSurface;
	#debugger: PageDebugger;
	#interaction: PageInteraction;
	#disposed = false;
	/** The load the page shows, and the one a navigation started until it commits or ends. */
	#committed = nextLoadId();
	#pending: string | null = null;
	#confirmsLeaving = false;
	/**
	 * The page's navigations to another document as they start, its navigations within its document
	 * and its refused leaves, which a navigation compares.
	 */
	#starts = 0;
	#inPage = 0;
	#prevented = 0;
	#card: string | null = null;
	#console: ConsoleRecord[] = [];
	/** The network failures of the current load already kept, as a new session reports them again. */
	readonly #networkSeen = new Set<string>();
	#queue: Promise<void> = Promise.resolve();
	readonly #runs = new Set<OperationRun>();
	readonly #waiters = new Set<() => void>();
	/** Ends a leave check in progress. */
	#leave: ((left: boolean) => void) | null = null;
	/**
	 * Whether a window showed the page's surface, which gives it a size; until then operations give
	 * it one through the protocol, which `#sized` records.
	 */
	#showed = false;
	#sized = false;
	/** The check of whether the page answers that runs, if any. */
	#answerCheck: object | null = null;
	/** The page's debug connection, while one is open. */
	#relay: PageRelay | null = null;
	/**
	 * Whether a debug connection's program is connected, and how many operations send input: the
	 * page's file choosers are cancelled while either is.
	 */
	#relayDriven = false;
	#sending = 0;
	/** The person's selection of an element, while one runs, and the elements picked in the load. */
	#picker: PagePicker | null = null;
	readonly #picks = new Map<number, number>();
	/** Whether the page asks before it is left, foreseen while the owner wants to know ahead. */
	#forecast: PageLeaveForecast | null = null;

	constructor(owner: PageOperationsOwner, surface: PageSurface) {
		this.#owner = owner;
		this.#surface = surface;
		this.#debugger = this.#debuggerOf(surface);
		this.#interaction = new PageInteraction(surface.contents, this.#debugger);
		this.#card = surface.card?.kind ?? null;
		this.#follow(surface);
	}

	/** Whether an operation runs on the page now. */
	get running(): boolean {
		return this.#runs.size > 0;
	}

	/** Whether the page asked before it was left in its current load. */
	get confirmsLeaving(): boolean {
		return this.#confirmsLeaving;
	}

	/** Whether the page would ask before it is left now, as far as it is foreseen. */
	get foreseesAsking(): boolean {
		return this.#forecast?.asks ?? false;
	}

	/**
	 * Starts or stops foreseeing whether the page asks before it is left, ahead of a leave it would
	 * refuse.
	 */
	foreseeLeaving(foresee: boolean): void {
		if (foresee === (this.#forecast !== null) || this.#disposed) return;
		if (foresee) {
			this.#forecast = this.#forecastOf(this.#surface);
			return;
		}
		this.#forecast?.end();
		this.#forecast = null;
		this.#owner.changed();
	}

	/** Whether the page's debug connection is open. */
	get debugConnection(): boolean {
		return this.#relay !== null;
	}

	/** Closes the page's debug connection, its programs' connections with it, and voids its token. */
	closeDebugConnection(): void {
		const relay = this.#relay;
		if (relay === null) return;
		this.#relay = null;
		relay.close();
		this.#relayDriven = false;
		if (!this.#surface.ended) this.#intercept().catch(() => undefined);
		this.#owner.debugConnectionChanged();
	}

	/** Whether the person selects an element of the page now. */
	get picking(): boolean {
		return this.#picker !== null;
	}

	/**
	 * Starts the person's selection of an element of the page, unless it shows a card instead; the
	 * owner hears how it ended. Whether a selection runs.
	 */
	pick(): boolean {
		if (this.#picker !== null) return true;
		const surface = this.#surface;
		if (this.#disposed || surface.ended || surface.card !== null) return false;
		const loadId = this.#committed;
		const picker: PagePicker = new PagePicker(surface.contents, this.#debugger, (element) =>
			this.#picked(picker, loadId, element),
		);
		this.#picker = picker;
		picker.start(this.#sending > 0);
		return true;
	}

	/** Ends the person's selection of an element without a pick. */
	endPick(): void {
		this.#picker?.end();
	}

	/** Whether the person's key `input` belongs to their selection, which the page then never sees. */
	pickKey(input: Input): boolean {
		return this.#picker?.key(input) ?? false;
	}

	/**
	 * The reference `@eN` of pick `pickId` for the Agent of terminal `presentationId`, which only its
	 * operations resolve; null once the load the element was picked in ended.
	 */
	reference(pickId: number, presentationId: string): number | null {
		const backendNodeId = this.#picks.get(pickId);
		if (backendNodeId === undefined) return null;
		return this.#references.issue(terminalKey(presentationId), backendNodeId, this.#committed);
	}

	/** Follows the page's new surface, as a page that closed itself opens again: a new load. */
	bind(surface: PageSurface): void {
		if (surface === this.#surface || this.#disposed) return;
		this.#picker?.end();
		this.closeDebugConnection();
		this.#surface = surface;
		this.#debugger = this.#debuggerOf(surface);
		this.#interaction = new PageInteraction(surface.contents, this.#debugger);
		if (this.#forecast !== null) {
			this.#forecast.end();
			this.#forecast = this.#forecastOf(surface);
		}
		this.#card = surface.card?.kind ?? null;
		this.#pending = null;
		this.#showed = false;
		this.#sized = false;
		this.#follow(surface);
		this.#commit();
	}

	/** A window shows the page, at the size of its place, which replaces one operations gave it. */
	shown(): void {
		if (this.#showed) return;
		this.#showed = true;
		if (!this.#sized) return;
		this.#sized = false;
		this.#debugger.send('Emulation.clearDeviceMetricsOverride').catch(() => undefined);
	}

	/** The page's state as the page host reports it. */
	state(): PageHostState {
		const surface = this.#surface;
		const loadId = this.#committed;
		const card = surface.card;
		if (card === null) {
			if (surface.ended) return { kind: 'placed' };
			if (this.#pending === null && !surface.loading) return { kind: 'ready', loadId };
			return { kind: 'loading', loadId: this.#pending ?? loadId };
		}
		switch (card.kind) {
			case 'authentication':
				return { kind: 'loading', loadId: this.#pending ?? loadId };
			case 'certificate':
				return { kind: 'failed', loadId, reason: 'certificate' };
			case 'closed':
				return { kind: 'closed' };
			case 'crashed':
				return { kind: 'failed', loadId, reason: 'crashed' };
			case 'load-failed':
				return { kind: 'failed', loadId, reason: 'unreachable' };
			case 'machine-too-old':
			case 'machine-unreachable':
				return { kind: 'failed', reason: 'machine-disconnected' };
			case 'unresponsive':
				return { kind: 'failed', loadId, reason: 'unresponsive' };
		}
	}

	/** What the page shows changed, its card among it. */
	changed(): void {
		const card = this.#surface.card?.kind ?? null;
		if (card !== this.#card) {
			this.#card = card;
			// A page whose process ended answers nothing more: what waits on it ends now.
			if (card === 'crashed') for (const run of this.#runs) run.stop('page-gone');
			// Nor does its debug connection's: its programs' connections end instead of waiting.
			this.#relay?.suspend(card === 'crashed' || card === 'unresponsive');
		}
		this.#poke();
	}

	/**
	 * Runs `operation` for `operator` once the operations before it ended, within `deadline`, until
	 * `withdrawal` aborts it. It never moves the person's keyboard, and an outcome nobody knows is
	 * never retried.
	 */
	operate(
		operator: PageOperator,
		operation: PageOperation,
		deadline: number,
		unshownSize: { readonly height: number; readonly width: number },
		withdrawal: AbortSignal,
	): Promise<PageOperationAnswer> {
		const run = new OperationRun(deadline);
		const withdrawn = (): void => run.stop('withdrawn');
		if (withdrawal.aborted) withdrawn();
		else withdrawal.addEventListener('abort', withdrawn, { once: true });
		const previous = this.#queue;
		const outcome = (async (): Promise<PageOperationOutcome> => {
			try {
				await run.within(previous);
				if (this.#disposed) throw new OperationFailure('content-unavailable');
				this.#runs.add(run);
				// The page waits on the person's answer to its dialog, which no operation gives for them.
				if (this.#owner.heldDialog() !== null) throw new OperationFailure('dialog-open');
				await this.#size(run, unshownSize);
				return await this.#perform(run, operator, operation);
			} catch (error) {
				if (run.passedDeadline(error)) this.#checkAnswers();
				return run.failed(error);
			} finally {
				withdrawal.removeEventListener('abort', withdrawn);
				this.#runs.delete(run);
				run.end();
				this.#debugger.release();
			}
		})();
		this.#queue = outcome.then(() => undefined);
		return outcome.then((ended) => ({ outcome: ended, raised: run.raised }));
	}

	/**
	 * Names a dialog the page showed while an operation ran in that operation's answer, which the
	 * page's owner answered at once, as nobody waits on it.
	 */
	dialogAnswered(dialog: PageDialog, accepted: boolean): void {
		for (const run of this.#runs) {
			run.raise({
				answer: accepted ? 'accepted' : 'dismissed',
				dialog: dialog.kind,
				kind: 'dialog',
				message: dialog.message,
			});
		}
	}

	/**
	 * Runs the page's leave check and closes its contents, unless the page asks before it is left;
	 * then it stays as it is, as only a person decides to leave it.
	 */
	leave(): Promise<boolean> {
		const surface = this.#surface;
		if (this.#disposed || surface.ended || surface.card?.kind === 'crashed') {
			return Promise.resolve(true);
		}
		const contents = surface.contents;
		const prevented = this.#prevented;
		return new Promise<boolean>((resolve) => {
			let timer: NodeJS.Timeout | undefined;
			const finish = (left: boolean): void => {
				if (this.#leave !== finish) return;
				this.#leave = null;
				clearTimeout(timer);
				this.#waiters.delete(waiter);
				resolve(left);
			};
			const waiter = (): void => {
				if (this.#prevented !== prevented) finish(false);
			};
			this.#leave?.(false);
			this.#leave = finish;
			this.#waiters.add(waiter);
			contents.once('destroyed', () => finish(true));
			timer = setTimeout(() => {
				// A page that never answers its leave check goes, as Chromium lets a hung page go.
				if (!contents.isDestroyed()) contents.close();
				finish(true);
			}, LEAVE_CHECK_MILLISECONDS);
			contents.close({ waitForBeforeUnload: true });
		});
	}

	/** The page instance ended: what runs on it ends, as closed. */
	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#picker?.end();
		this.#forecast?.end();
		this.#forecast = null;
		this.closeDebugConnection();
		for (const run of this.#runs) run.stop('closed');
		this.#leave?.(true);
	}

	/**
	 * Gives a page no window showed yet `size`: Chromium lays out a hidden page that never showed at
	 * no size at all, where no element can take a pointer.
	 */
	async #size(
		run: OperationRun,
		size: { readonly height: number; readonly width: number },
	): Promise<void> {
		if (this.#showed || this.#sized || this.#surface.ended) return;
		await run.within(
			this.#debugger.send('Emulation.setDeviceMetricsOverride', {
				deviceScaleFactor: 0,
				height: size.height,
				mobile: false,
				width: size.width,
			}),
		);
		this.#sized = true;
	}

	#debuggerOf(surface: PageSurface): PageDebugger {
		const debug: PageDebugger = new PageDebugger(
			surface.contents,
			(method, params) => {
				if (this.#surface === surface && !this.#disposed) this.#debuggerEvent(method, params);
			},
			() => {
				// A new session starts without the size an earlier one gave the page.
				if (this.#surface === surface) this.#sized = false;
				// The session reports the network failures the page logged so far, which Chromium leaves
				// out of the console messages Electron reports.
				debug.send('Log.enable').catch(() => undefined);
			},
		);
		return debug;
	}

	#forecastOf(surface: PageSurface): PageLeaveForecast {
		return new PageLeaveForecast(surface.contents, this.#debugger, () => {
			if (this.#surface === surface && !this.#disposed) this.#owner.changed();
		});
	}

	#follow(surface: PageSurface): void {
		const contents = surface.contents;
		const current = (): boolean => this.#surface === surface && !this.#disposed;
		contents.on('did-start-navigation', (details) => {
			if (!current() || !details.isMainFrame || details.isSameDocument) return;
			// A selection is of the document the person sees, which the navigation leaves.
			this.#picker?.end();
			this.#pending = nextLoadId();
			this.#starts += 1;
			this.#owner.changed();
			this.#poke();
		});
		contents.on('did-navigate', () => {
			if (current()) this.#commit();
		});
		contents.on('did-fail-load', (_event, errorCode, _description, _url, isMainFrame) => {
			// Chromium shows its error page in place of the document the page had.
			if (current() && isMainFrame && errorCode !== ERR_ABORTED && this.#pending !== null) {
				this.#commit();
			}
		});
		contents.on('did-navigate-in-page', (_event, _url, isMainFrame) => {
			if (!current() || !isMainFrame) return;
			this.#inPage += 1;
			this.#poke();
		});
		contents.on('did-stop-loading', () => {
			if (!current()) return;
			// A navigation that ends without a document of its own leaves the page as it was.
			this.#pending = null;
			this.#poke();
		});
		contents.on('will-prevent-unload', (event) => {
			// Only a person may leave the page, and their choice lets the check pass.
			if (!current() || event.defaultPrevented) return;
			this.#prevented += 1;
			this.#confirmsLeaving = true;
			this.#owner.changed();
			this.#poke();
		});
		contents.on('console-message', (details) => {
			if (!current() || (details.level !== 'error' && details.level !== 'warning')) return;
			// Electron's own warnings about how Orchbee was built are not the page's.
			if (details.sourceId.startsWith('node:electron/')) return;
			const location =
				details.sourceId === '' ? '' : ` (${details.sourceId}:${details.lineNumber})`;
			this.#record(Date.now(), details.level, `${details.message}${location}`);
		});
		contents.on('destroyed', () => {
			if (!current()) return;
			this.#picker?.end();
			for (const run of this.#runs) run.stop(this.#leave === null ? 'page-gone' : 'closed');
			this.#poke();
		});
	}

	/**
	 * Checks whether the page answers at all after an operation it left unanswered until its
	 * deadline. One that leaves the check unanswered for a while shows that it stopped answering, as
	 * Chromium shows of a page a person waits on but never of a hidden one, until it answers again.
	 */
	#checkAnswers(): void {
		const surface = this.#surface;
		// A page that waits on the person's answer to a dialog answers nothing else meanwhile.
		const waits = (): boolean =>
			surface.ended || surface.card !== null || this.#owner.heldDialog() !== null;
		if (this.#answerCheck !== null || this.#disposed || waits()) return;
		const check = {};
		this.#answerCheck = check;
		const timer = setTimeout(() => {
			if (this.#answerCheck === check && !waits()) surface.showCard({ kind: 'unresponsive' });
		}, ANSWER_MILLISECONDS);
		// A check its process ending cuts short tells nothing; the page shows that it ended instead.
		const settle = (answered: boolean): void => {
			clearTimeout(timer);
			if (this.#answerCheck !== check) return;
			this.#answerCheck = null;
			if (answered && surface.card?.kind === 'unresponsive') surface.showCard(null);
		};
		this.#debugger.evaluate('0').then(
			() => settle(true),
			() => settle(false),
		);
	}

	#commit(): void {
		this.#answerCheck = null;
		this.#committed = this.#pending ?? nextLoadId();
		this.#pending = null;
		this.#confirmsLeaving = false;
		this.#console = [];
		this.#networkSeen.clear();
		this.#references.clear();
		this.#picks.clear();
		this.#owner.changed();
		this.#poke();
	}

	#picked(picker: PagePicker, loadId: string, element: PickedElement | null): void {
		if (this.#picker !== picker) return;
		this.#picker = null;
		if (element === null || loadId !== this.#committed || this.#disposed) {
			this.#owner.picked(null);
			return;
		}
		const { backendNodeId, ...named } = element;
		lastPickId += 1;
		this.#picks.set(lastPickId, backendNodeId);
		for (const pickId of this.#picks.keys()) {
			if (this.#picks.size <= KEPT_PICKS) break;
			this.#picks.delete(pickId);
		}
		this.#owner.picked({ ...named, pickId: lastPickId });
	}

	#debuggerEvent(method: string, params: unknown): void {
		this.#picker?.event(method, params);
		if (method === 'Page.fileChooserOpened') {
			for (const run of this.#runs) run.raise({ kind: 'file-chooser' });
			return;
		}
		if (method === 'Page.javascriptDialogClosed') {
			this.#owner.dialogClosed();
			return;
		}
		if (method !== 'Log.entryAdded') return;
		const parsed = LogEntrySchema.safeParse(params);
		if (!parsed.success) return;
		const { level, source, text, timestamp, url } = parsed.data.entry;
		if (source !== 'network' || (level !== 'error' && level !== 'warning')) return;
		const message = url === undefined || url === '' ? text : `${text} (${url})`;
		const key = `${timestamp}\n${message}`;
		if (this.#networkSeen.has(key)) return;
		this.#networkSeen.add(key);
		this.#record(timestamp, level, message);
	}

	/** Keeps one error or warning in the order it was logged, the latest ones only. */
	#record(at: number, level: 'error' | 'warning', text: string): void {
		let index = this.#console.length;
		while (index > 0 && (this.#console[index - 1]?.at ?? 0) > at) index -= 1;
		this.#console.splice(index, 0, {
			at,
			level,
			text: utf8Prefix(wellFormed(text), MAXIMUM_CONSOLE_TEXT_BYTES),
		});
		if (this.#console.length > MAXIMUM_CONSOLE_ENTRIES) this.#console.shift();
	}

	#poke(): void {
		for (const waiter of this.#waiters) waiter();
	}

	/** Settles once `check` gives an outcome, which it is asked again after each page event. */
	async #until(
		run: OperationRun,
		check: () => PageOperationOutcome | undefined,
	): Promise<PageOperationOutcome> {
		const now = check();
		if (now !== undefined) return now;
		let waiter: (() => void) | undefined;
		const settled = new Promise<PageOperationOutcome>((resolve) => {
			waiter = () => {
				const outcome = check();
				if (outcome !== undefined) resolve(outcome);
			};
			this.#waiters.add(waiter);
		});
		try {
			return await run.within(settled);
		} finally {
			if (waiter !== undefined) this.#waiters.delete(waiter);
		}
	}

	/** Why the page cannot be operated now: it shows a card instead of the site. */
	#failure(): PageFailedOutcome | undefined {
		const card = this.#surface.card;
		if (card === null && !this.#surface.ended) return undefined;
		return failed(card?.kind === 'authentication' ? 'auth-required' : 'page-failed');
	}

	#showing(): void {
		const failure = this.#failure();
		if (failure?.kind === 'failed') throw new OperationFailure(failure.reason);
	}

	async #perform(
		run: OperationRun,
		operator: PageOperator,
		operation: PageOperation,
	): Promise<PageOperationOutcome> {
		switch (operation.kind) {
			case 'read':
				return operation.source === 'console'
					? this.#readConsole(run)
					: this.#read(run, operatorKey(operator), operation.source);
			case 'screenshot':
				return this.#screenshot(run);
			case 'send':
				await this.#send(run, operatorKey(operator), operation.input);
				return DONE;
			case 'navigate':
				return this.#navigate(run, operation.to);
			case 'wait':
				return this.#wait(run, operation.until);
			case 'cdp-start':
				return this.#openDebugConnection(
					run,
					operator.kind === 'terminal' ? operator.machine : undefined,
				);
			case 'cdp-close':
				run.reached = true;
				this.closeDebugConnection();
				return DONE;
		}
	}

	async #read(
		run: OperationRun,
		operator: string,
		source: 'snapshot' | 'text',
	): Promise<PageOperationOutcome> {
		for (;;) {
			this.#showing();
			const loadId = this.#committed;
			let text: string;
			if (source === 'snapshot') {
				text = await this.#references.snapshot(this.#debugger, run, operator, loadId);
			} else {
				const value = await run.within(this.#debugger.evaluate(TEXT_EXPRESSION));
				text = typeof value === 'string' ? value : '';
			}
			// A read that a new load overtook reads that load instead.
			if (loadId !== this.#committed) continue;
			return { kind: source, loadId, text: utf8Prefix(wellFormed(text), MAXIMUM_READ_BYTES) };
		}
	}

	async #readConsole(run: OperationRun): Promise<PageOperationOutcome> {
		await Promise.race([
			this.#debugger.send('Log.enable').catch(() => undefined),
			delay(Math.max(0, Math.min(LOG_REPLAY_MILLISECONDS, run.deadline - Date.now()))),
		]);
		run.check();
		return {
			entries: this.#console.map(({ level, text }) => ({ level, text })),
			kind: 'console',
			loadId: this.#committed,
		};
	}

	/**
	 * What the page's viewport shows, as PNG, as Electron captures it: a page no window shows draws
	 * its first frame only once a capture asks for it, which the capture after it then has.
	 */
	async #screenshot(run: OperationRun): Promise<PageOperationOutcome> {
		this.#showing();
		const loadId = this.#committed;
		let png: Buffer | null = null;
		for (let attempt = 1; png === null; attempt += 1) {
			const image = await run.within(this.#surface.capture()).catch(() => {
				run.check();
				return null;
			});
			if (image !== null && !image.isEmpty()) png = image.toPNG();
			else if (attempt >= CAPTURE_ATTEMPTS) throw new OperationFailure('unavailable');
			else await run.within(delay(CAPTURE_RETRY_MILLISECONDS));
		}
		const size = png === null ? null : pngSize(png);
		if (
			png === null ||
			size === null ||
			png.length > MAXIMUM_SCREENSHOT_BYTES ||
			size.width < 1 ||
			size.height < 1 ||
			size.width > MAXIMUM_SCREENSHOT_EXTENT ||
			size.height > MAXIMUM_SCREENSHOT_EXTENT
		) {
			throw new OperationFailure('unavailable');
		}
		return {
			dataBase64: png.toString('base64'),
			height: size.height,
			kind: 'screenshot',
			loadId,
			mediaType: 'image/png',
			width: size.width,
		};
	}

	/**
	 * Sends `input` as a person's. An Agent uploads no files, so a file chooser the input opens is
	 * cancelled, as the protocol cancels one it intercepts, and the answer says so; the person's own
	 * input still opens this computer's.
	 */
	async #send(run: OperationRun, operator: string, input: PageInput): Promise<void> {
		this.#showing();
		this.#sending += 1;
		try {
			// The overlay of the person's selection would take the input's clicks for picks.
			await run.within(Promise.all([this.#intercept(), this.#picker?.hold(true)]));
			await this.#input(run, operator, input);
		} finally {
			this.#sending -= 1;
			this.#intercept().catch(() => undefined);
			if (this.#sending === 0) this.#picker?.hold(false).catch(() => undefined);
		}
	}

	/**
	 * Cancels the page's file choosers while an operation sends input or a debug connection's program
	 * is connected, as Agents upload no files, and lets the person's own input open this computer's
	 * otherwise. Both commands leave at once, so the last call decides.
	 */
	#intercept(): Promise<unknown> {
		const enabled = this.#sending > 0 || this.#relayDriven;
		// Interception needs the page domain, which the page's own session keeps on once it is.
		if (enabled) this.#debugger.send('Page.enable').catch(() => undefined);
		return this.#debugger.send(
			'Page.setInterceptFileChooserDialog',
			enabled ? { cancel: true, enabled } : { enabled },
		);
	}

	/**
	 * Opens a debug connection to the page with a token of its own, for programs on remote machine
	 * `machine` or else on this computer. One open before closes first, its programs' connections and
	 * token with it, as each start gives a new token.
	 */
	async #openDebugConnection(
		run: OperationRun,
		machine: string | undefined,
	): Promise<PageOperationOutcome> {
		// A page that crashed or does not answer takes no program until it loads again.
		if (this.#card === 'crashed' || this.#card === 'unresponsive') {
			throw new OperationFailure('page-failed');
		}
		this.#showing();
		run.reached = true;
		this.closeDebugConnection();
		const surface = this.#surface;
		let relay: PageRelay | null = null;
		const opening = PageRelay.open({
			contents: surface.contents,
			debug: this.#debugger,
			driven: (driven) => {
				if (relay === null || this.#relay !== relay) return;
				this.#relayDriven = driven;
				this.#intercept().catch(() => undefined);
			},
			ended: () => {
				if (relay === null || this.#relay !== relay) return;
				this.#relay = null;
				this.#relayDriven = false;
				this.#owner.debugConnectionChanged();
			},
			machinePort:
				machine === undefined
					? undefined
					: (near, ended) => this.#owner.machinePort(machine, near, ended),
		});
		try {
			relay = await run.within(opening);
		} catch (error) {
			opening.then(
				(late) => late?.close(),
				() => undefined,
			);
			throw error;
		}
		if (this.#disposed || this.#surface !== surface) {
			relay?.close();
			throw new OperationFailure('content-unavailable');
		}
		if (relay === null) throw new OperationFailure('unavailable');
		this.#relay = relay;
		this.#owner.debugConnectionChanged();
		return { endpoint: relay.endpoint, kind: 'debug-connection', token: relay.token };
	}

	async #input(run: OperationRun, operator: string, input: PageInput): Promise<void> {
		const loadId = this.#committed;
		const node = (element: number): number => this.#references.element(operator, element, loadId);
		const optionalNode = (element: number | undefined): number | undefined =>
			element === undefined ? undefined : node(element);
		const interaction = this.#interaction;
		switch (input.kind) {
			case 'click':
				return interaction.click(run, node(input.element));
			case 'fill':
				return interaction.fill(run, node(input.element), input.text);
			case 'type':
				return interaction.type(run, optionalNode(input.element), input.text);
			case 'key':
				return interaction.key(run, optionalNode(input.element), input.key);
			case 'hover':
				return interaction.hover(run, node(input.element));
			case 'select':
				return interaction.select(run, node(input.element), input.values);
			case 'scroll':
				return interaction.scroll(run, optionalNode(input.element), input.direction);
		}
	}

	/**
	 * Navigates as the address bar does, done once the navigation started and the page loaded, or
	 * loaded nothing new, as for a download. A page that asks before it is left stays.
	 */
	async #navigate(run: OperationRun, to: PageNavigationTarget): Promise<PageOperationOutcome> {
		const surface = this.#surface;
		const card = surface.card?.kind;
		if (card === 'authentication') throw new OperationFailure('auth-required');
		// A page whose machine has no way out for it loads nothing, and nothing is kept for later.
		if (card === 'machine-too-old' || card === 'machine-unreachable') {
			throw new OperationFailure('page-failed');
		}
		if (
			(to.kind === 'back' && !surface.canGoBack) ||
			(to.kind === 'forward' && !surface.canGoForward)
		) {
			throw new OperationFailure('input-invalid');
		}
		const committed = this.#committed;
		const inPage = this.#inPage;
		const prevented = this.#prevented;
		const starts = this.#starts;
		const began = (): boolean => this.#starts !== starts || this.#inPage !== inPage;
		const left = (): boolean =>
			this.#committed !== committed || this.#inPage !== inPage || this.#surface !== surface;
		run.reached = true;
		this.#owner.navigate(to);
		try {
			return await this.#until(run, () => {
				if (this.#prevented !== prevented) return failed('page-unsaved');
				if (!began()) return undefined;
				const now = this.#surface.card?.kind;
				if (now === 'authentication') return failed('auth-required');
				if (now !== undefined) return failed('page-failed');
				return this.#pending === null && !this.#surface.loading ? DONE : undefined;
			});
		} catch (error) {
			if (!run.passedDeadline(error)) throw error;
			if (left()) return DONE;
			// A page that did not leave its document in time stays as it was once the navigation stops.
			this.#owner.navigate({ kind: 'stop' });
			this.#checkAnswers();
			return failed('timed-out');
		}
	}

	async #wait(run: OperationRun, until: PageWaitCondition): Promise<PageOperationOutcome> {
		this.#showing();
		switch (until.kind) {
			case 'load':
				return this.#until(
					run,
					() =>
						this.#failure() ??
						(this.#pending === null && !this.#surface.loading ? DONE : undefined),
				);
			case 'url': {
				const pattern = urlPattern(until.pattern);
				return this.#until(
					run,
					() =>
						this.#failure() ?? (pattern.test(this.#surface.contents.getURL()) ? DONE : undefined),
				);
			}
			case 'text': {
				const expression = holdsTextExpression(until.text);
				for (;;) {
					const failure = this.#failure();
					if (failure !== undefined) return failure;
					// A page between documents answers no script; it is read again.
					const holds = await run.within(this.#debugger.evaluate(expression)).catch(() => {
						run.check();
						return false;
					});
					if (holds === true) return DONE;
					await run.within(delay(TEXT_POLL_MILLISECONDS));
				}
			}
		}
	}
}
