/** Numbers in a row, of which a stretch can be raised and its largest one asked for, both fast. */
export class RangeMaximum {
	readonly #added: Int32Array;
	readonly #length: number;
	readonly #largest: Int32Array;

	public constructor(values: Int32Array) {
		this.#length = values.length;
		this.#added = new Int32Array(4 * values.length);
		this.#largest = new Int32Array(4 * values.length);
		if (values.length > 0) this.#build(values, 1, 0, values.length - 1);
	}

	/** Raises every number from `first` to `last`, both included. */
	public add(first: number, last: number, amount: number): void {
		if (first <= last) this.#add(1, 0, this.#length - 1, first, last, amount);
	}

	/** The largest number from `first` to `last`, both included; 0 for an empty stretch. */
	public largest(first: number, last: number): number {
		return first > last ? 0 : this.#ask(1, 0, this.#length - 1, first, last);
	}

	#build(values: Int32Array, node: number, from: number, to: number): void {
		if (from === to) {
			this.#largest[node] = values[from] ?? 0;
			return;
		}
		const middle = (from + to) >> 1;
		this.#build(values, 2 * node, from, middle);
		this.#build(values, 2 * node + 1, middle + 1, to);
		this.#combine(node);
	}

	#combine(node: number): void {
		this.#largest[node] =
			(this.#added[node] ?? 0) +
			Math.max(this.#largest[2 * node] ?? 0, this.#largest[2 * node + 1] ?? 0);
	}

	#add(node: number, from: number, to: number, first: number, last: number, amount: number): void {
		if (first <= from && to <= last) {
			this.#added[node] = (this.#added[node] ?? 0) + amount;
			this.#largest[node] = (this.#largest[node] ?? 0) + amount;
			return;
		}
		const middle = (from + to) >> 1;
		if (first <= middle) this.#add(2 * node, from, middle, first, last, amount);
		if (last > middle) this.#add(2 * node + 1, middle + 1, to, first, last, amount);
		this.#combine(node);
	}

	#ask(node: number, from: number, to: number, first: number, last: number): number {
		if (first <= from && to <= last) return this.#largest[node] ?? 0;
		const middle = (from + to) >> 1;
		let largest = Number.NEGATIVE_INFINITY;
		if (first <= middle) largest = this.#ask(2 * node, from, middle, first, last);
		if (last > middle) {
			largest = Math.max(largest, this.#ask(2 * node + 1, middle + 1, to, first, last));
		}
		return largest + (this.#added[node] ?? 0);
	}
}
