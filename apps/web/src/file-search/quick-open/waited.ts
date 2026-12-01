/** Waits, and answers whether the wait ran its course before the signal aborted. */
export function waited(milliseconds: number, signal: AbortSignal): Promise<boolean> {
	return new Promise((resolve) => {
		if (signal.aborted) {
			resolve(false);
			return;
		}
		const onAbort = (): void => {
			clearTimeout(timer);
			resolve(false);
		};
		const timer = setTimeout(() => {
			signal.removeEventListener('abort', onAbort);
			resolve(true);
		}, milliseconds);
		signal.addEventListener('abort', onAbort, { once: true });
	});
}
