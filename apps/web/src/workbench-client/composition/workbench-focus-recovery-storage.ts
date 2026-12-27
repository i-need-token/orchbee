import { z } from 'zod';
import {
	TerminalPresentationIdSchema,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

const WORKBENCH_FOCUS_RECOVERY_STORAGE_KEY = 'orchbee:web:session-terminal-focus:v1';
const WORKBENCH_SESSION_VIEW_STORAGE_KEY = 'orchbee:web:session-view:v1';
/** How many Sessions keep what the window last showed in them, most recent first. */
const MAXIMUM_REMEMBERED_SESSIONS = 32;
/** How many Areas of Tabs of a Session keep what they show, far above what a Session holds. */
const MAXIMUM_REMEMBERED_AREAS = 1024;

/** The Session's name as the window's Client reported it. */
const sessionNameSchema = z.string().min(1).max(64);
const identifierSchema = z.string().min(1).max(64);

const workbenchFocusRecoveryRecordSchema = z.strictObject({
	sessions: z
		.array(
			z.strictObject({
				name: sessionNameSchema,
				presentationId: TerminalPresentationIdSchema,
			}),
		)
		.max(MAXIMUM_REMEMBERED_SESSIONS),
});

type WorkbenchFocusRecoveryEntry = z.infer<
	typeof workbenchFocusRecoveryRecordSchema
>['sessions'][number];

const workbenchSessionViewRecordSchema = z.strictObject({
	sessions: z
		.array(
			z.strictObject({
				/** The Tab each Area of Tabs shows, and the Panel of it that has the focus. */
				areas: z
					.array(
						z.strictObject({
							panelId: identifierSchema,
							tabId: identifierSchema,
							terminalContextId: identifierSchema,
						}),
					)
					.max(MAXIMUM_REMEMBERED_AREAS),
				/** The Areas that have the window's keys in their Workspaces, each Workspace's own last. */
				focusedAreas: z.array(identifierSchema).max(MAXIMUM_REMEMBERED_AREAS),
				name: sessionNameSchema,
				/** The Workspace the window shows; null for none. */
				workspaceId: identifierSchema.nullable(),
			}),
		)
		.max(MAXIMUM_REMEMBERED_SESSIONS),
});

type WorkbenchSessionViewEntry = z.infer<
	typeof workbenchSessionViewRecordSchema
>['sessions'][number];

/** Where the window was left in a Session: what it shows and where its keys are. */
export type WorkbenchSessionView = Omit<WorkbenchSessionViewEntry, 'name'>;

export type WorkbenchFocusRecoveryStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Where the window keeps what it last showed in the Session it shows. */
export interface WorkbenchFocusRecovery {
	/** The Session the window shows, as its Client named it. */
	readonly session: string;
	readonly storage: WorkbenchFocusRecoveryStorage;
}

/** Letter case does not tell Sessions apart. */
function sameSession(entry: { readonly name: string }, session: string): boolean {
	return entry.name.toLowerCase() === session.toLowerCase();
}

/** Every Session's entry the record holds; none when it is missing, malformed or unreadable. */
function readEntries(
	storage: WorkbenchFocusRecoveryStorage,
): readonly WorkbenchFocusRecoveryEntry[] {
	try {
		const value = storage.getItem(WORKBENCH_FOCUS_RECOVERY_STORAGE_KEY);
		if (value === null) return [];
		const result = workbenchFocusRecoveryRecordSchema.safeParse(JSON.parse(value));
		return result.success ? result.data.sessions : [];
	} catch {
		return [];
	}
}

/** Whether a window of this device focused a terminal before, as one since v0.1.0-beta.33 records. */
export function hasWorkbenchFocusRecovery(storage: WorkbenchFocusRecoveryStorage): boolean {
	try {
		return storage.getItem(WORKBENCH_FOCUS_RECOVERY_STORAGE_KEY) !== null;
	} catch {
		return false;
	}
}

/** The terminal the window last had its keys in in `session`; null while a file or a page had them. */
export function readWorkbenchFocusRecovery(
	storage: WorkbenchFocusRecoveryStorage,
	session: string,
): TerminalPresentationId | null {
	return readEntries(storage).find((entry) => sameSession(entry, session))?.presentationId ?? null;
}

/**
 * Records `presentationId` as the terminal the window focuses in `session`, or that it focuses none;
 * false when storage refused, which leaves the window as it is.
 */
export function writeWorkbenchFocusRecovery(
	storage: WorkbenchFocusRecoveryStorage,
	session: string,
	presentationId: TerminalPresentationId | null,
): boolean {
	const others = readEntries(storage).filter((entry) => !sameSession(entry, session));
	const sessions =
		presentationId === null
			? others
			: [{ name: session, presentationId }, ...others].slice(0, MAXIMUM_REMEMBERED_SESSIONS);
	try {
		storage.setItem(WORKBENCH_FOCUS_RECOVERY_STORAGE_KEY, JSON.stringify({ sessions }));
		return true;
	} catch {
		return false;
	}
}

function readSessionViewEntries(
	storage: WorkbenchFocusRecoveryStorage,
): readonly WorkbenchSessionViewEntry[] {
	try {
		const value = storage.getItem(WORKBENCH_SESSION_VIEW_STORAGE_KEY);
		if (value === null) return [];
		const result = workbenchSessionViewRecordSchema.safeParse(JSON.parse(value));
		return result.success ? result.data.sessions : [];
	} catch {
		return [];
	}
}

/** Where the window was left in `session`, which a later window opens at; null when none is kept. */
export function readWorkbenchSessionView(
	storage: WorkbenchFocusRecoveryStorage,
	session: string,
): WorkbenchSessionView | null {
	return readSessionViewEntries(storage).find((entry) => sameSession(entry, session)) ?? null;
}

/** Records where the window is in `session`; false when storage refused. */
export function writeWorkbenchSessionView(
	storage: WorkbenchFocusRecoveryStorage,
	session: string,
	{ areas, focusedAreas, workspaceId }: WorkbenchSessionView,
): boolean {
	const others = readSessionViewEntries(storage).filter((entry) => !sameSession(entry, session));
	const entry: WorkbenchSessionViewEntry = {
		areas: areas.slice(0, MAXIMUM_REMEMBERED_AREAS),
		focusedAreas: focusedAreas.slice(0, MAXIMUM_REMEMBERED_AREAS),
		name: session,
		workspaceId,
	};
	const sessions = [entry, ...others].slice(0, MAXIMUM_REMEMBERED_SESSIONS);
	try {
		storage.setItem(WORKBENCH_SESSION_VIEW_STORAGE_KEY, JSON.stringify({ sessions }));
		return true;
	} catch {
		return false;
	}
}
