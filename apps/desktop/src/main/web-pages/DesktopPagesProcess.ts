import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { DesktopDiagnosticRecorder } from '../diagnostics';
import { readLines } from '../process-lines';
import type { DesktopWebPageHost, DesktopWebPageRoute } from './DesktopWebPage';
import type { DesktopWebPages, PageReports, PeekRegistrar } from './DesktopWebPages';
import { PageHostLineSchema, type PageHostLine } from './page-host-lines';
import { answerOf, type PageOperationAnswer } from './page-operations';
import type { DesktopWebPageProfile } from './page-partitions';
import type { MachinePort } from './PageRelay';

/** The longest line the process writes, an operation with the longest request. */
const PROCESS_LINE_BYTES = 1024 * 1024;
/** How long the process stays after the window's last page or Peek, so that the next one finds it. */
const IDLE_MILLISECONDS = 10_000;
/** How long the process may take to leave once its standard input closes. */
const STOP_MILLISECONDS = 1_500;
/** The first and the longest wait before a process that ended on its own starts again. */
const RESTART_MILLISECONDS = 1_000;
const LONGEST_RESTART_MILLISECONDS = 30_000;

/** Why the window leaves the Session, which the Server records with the page host's departure. */
type Departure = 'quitting' | 'session-switched';

type Named = { readonly contentId: string; readonly profile: DesktopWebPageProfile } | null;

/** A port asked of a remote machine: who waits for it until it opened, and who hears of its end. */
interface AskedPort {
	readonly ended: () => void;
	opened: ((port: MachinePort | null) => void) | null;
}

export interface DesktopPagesProcessOptions {
	readonly clientEnvironment: NodeJS.ProcessEnv;
	readonly clientExecutable: string;
	readonly recordEvent: DesktopDiagnosticRecorder;
}

/**
 * Supervises `orchbee --desktop-pages`, the Session's page host, while the window holds a page or a
 * Peek and for a while after the last: it carries the window's page reports, operation answers and
 * Peek pages to the process, and runs on the window's pages the operations, unloads and reloads the
 * process hands over. It names the remote machines of the window's pages, and routes their pages
 * through the front the process runs for each; the process also holds the ports on those machines at
 * which their programs reach a page's debug connection. Both go with the process. One that ends on
 * its own starts again while the window still holds pages.
 */
export class DesktopPagesProcess {
	#child: ChildProcessWithoutNullStreams | undefined;
	/** The environment that names the Session the process serves. */
	#environment: NodeJS.ProcessEnv;
	readonly #options: DesktopPagesProcessOptions;
	#pages: DesktopWebPages | null = null;
	#demanded = false;
	#idle: ReturnType<typeof setTimeout> | undefined;
	#restart: ReturnType<typeof setTimeout> | undefined;
	/** How many processes in a row ended on their own before one became the page host. */
	#exits = 0;
	#hosting = false;
	/** The operations the process handed over that run, by their identities. */
	readonly #operations = new Map<string, AbortController>();
	/** Whether Agents may use pages, as the Server last said. */
	#agentPages = true;
	/** The deleting profiles whose logins are being cleared. */
	readonly #clearing = new Set<string>();
	#requests = 0;
	readonly #registrations = new Map<number, (named: Named) => void>();
	/** The ports asked of remote machines, by their requests, until they end. */
	readonly #ports = new Map<number, AskedPort>();
	/** The remote machines of the window's pages, which the process runs a front for. */
	#machines: readonly string[] = [];
	/** How each remote machine's pages reach the network, as the process said last. */
	readonly #routes = new Map<string, DesktopWebPageRoute>();
	readonly #reports: PageReports = {
		forget: (contentId) => this.#write(this.#child, { contentId, kind: 'forget' }),
		report: (report) => this.#write(this.#child, { ...report, kind: 'report' }),
	};
	readonly #registrar: PeekRegistrar = {
		end: (contentId) => this.#write(this.#child, { contentId, kind: 'end-peek' }),
		register: (registration) => {
			const child = this.#child;
			if (child === undefined) return Promise.resolve(null);
			this.#requests += 1;
			const request = this.#requests;
			const named = new Promise<Named>((resolve) => this.#registrations.set(request, resolve));
			this.#write(child, { ...registration, kind: 'register-peek', request });
			return named;
		},
	};

	readonly #openPort: DesktopWebPageHost['machinePort'] = (machine, near, ended) => {
		const child = this.#child;
		if (child === undefined) return Promise.resolve(null);
		this.#requests += 1;
		const request = this.#requests;
		const opening = new Promise<MachinePort | null>((opened) => {
			this.#ports.set(request, { ended, opened });
		});
		this.#write(child, { kind: 'listen', machine, port: near, request });
		return opening;
	};

	constructor(options: DesktopPagesProcessOptions) {
		this.#environment = options.clientEnvironment;
		this.#options = options;
	}

	/** Serves the window's pages `pages`, or none once the window closed. */
	follow(pages: DesktopWebPages | null): void {
		const previous = this.#pages;
		previous?.followDemand(null);
		previous?.followMachines(null);
		previous?.followPeeks(null);
		previous?.followPorts(null);
		previous?.followReports(null);
		this.#pages = pages;
		if (pages === null) {
			this.#demand(false);
			return;
		}
		pages.followPeeks(this.#registrar);
		pages.followPorts(this.#openPort);
		pages.allowAgentPages(this.#agentPages);
		for (const [machine, route] of this.#routes) pages.routeMachine(machine, route);
		if (this.#child !== undefined) pages.followReports(this.#reports);
		pages.followMachines((machines) => {
			this.#machines = machines;
			this.#write(this.#child, { kind: 'machines', machines });
		});
		pages.followDemand((demanded) => this.#demand(demanded));
	}

	/**
	 * Ends the process of the Session the window showed, whose Server records that the window switched
	 * away, and serves the Session `environment` names once the window holds its pages.
	 */
	switchSession(environment: NodeJS.ProcessEnv): void {
		this.#environment = environment;
		void this.#stop('session-switched');
	}

	/** Ends the process as Desktop quits. */
	async stop(): Promise<void> {
		await this.#stop('quitting');
	}

	#demand(demanded: boolean): void {
		this.#demanded = demanded;
		if (demanded) {
			clearTimeout(this.#idle);
			this.#idle = undefined;
			if (this.#child === undefined && this.#restart === undefined) this.#start();
			return;
		}
		clearTimeout(this.#restart);
		this.#restart = undefined;
		if (this.#child === undefined || this.#idle !== undefined) return;
		this.#idle = setTimeout(() => {
			this.#idle = undefined;
			if (!this.#demanded) void this.#stop(null);
		}, IDLE_MILLISECONDS);
	}

	#start(): void {
		const options = this.#options;
		const child = spawn(options.clientExecutable, ['--desktop-pages'], {
			env: this.#environment,
			stdio: ['pipe', 'pipe', 'pipe'],
			windowsHide: true,
		});
		this.#child = child;
		child.stdin.on('error', () => undefined);
		// The Server knows the window runs while this process does.
		this.#write(child, { kind: 'desktop', processId: process.pid });
		this.#write(child, { kind: 'machines', machines: this.#machines });
		// Standard error carries the process's diagnostics, which name no fact Main records.
		child.stderr.resume();
		readLines(
			child.stdout,
			PROCESS_LINE_BYTES,
			(line) => this.#receive(child, line),
			() => options.recordEvent('warning', 'desktop-pages-line-dropped'),
		);
		const ended = (): void => {
			if (this.#child !== child) return;
			this.#child = undefined;
			this.#left();
			this.#loseMachines();
			this.#exits += 1;
			if (this.#exits === 1) options.recordEvent('warning', 'desktop-pages-ended');
			if (!this.#demanded) return;
			const wait = Math.min(
				RESTART_MILLISECONDS * 2 ** (this.#exits - 1),
				LONGEST_RESTART_MILLISECONDS,
			);
			this.#restart = setTimeout(() => {
				this.#restart = undefined;
				if (this.#demanded && this.#child === undefined) this.#start();
			}, wait);
		};
		child.on('error', () => {
			options.recordEvent('error', 'desktop-pages-start-failed');
			ended();
		});
		child.on('exit', ended);
		this.#pages?.followReports(this.#reports);
	}

	/** Ends the process, which first tells the Server why the window leaves the Session, if it does. */
	async #stop(departure: Departure | null): Promise<void> {
		clearTimeout(this.#idle);
		this.#idle = undefined;
		clearTimeout(this.#restart);
		this.#restart = undefined;
		const child = this.#child;
		if (child === undefined) return;
		if (departure !== null) this.#write(child, { kind: 'detach', reason: departure });
		this.#child = undefined;
		this.#left();
		this.#loseMachines();
		this.#exits = 0;
		if (child.exitCode !== null || child.signalCode !== null) return;
		const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
		child.stdin.end();
		const timer = new Promise<'late'>((resolve) =>
			setTimeout(() => resolve('late'), STOP_MILLISECONDS).unref(),
		);
		if ((await Promise.race([exited, timer])) === 'late') child.kill();
	}

	/** The process is no longer the page host: the Server ended the Peek pages it named. */
	#left(): void {
		const hosting = this.#hosting;
		this.#hosting = false;
		// The Server ended what it handed over: an action's outcome is unknown, and a read runs again.
		const running = [...this.#operations.values()];
		this.#operations.clear();
		for (const withdrawal of running) withdrawal.abort();
		const waiting = [...this.#registrations.values()];
		this.#registrations.clear();
		for (const resolve of waiting) resolve(null);
		if (hosting) this.#pages?.endPeek();
	}

	/**
	 * The process's fronts and ports went with it: no page of a remote machine reaches the network
	 * now, and no program on one a debug connection.
	 */
	#loseMachines(): void {
		const machines = [...this.#routes.keys()];
		this.#routes.clear();
		for (const machine of machines) this.#pages?.routeMachine(machine, null);
		for (const request of this.#ports.keys()) this.#portEnded(request);
	}

	/** The port of request `request` is gone, or its machine opened none. */
	#portEnded(request: number): void {
		const asked = this.#ports.get(request);
		if (asked === undefined) return;
		this.#ports.delete(request);
		if (asked.opened === null) asked.ended();
		else asked.opened(null);
	}

	/** The machine opened the port of request `request`, unless nobody waits for it any more. */
	#portOpened(request: number, port: number): void {
		const asked = this.#ports.get(request);
		const opened = asked?.opened ?? null;
		if (asked === undefined || opened === null) return;
		asked.opened = null;
		opened({
			close: () => {
				if (this.#ports.delete(request)) {
					this.#write(this.#child, { kind: 'end-listen', request });
				}
			},
			port,
		});
	}

	#receive(child: ChildProcessWithoutNullStreams, text: string): void {
		if (this.#child !== child) return;
		let value: unknown;
		try {
			value = JSON.parse(text);
		} catch {
			value = undefined;
		}
		const line = PageHostLineSchema.safeParse(value);
		if (line.success) {
			this.#carry(child, line.data);
		} else {
			this.#options.recordEvent('warning', 'desktop-pages-line-dropped');
		}
	}

	#carry(child: ChildProcessWithoutNullStreams, line: PageHostLine): void {
		const pages = this.#pages;
		switch (line.kind) {
			case 'host':
				if (!line.attached) {
					this.#left();
					return;
				}
				this.#hosting = true;
				this.#exits = 0;
				return;
			case 'agent-pages':
				this.#agentPages = line.enabled;
				pages?.allowAgentPages(line.enabled);
				return;
			case 'profile-clear':
				this.#clearProfile(line.profileId, RESTART_MILLISECONDS);
				return;
			case 'operation': {
				const { contentId, operation, operationId, operator, timeoutMs } = line;
				if (this.#operations.has(operationId)) return;
				const withdrawal = new AbortController();
				this.#operations.set(operationId, withdrawal);
				const answered: Promise<PageOperationAnswer> =
					pages === null
						? Promise.resolve(answerOf({ kind: 'failed', reason: 'desktop-not-running' }))
						: pages.operate(contentId, operator, operation, timeoutMs, withdrawal.signal);
				const answer = ({ outcome, raised }: PageOperationAnswer): void => {
					// A withdrawn operation has no answer.
					if (this.#operations.get(operationId) !== withdrawal) return;
					this.#operations.delete(operationId);
					this.#write(child, { kind: 'answer', operationId, outcome, raised });
				};
				answered.then(answer, () => answer(answerOf({ kind: 'failed', reason: 'unavailable' })));
				return;
			}
			case 'withdraw':
				this.#operations.get(line.operationId)?.abort();
				this.#operations.delete(line.operationId);
				return;
			case 'unload': {
				const { contentId, unloadId } = line;
				const unloaded = pages === null ? Promise.resolve(true) : pages.unload(contentId);
				unloaded.then(
					(left) => this.#write(child, { kind: 'unloaded', unloaded: left, unloadId }),
					() => this.#write(child, { kind: 'unloaded', unloaded: false, unloadId }),
				);
				return;
			}
			case 'reload':
				pages?.reload(line.contentId);
				this.#write(child, { kind: 'reloaded', reloadId: line.reloadId });
				return;
			case 'peek-registered':
				this.#settle(line.request, { contentId: line.contentId, profile: line.profile });
				return;
			case 'peek-refused':
				this.#settle(line.request, null);
				return;
			case 'machine': {
				const route = { proxy: line.proxy, state: line.state };
				this.#routes.set(line.machine, route);
				pages?.routeMachine(line.machine, route);
				return;
			}
			case 'listening':
				this.#portOpened(line.request, line.port);
				return;
			case 'listen-ended':
				this.#portEnded(line.request);
				return;
		}
	}

	/**
	 * Clears the logins of the deleting profile `profileId`, then tells the process, which completes
	 * the deletion. A clear that fails tries again later while the process is the page host, and a
	 * process that attaches meanwhile asks for the clear again.
	 */
	#clearProfile(profileId: string, wait: number): void {
		const pages = this.#pages;
		if (pages === null || this.#clearing.has(profileId)) return;
		this.#clearing.add(profileId);
		pages.clearProfile(profileId).then(
			() => {
				this.#clearing.delete(profileId);
				this.#write(this.#child, { kind: 'profile-cleared', profileId });
			},
			() => {
				this.#clearing.delete(profileId);
				this.#options.recordEvent('warning', 'desktop-pages-profile-clear-failed');
				setTimeout(() => {
					if (this.#hosting) {
						this.#clearProfile(profileId, Math.min(wait * 2, LONGEST_RESTART_MILLISECONDS));
					}
				}, wait).unref();
			},
		);
	}

	#settle(request: number, named: Named): void {
		const resolve = this.#registrations.get(request);
		this.#registrations.delete(request);
		resolve?.(named);
	}

	/** Writes `line` to `child` while it is the process that serves the window. */
	#write(
		child: ChildProcessWithoutNullStreams | undefined,
		line: Readonly<Record<string, unknown>>,
	): void {
		if (child === undefined || child !== this.#child || !child.stdin.writable) return;
		child.stdin.write(`${JSON.stringify({ ...line, version: 1 })}\n`);
	}
}
