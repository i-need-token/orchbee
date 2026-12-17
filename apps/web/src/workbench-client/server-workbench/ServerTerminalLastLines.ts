import type { WorkbenchTerminalLastLine, WorkbenchTerminalLastLines } from '../../workbench';
import { notifyEachListener } from '../contained-client-fault';
import type { ServerTerminalBinding, ServerTerminalLastLineListener } from '../server-connection';
import { findServerTerminalBinding, serverTerminalBindingKey } from './server-terminal-binding';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

/**
 * How many terminals one window reads the last line of at a time. A Host serves a bounded number of
 * viewers to each Worker connection, shared by every Client's panels, which these must never starve.
 */
const MAXIMUM_LAST_LINE_VIEWERS = 4;

/** Starts following a terminal's last line; the returned stop detaches its viewer. */
type FollowLastLine = (
	binding: ServerTerminalBinding,
	listener: ServerTerminalLastLineListener,
) => () => void;

interface LastLineWatch {
	readonly listener: () => void;
	readonly presentationId: string;
}

interface LastLineView {
	/** The terminal the viewer follows, which the Presentation may leave. */
	readonly key: string;
	line: WorkbenchTerminalLastLine | null;
	stop: () => void;
}

/**
 * Reads the last lines of the terminals this window's pictures in picture show, each over a viewer of
 * its own, for the earliest watched first while the bound allows. A viewer that ended stays while its
 * terminal is watched, so a terminal whose viewer was refused is not attached again with each change
 * of the Session; it keeps the last line it read. A Presentation bound to another terminal is read
 * again from that one.
 */
export class ServerTerminalLastLines implements WorkbenchTerminalLastLines {
	readonly #follow: FollowLastLine;
	readonly #session: Pick<ServerWorkbenchSession, 'snapshot' | 'subscribe'>;
	readonly #views = new Map<string, LastLineView>();
	readonly #watches: LastLineWatch[] = [];
	#disposed = false;
	#stopSession: (() => void) | null = null;

	constructor(
		session: Pick<ServerWorkbenchSession, 'snapshot' | 'subscribe'>,
		follow: FollowLastLine,
	) {
		this.#follow = follow;
		this.#session = session;
	}

	read(presentationId: string): WorkbenchTerminalLastLine | null {
		return this.#views.get(presentationId)?.line ?? null;
	}

	watch(presentationId: string, listener: () => void): () => void {
		if (this.#disposed) return () => undefined;
		const watch: LastLineWatch = { listener, presentationId };
		this.#watches.push(watch);
		this.#stopSession ??= this.#session.subscribe(() => this.#hold());
		this.#hold();
		return () => {
			const index = this.#watches.indexOf(watch);
			if (index < 0) return;
			this.#watches.splice(index, 1);
			this.#hold();
			if (this.#watches.length > 0) return;
			this.#stopSession?.();
			this.#stopSession = null;
		};
	}

	dispose(): void {
		this.#disposed = true;
		this.#watches.length = 0;
		this.#stopSession?.();
		this.#stopSession = null;
		for (const view of this.#views.values()) view.stop();
		this.#views.clear();
	}

	/** Holds a viewer for each of the earliest watched terminals the bound allows, and ends the rest. */
	#hold(): void {
		const { snapshot } = this.#session;
		const wanted = new Map<string, ServerTerminalBinding>();
		for (const { presentationId } of this.#watches) {
			if (wanted.size === MAXIMUM_LAST_LINE_VIEWERS) break;
			if (wanted.has(presentationId)) continue;
			const binding = findServerTerminalBinding(snapshot, presentationId);
			if (binding !== null) wanted.set(presentationId, binding);
		}
		for (const [presentationId, view] of this.#views) {
			const binding = wanted.get(presentationId);
			if (binding !== undefined && serverTerminalBindingKey(binding) === view.key) continue;
			this.#views.delete(presentationId);
			view.stop();
			if (view.line !== null) this.#notify(presentationId);
		}
		for (const [presentationId, binding] of wanted) {
			if (this.#views.has(presentationId)) continue;
			const view: LastLineView = {
				key: serverTerminalBindingKey(binding),
				line: null,
				stop: () => undefined,
			};
			this.#views.set(presentationId, view);
			view.stop = this.#follow(binding, {
				ended: () => undefined,
				line: (line) => {
					if (this.#views.get(presentationId) !== view) return;
					view.line = line;
					this.#notify(presentationId);
				},
			});
		}
	}

	#notify(presentationId: string): void {
		notifyEachListener(
			this.#watches.filter((watch) => watch.presentationId === presentationId),
			'source-listener',
			(watch) => watch.listener(),
		);
	}
}
