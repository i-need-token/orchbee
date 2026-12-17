import type { WebContents } from 'electron';
import { z } from 'zod';

/** The DevTools protocol version Electron's debugger speaks. */
const PROTOCOL_VERSION = '1.3';
/** What an operation holds in the page, let go of once it ends. */
const OBJECT_GROUP = 'orchbee-operation';

const RemoteObjectSchema = z.object({
	objectId: z.string().optional(),
	value: z.unknown().optional(),
});
const EvaluationSchema = z.object({
	exceptionDetails: z.unknown().optional(),
	result: RemoteObjectSchema,
});
const ResolvedNodeSchema = z.object({ object: RemoteObjectSchema });

/**
 * One page contents' DevTools protocol session through Electron's debugger, attached on first use
 * and kept while the contents last. A person's DevTools work beside it: Electron 42 keeps the
 * debugger attached and answering while they are open.
 */
export class PageDebugger {
	/** The object group of what an operation holds in the page. */
	readonly objectGroup = OBJECT_GROUP;
	readonly #contents: WebContents;
	readonly #attached: () => void;
	#attachedNow = false;
	#sessions: ((sessionId: string, method: string, params: unknown) => void) | null = null;

	/**
	 * Sends the protocol's events to `listener`; `attached` runs each time the session attaches,
	 * before any command it then carries.
	 */
	constructor(
		contents: WebContents,
		listener: (method: string, params: unknown) => void,
		attached: () => void,
	) {
		this.#contents = contents;
		this.#attached = attached;
		contents.debugger.on(
			'message',
			(_event, method: string, params: unknown, sessionId: string) => {
				// The page's own session has no name; the others are debug connections' own.
				if (sessionId === '') listener(method, params);
				else this.#sessions?.(sessionId, method, params);
			},
		);
		contents.debugger.on('detach', () => {
			this.#attachedNow = false;
		});
	}

	/** Sends `method`, attaching first: it settles once the page answers, which a hung page never does. */
	async send(method: string, params: Readonly<Record<string, unknown>> = {}): Promise<unknown> {
		if (this.#contents.isDestroyed()) throw new Error('The page is gone.');
		if (!this.#attachedNow) {
			if (!this.#contents.debugger.isAttached()) this.#contents.debugger.attach(PROTOCOL_VERSION);
			this.#attachedNow = true;
			this.#attached();
		}
		const answer: unknown = await this.#contents.debugger.sendCommand(method, params);
		return answer;
	}

	/**
	 * Sends the events of the sessions that debug connections attached through the page's own to
	 * `listener`; null stops them.
	 */
	followSessions(
		listener: ((sessionId: string, method: string, params: unknown) => void) | null,
	): void {
		this.#sessions = listener;
	}

	/**
	 * Sends `method` to session `sessionId`, which a debug connection attached through the page's own;
	 * it leaves at once, in the order of the calls.
	 */
	async sendTo(
		sessionId: string,
		method: string,
		params: Readonly<Record<string, unknown>>,
	): Promise<unknown> {
		if (this.#contents.isDestroyed()) throw new Error('The page is gone.');
		const answer: unknown = await this.#contents.debugger.sendCommand(method, params, sessionId);
		return answer;
	}

	/** Runs `expression` in the page's own script world and gives its value. */
	async evaluate(expression: string, awaitPromise = false): Promise<unknown> {
		const evaluation = EvaluationSchema.parse(
			await this.send('Runtime.evaluate', { awaitPromise, expression, returnByValue: true }),
		);
		if (evaluation.exceptionDetails !== undefined) throw new Error('The page script failed.');
		return evaluation.result.value;
	}

	/**
	 * Runs `expression` in the page's own script world with the DevTools console's functions, such as
	 * `getEventListeners`, and gives its value; what it throws reaches no console.
	 */
	async evaluateAsConsole(expression: string): Promise<unknown> {
		const evaluation = EvaluationSchema.parse(
			await this.send('Runtime.evaluate', {
				expression,
				includeCommandLineAPI: true,
				returnByValue: true,
				silent: true,
			}),
		);
		if (evaluation.exceptionDetails !== undefined) throw new Error('The page script failed.');
		return evaluation.result.value;
	}

	/** A handle on the element `backendNodeId` names, or null once its document holds it no more. */
	async element(backendNodeId: number): Promise<string | null> {
		let resolved: unknown;
		try {
			resolved = await this.send('DOM.resolveNode', { backendNodeId, objectGroup: OBJECT_GROUP });
		} catch {
			return null;
		}
		return ResolvedNodeSchema.parse(resolved).object.objectId ?? null;
	}

	/** Calls `functionDeclaration` on the object `objectId` with `args`, and gives its value. */
	async call(
		objectId: string,
		functionDeclaration: string,
		args: readonly unknown[] = [],
	): Promise<unknown> {
		const evaluation = EvaluationSchema.parse(
			await this.send('Runtime.callFunctionOn', {
				arguments: args.map((value) => ({ value })),
				awaitPromise: true,
				functionDeclaration,
				objectId,
				returnByValue: true,
			}),
		);
		if (evaluation.exceptionDetails !== undefined) throw new Error('The page script failed.');
		return evaluation.result.value;
	}

	/** Lets go of what operations held in the page. */
	release(): void {
		if (!this.#attachedNow) return;
		this.send('Runtime.releaseObjectGroup', { objectGroup: OBJECT_GROUP }).catch(() => undefined);
	}
}
