/**
 * Protocol identifiers for the simulated Session: 32 lowercase hexadecimal digits from one counter,
 * as the Server issues them, so each is unique across kinds, never zero, and creation order is
 * canonical order. A command handle shows the counter, such as `@panel:0x1b`.
 */
export class DemoIdentifiers {
	#next = 1;

	public next(): string {
		const value = this.#next;
		this.#next += 1;
		return value.toString(16).padStart(32, '0');
	}
}
