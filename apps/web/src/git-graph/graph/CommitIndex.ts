import type { GitGraphCommits } from '../../file-session';

const DIGITS = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'));
const FULL_NAME = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const PARTIAL_NAME = /^[0-9a-f]+$/u;

/** Finds the commits of a walk by their names, and names them by their rows. */
export class CommitIndex {
	readonly #commits: GitGraphCommits;
	readonly #mask: number;
	/** The rows plus one, each at the place its name's first bytes give, or the next free one. */
	readonly #slots: Int32Array;

	public constructor(commits: GitGraphCommits) {
		this.#commits = commits;
		let size = 16;
		while (size < commits.count * 2) size *= 2;
		this.#mask = size - 1;
		this.#slots = new Int32Array(size);
		const { count, nameLength, names } = commits;
		for (let row = 0; row < count; row += 1) {
			let slot = this.#slotOf(names, row * nameLength);
			while (this.#slots[slot] !== 0) slot = (slot + 1) & this.#mask;
			this.#slots[slot] = row + 1;
		}
	}

	/** The full name of the commit in a row. */
	public nameOf(row: number): string {
		const { nameLength, names } = this.#commits;
		let name = '';
		for (let at = row * nameLength; at < (row + 1) * nameLength; at += 1) {
			name += DIGITS[names[at] ?? 0] ?? '';
		}
		return name;
	}

	/** The row of the commit a full name names; -1 for one the walk does not hold. */
	public rowOf(name: string): number {
		const { nameLength, names } = this.#commits;
		if (name.length !== nameLength * 2 || !FULL_NAME.test(name)) return -1;
		const bytes = Uint8Array.from({ length: nameLength }, (_, at) =>
			Number.parseInt(name.slice(at * 2, at * 2 + 2), 16),
		);
		for (let slot = this.#slotOf(bytes, 0); ; slot = (slot + 1) & this.#mask) {
			const row = (this.#slots[slot] ?? 0) - 1;
			if (row < 0) return -1;
			const start = row * nameLength;
			if (bytes.every((byte, at) => names[start + at] === byte)) return row;
		}
	}

	/** The rows of the commits whose names start with these digits, in order, at most `limit`. */
	public rowsStartingWith(digits: string, limit: number): readonly number[] {
		const { count, nameLength, names } = this.#commits;
		if (digits.length > nameLength * 2 || !PARTIAL_NAME.test(digits)) return [];
		const whole = digits.length >> 1;
		const bytes = Uint8Array.from({ length: whole }, (_, at) =>
			Number.parseInt(digits.slice(at * 2, at * 2 + 2), 16),
		);
		const half = digits.length % 2 === 0 ? null : Number.parseInt(digits.slice(-1), 16);
		const rows: number[] = [];
		for (let row = 0; row < count && rows.length < limit; row += 1) {
			const start = row * nameLength;
			let at = 0;
			while (at < whole && names[start + at] === bytes[at]) at += 1;
			if (at < whole) continue;
			if (half !== null && (names[start + whole] ?? 0) >> 4 !== half) continue;
			rows.push(row);
		}
		return rows;
	}

	#slotOf(bytes: Uint8Array, at: number): number {
		const value =
			((bytes[at] ?? 0) << 24) |
			((bytes[at + 1] ?? 0) << 16) |
			((bytes[at + 2] ?? 0) << 8) |
			(bytes[at + 3] ?? 0);
		return value & this.#mask;
	}
}
