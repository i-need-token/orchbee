import type {
	ActionAvailability,
	ActionDisposable,
	PreparedActionInvocation,
	UnboundActionInvocation,
} from '@orchbee/actions';
import type { OrchbeeLocale } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';

import type { WorkbenchSearchFilter, WorkbenchSearchKind } from './workbench-search';

interface WorkbenchSearchProviderContext {
	readonly filter: WorkbenchSearchFilter;
	readonly locale: OrchbeeLocale;
}

/** What a result shows before its name: one of the product's icons, or a file's own by its name. */
type WorkbenchSearchProviderIcon =
	| { readonly kind: 'file'; readonly name: string; readonly path: string }
	| { readonly kind: 'product'; readonly name: ProductIconName };

export interface WorkbenchSearchProviderArgumentOption {
	readonly description?: string | undefined;
	readonly id: string;
	readonly input: unknown;
	readonly keywords: readonly string[];
	readonly label: string;
}

/** What a picker read: its options, or why it has none, which shows as one line. */
export type WorkbenchSearchProviderArgumentRead =
	| {
			readonly kind: 'options';
			readonly options: readonly WorkbenchSearchProviderArgumentOption[];
	  }
	| { readonly kind: 'unavailable'; readonly label: string };

export type WorkbenchSearchProviderArgumentPicker = {
	readonly placeholder: string;
	readonly prompt: string;
} & (
	| {
			readonly kind: 'options';
			readonly options: readonly WorkbenchSearchProviderArgumentOption[];
	  }
	/**
	 * Options read each time the picker opens; the signal aborts once it closes or goes back. Until
	 * the read settles one line says `reading`, and a read that rejects says `readFailed`.
	 */
	| {
			readonly kind: 'read';
			readonly read: (signal: AbortSignal) => Promise<WorkbenchSearchProviderArgumentRead>;
			readonly readFailed: string;
			readonly reading: string;
	  }
);

export type WorkbenchSearchProviderResultInvocation =
	| {
			readonly kind: 'ready';
			readonly prepared: PreparedActionInvocation;
	  }
	| {
			readonly kind: 'requires-input';
			readonly picker?: WorkbenchSearchProviderArgumentPicker | undefined;
			readonly unbound: UnboundActionInvocation;
	  };

export interface WorkbenchSearchProviderResult {
	/** The result's name in the other application language, which matches as its own name does. */
	readonly alternateLabel?: string | undefined;
	readonly availability: ActionAvailability;
	/** Whether it is what the person is in now, as the file the overlay shows, which Recent leaves out. */
	readonly current?: boolean | undefined;
	readonly description?: string | undefined;
	readonly icon: WorkbenchSearchProviderIcon;
	readonly id: string;
	readonly invocation: WorkbenchSearchProviderResultInvocation;
	/** Reviewed words that find the result, in both application languages; they never show. */
	readonly keywords: readonly string[];
	readonly label: string;
	/**
	 * Whether the text names the result whole, as a file's typed path does: it needs no word of the
	 * text to match it, and comes first of its kind, wholly highlighted.
	 */
	readonly named?: boolean | undefined;
	/**
	 * A file's folder and name from its root. A file also matches a term whose letters come in order
	 * in its name, or along this path for a term with `/`.
	 */
	readonly path?: string | undefined;
	readonly shortcut?: string | undefined;
}

export interface WorkbenchSearchProviderSection {
	readonly id: string;
	readonly label: string;
	/** Whether more match than the results, which Search then says it lists only the first of. */
	readonly limited?: boolean | undefined;
	readonly order: number;
	/**
	 * The part of the text its results match, where the provider takes the rest as its own, as Files
	 * takes a line typed after a file's name; the whole text where absent.
	 */
	readonly query?: string | undefined;
	readonly results: readonly WorkbenchSearchProviderResult[];
}

type WorkbenchSearchProviderOutput =
	| readonly WorkbenchSearchProviderSection[]
	| Promise<readonly WorkbenchSearchProviderSection[]>;

export interface WorkbenchSearchProvider {
	readonly filters: readonly WorkbenchSearchFilter[];
	readonly id: string;
	/** What the provider's results are, which groups and orders them among the others. */
	readonly kind: WorkbenchSearchKind;
	readonly label: string;
	readonly resultLimit: number;
	getDefaultSections(
		context: WorkbenchSearchProviderContext,
		signal: AbortSignal,
	): WorkbenchSearchProviderOutput;
	search(
		query: string,
		context: WorkbenchSearchProviderContext,
		signal: AbortSignal,
	): WorkbenchSearchProviderOutput;
	subscribe?(listener: () => void): ActionDisposable;
}
