import type { ActionAvailability } from '@orchbee/actions';
import type { ProductIconName } from '@orchbee/ui/components';

import type { WorkbenchSearchKind } from '../../../types/workbench-search';
import type {
	WorkbenchSearchProviderArgumentOption,
	WorkbenchSearchProviderArgumentPicker,
	WorkbenchSearchProviderArgumentRead,
	WorkbenchSearchProviderResultInvocation,
} from '../../../types/workbench-search-provider';

export type WorkbenchSearchArgumentOption = WorkbenchSearchProviderArgumentOption;

export type WorkbenchSearchArgumentPicker = WorkbenchSearchProviderArgumentPicker;

export type WorkbenchSearchArgumentRead = WorkbenchSearchProviderArgumentRead;

type WorkbenchSearchResultInvocation = WorkbenchSearchProviderResultInvocation;

export interface WorkbenchSearchResult {
	readonly actionId: string;
	/** Reviewed words that find the result, in both application languages; they never show. */
	readonly aliases: readonly string[];
	/** The result's name in the other application language, which matches as its own name does. */
	readonly alternateLabel?: string | undefined;
	readonly availability: ActionAvailability;
	/** What shows after the name, as an Action's category; it matches after the name and aliases. */
	readonly description?: string | undefined;
	/** The part of its kind the result belongs to, as an Action's category, for listing it unsearched. */
	readonly groupId: string;
	readonly groupLabel: string;
	readonly groupOrder: number;
	readonly icon: ProductIconName;
	readonly id: string;
	readonly invocation: WorkbenchSearchResultInvocation;
	readonly kind: WorkbenchSearchKind;
	readonly label: string;
	/** Its place among the results of its kind as they come, which settles ties last. */
	readonly order: number;
	readonly providerId: string;
	readonly shortcut?: string | undefined;
	/**
	 * Its place among the few results Search offers before anything is typed, to someone new to the
	 * window; none for the rest.
	 */
	readonly suggestion?: number | undefined;
}

export interface WorkbenchSearchSection {
	readonly id: string;
	readonly label: string;
	readonly order: number;
	readonly results: readonly WorkbenchSearchResult[];
}

export interface WorkbenchSearchCatalog {
	readonly actionResults: readonly WorkbenchSearchResult[];
	readonly settingsResults: readonly WorkbenchSearchResult[];
}
