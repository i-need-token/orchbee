import type { ActionAvailability, ActionScope, UnboundActionInvocation } from '@orchbee/actions';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { WorkbenchSearchKind } from '../../../types/workbench-search';
import type {
	WorkbenchSearchProviderArgumentOption,
	WorkbenchSearchProviderArgumentPicker,
	WorkbenchSearchProviderArgumentRead,
	WorkbenchSearchProviderResultInvocation,
} from '../../../types/workbench-search-provider';
import type { WorkbenchQuickPickEndText, WorkbenchQuickPickIcon } from './workbench-quick-pick-row';

export type WorkbenchSearchArgumentOption = WorkbenchSearchProviderArgumentOption;

export type WorkbenchSearchArgumentPicker = WorkbenchSearchProviderArgumentPicker;

export type WorkbenchSearchArgumentRead = WorkbenchSearchProviderArgumentRead;

type WorkbenchSearchResultInvocation = WorkbenchSearchProviderResultInvocation;

/**
 * Where a result goes: an Agent's terminal or a Workspace, which takes the keys once it shows, as a
 * sidebar row hands them on.
 */
export type WorkbenchSearchPlace =
	| {
			readonly kind: 'agent';
			readonly presentationId: TerminalPresentationId;
			readonly workspaceId: string;
	  }
	| { readonly kind: 'workspace'; readonly workspaceId: string };

/** How urgently an Agent waits for the person: on a prompt, failed, then finished. */
export type WorkbenchSearchWaiting = 0 | 1 | 2;

export interface WorkbenchSearchResult {
	readonly actionId: string;
	/** Reviewed words that find the result, in both application languages; they never show. */
	readonly aliases: readonly string[];
	/** The result's name in the other application language, which matches as its own name does. */
	readonly alternateLabel?: string | undefined;
	readonly availability: ActionAvailability;
	/**
	 * Whether it is what the person is in now, as the Workspace shown or the file the overlay shows,
	 * which Recent leaves out.
	 */
	readonly current?: boolean | undefined;
	/** What shows after the name, as an Action's category; it matches after the name and aliases. */
	readonly description?: string | undefined;
	/** Shown grey while it still runs, as what stands on a machine that is not connected. */
	readonly dimmed?: boolean | undefined;
	/** The machine a Workspace stands on while that machine is not connected; none otherwise. */
	readonly disconnectedMachine?: string | undefined;
	/** Words at the row's end where keys would be, as an Agent's state or a Workspace's `Current`. */
	readonly end?: WorkbenchQuickPickEndText | undefined;
	/** The part of its kind the result belongs to, as an Action's category, for listing it unsearched. */
	readonly groupId: string;
	readonly groupLabel: string;
	readonly groupOrder: number;
	readonly icon: WorkbenchQuickPickIcon;
	readonly id: string;
	readonly invocation: WorkbenchSearchResultInvocation;
	readonly kind: WorkbenchSearchKind;
	readonly label: string;
	/**
	 * Whether the text names it whole, as a file's typed path does, which then needs no word of the
	 * text to match it and comes first of its kind, wholly highlighted.
	 */
	readonly named?: boolean | undefined;
	/** Its place among the results of its kind as they come, which settles ties last. */
	readonly order: number;
	/** A file's folder and name from its root, along which a term with `/` finds it. */
	readonly path?: string | undefined;
	/** Where the result goes, which then takes the keys; none for a result that goes nowhere. */
	readonly place?: WorkbenchSearchPlace | undefined;
	readonly providerId: string;
	/**
	 * The part of the text it matches, where its provider takes the rest as its own, as Files takes
	 * a line typed after a file's name; the whole text where absent.
	 */
	readonly query?: string | undefined;
	readonly shortcut?: string | undefined;
	/**
	 * Its place among the few results Search offers before anything is typed, to someone new to the
	 * window; none for the rest.
	 */
	readonly suggestion?: number | undefined;
	/** How urgently an Agent waits for the person; none for anything else. */
	readonly waiting?: WorkbenchSearchWaiting | undefined;
}

export interface WorkbenchSearchSection {
	readonly id: string;
	readonly label: string;
	/** Whether more match than the results, of which Search then lists the first. */
	readonly limited: boolean;
	readonly order: number;
	readonly results: readonly WorkbenchSearchResult[];
}

/** The Actions that go to a place, unbound until Search binds one to each Agent and Workspace. */
export interface WorkbenchSearchPlaceActions {
	readonly activateWorkspace: UnboundActionInvocation | null;
	readonly navigateAgent: UnboundActionInvocation | null;
}

export interface WorkbenchSearchCatalog {
	readonly actionResults: readonly WorkbenchSearchResult[];
	/** Open Setting, unbound until Search binds it to each setting it lists. */
	readonly openSetting: UnboundActionInvocation | null;
	readonly placeActions: WorkbenchSearchPlaceActions;
	/** The scope of the terminal in focus, whose find can look for a text; null without one. */
	readonly terminalFind: ActionScope | null;
}
