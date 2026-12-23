import { z } from 'zod';

/** Names one step on the star-hint port, so its answer finds it. */
const DesktopStarHintStepIdSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/**
 * What the page asks about the one-time hint for a star on GitHub: `count` counts today, on which
 * the person used the window, as a day of use and asks whether the hint is due; `claim` asks to be
 * the one Client of this computer that shows it, which then counts as shown for good.
 */
export const DesktopStarHintRendererMessageSchema = z.strictObject({
	step: z.enum(['claim', 'count']),
	stepId: DesktopStarHintStepIdSchema,
	type: z.literal('desktop-star-hint-requested'),
});

/** Main answers each step once; what it cannot read or record answers false, so no hint shows. */
export const DesktopStarHintMainMessageSchema = z.strictObject({
	answer: z.boolean(),
	stepId: DesktopStarHintStepIdSchema,
	type: z.literal('desktop-star-hint-answered'),
});

export type DesktopStarHintMainMessage = z.infer<typeof DesktopStarHintMainMessageSchema>;
export type DesktopStarHintRendererMessage = z.infer<typeof DesktopStarHintRendererMessageSchema>;
