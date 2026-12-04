import { z } from 'zod';
import {
	SessionIdSchema,
	TerminalPresentationIdSchema,
	WorkbenchDirectoryPathSchema,
	WorkbenchPanelIdSchema,
	WorkbenchRequestIdSchema,
	WorkbenchWorkspaceIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
} from './workbench-semantic-contract';
/**
 * A longest directory and a longest home folder with every byte escaped to six JSON bytes, plus
 * room for their identity.
 */
export const WORKBENCH_MAXIMUM_CURRENT_DIRECTORY_BYTES = 50 * 1024;
/**
 * A Panel of the Workspace and the Presentation the asking Client shows in it, which is a child
 * terminal while one is displayed. Absent, the read is about the Workspace's first terminal.
 */
const CurrentDirectoryPanelSchema = z
	.strictObject({ panelId: WorkbenchPanelIdSchema, presentationId: TerminalPresentationIdSchema })
	.readonly();
const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
	workspaceId: WorkbenchWorkspaceIdSchema,
	panel: CurrentDirectoryPanelSchema.optional(),
};
export const CurrentDirectoryRequestSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.current-directory'),
		/**
		 * The read places a new Workspace beside this one. Only a Server that lists
		 * `current-directory-home` admits it.
		 */
		newWorkspace: z.boolean().optional(),
	})
	.readonly();
const CurrentDirectoryOutcomeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('observed'),
			directory: WorkbenchDirectoryPathSchema,
			/** For a `newWorkspace` read on another machine than this computer, that machine's home. */
			home: WorkbenchDirectoryPathSchema.optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('failed'),
			reason: z.enum(['denied', 'not-found', 'unavailable']),
		})
		.readonly(),
]);
export const CurrentDirectoryResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.current-directory.result'),
		outcome: CurrentDirectoryOutcomeSchema,
	})
	.readonly();
