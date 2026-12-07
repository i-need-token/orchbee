import type { DemoAgentList } from './shell-environment';

/** What starts every cursor `orchbee agent list` prints, naming the cursor's format. */
const CURSOR_PREFIX = 'u1.';
const FINGERPRINT = /^[\da-f]{64}$/u;

/** Where a cursor resumes the list, and the read of the Session it continues. */
interface DemoAgentListPosition {
	readonly fingerprint: string;
	readonly offset: number;
	readonly session: string;
}

function toBase64Url(text: string): string {
	return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function fromBase64Url(text: string): string | null {
	if (!/^[\w-]+$/u.test(text)) return null;
	try {
		return atob(text.replaceAll('-', '+').replaceAll('_', '/'));
	} catch {
		return null;
	}
}

/**
 * 64 hexadecimal digits that change whenever a listed row does, where the real cursor carries the
 * SHA-256 of the rows it was read from.
 */
function fingerprint(list: DemoAgentList): string {
	const rows = list.agents
		.map((agent) => [agent.target, agent.agent, agent.state, agent.directory].join('\t'))
		.join('\n');
	let digits = '';
	for (let lane = 0; lane < 8; lane += 1) {
		let hash = 0x811c9dc5;
		for (const character of `${lane}\n${rows}`) {
			hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 0x01000193);
		}
		digits += (hash >>> 0).toString(16).padStart(8, '0');
	}
	return digits;
}

/**
 * The cursor that continues `list` at `offset`, as the real command prints it: the read's Session,
 * revisions and rows, in the order the command writes them, encoded behind the format's prefix.
 */
export function demoAgentListCursor(list: DemoAgentList, offset: number): string {
	const position = [
		`"session":${JSON.stringify(list.basis.session)}`,
		`"workbench":${JSON.stringify(list.basis.workbench)}`,
		'"canonical":0',
		`"reports":${JSON.stringify(list.basis.reports)}`,
		'"includeEnded":false',
		'"client":null',
		`"offset":${offset}`,
		`"fingerprint":"${fingerprint(list)}"`,
	];
	return `${CURSOR_PREFIX}${toBase64Url(`{${position.join(',')}}`)}`;
}

/** Where `value` resumes a list; null where it is no cursor the command printed. */
export function readDemoAgentListCursor(value: string): DemoAgentListPosition | null {
	if (!value.startsWith(CURSOR_PREFIX)) return null;
	const json = fromBase64Url(value.slice(CURSOR_PREFIX.length));
	if (json === null) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch {
		return null;
	}
	if (typeof parsed !== 'object' || parsed === null) return null;
	const offset: unknown = Reflect.get(parsed, 'offset');
	const session: unknown = Reflect.get(parsed, 'session');
	const digits: unknown = Reflect.get(parsed, 'fingerprint');
	if (
		typeof offset !== 'number' ||
		!Number.isSafeInteger(offset) ||
		offset < 1 ||
		typeof session !== 'string' ||
		typeof digits !== 'string' ||
		!FINGERPRINT.test(digits)
	) {
		return null;
	}
	return { fingerprint: digits, offset, session };
}

/** Whether `position` continues `list` as it stands: the same Session and the same rows. */
export function continuesDemoAgentList(
	position: DemoAgentListPosition,
	list: DemoAgentList,
): boolean {
	return (
		position.session === list.basis.session &&
		position.fingerprint === fingerprint(list) &&
		position.offset < list.agents.length
	);
}
