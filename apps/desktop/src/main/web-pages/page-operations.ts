/**
 * The operations a program runs on a page, in the shapes `workbench.page-operation` (OBWP 89/90)
 * gives them, so that the page process passes a request's `operation` and an answer's `outcome`
 * through unchanged, and the run that bounds one operation in time.
 */

/**
 * Who operates a page: an Agent in a terminal of the Session, on the remote machine `machine` or
 * else on this computer, or a program outside its terminals.
 */
export type PageOperator =
	| { readonly kind: 'external' }
	| {
			readonly kind: 'terminal';
			readonly machine?: string | undefined;
			readonly name: string;
			readonly presentationId: string;
	  };

/** A number of an element reference `@eN`, which holds for the operator and the load it was read in. */
type PageElement = number;

export type PageInput =
	| { readonly element: PageElement; readonly kind: 'click' }
	| { readonly element: PageElement; readonly kind: 'fill'; readonly text: string }
	| { readonly element?: PageElement | undefined; readonly kind: 'type'; readonly text: string }
	| { readonly element?: PageElement | undefined; readonly key: string; readonly kind: 'key' }
	| { readonly element: PageElement; readonly kind: 'hover' }
	| { readonly element: PageElement; readonly kind: 'select'; readonly values: readonly string[] }
	| {
			readonly direction: 'down' | 'left' | 'right' | 'up';
			readonly element?: PageElement | undefined;
			readonly kind: 'scroll';
	  };

export type PageNavigationTarget =
	| { readonly kind: 'back' }
	| { readonly kind: 'forward' }
	| { readonly kind: 'reload' }
	| { readonly kind: 'url'; readonly url: string };

export type PageWaitCondition =
	| { readonly kind: 'load' }
	| { readonly kind: 'text'; readonly text: string }
	/** `*` stands for any characters but `/`, and `**` for any characters. */
	| { readonly kind: 'url'; readonly pattern: string };

export type PageOperation =
	| { readonly kind: 'cdp-close' }
	| { readonly kind: 'cdp-start' }
	| { readonly kind: 'navigate'; readonly to: PageNavigationTarget }
	| { readonly kind: 'read'; readonly source: 'console' | 'snapshot' | 'text' }
	| { readonly kind: 'screenshot' }
	| { readonly input: PageInput; readonly kind: 'send' }
	| { readonly kind: 'wait'; readonly until: PageWaitCondition };

type PageOperationFailure =
	| 'agent-pages-disabled'
	| 'auth-required'
	| 'content-unavailable'
	| 'denied'
	| 'desktop-elsewhere'
	| 'desktop-not-running'
	| 'dialog-open'
	| 'element-not-actionable'
	| 'element-stale'
	| 'input-invalid'
	| 'outcome-unknown'
	| 'page-failed'
	| 'page-unsaved'
	| 'timed-out'
	| 'unavailable';

/** Why an element last could not take an operation's input before its deadline. */
export type PageElementCause = 'covered' | 'detached' | 'disabled' | 'hidden';

/** An operation's end without its result, for a reason that carries nothing else. */
export interface PageFailedOutcome {
	readonly kind: 'failed';
	readonly reason: Exclude<PageOperationFailure, 'element-not-actionable'>;
}

interface PageConsoleEntry {
	readonly level: 'error' | 'warning';
	readonly text: string;
}

export type PageOperationOutcome =
	| {
			readonly entries: readonly PageConsoleEntry[];
			readonly kind: 'console';
			readonly loadId: string;
	  }
	| { readonly kind: 'done' }
	| { readonly endpoint: string; readonly kind: 'debug-connection'; readonly token: string }
	| PageFailedOutcome
	| {
			readonly cause: PageElementCause;
			readonly kind: 'failed';
			readonly reason: 'element-not-actionable';
	  }
	| {
			readonly dataBase64: string;
			readonly height: number;
			readonly kind: 'screenshot';
			readonly loadId: string;
			readonly mediaType: 'image/png';
			readonly width: number;
	  }
	| { readonly kind: 'snapshot'; readonly loadId: string; readonly text: string }
	| { readonly kind: 'text'; readonly loadId: string; readonly text: string };

/** A JavaScript dialog: its kind and what it says. */
export interface PageDialogNote {
	readonly kind: 'alert' | 'confirm' | 'prompt';
	readonly message: string;
}

/**
 * Something a page raised while an operation ran, which only a person would otherwise have seen: a
 * JavaScript dialog, which the operation answered at once, accepting an alert and dismissing a
 * confirm or prompt, or a file chooser its input opened, which it cancelled.
 */
export type PageRaised =
	| {
			readonly answer: 'accepted' | 'dismissed';
			readonly dialog: PageDialogNote['kind'];
			readonly kind: 'dialog';
			readonly message: string;
	  }
	| { readonly kind: 'file-chooser' };

/** An operation's answer: its outcome, and what the page raised while it ran, in order. */
export interface PageOperationAnswer {
	readonly outcome: PageOperationOutcome;
	readonly raised: readonly PageRaised[];
}

/** The answer of an operation that ended at `outcome` with nothing raised. */
export function answerOf(outcome: PageOperationOutcome): PageOperationAnswer {
	return { outcome, raised: [] };
}

/**
 * A page's state as the page host reports it: one a window has not loaded yet, its load, the failure
 * it shows in place of the site, naming the load that failed when one started, or its end by its own
 * script, after which it loads again only when a person or an operation loads it.
 */
export type PageHostState =
	| { readonly kind: 'closed' }
	| {
			readonly kind: 'failed';
			readonly loadId?: string | undefined;
			readonly reason:
				| 'certificate'
				| 'crashed'
				| 'machine-disconnected'
				| 'unreachable'
				| 'unresponsive';
	  }
	| { readonly kind: 'loading'; readonly loadId: string }
	| { readonly kind: 'placed' }
	| { readonly kind: 'ready'; readonly loadId: string };

/** What the page host reports of one web content of the Session (`workbench.page-host` `report`). */
export interface PageHostReport {
	/** The page asked before it was left in its current load, so only a person may leave it. */
	readonly confirmsLeaving: boolean;
	readonly contentId: string;
	readonly debugConnection: boolean;
	/** Whether the page is the window's Peek page, which `update-peek` names, not a layout content. */
	readonly peek: boolean;
	/**
	 * The address and title the page shows, as the Workbench keeps them, for `content.web.update` or
	 * `update-peek`: null without a page instance, and a null address while it shows none it keeps.
	 */
	readonly shows: { readonly title: string; readonly url: string | null } | null;
	readonly state: PageHostState;
}

/** The most UTF-8 bytes of a snapshot's or a text read's text. */
export const MAXIMUM_READ_BYTES = 1024 * 1024;
/** How many raised things one answer names, the first ones, and the most UTF-8 bytes of a message. */
const MAXIMUM_RAISED = 16;
const MAXIMUM_DIALOG_MESSAGE_BYTES = 2 * 1024;

/** An operation's end without its result, for a reason the protocol names. */
export class OperationFailure extends Error {
	readonly reason: PageFailedOutcome['reason'];

	constructor(reason: PageFailedOutcome['reason']) {
		super(reason);
		this.name = 'OperationFailure';
		this.reason = reason;
	}
}

/**
 * Why a run stopped before its operation ended: its deadline passed, its page went (crashed, or
 * closed itself), Orchbee closed the page instance, or the Server withdrew the operation.
 */
type RunStop = 'closed' | 'deadline' | 'page-gone' | 'withdrawn';

class RunStopped extends Error {
	readonly stop: RunStop;

	constructor(stop: RunStop) {
		super(stop);
		this.name = 'RunStopped';
		this.stop = stop;
	}
}

/**
 * One operation's run against its deadline. Every wait of the operation races the run, so a page
 * that stops answering ends it at the deadline, and so does a page that goes. Once the operation
 * did something to the page it has `reached` it, after which a run that stops early has an
 * outcome nobody knows: the operation is never run again on its own.
 */
export class OperationRun {
	readonly deadline: number;
	reached = false;
	/** Why the operation's element last could not take its input, while the operation waits for it. */
	blocked: PageElementCause | null = null;
	/** What the page raised while the run ran, in order. */
	readonly raised: PageRaised[] = [];
	readonly #stopped: Promise<never>;
	#stop: (stop: RunStop) => void = () => undefined;
	#reason: RunStop | null = null;
	readonly #timer: NodeJS.Timeout;

	constructor(deadline: number) {
		this.deadline = deadline;
		this.#stopped = new Promise<never>((_resolve, reject) => {
			this.#stop = (stop) => {
				if (this.#reason !== null) return;
				this.#reason = stop;
				reject(new RunStopped(stop));
			};
		});
		// A run nobody waits on when it stops is no unhandled rejection.
		this.#stopped.catch(() => undefined);
		this.#timer = setTimeout(() => this.#stop('deadline'), Math.max(0, deadline - Date.now()));
	}

	/** Settles as `promise` does, unless the run stops first. */
	within<Value>(promise: Promise<Value>): Promise<Value> {
		return Promise.race([promise, this.#stopped]);
	}

	/** Throws once the run stopped, between the steps of an operation. */
	check(): void {
		if (this.#reason !== null) throw new RunStopped(this.#reason);
	}

	/** Whether `error` is this run's deadline passing. */
	passedDeadline(error: unknown): boolean {
		return error instanceof RunStopped && error.stop === 'deadline';
	}

	stop(stop: RunStop): void {
		this.#stop(stop);
	}

	/** Names something the page raised in the run's answer. */
	raise(raised: PageRaised): void {
		if (this.raised.length >= MAXIMUM_RAISED) return;
		this.raised.push(
			raised.kind === 'dialog'
				? {
						...raised,
						message: utf8Prefix(wellFormed(raised.message), MAXIMUM_DIALOG_MESSAGE_BYTES),
					}
				: raised,
		);
	}

	end(): void {
		clearTimeout(this.#timer);
	}

	/** The outcome of the operation that `error` ended. */
	failed(error: unknown): PageOperationOutcome {
		const failed = (reason: PageFailedOutcome['reason']): PageFailedOutcome => ({
			kind: 'failed',
			reason,
		});
		if (error instanceof OperationFailure) return failed(error.reason);
		if (this.reached) return failed('outcome-unknown');
		if (!(error instanceof RunStopped)) return failed('unavailable');
		switch (error.stop) {
			case 'deadline':
				// An element that never took the input says why it last could not.
				if (this.blocked === null) return failed('timed-out');
				return { cause: this.blocked, kind: 'failed', reason: 'element-not-actionable' };
			case 'page-gone':
				return failed('page-failed');
			case 'closed':
				return failed('content-unavailable');
			case 'withdrawn':
				// The Server ended the operation, so nobody reads this outcome.
				return failed('unavailable');
		}
	}
}

/**
 * Text with each lone surrogate replaced, as the protocol carries only well-formed text; a pattern
 * with the `u` flag reads a pair as one character, which the range leaves out.
 */
export function wellFormed(text: string): string {
	return text.replaceAll(/[\uD800-\uDFFF]/gu, '\uFFFD');
}

/** `text` cut to at most `maximum` UTF-8 bytes, at a character's end. */
export function utf8Prefix(text: string, maximum: number): string {
	const bytes = Buffer.from(text, 'utf8');
	if (bytes.length <= maximum) return text;
	let end = maximum;
	// A UTF-8 continuation byte starts no character.
	while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) end -= 1;
	return bytes.subarray(0, end).toString('utf8');
}
