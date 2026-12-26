import type { ActionMessageDescriptor } from '@orchbee/actions';
import type { IntlShape, MessageDescriptor } from '@orchbee/i18n';

/** An Action's own message, its title or the reason it is unavailable, in the locale of `intl`. */
export function formatWorkbenchActionMessage(
	intl: IntlShape,
	message: ActionMessageDescriptor,
): string {
	const descriptor: MessageDescriptor = {
		...(message.defaultMessage === undefined ? {} : { defaultMessage: message.defaultMessage }),
		...(message.description === undefined ? {} : { description: message.description }),
		...(message.id === undefined ? {} : { id: message.id }),
	};
	return intl.formatMessage(descriptor, message.values);
}
