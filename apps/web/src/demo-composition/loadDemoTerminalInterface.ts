import type { DemoTerminalInterfaceModule } from '../workbench-client';

/**
 * Loads the real terminal interface, built for the browser: its script with `import()`, which
 * brings its WebAssembly module in, compiled as it streams. Settles with the interface once it
 * loaded, or with null, reported, where it could not.
 */
export function loadDemoTerminalInterface(
	view: Window,
): Promise<DemoTerminalInterfaceModule | null> {
	return import('@orchbee/web-tui').then(
		(loaded) => ({ Tui: loaded.Tui }),
		(error: unknown) => {
			view.reportError(error);
			return null;
		},
	);
}
