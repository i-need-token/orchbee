import { TerminalPresentationIdSchema } from '@orchbee/workbench-client-protocol';
import { z } from 'zod';

import { DesktopMachineSessionRequestSchema } from './desktop-machine-session-contract';

/** A count the page reports, bounded so a malformed message never reaches the tray. */
const DesktopBackgroundCountSchema = z.number().int().min(0).max(1_000_000);

const DesktopBackgroundAgentTargetSchema = z.strictObject({
	binding: z.string().min(1).max(512),
	/** Null names this computer. */
	machine: DesktopMachineSessionRequestSchema.shape.machine.nullable(),
	presentationId: TerminalPresentationIdSchema,
});

const DesktopBackgroundAgentSchema = z.strictObject({
	location: z.string().min(1).max(4096),
	name: z.string().min(1).max(4096),
	state: z.enum(['blocked', 'error']),
	target: DesktopBackgroundAgentTargetSchema,
});

/**
 * The window's running terminals, working Agents, and the Agents the tray can open for attention.
 * The tray's completion mark is a separate display of the Server's acknowledgement state.
 */
const DesktopBackgroundStatusSummarySchema = z.strictObject({
	attentionAgents: z.array(DesktopBackgroundAgentSchema).max(1_000_000),
	hasUnseenCompletion: z.boolean(),
	runningTerminals: DesktopBackgroundCountSchema,
	workingAgents: DesktopBackgroundCountSchema,
});

/** The identity Main chose for Quit All's Session stop, which `operation status` reads it under. */
const DesktopSessionStopIdSchema = z.string().regex(/^(?!0{32}$)[0-9a-f]{32}$/u);

/**
 * What became of the Session stop the page was asked for: `recorded` when the Server holds it and
 * runs it once; `unknown` when the request may have reached the Server, so the stop's status
 * decides; `not-sent` when the page has no Server connection that could carry it. `busy`,
 * `unmanaged`, and `refused` recorded nothing.
 */
const DesktopSessionStopAnswerSchema = z.enum([
	'busy',
	'not-sent',
	'recorded',
	'refused',
	'unknown',
	'unmanaged',
]);

/**
 * What the page sends Main over the background-status port: the summary whenever it changes, a
 * request to show the window, which a page cannot do for a window Main hid, a request for Quit All,
 * which a terminal offers once its Server gave up on it, and its answer to a Session stop.
 */
export const DesktopBackgroundStatusRendererMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		summary: DesktopBackgroundStatusSummarySchema,
		type: z.literal('desktop-background-status-changed'),
	}),
	z.strictObject({ type: z.literal('desktop-background-window-requested') }),
	z.strictObject({ type: z.literal('desktop-background-quit-all-requested') }),
	z.strictObject({
		answer: DesktopSessionStopAnswerSchema,
		stopId: DesktopSessionStopIdSchema,
		type: z.literal('desktop-session-stop-answered'),
	}),
]);

/**
 * Main sends the selected tray Agent for Workbench navigation, or a Session stop for the page's
 * Server connection. The page answers each stop once.
 */
export const DesktopBackgroundStatusMainMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		target: DesktopBackgroundAgentTargetSchema,
		type: z.literal('desktop-background-agent-selected'),
	}),
	z.strictObject({
		stopId: DesktopSessionStopIdSchema,
		type: z.literal('desktop-session-stop-requested'),
	}),
]);

export type DesktopBackgroundAgentTarget = z.infer<typeof DesktopBackgroundAgentTargetSchema>;
export type DesktopBackgroundStatusMainMessage = z.infer<
	typeof DesktopBackgroundStatusMainMessageSchema
>;
export type DesktopBackgroundStatusRendererMessage = z.infer<
	typeof DesktopBackgroundStatusRendererMessageSchema
>;
export type DesktopBackgroundStatusSummary = z.infer<typeof DesktopBackgroundStatusSummarySchema>;
export type DesktopSessionStopAnswer = z.infer<typeof DesktopSessionStopAnswerSchema>;
