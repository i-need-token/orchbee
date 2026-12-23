import {
	DesktopSessionsMainMessageSchema,
	DesktopSessionsRendererMessageSchema,
	type DesktopSessionsRendererMessage,
} from '@orchbee/desktop-client-protocol';

import type {
	WorkbenchSessionChange,
	WorkbenchSessionChangeAnswer,
	WorkbenchSessions,
	WorkbenchSessionsSnapshot,
} from '../../workbench';

/** A change the window could not carry to Main, or whose answer can no longer arrive. */
const UNAVAILABLE: WorkbenchSessionChangeAnswer = Object.freeze({
	outcome: 'failed',
	reason: 'unavailable',
});

/** A change the contract cannot carry, such as a name Main would drop unanswered. */
const MALFORMED: WorkbenchSessionChangeAnswer = Object.freeze({
	outcome: 'refused',
	reason: 'malformed',
});

/**
 * This document's `sessions` port: this computer's Sessions with the one the window shows, as Main
 * reads them, and the switches and changes the Session switcher asks of Main. Main closes the port
 * where the build offers no Session switcher, so no snapshot ever arrives and none shows.
 */
export class DesktopSessionsClient implements WorkbenchSessions {
	readonly #deleted: (name: string) => void;
	#ended = false;
	readonly #listeners = new Set<() => void>();
	#nextRequest = 1;
	readonly #pending = new Map<number, (answer: WorkbenchSessionChangeAnswer) => void>();
	readonly #port: MessagePort;
	#snapshot: WorkbenchSessionsSnapshot | null = null;

	/** `deleted` hears the name of each Session this window had deleted, once that is done. */
	constructor(port: MessagePort, deleted: (name: string) => void) {
		this.#deleted = deleted;
		this.#port = port;
		port.addEventListener('message', ({ data }) => this.#receive(data));
		port.addEventListener('close', () => this.#end());
		port.start();
	}

	readonly getSnapshot = (): WorkbenchSessionsSnapshot | null => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	readonly refresh = (): void => {
		this.#send({ type: 'desktop-sessions-refresh' });
	};

	readonly switchTo = (name: string, presentationId?: string): void => {
		const message = DesktopSessionsRendererMessageSchema.safeParse({
			place: presentationId === undefined ? null : { kind: 'terminal', presentationId },
			session: name,
			type: 'desktop-sessions-switch',
		});
		// A terminal the contract cannot name still switches; the Session opens where it would.
		this.#send(
			message.success
				? message.data
				: { place: null, session: name, type: 'desktop-sessions-switch' },
		);
	};

	readonly change = (change: WorkbenchSessionChange): Promise<WorkbenchSessionChangeAnswer> => {
		if (this.#ended || this.#nextRequest > Number.MAX_SAFE_INTEGER) {
			return Promise.resolve(UNAVAILABLE);
		}
		const message = DesktopSessionsRendererMessageSchema.safeParse({
			intent: change,
			request: this.#nextRequest,
			type: 'desktop-sessions-request',
		});
		if (!message.success) return Promise.resolve(MALFORMED);
		this.#nextRequest += 1;
		return new Promise((settle) => {
			this.#pending.set(this.#nextRequest - 1, (answer) => {
				if (change.kind === 'delete' && answer.outcome === 'done') this.#deleted(change.name);
				settle(answer);
			});
			this.#send(message.data);
		});
	};

	dispose(): void {
		this.#end();
		this.#port.close();
	}

	#end(): void {
		if (this.#ended) return;
		this.#ended = true;
		const pending = [...this.#pending.values()];
		this.#pending.clear();
		for (const settle of pending) settle(UNAVAILABLE);
		if (this.#snapshot === null) return;
		this.#snapshot = null;
		this.#changed();
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}

	#receive(data: unknown): void {
		if (this.#ended) return;
		const message = DesktopSessionsMainMessageSchema.safeParse(data);
		if (!message.success) return;
		if (message.data.type === 'desktop-sessions-changed') {
			const { current, sessions } = message.data;
			this.#snapshot = Object.freeze({ current, sessions });
			this.#changed();
			return;
		}
		const settle = this.#pending.get(message.data.request);
		if (settle === undefined) return;
		this.#pending.delete(message.data.request);
		settle({ outcome: message.data.outcome, reason: message.data.reason });
	}

	#send(message: DesktopSessionsRendererMessage): void {
		if (this.#ended) return;
		this.#port.postMessage(message);
	}
}
