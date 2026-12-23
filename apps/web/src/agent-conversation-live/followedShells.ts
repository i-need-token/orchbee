import type { LiveInterfaceShell } from './live-interface-contract';
import type { Outgoing, ShellRun } from './outgoing-messages';
import { withoutSpace } from './withoutSpace';

/** A command for the person's own shell on the Agent's screen. */
export interface ShellRow {
	readonly shell: LiveInterfaceShell;
	/** The one sent from the conversation that it is; null while it is told for none. */
	sent: Outgoing | null;
	/** Those sent by the time it first showed that it may still turn out to be. */
	among: readonly Outgoing[];
}

/** Whether a command that stood as `before` may stand as `now` later on. */
function goesOnAs(before: ShellRun, now: LiveInterfaceShell): boolean {
	if (before.state !== 'ended') return true;
	if (now.state !== 'ended') return false;
	const one = withoutSpace(before.output);
	const other = withoutSpace(now.output);
	if (one === '' || other === '') return one === other;
	// The Agent shows the end of a long output, and all of it once the person unfolds it.
	return one.endsWith(other) || other.endsWith(one);
}

/**
 * How many commands `now` has before the first of `before`, or, below zero, how many of those are no
 * longer at its start; null where it does not go on from them. As the screen scrolls, commands leave
 * and come back at its start only, so the last of `before` stands in any `now` that goes on from them.
 */
function shiftTo(before: readonly ShellRow[], now: readonly LiveInterfaceShell[]): number | null {
	const fits = (shift: number): boolean =>
		before.every(({ shell }, index) => {
			if (index + shift < 0) return true;
			const later = now[index + shift];
			return (
				later !== undefined &&
				withoutSpace(later.command) === withoutSpace(shell.command) &&
				goesOnAs(shell, later)
			);
		});
	const added = now.length - before.length;
	for (let shift = 0; shift <= added; shift += 1) if (fits(shift)) return shift;
	for (let shift = Math.min(-1, added); shift > -before.length; shift -= 1) {
		if (fits(shift)) return shift;
	}
	return null;
}

/**
 * The commands `now` on the Agent's screen, each with the one of `sent` that it is. One that stood in
 * `before` stays the same one, and a new one after those is the first of its words that has not run
 * yet. One that comes into sight any other way, as on a first reading, for which `before` is null, is
 * the last of its words that the Agent took, sent before those that the ones after it are.
 */
export function followedShells(
	before: readonly ShellRow[] | null,
	now: readonly LiveInterfaceShell[],
	sent: readonly Outgoing[],
): readonly ShellRow[] {
	const shift = before === null ? null : shiftTo(before, now);
	const seenBefore = new Set<ShellRow>();
	const rows = now.map((shell, index): ShellRow => {
		const known = shift === null ? undefined : before?.[index - shift];
		if (known !== undefined) {
			const row = { ...known, shell };
			seenBefore.add(row);
			return row;
		}
		const key = withoutSpace(shell.command);
		const added = shift !== null && index >= shift;
		return { among: added ? sent.filter((one) => one.key === key) : [], sent: null, shell };
	});
	const taken = new Set(rows.map((row) => row.sent));
	for (const row of rows) {
		if (row.sent !== null) continue;
		row.among = row.among.filter(
			(one) => one.run === null && !taken.has(one) && sent.includes(one),
		);
		row.sent = row.among.find(({ queue }) => queue !== 'waits') ?? null;
		taken.add(row.sent);
	}
	let earlier = sent;
	for (const row of [...rows].reverse()) {
		if (row.sent === null && !seenBefore.has(row)) {
			const key = withoutSpace(row.shell.command);
			const suited = earlier.filter((one) => {
				if (one.key !== key || taken.has(one)) return false;
				if (one.run !== null) return goesOnAs(one.run, row.shell);
				return shift === null && one.deliveredAt !== null && one.queue !== 'waits';
			});
			row.sent = suited.at(-1) ?? null;
			taken.add(row.sent);
		}
		if (row.sent !== null) earlier = earlier.slice(0, Math.max(0, earlier.indexOf(row.sent)));
	}
	return rows;
}
