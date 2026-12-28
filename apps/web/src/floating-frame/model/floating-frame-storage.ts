import { z } from 'zod';

import { FILE_RECORD_WORKSPACE_SHAPE, type FileRecordStorage } from '../../file-session';
import type { FloatingFrameBox } from './floating-frame-regions';
import {
	FLOATING_FRAME_PIP_CORNERS,
	FLOATING_FRAME_PIP_MINIMUM_HEIGHT,
	FLOATING_FRAME_PIP_MINIMUM_WIDTH,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
} from './floating-frame-pip';

const FLOATING_FRAME_PIP_POSITION_STORAGE_KEY = 'orchbee:file-overlay:pip-position:v2';
/**
 * What releases wrote before picture-in-picture could leave the terminal area: a corner of that area.
 * Read while the device holds no later record, and never written.
 */
const FLOATING_FRAME_PIP_TERMINAL_POSITION_STORAGE_KEY = 'orchbee:file-overlay:pip-position:v1';
const FLOATING_FRAME_PIP_SIZE_STORAGE_KEY = 'orchbee:file-overlay:pip-size:v1';
/**
 * Where a move or a resize last left each Workspace's open frame on this device, and the last of
 * them, which a Workspace without its own starts from; losing the record only opens every frame
 * where it first stands. An entry names its Workspace's Session, outside which a Workspace ID is not
 * unique, and no machine, so a Workspace that changes machine keeps its frame's place.
 */
const FLOATING_FRAME_BOXES_STORAGE_KEY = 'orchbee:floating-frame:workspace-boxes:v1';
/**
 * The Workspaces the record keeps, most recently changed first; one that falls out starts from the
 * last box again. An entry takes under 150 characters.
 */
const MAXIMUM_STORED_WORKSPACES = 200;
/** Farther from a corner or an edge, or larger, than any window reaches, so nothing this device kept. */
const MAXIMUM_PIP_PIXELS = 100_000;
const StoredPipOffsetSchema = z.number().int().min(0).max(MAXIMUM_PIP_PIXELS);
const StoredFloatingFramePipPositionSchema = z.strictObject({
	corner: z.enum(FLOATING_FRAME_PIP_CORNERS),
	within: z.enum(['terminal', 'window']),
	x: StoredPipOffsetSchema,
	y: StoredPipOffsetSchema,
});
const StoredFloatingFramePipTerminalPositionSchema = z.strictObject({
	corner: z.enum(FLOATING_FRAME_PIP_CORNERS),
	x: StoredPipOffsetSchema,
	y: StoredPipOffsetSchema,
});
const StoredFloatingFramePipSizeSchema = z.strictObject({
	height: z.number().int().min(FLOATING_FRAME_PIP_MINIMUM_HEIGHT).max(MAXIMUM_PIP_PIXELS),
	width: z.number().int().min(FLOATING_FRAME_PIP_MINIMUM_WIDTH).max(MAXIMUM_PIP_PIXELS),
});
/** A box in the Workbench root, in whole pixels; the frame shows it fitted to the window it finds. */
const StoredBoxSchema = z.strictObject({
	height: z.number().int().min(1).max(MAXIMUM_PIP_PIXELS),
	left: z.number().int().min(0).max(MAXIMUM_PIP_PIXELS),
	top: z.number().int().min(0).max(MAXIMUM_PIP_PIXELS),
	width: z.number().int().min(1).max(MAXIMUM_PIP_PIXELS),
});
const StoredFloatingFrameBoxesSchema = z.strictObject({
	last: StoredBoxSchema.nullable(),
	workspaces: z
		.array(
			z.strictObject({
				box: StoredBoxSchema,
				session: FILE_RECORD_WORKSPACE_SHAPE.session,
				workspaceId: FILE_RECORD_WORKSPACE_SHAPE.workspaceId,
			}),
		)
		.max(MAXIMUM_STORED_WORKSPACES),
});

type StoredBoxes = z.output<typeof StoredFloatingFrameBoxesSchema>;
type StoredWorkspaceBox = StoredBoxes['workspaces'][number];

const NO_STORED_BOXES: StoredBoxes = { last: null, workspaces: [] };

export type FloatingFrameStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Where a drag last left picture-in-picture on this device, the same for every Workspace; null,
 * when there is no position it can trust, places it where it first shows.
 */
export function readFloatingFramePipPosition(
	storage: FloatingFrameStorage | undefined,
): FloatingFramePipPosition | null {
	if (storage === undefined) return null;

	try {
		const serializedValue = storage.getItem(FLOATING_FRAME_PIP_POSITION_STORAGE_KEY);
		if (serializedValue === null) return readTerminalPosition(storage);
		const result = StoredFloatingFramePipPositionSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}

/** The earlier record's position, which lay inside the terminal area. */
function readTerminalPosition(storage: FloatingFrameStorage): FloatingFramePipPosition | null {
	const serializedValue = storage.getItem(FLOATING_FRAME_PIP_TERMINAL_POSITION_STORAGE_KEY);
	if (serializedValue === null) return null;
	const result = StoredFloatingFramePipTerminalPositionSchema.safeParse(
		JSON.parse(serializedValue),
	);
	return result.success ? { ...result.data, within: 'terminal' } : null;
}

/** Keeps where a drag left picture-in-picture; one the record cannot hold keeps the stored one. */
export function writeFloatingFramePipPosition(
	storage: FloatingFrameStorage | undefined,
	position: FloatingFramePipPosition,
): void {
	if (storage === undefined) return;
	const result = StoredFloatingFramePipPositionSchema.safeParse(position);
	if (!result.success) return;

	try {
		storage.setItem(FLOATING_FRAME_PIP_POSITION_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}

/**
 * The size a resize last left picture-in-picture at on this device, the same for every Workspace;
 * null, when there is no size it can trust, lets the window decide it.
 */
export function readFloatingFramePipSize(
	storage: FloatingFrameStorage | undefined,
): FloatingFramePipSize | null {
	if (storage === undefined) return null;

	try {
		const serializedValue = storage.getItem(FLOATING_FRAME_PIP_SIZE_STORAGE_KEY);
		if (serializedValue === null) return null;
		const result = StoredFloatingFramePipSizeSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}

/**
 * Keeps the size a resize left picture-in-picture at; one the record cannot hold, as in a window
 * smaller than 200 × 120 px, keeps the stored one.
 */
export function writeFloatingFramePipSize(
	storage: FloatingFrameStorage | undefined,
	size: FloatingFramePipSize,
): void {
	if (storage === undefined) return;
	const result = StoredFloatingFramePipSizeSchema.safeParse(size);
	if (!result.success) return;

	try {
		storage.setItem(FLOATING_FRAME_PIP_SIZE_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}

/** The open frames' places and sizes this device keeps. */
export interface FloatingFrameBoxes {
	/** Where a move or a resize last left any Workspace's frame; null before one, or once put back. */
	readonly last: FloatingFrameBox | null;
	/** The box of each Workspace of the window's Session that has its own, by its ID. */
	readonly workspaces: ReadonlyMap<string, FloatingFrameBox>;
}

function readStoredBoxes(storage: FileRecordStorage): StoredBoxes {
	try {
		const serializedValue = storage.getItem(FLOATING_FRAME_BOXES_STORAGE_KEY);
		if (serializedValue === null) return NO_STORED_BOXES;
		const result = StoredFloatingFrameBoxesSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : NO_STORED_BOXES;
	} catch {
		return NO_STORED_BOXES;
	}
}

function writeStoredBoxes(storage: FileRecordStorage, boxes: StoredBoxes): void {
	const result = StoredFloatingFrameBoxesSchema.safeParse({
		last: boxes.last,
		workspaces: boxes.workspaces.slice(0, MAXIMUM_STORED_WORKSPACES),
	});
	if (!result.success) return;
	try {
		storage.setItem(FLOATING_FRAME_BOXES_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}

function isOfSession(storage: FileRecordStorage, entry: StoredWorkspaceBox): boolean {
	return entry.session === storage.scopeOf(entry.workspaceId).session;
}

/**
 * Where each Workspace of the window's Session last left its open frame on this device, and where
 * any Workspace last did, which one without its own starts from.
 */
export function readFloatingFrameBoxes(storage: FileRecordStorage | undefined): FloatingFrameBoxes {
	const workspaces = new Map<string, FloatingFrameBox>();
	if (storage === undefined) return { last: null, workspaces };
	const stored = readStoredBoxes(storage);
	for (const entry of stored.workspaces) {
		if (isOfSession(storage, entry) && !workspaces.has(entry.workspaceId)) {
			workspaces.set(entry.workspaceId, entry.box);
		}
	}
	return { last: stored.last, workspaces };
}

/**
 * Keeps where a move or a resize left a Workspace's open frame, as its own and as the last one. Null,
 * as the frame is put back where it first stands, forgets both. A box the record cannot hold keeps
 * what is stored.
 */
export function writeFloatingFrameBox(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	box: FloatingFrameBox | null,
): void {
	if (storage === undefined) return;
	const stored = readStoredBoxes(storage);
	const others = stored.workspaces.filter(
		(entry) => !(entry.workspaceId === workspaceId && isOfSession(storage, entry)),
	);
	if (box === null) {
		if (stored.last !== null || others.length < stored.workspaces.length) {
			writeStoredBoxes(storage, { last: null, workspaces: others });
		}
		return;
	}
	const { session } = storage.scopeOf(workspaceId);
	writeStoredBoxes(storage, { last: box, workspaces: [{ box, session, workspaceId }, ...others] });
}

/** Forgets the boxes of Workspaces that are gone, in the window's Session alone. */
export function forgetFloatingFrameBoxes(
	storage: FileRecordStorage | undefined,
	workspaceIds: readonly string[],
): void {
	if (storage === undefined || workspaceIds.length === 0) return;
	const gone = new Set(workspaceIds);
	const stored = readStoredBoxes(storage);
	const kept = stored.workspaces.filter(
		(entry) => !(gone.has(entry.workspaceId) && isOfSession(storage, entry)),
	);
	if (kept.length < stored.workspaces.length) {
		writeStoredBoxes(storage, { last: stored.last, workspaces: kept });
	}
}
