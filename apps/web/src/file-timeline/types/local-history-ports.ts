import type { ProductIconName } from '@orchbee/ui/components';

import type { FileResource } from '../../file-session';

/** The overlay's tabs of every Workspace, as far as restoring and deleting entries reaches them. */
export interface LocalHistoryTabs {
	/**
	 * Closes the tabs that show one of a file's entries on either side, as a person closes them: a
	 * file's unsaved edits are asked about.
	 */
	closeEntries(workspaceId: string, resource: FileResource, entries: readonly string[]): void;
	/**
	 * Reads a restored file on a machine again into the text its open tabs hold, over any unsaved
	 * edits.
	 */
	reload(workspaceId: string, machine: string, resource: FileResource): Promise<void>;
}

/** The Workbench's notification cards, where a restore that failed is told. */
export interface LocalHistoryNotifications {
	notify(request: { readonly message: string; readonly severity: 'error' }): Promise<unknown>;
}

/** The window's modal dialog, where restoring and deleting ask first. */
export interface LocalHistoryQuestions {
	/** The index of the answer chosen, or null for Cancel and for a question that could not show. */
	ask(
		question: {
			readonly answers: readonly string[];
			readonly cancel: string;
			readonly detail: string;
			readonly message: string;
		},
		signal: AbortSignal,
	): Promise<number | null>;
}

/** A row of a pick that Find Entry to Restore shows. */
export interface LocalHistoryPickEntry<Value> {
	readonly description: string;
	readonly icon:
		| { readonly kind: 'file'; readonly name: string; readonly path: string }
		| { readonly kind: 'product'; readonly name: ProductIconName };
	readonly id: string;
	readonly kind: 'item';
	readonly label: string;
	readonly value: Value;
}

/** The window's quick input, where Find Entry to Restore asks for a file and then an entry. */
export interface LocalHistoryQuickInput {
	pick<Value>(request: {
		readonly entries: readonly LocalHistoryPickEntry<Value>[];
		readonly load: (signal: AbortSignal) => Promise<readonly LocalHistoryPickEntry<Value>[]>;
		readonly matchOnDescription: boolean;
		readonly onAcceptInBackground?: ((value: Value) => void) | undefined;
		readonly placeholder: string;
		readonly signal: AbortSignal;
	}): Promise<
		{ readonly kind: 'accepted'; readonly value: Value } | { readonly kind: 'cancelled' }
	>;
}
