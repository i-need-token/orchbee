import {
	DESKTOP_FILE_DROP_WINDOW_MESSAGE,
	DesktopFileDropWindowMessageSchema,
} from '@orchbee/desktop-client-protocol';
import { formatDroppedPaths } from '@orchbee/terminal/dropped-paths';

interface DesktopFileDropWindow {
	addEventListener(
		type: 'drop',
		listener: (event: DragEvent) => void,
		options: { readonly capture: true },
	): void;
	addEventListener(
		type: 'paste',
		listener: (event: ClipboardEvent) => void,
		options: { readonly capture: true },
	): void;
	readonly location: Pick<Location, 'origin'>;
	postMessage(message: unknown, targetOrigin: string): void;
}

/** The path on disk of a file dropped or pasted; empty for one that has none. */
type DroppedFilePath = (file: File) => string;

/**
 * Posts the paths of each drop or paste of files to the page, which types them into the terminal they
 * were dropped on and compares them with where the Explorer would copy them. The page sees a drop only
 * where it accepted the drag, and only the preload can read such a file's path, so this listens before
 * the page's own listeners do.
 */
export function installDesktopFileDropBridge(
	targetWindow: DesktopFileDropWindow,
	pathOf: DroppedFilePath,
	platform: NodeJS.Platform,
): void {
	const post = (transfer: DataTransfer | null): void => {
		const files = transfer?.files;
		if (files === undefined || files.length === 0) return;
		const paths = Array.from(files, pathOf);
		const message = DesktopFileDropWindowMessageSchema.safeParse({
			paths,
			text: formatDroppedPaths(
				paths.filter((path) => path !== ''),
				platform === 'win32' ? 'windows' : 'posix',
			),
			type: DESKTOP_FILE_DROP_WINDOW_MESSAGE,
		});
		if (!message.success) return;
		targetWindow.postMessage(
			message.data,
			targetWindow.location.origin === 'null' ? '*' : targetWindow.location.origin,
		);
	};
	targetWindow.addEventListener('drop', (event) => post(event.dataTransfer), { capture: true });
	targetWindow.addEventListener('paste', (event) => post(event.clipboardData), { capture: true });
}
