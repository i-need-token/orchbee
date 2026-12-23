import {
	DesktopStarHintMainMessageSchema,
	type DesktopStarHintRendererMessage,
} from '@orchbee/desktop-client-protocol';

import type { WorkbenchStarHintRecord } from '../../workbench';

/** How long a step waits for Main, which runs the bundled Client for it. */
const STEP_ANSWER_MILLISECONDS = 20_000;

/**
 * This document's star-hint port: Main counts the days of use and claims the one-time hint for a
 * star in the record this computer's Clients share. A step Main leaves unanswered answers false,
 * since no hint costs less than one that shows twice.
 */
export class DesktopStarHintClient implements WorkbenchStarHintRecord {
	#disposed = false;
	#nextStepId = 0;
	readonly #pending = new Map<number, (answer: boolean) => void>();
	readonly #port: MessagePort;

	constructor(port: MessagePort) {
		this.#port = port;
		port.addEventListener('message', ({ data }) => this.#receive(data));
		port.start();
	}

	readonly claim = (): Promise<boolean> => this.#run('claim');

	readonly count = (): Promise<boolean> => this.#run('count');

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		for (const settle of this.#pending.values()) settle(false);
		this.#port.close();
	}

	#run(step: DesktopStarHintRendererMessage['step']): Promise<boolean> {
		if (this.#disposed) return Promise.resolve(false);
		const stepId = this.#nextStepId;
		this.#nextStepId += 1;
		return new Promise((resolve) => {
			const settle = (answer: boolean): void => {
				clearTimeout(timer);
				this.#pending.delete(stepId);
				resolve(answer);
			};
			const timer = setTimeout(() => settle(false), STEP_ANSWER_MILLISECONDS);
			this.#pending.set(stepId, settle);
			const message: DesktopStarHintRendererMessage = {
				step,
				stepId,
				type: 'desktop-star-hint-requested',
			};
			this.#port.postMessage(message);
		});
	}

	#receive(data: unknown): void {
		const message = DesktopStarHintMainMessageSchema.safeParse(data);
		if (this.#disposed || !message.success) return;
		this.#pending.get(message.data.stepId)?.(message.data.answer);
	}
}
