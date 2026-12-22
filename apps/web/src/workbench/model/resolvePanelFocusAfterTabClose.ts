/** A Panel by the Tab that holds it. */
interface PanelFocusPlace {
	readonly tabId: string;
}

/**
 * Where focus goes when a close of the Tabs in `closedTabIds` ends. Focus moves only when those Tabs
 * hold the focused Panel: then to the most recently focused entry of `history` that lies outside them
 * in the focused Panel's Area of Tabs, as in the TUI. `history` is most recent first, and `areaOf`
 * names the Area that holds an entry's Panel now, null once it is gone. Null means focus stays where
 * it is, or that no such entry exists, so the Tab the Area shows after the close takes the keyboard,
 * or another Area where this one closes with its last Tab.
 */
export function resolvePanelFocusAfterTabClose<Entry extends PanelFocusPlace>({
	areaOf,
	closedTabIds,
	focused,
	history,
}: {
	readonly areaOf: (entry: Entry) => string | null;
	readonly closedTabIds: ReadonlySet<string>;
	readonly focused: Entry | null;
	readonly history: readonly Entry[];
}): Entry | null {
	if (focused === null || !closedTabIds.has(focused.tabId)) return null;
	const area = areaOf(focused);
	if (area === null) return null;
	return history.find((entry) => !closedTabIds.has(entry.tabId) && areaOf(entry) === area) ?? null;
}
