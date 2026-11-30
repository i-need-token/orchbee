import { PreviewCard } from '@base-ui/react/preview-card';

/**
 * Connects one card to the triggers that show it, each with its own payload, so the card follows the
 * pointer from row to row of a list without waiting again.
 */
export type HoverCardHandle<Payload> = PreviewCard.Handle<Payload>;

export function createHoverCardHandle<Payload>(): HoverCardHandle<Payload> {
	return PreviewCard.createHandle<Payload>();
}
