import { z } from 'zod';

import type { FloatingFrameInsets } from './floating-frame-box';
import {
	FLOATING_FRAME_PIP_CORNERS,
	FLOATING_FRAME_PIP_MINIMUM_HEIGHT,
	FLOATING_FRAME_PIP_MINIMUM_WIDTH,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
} from './floating-frame-pip';

const FLOATING_FRAME_PIP_POSITION_STORAGE_KEY = 'orchbee:file-overlay:pip-position:v1';
const FLOATING_FRAME_PIP_SIZE_STORAGE_KEY = 'orchbee:file-overlay:pip-size:v1';
const FLOATING_FRAME_INSETS_STORAGE_KEY = 'orchbee:floating-frame:insets:v1';
/** Farther from a corner or an edge, or larger, than any window reaches, so nothing this device kept. */
const MAXIMUM_PIP_PIXELS = 100_000;
const StoredFloatingFramePipPositionSchema = z.strictObject({
	corner: z.enum(FLOATING_FRAME_PIP_CORNERS),
	x: z.number().int().min(0).max(MAXIMUM_PIP_PIXELS),
	y: z.number().int().min(0).max(MAXIMUM_PIP_PIXELS),
});
const StoredFloatingFramePipSizeSchema = z.strictObject({
	height: z.number().int().min(FLOATING_FRAME_PIP_MINIMUM_HEIGHT).max(MAXIMUM_PIP_PIXELS),
	width: z.number().int().min(FLOATING_FRAME_PIP_MINIMUM_WIDTH).max(MAXIMUM_PIP_PIXELS),
});
/** Null once the frame was put back where it first opens. */
const StoredFloatingFrameInsetsSchema = z
	.strictObject({
		bottom: z.number().int().min(0).max(MAXIMUM_PIP_PIXELS),
		left: z.number().int().min(0).max(MAXIMUM_PIP_PIXELS),
		right: z.number().int().min(0).max(MAXIMUM_PIP_PIXELS),
		top: z.number().int().min(0).max(MAXIMUM_PIP_PIXELS),
	})
	.nullable();

export type FloatingFrameStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Where a drag last left picture-in-picture on this device, the same for every Workspace; null,
 * when there is no position it can trust, places it at the terminal area's bottom-right corner.
 */
export function readFloatingFramePipPosition(
	storage: FloatingFrameStorage | undefined,
): FloatingFramePipPosition | null {
	if (storage === undefined) return null;

	try {
		const serializedValue = storage.getItem(FLOATING_FRAME_PIP_POSITION_STORAGE_KEY);
		if (serializedValue === null) return null;
		const result = StoredFloatingFramePipPositionSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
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

/**
 * Where a resize last left the open frame on this device, the same for every Workspace; null, when
 * there is none it can trust or the frame was put back, opens it inside the terminal area.
 */
export function readFloatingFrameInsets(
	storage: FloatingFrameStorage | undefined,
): FloatingFrameInsets | null {
	if (storage === undefined) return null;

	try {
		const serializedValue = storage.getItem(FLOATING_FRAME_INSETS_STORAGE_KEY);
		if (serializedValue === null) return null;
		const result = StoredFloatingFrameInsetsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}

/** Keeps where a resize left the open frame, or null once the frame is put back. */
export function writeFloatingFrameInsets(
	storage: FloatingFrameStorage | undefined,
	insets: FloatingFrameInsets | null,
): void {
	if (storage === undefined) return;
	const result = StoredFloatingFrameInsetsSchema.safeParse(insets);
	if (!result.success) return;

	try {
		storage.setItem(FLOATING_FRAME_INSETS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
