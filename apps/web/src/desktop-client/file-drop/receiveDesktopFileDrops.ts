import { DesktopFileDropWindowMessageSchema } from '@orchbee/desktop-client-protocol';

/** A drop or a paste of files as the preload tells the page of it. */
interface DesktopFileDrop {
	/** Where each file is, in its order; empty for one that is nowhere on disk. */
	readonly paths: readonly string[];
	/** The paths as a terminal types them; empty for none. */
	readonly text: string;
}

/** How long a target waits for the preload's message; it arrives in the next task. */
const FILE_DROP_WAIT_MILLISECONDS = 1000;

/**
 * Gives each target that takes a drop or a paste of files what the preload posted for it. The preload
 * posts before the page's listener runs, and the message arrives once that listener returns, so each
 * wait takes the next message; one nobody waits for came from a drop or a paste no target took.
 */
export function receiveDesktopFileDrops(
	targetWindow: Window,
): () => Promise<DesktopFileDrop | null> {
	const waiting: ((drop: DesktopFileDrop | null) => void)[] = [];
	targetWindow.addEventListener('message', (event) => {
		if (event.source !== targetWindow) return;
		const message = DesktopFileDropWindowMessageSchema.safeParse(event.data);
		if (message.success) waiting.shift()?.(message.data);
	});
	return () =>
		new Promise((resolve) => {
			const settle = (drop: DesktopFileDrop | null): void => {
				targetWindow.clearTimeout(timer);
				resolve(drop);
			};
			const timer = targetWindow.setTimeout(() => {
				const index = waiting.indexOf(settle);
				if (index !== -1) waiting.splice(index, 1);
				resolve(null);
			}, FILE_DROP_WAIT_MILLISECONDS);
			waiting.push(settle);
		});
}
