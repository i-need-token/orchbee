import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import type { Duplex } from 'node:stream';

import type { WebContents } from 'electron';
import { z } from 'zod';

import { protocolKeyEvents } from './page-keys';
import type { PageDebugger } from './PageDebugger';
import { pressKey } from './pressKey';
import { relayRefusal } from './relayRefusal';
import { RelaySocket } from './RelaySocket';

/** The most programs one debug connection serves at once. */
const MAXIMUM_CLIENTS = 8;
/** The most messages a page connection sends before its session is ready. */
const MAXIMUM_WAITING_MESSAGES = 1024;
/** The browser context programs see, which holds the page alone. */
const CONTEXT_ID = 'ORCHBEE-PAGE';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);
/** The DevTools protocol's error code for a command that failed. */
const SERVER_ERROR = -32_000;
/** WebSocket close codes: the relay went away, or could not serve the connection. */
const CLOSE_GOING_AWAY = 1001;
const CLOSE_FAILED = 1011;

const CommandSchema = z.object({
	id: z.number().int().nonnegative(),
	method: z.string().min(1).max(256),
	params: z.record(z.string(), z.unknown()).optional(),
	sessionId: z.string().optional(),
});
const TargetInfoSchema = z.object({ targetInfo: z.object({ targetId: z.string() }) });
const SessionSchema = z.object({ sessionId: z.string() });
const TargetParamsSchema = z.object({
	autoAttach: z.boolean().optional(),
	discover: z.boolean().optional(),
	flatten: z.boolean().optional(),
	sessionId: z.string().optional(),
	targetId: z.string().optional(),
});
const KeySchema = z.object({
	key: z.string().optional(),
	modifiers: z.number().int().optional(),
	text: z.string().optional(),
	type: z.enum(['char', 'keyDown', 'keyUp', 'rawKeyDown']),
});
const InsertSchema = z.object({ text: z.string() });

type Answer =
	| { readonly result: unknown }
	| { readonly error: { readonly code: number; readonly message: string } };

/** A port on a remote machine's loopback whose connections reach one of this computer's. */
export interface MachinePort {
	readonly port: number;
	/** Closes the port and the connections through it. */
	close(): void;
}

/** What a debug connection needs of its page, and tells it. */
export interface PageRelayHost {
	readonly contents: WebContents;
	readonly debug: PageDebugger;
	/** Whether a program is connected now: the page's file choosers are cancelled while one is. */
	driven(driven: boolean): void;
	/** The page's session, or the port on the program's machine, went, which ended the relay. */
	ended(): void;
	/**
	 * Opens a port on the remote machine the relay's programs run on, whose connections reach port
	 * `near` here, and calls `ended` once it is gone; null when the machine opens none. Absent for
	 * programs on this computer.
	 */
	readonly machinePort?:
		| ((near: number, ended: () => void) => Promise<MachinePort | null>)
		| undefined;
}

/** One program's WebSocket connection, and the sessions of the page it holds. */
class RelayClient {
	readonly kind: 'browser' | 'page';
	socket: RelaySocket | null = null;
	/** The sessions the program attached itself, which end with it. */
	readonly attached = new Set<string>();
	/** Those with the sessions they attached in turn, for the page's frames and workers. */
	readonly sessions = new Set<string>();
	/** A page connection's own session, which its messages without a session go to. */
	pageSession: string | null = null;
	/** A page connection's messages that came before its session. */
	readonly waiting: string[] = [];
	announced = false;
	closed = false;

	constructor(kind: 'browser' | 'page') {
		this.kind = kind;
	}
}

function refused(method: string, why: string): Error {
	return new Error(`${method} is refused through this page's debug connection: ${why}.`);
}

function failed(error: unknown): Answer {
	return {
		error: { code: SERVER_ERROR, message: error instanceof Error ? error.message : String(error) },
	};
}

/** Compares a secret in time that does not depend on where it differs. */
function sameSecret(given: string, wanted: string): boolean {
	const left = Buffer.from(given);
	const right = Buffer.from(wanted);
	return left.length === right.length && timingSafeEqual(left, right);
}

function json(response: ServerResponse, body: unknown): void {
	response.writeHead(200, { 'content-type': 'application/json; charset=UTF-8' });
	response.end(JSON.stringify(body));
}

/**
 * A page's debug connection: a WebSocket endpoint on the loopback of the computer its programs run
 * on, this one or a remote machine whose port reaches it, behind a random token, that shows programs
 * such as Playwright and agent-browser a browser holding this page alone.
 * Each connection gets a DevTools protocol session of its own on the page, attached through the
 * page's own, so what it enables, changes or disables stays its own. The relay answers the browser's
 * commands itself, sends keyboard input through Electron, which delivers it to the page and not to
 * whatever holds the window's keyboard, and refuses what reaches past the page.
 */
export class PageRelay {
	/** The token a program sends in the address's first path segment or as `Authorization: Bearer`. */
	readonly token = randomBytes(18).toString('base64url');
	readonly #host: PageRelayHost;
	readonly #targetId: string;
	readonly #browserId = randomUUID();
	readonly #server: Server;
	readonly #connections = new Set<Socket>();
	readonly #clients = new Set<RelayClient>();
	/** Which program each session of the page belongs to. */
	readonly #sessions = new Map<string, RelayClient>();
	readonly #gone = (): void => this.#ended();
	/** The port programs reach the relay at, on this computer or on their machine. */
	#port = 0;
	#machinePort: MachinePort | null = null;
	#closed = false;
	#suspended = false;

	private constructor(host: PageRelayHost, targetId: string) {
		this.#host = host;
		this.#targetId = targetId;
		this.#server = createServer((request, response) => this.#request(request, response));
		this.#server.on('connection', (socket) => {
			socket.setNoDelay(true);
			this.#connections.add(socket);
			socket.on('close', () => this.#connections.delete(socket));
		});
		this.#server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
			this.#upgrade(request, socket, head);
		});
		this.#server.on('error', this.#gone);
		host.debug.followSessions((sessionId, method, params) => {
			this.#event(sessionId, method, params);
		});
		host.contents.debugger.on('detach', this.#gone);
		host.contents.on('destroyed', this.#gone);
	}

	/**
	 * Opens a debug connection to the page of `host` on a free port of the loopback its programs
	 * reach; null when their machine opens none, or the page's session went meanwhile.
	 */
	static async open(host: PageRelayHost): Promise<PageRelay | null> {
		const info = TargetInfoSchema.parse(await host.debug.send('Target.getTargetInfo'));
		const relay = new PageRelay(host, info.targetInfo.targetId);
		try {
			await relay.#listen();
			if (host.machinePort !== undefined) {
				const port = await host.machinePort(relay.#port, relay.#gone);
				if (port === null || relay.#closed) {
					port?.close();
					relay.close();
				} else {
					relay.#machinePort = port;
					relay.#port = port.port;
				}
			}
		} catch (error) {
			relay.close();
			throw error;
		}
		return relay.#closed ? null : relay;
	}

	/** The WebSocket address of the browser the relay shows, its token in the first path segment. */
	get endpoint(): string {
		return `ws://127.0.0.1:${this.#port}/${this.token}/devtools/browser/${this.#browserId}`;
	}

	/**
	 * Ends the programs' connections and takes no new ones while the page has crashed or does not
	 * answer, so no program waits on it; the token stays for once the page loads again.
	 */
	suspend(suspended: boolean): void {
		this.#suspended = suspended;
		if (suspended) for (const client of this.#clients) this.#drop(client, CLOSE_FAILED);
	}

	/** Ends every program's connection and session, and voids the token. */
	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#host.debug.followSessions(null);
		this.#host.contents.debugger.removeListener('detach', this.#gone);
		this.#host.contents.removeListener('destroyed', this.#gone);
		for (const client of this.#clients) this.#drop(client, CLOSE_GOING_AWAY);
		this.#machinePort?.close();
		this.#server.close();
		for (const connection of this.#connections) connection.destroy();
	}

	#ended(): void {
		if (this.#closed) return;
		this.close();
		this.#host.ended();
	}

	#listen(): Promise<void> {
		return new Promise((resolve, reject) => {
			this.#server.once('error', reject);
			this.#server.listen(0, '127.0.0.1', () => {
				this.#server.removeListener('error', reject);
				const address = this.#server.address();
				if (address === null || typeof address === 'string') {
					reject(new Error('The debug connection has no port.'));
					return;
				}
				this.#port = address.port;
				resolve();
			});
		});
	}

	/**
	 * The path past the token of a request from a program the relay serves, or null for one it
	 * refuses: a page in a browser always sends its origin, which no such program does.
	 */
	#authorized(request: IncomingMessage): { path: string; tokenInPath: boolean } | null {
		if (request.headers.origin !== undefined || this.#closed) return null;
		const [, name, port] = /^([^:]+):(\d+)$/u.exec(request.headers.host ?? '') ?? [];
		if (name === undefined || !LOOPBACK_HOSTS.has(name) || Number(port) !== this.#port) return null;
		const path = (request.url ?? '').split('?', 1)[0] ?? '';
		if (sameSecret(request.headers.authorization ?? '', `Bearer ${this.token}`)) {
			return { path, tokenInPath: false };
		}
		const prefix = `/${this.token}/`;
		if (path.length < prefix.length || !sameSecret(path.slice(0, prefix.length), prefix)) {
			return null;
		}
		return { path: path.slice(prefix.length - 1), tokenInPath: true };
	}

	#request(request: IncomingMessage, response: ServerResponse): void {
		const authorized = this.#authorized(request);
		if (authorized === null || request.method !== 'GET') {
			response.writeHead(404).end();
			return;
		}
		const base = authorized.tokenInPath
			? `127.0.0.1:${this.#port}/${this.token}`
			: `127.0.0.1:${this.#port}`;
		const contents = this.#host.contents;
		switch (authorized.path.replace(/\/+$/u, '')) {
			case '/json/version':
				json(response, {
					Browser: `Chrome/${process.versions.chrome}`,
					'Protocol-Version': '1.3',
					'User-Agent': contents.isDestroyed() ? '' : contents.getUserAgent(),
					'V8-Version': process.versions.v8,
					webSocketDebuggerUrl: `ws://${base}/devtools/browser/${this.#browserId}`,
				});
				return;
			case '/json':
			case '/json/list': {
				const info = this.#targetInfo();
				json(response, [
					{
						description: '',
						id: this.#targetId,
						title: info.title,
						type: 'page',
						url: info.url,
						webSocketDebuggerUrl: `ws://${base}/devtools/page/${this.#targetId}`,
					},
				]);
				return;
			}
			default:
				response.writeHead(404).end();
		}
	}

	#upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
		const path = this.#authorized(request)?.path;
		let kind: 'browser' | 'page' | null = null;
		if (path === `/devtools/browser/${this.#browserId}`) kind = 'browser';
		if (path === `/devtools/page/${this.#targetId}`) kind = 'page';
		if (kind === null) {
			socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
			return;
		}
		if (this.#suspended || this.#clients.size >= MAXIMUM_CLIENTS) {
			socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
			return;
		}
		const client = new RelayClient(kind);
		client.socket = RelaySocket.accept(request, socket, head, {
			closed: () => this.#drop(client),
			message: (text) => this.#message(client, text),
		});
		if (client.socket === null) return;
		this.#clients.add(client);
		if (this.#clients.size === 1) this.#host.driven(true);
		if (kind === 'browser') return;
		this.#attach(client).then(
			(sessionId) => {
				client.pageSession = sessionId;
				for (const text of client.waiting.splice(0)) this.#message(client, text);
			},
			() => this.#drop(client, CLOSE_FAILED),
		);
	}

	/** Ends a program's connection and lets go of its sessions. */
	#drop(client: RelayClient, code?: number): void {
		if (client.closed) return;
		client.closed = true;
		client.socket?.close(code);
		this.#clients.delete(client);
		for (const sessionId of client.sessions) this.#sessions.delete(sessionId);
		for (const sessionId of client.attached) {
			this.#host.debug.send('Target.detachFromTarget', { sessionId }).catch(() => undefined);
		}
		if (this.#clients.size === 0) this.#host.driven(false);
	}

	/** Attaches a session of the page's own for `client`. */
	async #attach(client: RelayClient): Promise<string> {
		const { sessionId } = SessionSchema.parse(
			await this.#host.debug.send('Target.attachToTarget', {
				flatten: true,
				targetId: this.#targetId,
			}),
		);
		if (client.closed) {
			this.#host.debug.send('Target.detachFromTarget', { sessionId }).catch(() => undefined);
			throw new Error('The connection ended.');
		}
		client.attached.add(sessionId);
		client.sessions.add(sessionId);
		this.#sessions.set(sessionId, client);
		return sessionId;
	}

	#announce(client: RelayClient, sessionId: string): void {
		this.#send(client, {
			method: 'Target.attachedToTarget',
			params: { sessionId, targetInfo: this.#targetInfo(), waitingForDebugger: false },
		});
	}

	#targetInfo(): { title: string; url: string } & Record<string, unknown> {
		const contents = this.#host.contents;
		const gone = contents.isDestroyed();
		return {
			attached: true,
			browserContextId: CONTEXT_ID,
			canAccessOpener: false,
			targetId: this.#targetId,
			title: gone ? '' : contents.getTitle(),
			type: 'page',
			url: gone ? '' : contents.getURL(),
		};
	}

	#version(): Record<string, string> {
		const contents = this.#host.contents;
		return {
			jsVersion: process.versions.v8,
			product: `Chrome/${process.versions.chrome}`,
			protocolVersion: '1.3',
			revision: '',
			userAgent: contents.isDestroyed() ? '' : contents.getUserAgent(),
		};
	}

	#send(client: RelayClient, payload: Readonly<Record<string, unknown>>): void {
		if (!client.closed) client.socket?.send(JSON.stringify(payload));
	}

	/** Hands an event of a session of the page to the program that holds the session. */
	#event(sessionId: string, method: string, params: unknown): void {
		const client = this.#sessions.get(sessionId);
		if (client === undefined) return;
		if (method === 'Target.attachedToTarget' || method === 'Target.detachedFromTarget') {
			const child = SessionSchema.safeParse(params);
			if (child.success && method === 'Target.attachedToTarget') {
				client.sessions.add(child.data.sessionId);
				this.#sessions.set(child.data.sessionId, client);
			} else if (child.success) {
				client.sessions.delete(child.data.sessionId);
				this.#sessions.delete(child.data.sessionId);
			}
		}
		this.#send(
			client,
			sessionId === client.pageSession ? { method, params } : { method, params, sessionId },
		);
	}

	#message(client: RelayClient, text: string): void {
		if (client.closed) return;
		if (client.kind === 'page' && client.pageSession === null) {
			if (client.waiting.length >= MAXIMUM_WAITING_MESSAGES) this.#drop(client, CLOSE_FAILED);
			else client.waiting.push(text);
			return;
		}
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch {
			return;
		}
		const command = CommandSchema.safeParse(parsed);
		if (!command.success) return;
		const { id, method, params = {}, sessionId } = command.data;
		const reply = (answer: Answer): void => {
			this.#send(
				client,
				sessionId === undefined ? { id, ...answer } : { id, ...answer, sessionId },
			);
		};
		const session = sessionId ?? client.pageSession;
		let answer: Promise<unknown>;
		if (session === null) {
			answer = this.#browserCommand(client, method, params);
		} else if (this.#sessions.get(session) === client) {
			answer = this.#pageCommand(client, session, method, params);
		} else {
			answer = Promise.reject(new Error('Session with given id not found.'));
		}
		answer.then(
			(result) => reply({ result }),
			(error: unknown) => reply(failed(error)),
		);
	}

	/**
	 * Runs a command of a session of the page; it leaves at once, so the page takes the commands of
	 * a connection in their order.
	 */
	#pageCommand(
		client: RelayClient,
		sessionId: string,
		method: string,
		params: Readonly<Record<string, unknown>>,
	): Promise<unknown> {
		const contents = this.#host.contents;
		switch (method) {
			case 'Browser.getVersion':
				return Promise.resolve(this.#version());
			case 'Page.bringToFront':
				// The person keeps their window and keyboard where they are.
				return Promise.resolve({});
			case 'Input.dispatchKeyEvent': {
				const key = KeySchema.safeParse(params);
				if (!key.success) return Promise.reject(new Error('Invalid parameters.'));
				return pressKey(contents, this.#host.debug, protocolKeyEvents(key.data)).then(() => ({}));
			}
			case 'Input.insertText': {
				const insert = InsertSchema.safeParse(params);
				if (!insert.success) return Promise.reject(new Error('Invalid parameters.'));
				return contents.insertText(insert.data.text).then(() => ({}));
			}
			case 'Target.getTargetInfo':
				// A session reads its own target; another one is past the page.
				if (TargetParamsSchema.safeParse(params).data?.targetId !== undefined) {
					return Promise.reject(refused(method, 'it reaches past this page'));
				}
				break;
			case 'Target.detachFromTarget': {
				const child = TargetParamsSchema.safeParse(params).data?.sessionId;
				if (child === undefined || this.#sessions.get(child) !== client) {
					return Promise.reject(new Error('Session with given id not found.'));
				}
				break;
			}
			default:
				break;
		}
		const refusal = relayRefusal(method, params, this.#host.contents.mainFrame);
		if (refusal !== null) return Promise.reject(refused(method, refusal));
		return this.#host.debug.sendTo(sessionId, method, params);
	}

	/** Answers a command to the browser, which holds this page alone. */
	async #browserCommand(
		client: RelayClient,
		method: string,
		params: Readonly<Record<string, unknown>>,
	): Promise<unknown> {
		const target = TargetParamsSchema.safeParse(params).data ?? {};
		switch (method) {
			case 'Browser.getVersion':
				return this.#version();
			case 'Browser.close':
			case 'Browser.grantPermissions':
			case 'Browser.resetPermissions':
			case 'Browser.setDownloadBehavior':
			case 'Browser.setWindowBounds':
			case 'Target.activateTarget':
			case 'Target.setRemoteLocations':
				// The person decides about the window, the page's permissions and its downloads.
				return {};
			case 'Browser.getWindowForTarget':
				return {
					bounds: { height: 600, left: 0, top: 0, width: 800, windowState: 'normal' },
					windowId: 1,
				};
			case 'Target.getBrowserContexts':
				return { browserContextIds: [] };
			case 'Target.getTargets':
				return { targetInfos: [this.#targetInfo()] };
			case 'Target.getTargetInfo':
				if (target.targetId !== undefined && target.targetId !== this.#targetId) break;
				return { targetInfo: this.#targetInfo() };
			case 'Target.setDiscoverTargets':
				if (target.discover === true) {
					queueMicrotask(() => {
						this.#send(client, {
							method: 'Target.targetCreated',
							params: { targetInfo: this.#targetInfo() },
						});
					});
				}
				return {};
			case 'Target.setAutoAttach':
				if (target.flatten !== true) throw refused(method, 'the relay only attaches flat sessions');
				if (target.autoAttach === true && !client.announced) {
					client.announced = true;
					this.#announce(client, await this.#attach(client));
				}
				return {};
			case 'Target.attachToTarget': {
				if (target.targetId !== this.#targetId) break;
				if (target.flatten !== true) throw refused(method, 'the relay only attaches flat sessions');
				const sessionId = await this.#attach(client);
				this.#announce(client, sessionId);
				return { sessionId };
			}
			case 'Target.detachFromTarget': {
				const sessionId = target.sessionId;
				if (sessionId === undefined || !client.attached.has(sessionId)) {
					throw new Error('Session with given id not found.');
				}
				client.attached.delete(sessionId);
				client.sessions.delete(sessionId);
				this.#sessions.delete(sessionId);
				await this.#host.debug.send('Target.detachFromTarget', { sessionId });
				this.#send(client, {
					method: 'Target.detachedFromTarget',
					params: { sessionId, targetId: this.#targetId },
				});
				return {};
			}
			default:
				break;
		}
		const refusal = relayRefusal(method, params, this.#host.contents.mainFrame);
		throw refused(method, refusal ?? 'it reaches past this page');
	}
}
