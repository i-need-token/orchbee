import type { ReactNode } from 'react';
import type { TabStatusAdornment, TabStatusAdornmentKind } from '@orchbee/tab-strip';

/** A folded Area by the Tab it shows, with its Agents' most pressing state. */
export interface FoldedAreaName {
	/** The state's kind, which colors its mark; null without an Agent state. */
	readonly kind: TabStatusAdornmentKind | null;
	/** The state in words; null without an Agent state. */
	readonly label: string | null;
	/** The state's mark; null without an Agent state. */
	readonly mark: ReactNode;
	/** Whether the Area shows over the layout now. */
	readonly shown: boolean;
	readonly terminalContextId: string;
	readonly title: string;
}

/** How pressing each Agent state is, the most first. */
const URGENCY: Readonly<Record<TabStatusAdornmentKind, number>> = {
	active: 3,
	attention: 0,
	degraded: 2,
	error: 1,
	idle: 5,
	success: 4,
};

/** A folded Area's name: the Tab it shows, with the most pressing Agent state among its Tabs. */
export function describeFoldedArea({
	activeTabId,
	adornments,
	shown,
	tabs,
	terminalContextId,
}: {
	readonly activeTabId: string | null;
	readonly adornments: ReadonlyMap<string, Readonly<TabStatusAdornment>>;
	readonly shown: boolean;
	readonly tabs: readonly { readonly id: string; readonly title: string }[];
	readonly terminalContextId: string;
}): FoldedAreaName {
	const tab = tabs.find(({ id }) => id === activeTabId) ?? tabs[0];
	let state: Readonly<TabStatusAdornment> | undefined;
	for (const { id } of tabs) {
		const adornment = adornments.get(id);
		if (
			adornment !== undefined &&
			(state === undefined || URGENCY[adornment.kind] < URGENCY[state.kind])
		) {
			state = adornment;
		}
	}
	return {
		kind: state?.kind ?? null,
		label: state?.accessibleLabel ?? null,
		mark: state === undefined ? null : (state.mark ?? state.icon),
		shown,
		terminalContextId,
		title: tab?.title ?? '',
	};
}
