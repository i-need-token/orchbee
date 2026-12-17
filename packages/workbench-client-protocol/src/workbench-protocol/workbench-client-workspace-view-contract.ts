import { z } from 'zod';
import {
	TerminalPresentationIdSchema,
	WorkbenchContentIdSchema,
	WorkbenchPanelIdSchema,
	WorkbenchRevisionSchema,
	WorkbenchTabIdSchema,
	WorkbenchTerminalContextIdSchema,
	WorkbenchWorkspaceIdSchema,
} from './workbench-semantic-contract';
import { WORKBENCH_MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES } from './workbench-client-layout-contract';

/** The most terminal Panels of one Area's shown Tab that a view names. */
const MAXIMUM_SHOWN_TERMINALS = 256;
/** A Workspace's most Areas of Tabs, as the snapshot bounds them. */
const MAXIMUM_AREAS = 256;
const extent = z.number().int().min(0).max(4_294_967_295);
const offset = z.number().int().min(-2_147_483_648).max(2_147_483_647);
const ClientAreaVisibilitySchema = z.enum(['visible', 'covered', 'folded', 'hidden', 'unknown']);
const ClientFloatingViewSchema = z
	.strictObject({
		mode: z.enum(['normal', 'expanded', 'picture-in-picture', 'unknown']),
		bounds: z
			.strictObject({
				x: offset,
				y: offset,
				width: extent.min(1),
				height: extent.min(1),
			})
			.readonly()
			.nullable(),
		stack: z.number().int().min(0).max(65_535).nullable(),
	})
	.readonly();
const ClientAreaViewSchema = z
	.strictObject({
		terminalContextId: WorkbenchTerminalContextIdSchema,
		shownTabId: WorkbenchTabIdSchema.nullable(),
		visibility: ClientAreaVisibilitySchema,
		maximized: z.boolean().nullable(),
		focusedPanelId: WorkbenchPanelIdSchema.nullable(),
		maximizedPanelId: WorkbenchPanelIdSchema.nullable(),
		terminals: z
			.array(
				z
					.strictObject({
						panelId: WorkbenchPanelIdSchema,
						presentationId: TerminalPresentationIdSchema,
						holdsInput: z.boolean().nullable(),
					})
					.readonly(),
			)
			.max(MAXIMUM_SHOWN_TERMINALS)
			.refine((rows) => new Set(rows.map((row) => row.panelId)).size === rows.length)
			.readonly(),
		floating: ClientFloatingViewSchema.optional(),
	})
	.refine(
		(area) =>
			area.shownTabId !== null ||
			(area.focusedPanelId === null &&
				area.maximizedPanelId === null &&
				area.terminals.length === 0),
		'An Area without a shown Tab names no Panel',
	)
	.readonly();

/**
 * One window's view of one Workspace, read from the Client that draws it; what the window has not
 * worked out reads unknown. Mirrors `ClientWorkspaceView` in `crates/workbench-protocol`.
 */
export const ClientWorkspaceViewSchema = z
	.strictObject({
		workspaceId: WorkbenchWorkspaceIdSchema,
		workbenchRevision: WorkbenchRevisionSchema,
		shown: z.boolean(),
		window: z
			.strictObject({ width: extent, height: extent, unit: z.enum(['pixel', 'cell']) })
			.readonly()
			.nullable(),
		focus: z.discriminatedUnion('kind', [
			z
				.strictObject({
					kind: z.literal('area'),
					terminalContextId: WorkbenchTerminalContextIdSchema,
				})
				.readonly(),
			z.strictObject({ kind: z.enum(['file-bar', 'none', 'unknown']) }).readonly(),
		]),
		areas: z.array(ClientAreaViewSchema).max(MAXIMUM_AREAS).readonly(),
		fileBar: z
			.strictObject({
				visibility: ClientAreaVisibilitySchema,
				view: z.enum(['explorer', 'search', 'source-control', 'unknown']),
				followsPresentationId: TerminalPresentationIdSchema.nullable(),
				floating: ClientFloatingViewSchema.optional(),
			})
			.readonly(),
		/**
		 * The Peek the window shows over the Workspace: none; the page it shows, as `peek-opened` names
		 * it; or unknown, as before the page host named the page. Only the Workspace shown has one.
		 */
		peek: z.discriminatedUnion('state', [
			z.strictObject({ state: z.enum(['none', 'unknown']) }).readonly(),
			z.strictObject({ state: z.literal('shown'), contentId: WorkbenchContentIdSchema }).readonly(),
		]),
	})
	.superRefine((view, context) => {
		const areas = new Set(view.areas.map((area) => area.terminalContextId));
		if (
			areas.size !== view.areas.length ||
			(!view.shown && (view.areas.length > 0 || view.peek.state === 'shown')) ||
			(view.focus.kind === 'area' && !areas.has(view.focus.terminalContextId)) ||
			(view.focus.kind === 'file-bar' && !view.shown) ||
			new TextEncoder().encode(JSON.stringify(view)).length >
				WORKBENCH_MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES
		)
			context.addIssue({ code: 'custom', message: 'Workspace view is not consistent' });
	})
	.readonly();
