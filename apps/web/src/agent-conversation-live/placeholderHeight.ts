const MEGABYTE = 1024 * 1024;
/** How tall the part of a record still being read is guessed to be, for each megabyte of it. */
const PIXELS_PER_MEGABYTE = 400;

/** How tall the `unread` bytes at the start of a record are guessed to be; null for none. */
export function placeholderHeight(unread: number): number | null {
	return unread === 0 ? null : Math.round((unread / MEGABYTE) * PIXELS_PER_MEGABYTE);
}
