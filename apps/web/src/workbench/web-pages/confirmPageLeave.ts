/** How a command that unloads web pages learns which of them ask before they are left, and asks. */
export interface WorkbenchPageLeave {
	/** Whether the person leaves the pages `contentIds`; null when nobody can be asked. */
	readonly ask: (contentIds: readonly string[], signal: AbortSignal) => Promise<boolean | null>;
	/** Reports the pages the Session knows ask before they are left, now and as that changes. */
	readonly watch: (listener: (contentIds: ReadonlySet<string>) => void) => () => void;
}

/**
 * How long a refusal waits for the Session to mark the page that asked: the page host reports it
 * apart from the refusal, so the two may reach this window in either order.
 */
const MARK_WAIT_MILLISECONDS = 2_000;

/**
 * Runs a command that unloads web pages, and runs it again with `leaveConfirmed` each time the
 * Session refuses it for a page that asks before it is left and the person, asked about the pages
 * of `scope` the Session now knows ask, which they were not asked about yet, leaves them, as Chrome
 * asks before it closes a page. A refusal that brings no such page stands, as one from a page that
 * never answered its check does. Null when the person keeps the pages, which runs nothing more.
 */
export async function confirmPageLeave<Result>(
	leave: WorkbenchPageLeave,
	scope: () => readonly string[],
	signal: AbortSignal,
	run: (leaveConfirmed: boolean) => Promise<Result>,
	refusedForPage: (result: Result) => boolean,
): Promise<Result | null> {
	const asked = new Set<string>();
	let result = await run(false);
	while (refusedForPage(result) && !signal.aborted) {
		const pages = await markedPages(leave, scope, asked, signal);
		if (pages.length === 0) return result;
		const leaves = await leave.ask(pages, signal);
		if (leaves === null) return result;
		if (!leaves) return null;
		for (const contentId of pages) asked.add(contentId);
		result = await run(true);
	}
	return result;
}

/**
 * The pages of `scope` the Session knows ask, but those already asked about, as soon as it knows
 * one; none when it does not in time.
 */
function markedPages(
	leave: WorkbenchPageLeave,
	scope: () => readonly string[],
	asked: ReadonlySet<string>,
	signal: AbortSignal,
): Promise<readonly string[]> {
	if (scope().every((contentId) => asked.has(contentId))) return Promise.resolve([]);
	return new Promise((resolve) => {
		let stop: (() => void) | null = null;
		let settled = false;
		const finish = (pages: readonly string[]): void => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal.removeEventListener('abort', onAbort);
			stop?.();
			resolve(pages);
		};
		const onAbort = (): void => finish([]);
		const timer = setTimeout(onAbort, MARK_WAIT_MILLISECONDS);
		signal.addEventListener('abort', onAbort, { once: true });
		stop = leave.watch((known) => {
			const pages = scope().filter((contentId) => known.has(contentId) && !asked.has(contentId));
			if (pages.length > 0) finish(pages);
		});
		// The pages may already have been known while it began to watch.
		if (settled) stop();
	});
}
