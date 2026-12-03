import {
	DesktopNotificationClaimMainMessageSchema,
	type DesktopNotificationClaimRendererMessage,
} from '@orchbee/desktop-client-protocol';

/** How long a claim waits for Main's answer before the window raises its notification anyway. */
const CLAIM_ANSWER_MILLISECONDS = 2000;

/**
 * This document's notification-claims port: before the window raises a notification about an
 * Agent, Main claims that Agent state for it among this computer's Clients, so one of them raises
 * each state. A claim Main leaves unanswered counts as won, since a second notification costs less
 * than a missing one.
 */
export class DesktopNotificationClaimClient {
	#disposed = false;
	#nextClaimId = 0;
	readonly #pending = new Map<number, (won: boolean) => void>();
	readonly #port: MessagePort;

	constructor(port: MessagePort) {
		this.#port = port;
		port.addEventListener('message', ({ data }) => this.#receive(data));
		port.start();
	}

	/** Whether this window raises the notification about `event`; a disposed window raises none. */
	claim = (event: string): Promise<boolean> => {
		if (this.#disposed) return Promise.resolve(false);
		const claimId = this.#nextClaimId;
		this.#nextClaimId += 1;
		return new Promise((resolve) => {
			const settle = (won: boolean): void => {
				clearTimeout(timer);
				this.#pending.delete(claimId);
				resolve(won);
			};
			const timer = setTimeout(() => settle(true), CLAIM_ANSWER_MILLISECONDS);
			this.#pending.set(claimId, settle);
			const message: DesktopNotificationClaimRendererMessage = {
				claimId,
				event,
				type: 'desktop-notification-claim-requested',
			};
			this.#port.postMessage(message);
		});
	};

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		for (const settle of this.#pending.values()) settle(false);
		this.#port.close();
	}

	#receive(data: unknown): void {
		const message = DesktopNotificationClaimMainMessageSchema.safeParse(data);
		if (this.#disposed || !message.success) return;
		this.#pending.get(message.data.claimId)?.(message.data.won);
	}
}
