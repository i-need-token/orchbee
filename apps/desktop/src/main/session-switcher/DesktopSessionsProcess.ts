import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import {
	DesktopSessionNameSchema,
	DesktopSessionRowSchema,
	DesktopSessionsRendererMessageSchema,
	type DesktopRelaunchPlace,
	type DesktopSessionRow,
	type DesktopSessionsMainMessage,
} from '@orchbee/desktop-client-protocol';
import type { MessagePortMain } from 'electron';
import { z } from 'zod';

import type { DesktopDiagnosticRecorder } from '../diagnostics';
import { readLines } from '../process-lines';

/** The Session every computer has, which shows as Default without a display name. */
const DEFAULT_SESSION = 'default';

/** The longest line the process writes; a longer one is discarded up to its LF. */
const PROCESS_LINE_BYTES = 1024 * 1024;

const ProcessLineSchema = z.discriminatedUnion('kind', [
	z.strictObject({
		kind: z.literal('started'),
		/** The Session the process's environment names, which the window shows until it switches. */
		session: DesktopSessionNameSchema.nullable(),
		version: z.literal(1),
	}),
	z.strictObject({
		kind: z.literal('sessions'),
		sessions: z.array(DesktopSessionRowSchema).max(257),
		version: z.literal(1),
	}),
	z.strictObject({
		kind: z.literal('answer'),
		outcome: z.enum(['done', 'failed', 'refused']),
		reason: z.string().max(64).nullable(),
		request: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
		version: z.literal(1),
	}),
]);

export interface DesktopSessionsAttachment {
	close(): void;
}

/**
 * How Main's own request ended, as the process answers it; a request the process ended before
 * answering has failed without a reason, and one Main could not write has failed as `unavailable`.
 */
export interface DesktopSessionsAnswer {
	readonly outcome: 'done' | 'failed' | 'refused';
	readonly reason: string | null;
}

/** One Session's stop that Main asked the process for, with the label the switcher shows it by. */
export interface DesktopSessionsStop {
	readonly answer: Promise<DesktopSessionsAnswer>;
	readonly label: string;
}

/** What this computer's Sessions run, as the list last read them. */
export interface DesktopSessionsActivity {
	/** The terminals of the Sessions the window does not show. */
	readonly backgroundTerminals: number;
	/** The Agents working in the Sessions the window does not show. */
	readonly backgroundWorkingAgents: number;
	/** The Sessions that run, start or stop, the window's included. */
	readonly running: number;
}

export interface DesktopSessionsProcessOptions {
	/**
	 * What the process offers changed: it said whether the build offers the switcher, read the
	 * Sessions again or ended, or the window shows another Session.
	 */
	readonly changed: () => void;
	readonly clientEnvironment: NodeJS.ProcessEnv;
	readonly clientExecutable: string;
	/**
	 * The Session the window shows now, by the name Main chose; undefined while Main names none, when
	 * the process's own environment names it.
	 */
	readonly current: () => string | undefined;
	readonly recordEvent: DesktopDiagnosticRecorder;
	/**
	 * The page asks the window to show `session`; Main reloads it for that Session, opening at
	 * `place` when the page names one.
	 */
	readonly switchTo: (session: string, place: DesktopRelaunchPlace | null) => void;
}

/**
 * A request in flight, by the number Main gave it: a document's, with the page's own number, or
 * Main's own, which settles with its answer.
 */
type PendingRequest =
	| { readonly document: string; readonly kind: 'page'; readonly request: number }
	| { readonly kind: 'main'; readonly settle: (answer: DesktopSessionsAnswer) => void };

/**
 * Supervises `orchbee --desktop-sessions` for Desktop's life: carries the attached document's
 * requests to it and its list and answers back, and gives the document the Session the window shows.
 * A switch is Main's own, which reloads the window, as is Quit All's stop of every Session. One that
 * says this build offers no Session switcher, or exits, is not started again, and every document's
 * port closes.
 */
export class DesktopSessionsProcess {
	#attached: { readonly document: string; readonly port: MessagePortMain } | undefined;
	#child: ChildProcessWithoutNullStreams | undefined;
	#nextRequest = 1;
	/** Whether the process said it started, while it runs. */
	#offered = false;
	readonly #options: DesktopSessionsProcessOptions;
	readonly #pending = new Map<number, PendingRequest>();
	/** The Session the process's environment names, once it said. */
	#reported: string | null = null;
	#sessions: readonly DesktopSessionRow[] | undefined;
	/** What waits for the first list, called once it comes or the process ends. */
	#listWaiters: (() => void)[] = [];

	constructor(options: DesktopSessionsProcessOptions) {
		this.#options = options;
	}

	/** The Session the window shows, by name; null while neither Main nor the process named one. */
	get current(): string | null {
		return this.#options.current() ?? this.#reported;
	}

	/** Whether the window offers the Session switcher: while the process runs, once it started. */
	get offered(): boolean {
		return this.#offered;
	}

	/** What the Sessions run, as the list last read them; nothing before the first reading. */
	activity(): DesktopSessionsActivity {
		const background = this.#background();
		return {
			backgroundTerminals: background.reduce((sum, row) => sum + (row.terminals ?? 0), 0),
			backgroundWorkingAgents: background.reduce(
				(sum, row) => sum + (row.agents ?? []).filter(({ state }) => state === 'working').length,
				0,
			),
			running: (this.#sessions ?? []).filter(({ state }) => state !== 'stopped').length,
		};
	}

	/**
	 * The Session `name` as the process's list spells it once a list names it; undefined when the
	 * first list does not, the process ends first, or `timeout` milliseconds pass. Letter case does not
	 * tell Sessions apart, and the list leaves out a Session being deleted.
	 */
	listed(name: string, timeout: number): Promise<string | undefined> {
		if (this.#sessions !== undefined || this.#child === undefined) {
			return Promise.resolve(this.#row(name)?.name);
		}
		return new Promise((settle) => {
			const waiter = (): void => {
				clearTimeout(timer);
				settle(this.#row(name)?.name);
			};
			const timer = setTimeout(() => {
				this.#listWaiters = this.#listWaiters.filter((waiting) => waiting !== waiter);
				settle(undefined);
			}, timeout);
			this.#listWaiters.push(waiter);
		});
	}

	/**
	 * Asks the process to stop the window's Session and every other one the list read as running,
	 * starting or stopping, side by side, as the switcher's Stop does each; labels them as the
	 * switcher does, `defaultLabel` for an unnamed `default`. Undefined while there is no list to read
	 * them from, or no Session the window names.
	 */
	stopEvery(defaultLabel: string): readonly DesktopSessionsStop[] | undefined {
		const rows = this.#sessions;
		const current = this.current;
		if (this.#child === undefined || rows === undefined || rows.length === 0 || current === null)
			return undefined;
		const shown = this.#row(current);
		return [shown ?? { label: null, name: current }, ...this.#background()].map(
			({ label, name }) => ({
				answer: this.#ask({ kind: 'stop', name }),
				label: label ?? (name.toLowerCase() === DEFAULT_SESSION ? defaultLabel : name),
			}),
		);
	}

	/**
	 * The label the window's Session shows while two or more Sessions exist, `defaultLabel` for an
	 * unnamed `default`; null with fewer, or before the first reading.
	 */
	windowLabel(defaultLabel: string): string | null {
		const rows = this.#sessions ?? [];
		const current = this.current;
		if (rows.length < 2 || current === null) return null;
		const row = this.#row(current);
		if (row !== undefined && row.label !== null) return row.label;
		return current.toLowerCase() === DEFAULT_SESSION ? defaultLabel : (row?.name ?? current);
	}

	start(): void {
		const options = this.#options;
		const child = spawn(options.clientExecutable, ['--desktop-sessions'], {
			env: options.clientEnvironment,
			stdio: ['pipe', 'pipe', 'pipe'],
			windowsHide: true,
		});
		this.#child = child;
		child.stdin.on('error', () => undefined);
		// Standard error carries the process's diagnostics, which name no fact Main records.
		child.stderr.resume();
		readLines(
			child.stdout,
			PROCESS_LINE_BYTES,
			(line) => this.#receive(line),
			() => options.recordEvent('warning', 'desktop-sessions-line-dropped'),
		);
		const ended = (): void => {
			if (this.#child !== child) return;
			this.#child = undefined;
			this.#offered = false;
			this.#sessions = undefined;
			for (const pending of this.#pending.values()) {
				if (pending.kind === 'main') pending.settle({ outcome: 'failed', reason: null });
			}
			this.#pending.clear();
			this.#attached?.port.close();
			this.#attached = undefined;
			this.#settleListWaiters();
			options.changed();
		};
		child.on('error', () => {
			options.recordEvent('error', 'desktop-sessions-start-failed');
			ended();
		});
		child.on('exit', ended);
	}

	/** Connects `document`'s port, replacing the attached document; without a process, closes it. */
	attach(document: string, port: MessagePortMain): DesktopSessionsAttachment {
		if (this.#child === undefined) {
			port.close();
			return { close: () => undefined };
		}
		this.#attached?.port.close();
		this.#attached = { document, port };
		port.on('message', (event) => {
			if (this.#attached?.port !== port) return;
			this.#fromPage(document, event.data);
		});
		let closed = false;
		const close = (): void => {
			if (closed) return;
			closed = true;
			if (this.#attached?.port === port) this.#attached = undefined;
			port.close();
		};
		port.on('close', close);
		port.start();
		this.#post();
		return { close };
	}

	/** The window shows another Session now; the attached document hears it with the list. */
	currentChanged(): void {
		this.#post();
		this.#options.changed();
	}

	/** Closes the process's standard input; the process ends once it reads the end. */
	stop(): void {
		this.#child?.stdin.end();
	}

	/** Writes Main's own request; settles with the process's answer. */
	#ask(intent: { readonly kind: 'stop'; readonly name: string }): Promise<DesktopSessionsAnswer> {
		return new Promise((settle) => {
			const own = this.#take({ kind: 'main', settle });
			if (!this.#write({ intent, kind: 'request', request: own })) {
				this.#pending.delete(own);
				settle({ outcome: 'failed', reason: 'unavailable' });
			}
		});
	}

	/** The Sessions the list read as running, starting or stopping, but the window's. */
	#background(): readonly DesktopSessionRow[] {
		const current = this.current?.toLowerCase();
		return (this.#sessions ?? []).filter(
			({ name, state }) => state !== 'stopped' && name.toLowerCase() !== current,
		);
	}

	#fromPage(document: string, data: unknown): void {
		const message = DesktopSessionsRendererMessageSchema.safeParse(data);
		if (!message.success) {
			this.#options.recordEvent('warning', 'desktop-sessions-message-dropped');
			return;
		}
		switch (message.data.type) {
			case 'desktop-sessions-refresh':
				this.#write({ kind: 'refresh' });
				return;
			case 'desktop-sessions-switch':
				this.#options.switchTo(message.data.session, message.data.place);
				return;
			case 'desktop-sessions-request': {
				const { intent, request } = message.data;
				const own = this.#take({ document, kind: 'page', request });
				if (!this.#write({ intent, kind: 'request', request: own })) {
					this.#pending.delete(own);
					this.#send({
						outcome: 'failed',
						reason: 'unavailable',
						request,
						type: 'desktop-sessions-answer',
					});
				}
			}
		}
	}

	/** The listed Session `name`; letter case does not tell Sessions apart. */
	#row(name: string): DesktopSessionRow | undefined {
		const named = name.toLowerCase();
		return this.#sessions?.find((row) => row.name.toLowerCase() === named);
	}

	#post(): void {
		const sessions = this.#sessions;
		const current = this.current;
		if (sessions === undefined || current === null) return;
		this.#send({ current, sessions: [...sessions], type: 'desktop-sessions-changed' });
	}

	#receive(text: string): void {
		let value: unknown;
		try {
			value = JSON.parse(text);
		} catch {
			value = undefined;
		}
		const line = ProcessLineSchema.safeParse(value);
		if (!line.success) {
			this.#options.recordEvent('warning', 'desktop-sessions-line-dropped');
			return;
		}
		switch (line.data.kind) {
			case 'started':
				this.#reported = line.data.session;
				this.#offered = true;
				this.#options.changed();
				return;
			case 'sessions':
				this.#sessions = line.data.sessions;
				this.#settleListWaiters();
				this.#post();
				this.#options.changed();
				return;
			case 'answer': {
				const { outcome, reason, request } = line.data;
				const pending = this.#pending.get(request);
				this.#pending.delete(request);
				if (pending?.kind === 'main') {
					pending.settle({ outcome, reason });
					return;
				}
				// An answer to a document no longer attached goes no further.
				if (pending === undefined || pending.document !== this.#attached?.document) return;
				this.#send({ outcome, reason, request: pending.request, type: 'desktop-sessions-answer' });
			}
		}
	}

	#settleListWaiters(): void {
		const waiters = this.#listWaiters;
		this.#listWaiters = [];
		for (const waiter of waiters) waiter();
	}

	#send(message: DesktopSessionsMainMessage): void {
		this.#attached?.port.postMessage(message);
	}

	/** A request number of this process's own, remembering whose request it carries. */
	#take(pending: PendingRequest): number {
		const own = this.#nextRequest;
		this.#nextRequest += 1;
		this.#pending.set(own, pending);
		return own;
	}

	#write(line: Readonly<Record<string, unknown>>): boolean {
		const child = this.#child;
		if (child === undefined || !child.stdin.writable) return false;
		child.stdin.write(`${JSON.stringify({ ...line, version: 1 })}\n`);
		return true;
	}
}
