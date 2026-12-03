import {
	type DesktopNotificationClaimMainMessage,
	DesktopNotificationClaimRendererMessageSchema,
} from '@orchbee/desktop-client-protocol';
import type { MessagePortMain } from 'electron';

import type { DesktopDiagnosticRecorder } from '../diagnostics';
import type { DesktopNotificationClaims } from './DesktopNotificationClaims';

/**
 * Serves one document's notification-claims port: each claim the page asks for is parsed, made in
 * `claims` and answered once, and one that does not parse is dropped; the first such of the port
 * is recorded. A claim whose making fails is answered as won.
 */
export function serveDesktopNotificationClaims(
	port: MessagePortMain,
	claims: DesktopNotificationClaims,
	recordEvent: DesktopDiagnosticRecorder,
): { close(): void } {
	let open = true;
	let dropRecorded = false;
	const answer = (claimId: number, won: boolean): void => {
		if (!open) return;
		const message: DesktopNotificationClaimMainMessage = {
			claimId,
			type: 'desktop-notification-claim-answered',
			won,
		};
		port.postMessage(message);
	};
	port.on('message', ({ data }) => {
		if (!open) return;
		const message = DesktopNotificationClaimRendererMessageSchema.safeParse(data);
		if (!message.success) {
			if (!dropRecorded) {
				dropRecorded = true;
				recordEvent('warning', 'notification-claim-message-dropped');
			}
			return;
		}
		const { claimId, event } = message.data;
		claims.claim(event).then(
			(won) => answer(claimId, won),
			() => answer(claimId, true),
		);
	});
	port.start();
	return {
		close: () => {
			open = false;
			port.close();
		},
	};
}
