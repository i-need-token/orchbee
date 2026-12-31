function drawn(value: number): string {
	return value.toFixed(1);
}

interface Bar {
	readonly from: number;
	readonly to: number;
	/** Where the whole of it ends, and how round. */
	readonly top: number;
	readonly round: number;
}

/** What lies between `foot` and `head` of a bar: its round corners go through all parts they meet. */
export function barPart({ from, round, to, top }: Bar, head: number, foot: number): string {
	const bend = top + round;
	const inset = (y: number): number =>
		round - Math.sqrt(round ** 2 - Math.min(round, Math.max(0, bend - y)) ** 2);
	const shoulder = Math.max(head, Math.min(foot, bend));
	const corner = `A${drawn(round)} ${drawn(round)} 0 0 1`;
	return [
		`M${drawn(from + inset(foot))} ${drawn(foot)}V${drawn(shoulder)}`,
		`${corner} ${drawn(from + inset(head))} ${drawn(head)}`,
		`H${drawn(to - inset(head))}`,
		`${corner} ${drawn(to - inset(shoulder))} ${drawn(shoulder)}`,
		`V${drawn(foot)}z`,
	].join('');
}
