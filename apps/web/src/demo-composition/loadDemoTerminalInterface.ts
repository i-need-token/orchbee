import type { DemoTerminalInterfaceModule } from '../workbench-client';

/** The longest an idle period keeps the interface waiting once the page has painted. */
const IDLE_TIMEOUT_MILLISECONDS = 2_000;

/** The real terminal interface as the page loads it, which `start` sets going. */
export interface DemoTerminalInterfaceLoad {
	/** Settles with the interface once it loaded, or with null, reported, where it could not. */
	readonly module: Promise<DemoTerminalInterfaceModule | null>;
	/** Loads the interface once the page has painted and is idle, so the page shows first. */
	start(): void;
}

/**
 * Loads the real terminal interface, built for the browser: its script with `import()`, which
 * brings its WebAssembly module in, compiled as it streams.
 */
export function loadDemoTerminalInterface(view: Window): DemoTerminalInterfaceLoad {
	let begin: () => void = () => undefined;
	const module = new Promise<DemoTerminalInterfaceModule | null>((resolve) => {
		begin = () => {
			import('@orchbee/web-tui').then(
				(loaded) => resolve({ Tui: loaded.Tui }),
				(error: unknown) => {
					view.reportError(error);
					resolve(null);
				},
			);
		};
	});
	let started = false;
	return {
		module,
		start: () => {
			if (started) return;
			started = true;
			view.requestAnimationFrame(() => {
				if (typeof view.requestIdleCallback === 'function') {
					view.requestIdleCallback(begin, { timeout: IDLE_TIMEOUT_MILLISECONDS });
				} else view.setTimeout(begin, 0);
			});
		},
	};
}
