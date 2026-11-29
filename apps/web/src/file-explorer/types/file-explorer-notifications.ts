/**
 * The Workbench's notification cards, where the Explorer reports what failed out of sight of the
 * person, such as a folder it could not list, and offers what VS Code offers there, such as Retry.
 */
export interface FileExplorerNotifications {
	notify(request: {
		readonly buttons?: readonly string[] | undefined;
		readonly message: string;
		readonly severity: 'error' | 'info' | 'warning';
		/** Withdraws the card as dismissed once it aborts. */
		readonly signal?: AbortSignal | undefined;
	}): Promise<{ readonly index: number; readonly kind: 'chosen' } | { readonly kind: 'dismissed' }>;
}
