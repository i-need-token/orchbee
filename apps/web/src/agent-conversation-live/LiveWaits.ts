/**
 * Waits for what the Agent's screen or record is about to show, each of which looks again whenever
 * told that either may show more.
 */
export class LiveWaits {
	#ended = false;
	readonly #looks = new Set<() => void>();

	/** Whether `shown` holds, told once it does, once `milliseconds` went by, or once the waits end. */
	until(shown: () => boolean, milliseconds: number): Promise<boolean> {
		return new Promise((resolve) => {
			const settle = (): void => {
				clearTimeout(timer);
				this.#looks.delete(look);
				resolve(shown());
			};
			const look = (): void => {
				if (this.#ended || shown()) settle();
			};
			const timer = setTimeout(settle, milliseconds);
			this.#looks.add(look);
			look();
		});
	}

	/** Either may show more now. */
	look(): void {
		for (const look of this.#looks) look();
	}

	/** Ends every wait, and those still to come at once. */
	end(): void {
		this.#ended = true;
		this.look();
	}
}
