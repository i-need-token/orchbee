import type {
	WorkbenchSessionAgent,
	WorkbenchSessionRow,
	WorkbenchSessionsSnapshot,
} from '../types/workbench-sessions';
import { resolveWorkbenchAgentDisplayState } from '../utils/resolveWorkbenchAgentDisplayState';

/** The Session every environment starts when none is named; it is never deleted. */
const DEFAULT_SESSION = 'default';
/** A Session name holds at most this many ASCII characters. */
const NAME_LIMIT = 64;
/** A display name holds at most this many characters. */
export const SESSION_LABEL_LIMIT = 64;
const NAME_CHARACTERS = /^[A-Za-z0-9._-]+$/u;
/** Windows device names, refused in any letter case with or without an extension. */
const DEVICES: ReadonlySet<string> = new Set([
	'aux',
	'con',
	'nul',
	'prn',
	...Array.from({ length: 9 }, (_, index) => `com${index + 1}`),
	...Array.from({ length: 9 }, (_, index) => `lpt${index + 1}`),
]);

/** Letter case does not tell Sessions apart. */
export function sameSession(first: string, second: string): boolean {
	return first.toLowerCase() === second.toLowerCase();
}

export function isDefaultSession(name: string): boolean {
	return sameSession(name, DEFAULT_SESSION);
}

/** The Session the window shows, while the list holds it. */
export function currentWorkbenchSession(
	snapshot: WorkbenchSessionsSnapshot,
): WorkbenchSessionRow | null {
	return snapshot.sessions.find((row) => sameSession(row.name, snapshot.current)) ?? null;
}

/** What the switcher shows for a Session: its display name, else Default for `default`, else its name. */
export function sessionLabel(
	row: Pick<WorkbenchSessionRow, 'label' | 'name'>,
	defaultLabel: string,
): string {
	if (row.label !== null) return row.label;
	return isDefaultSession(row.name) ? defaultLabel : row.name;
}

/**
 * The label a notification names the window's Session by while two or more Sessions exist, as the
 * switcher shows it; null with fewer, or before the first reading.
 */
export function notificationSessionLabel(
	snapshot: WorkbenchSessionsSnapshot | null,
	defaultLabel: string,
): string | null {
	if (snapshot === null || snapshot.sessions.length < 2) return null;
	return sessionLabel(
		currentWorkbenchSession(snapshot) ?? { label: null, name: snapshot.current },
		defaultLabel,
	);
}

/**
 * How many of a Session's Agents ask for the person: those that need attention, those that failed,
 * and those that finished a turn no one has looked at since.
 */
export interface WorkbenchSessionCalls {
	readonly attention: number;
	readonly failed: number;
	readonly finished: number;
}

/** What `agents` ask for, or null when none does. */
export function sessionCalls(
	agents: readonly WorkbenchSessionAgent[] | null,
): WorkbenchSessionCalls | null {
	let attention = 0;
	let failed = 0;
	let finished = 0;
	for (const agent of agents ?? []) {
		const state = resolveWorkbenchAgentDisplayState(agent);
		if (state === 'blocked') attention += 1;
		else if (state === 'error') failed += 1;
		else if (state === 'done') finished += 1;
	}
	return attention + failed + finished === 0 ? null : { attention, failed, finished };
}

/** The rows whose label or name holds the query, ignoring letter case and surrounding spaces. */
export function matchingSessions<Row extends Pick<WorkbenchSessionRow, 'name'>>(
	rows: readonly Row[],
	labelOf: (row: Row) => string,
	query: string,
): readonly Row[] {
	const wanted = query.trim().toLocaleLowerCase();
	if (wanted === '') return rows;
	return rows.filter(
		(row) =>
			labelOf(row).toLocaleLowerCase().includes(wanted) || row.name.toLowerCase().includes(wanted),
	);
}

export type SessionNameProblem =
	| { readonly kind: 'characters' | 'dot' | 'required' | 'too-long' }
	| { readonly kind: 'reserved' | 'taken'; readonly name: string };

/**
 * Why `name` cannot name a new Session, or null when it can. The rules mirror the Client's, which
 * still decides: it refuses a name these let through, and the dialog then says why.
 */
export function sessionNameProblem(
	name: string,
	rows: readonly Pick<WorkbenchSessionRow, 'name'>[],
): SessionNameProblem | null {
	if (name === '') return { kind: 'required' };
	if (!NAME_CHARACTERS.test(name)) return { kind: 'characters' };
	if (name.length > NAME_LIMIT) return { kind: 'too-long' };
	if (name.startsWith('.') || name.endsWith('.')) return { kind: 'dot' };
	const stem = name.split('.', 1)[0] ?? name;
	if (DEVICES.has(stem.toLowerCase())) return { kind: 'reserved', name };
	const taken = rows.find((row) => sameSession(row.name, name));
	return taken === undefined ? null : { kind: 'taken', name: taken.name };
}

/** Whether `label` is longer than a display name may be; a blank one clears the display name. */
export function labelTooLong(label: string): boolean {
	return [...label].length > SESSION_LABEL_LIMIT;
}

/** The display name a field's text sets: none for blank text, else the text as typed. */
export function typedLabel(text: string): string | null {
	return text.trim() === '' ? null : text;
}
