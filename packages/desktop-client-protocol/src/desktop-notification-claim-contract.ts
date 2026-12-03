import { z } from 'zod';

/** Names one claim on the notification-claims port, so its answer finds it. */
const DesktopNotificationClaimIdSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/**
 * The page asks Main to claim one Agent state before it raises a notification about it. `event`
 * names the state as every Client of the computer names it:
 * `<presentation>\0<generation>:<host epoch>:<host terminal>\0<sequence>`.
 */
export const DesktopNotificationClaimRendererMessageSchema = z.strictObject({
	claimId: DesktopNotificationClaimIdSchema,
	event: z.string().min(1).max(4096),
	type: z.literal('desktop-notification-claim-requested'),
});

/**
 * Main answers each claim once: `won` unless another Client of this computer claimed the same
 * state first, and then the page raises nothing.
 */
export const DesktopNotificationClaimMainMessageSchema = z.strictObject({
	claimId: DesktopNotificationClaimIdSchema,
	type: z.literal('desktop-notification-claim-answered'),
	won: z.boolean(),
});

export type DesktopNotificationClaimMainMessage = z.infer<
	typeof DesktopNotificationClaimMainMessageSchema
>;
export type DesktopNotificationClaimRendererMessage = z.infer<
	typeof DesktopNotificationClaimRendererMessageSchema
>;
