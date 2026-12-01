/**
 * A list of listeners that delivers as Monaco's emitters do: from the list as it stood, skipping one
 * removed meanwhile, except that removing the only one left forgets the list without clearing its
 * place, so a delivery under way still calls it.
 */
export class MonacoEmitter {
	private listeners: ((() => void) | null)[] = [];
	private size = 0;

	fire(): void {
		const delivered = this.listeners;
		for (const listener of delivered) listener?.();
	}

	subscribe(listener: () => void): { dispose(): void } {
		const entry = (): void => listener();
		this.listeners.push(entry);
		this.size += 1;
		let removed = false;
		return {
			dispose: () => {
				if (removed) return;
				removed = true;
				this.size -= 1;
				if (this.size === 0) {
					this.listeners = [];
					return;
				}
				this.listeners[this.listeners.indexOf(entry)] = null;
			},
		};
	}
}
