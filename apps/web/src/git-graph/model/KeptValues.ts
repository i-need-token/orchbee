interface KeptValuesOptions<Value> {
	/** How much the values may weigh together, as `weigh` tells; without it only `most` counts. */
	readonly heaviest?: number;
	/** How many are kept. */
	readonly most: number;
	readonly weigh?: (value: Value) => number;
}

/** However much they weigh, this many stay, as one thing that shows may take several. */
const LEAST = 4;

/** The values used last, by their keys; the one used longest ago goes first. */
export class KeptValues<Value> {
	readonly #heaviest: number;
	readonly #most: number;
	readonly #values = new Map<string, Value>();
	readonly #weigh: (value: Value) => number;
	#weight = 0;

	public constructor({
		heaviest = Number.POSITIVE_INFINITY,
		most,
		weigh = () => 0,
	}: KeptValuesOptions<Value>) {
		this.#heaviest = heaviest;
		this.#most = most;
		this.#weigh = weigh;
	}

	/** What the values weigh together. */
	public get weight(): number {
		return this.#weight;
	}

	public get(key: string): Value | undefined {
		const value = this.#values.get(key);
		if (value === undefined) return undefined;
		this.#values.delete(key);
		this.#values.set(key, value);
		return value;
	}

	public set(key: string, value: Value): Value {
		this.#drop(key);
		this.#values.set(key, value);
		this.#weight += this.#weigh(value);
		for (const oldest of this.#values.keys()) {
			const { size } = this.#values;
			if (size <= LEAST || (size <= this.#most && this.#weight <= this.#heaviest)) break;
			this.#drop(oldest);
		}
		return value;
	}

	#drop(key: string): void {
		const value = this.#values.get(key);
		if (value === undefined) return;
		this.#values.delete(key);
		this.#weight -= this.#weigh(value);
	}
}
