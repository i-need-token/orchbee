import type { gitGraphOperationsMessages } from '@orchbee/i18n';

/** A message of the product, with its English text. */
export type GraphMessage = typeof gitGraphOperationsMessages.category;

/** Whether an act can be done now. */
export type GraphActAvailability =
	| {
			readonly kind: 'disabled';
			/** Why not, in a few words for the end of a menu row. */
			readonly reason: GraphMessage;
			readonly values?: Readonly<Record<string, string>> | undefined;
	  }
	| { readonly kind: 'enabled' }
	/** It would make no sense here. */
	| { readonly kind: 'hidden' };
