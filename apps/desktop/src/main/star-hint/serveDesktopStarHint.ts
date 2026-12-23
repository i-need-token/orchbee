import {
	type DesktopStarHintMainMessage,
	type DesktopStarHintRendererMessage,
	DesktopStarHintRendererMessageSchema,
} from '@orchbee/desktop-client-protocol';
import type { MessagePortMain } from 'electron';

import type { DesktopDiagnosticRecorder } from '../diagnostics';

/**
 * Serves one document's star-hint port: each step the page asks for is parsed, run and answered
 * once, and one that does not parse is dropped; the first such of the port is recorded.
 */
export function serveDesktopStarHint(
	port: MessagePortMain,
	run: (step: DesktopStarHintRendererMessage['step']) => Promise<boolean>,
	recordEvent: DesktopDiagnosticRecorder,
): { close(): void } {
	let open = true;
	let dropRecorded = false;
	port.on('message', ({ data }) => {
		if (!open) return;
		const request = DesktopStarHintRendererMessageSchema.safeParse(data);
		if (!request.success) {
			if (!dropRecorded) {
				dropRecorded = true;
				recordEvent('warning', 'star-hint-message-dropped');
			}
			return;
		}
		const { step, stepId } = request.data;
		void run(step).then((answer) => {
			if (!open) return;
			const message: DesktopStarHintMainMessage = {
				answer,
				stepId,
				type: 'desktop-star-hint-answered',
			};
			port.postMessage(message);
		});
	});
	port.start();
	return {
		close: () => {
			open = false;
			port.close();
		},
	};
}
