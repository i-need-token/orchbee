import { z } from 'zod';
import {
	PluginInvocationContextSchema,
	normalizePluginInvocationContext,
} from './workbench-plugin-context-contract';
import {
	WorkbenchAgentChoicesSchema,
	WorkbenchAgentStartProviderSchema,
	WorkbenchDirectoryPathSchema,
	WorkbenchLaunchExecutableSchema,
	WorkbenchLaunchTextSchema as literalLaunchStringSchema,
	WorkbenchPlacementSchema,
	WorkbenchTerminalFailureReasonSchema,
	fitsWorkbenchLaunchSelectionBudget,
	workbenchAgentTakesChoices,
	workbenchAgentTakesMessage,
} from './workbench-semantic-contract';

export const WORKBENCH_MAXIMUM_ENCODED_LAUNCH_COMMAND_BYTES = 384 * 1024;

const utf8 = new TextEncoder();
/** A literal program and its arguments, as a command that starts a terminal carries them. */
export const WorkbenchLaunchSelectionSchema = z
	.strictObject({
		exec: WorkbenchLaunchExecutableSchema,
		args: z.array(literalLaunchStringSchema).max(128).readonly(),
	})
	.refine(
		(value) => fitsWorkbenchLaunchSelectionBudget([value.exec, ...value.args]),
		'Launch selection exceeds its byte budget',
	)
	.readonly();

const WorkbenchLaunchProfileSelectorSchema = z
	.string()
	.min(1)
	.max(512)
	.refine(
		(value) => !/[\uD800-\uDFFF]/u.test(value) && utf8.encode(value).length <= 512,
		'Launch profile selector exceeds its UTF-8 bound',
	);

const environmentNameSchema = z
	.string()
	.regex(/^[A-Za-z_][A-Za-z0-9_]{0,127}$/u)
	.refine(
		(value) =>
			!value.toUpperCase().startsWith('ORCHBEE_') &&
			!['TERM', 'COLORTERM', 'TERM_PROGRAM'].includes(value.toUpperCase()),
		'Launch environment cannot override a managed name',
	);
export const WorkbenchPluginPaneSelectorSchema = z
	.strictObject({
		pluginId: z.string().regex(/^[A-Za-z0-9._:-]{1,120}$/u),
		entrypointId: z.string().regex(/^[A-Za-z0-9_:-]{1,120}$/u),
	})
	.readonly();
export const WorkbenchLaunchEnvironmentSchema = z
	.array(z.tuple([environmentNameSchema, literalLaunchStringSchema]).readonly())
	.max(32)
	.refine((entries) => {
		const names = new Set<string>();
		let bytes = 0;
		for (const [name, value] of entries) {
			const key = name.toUpperCase();
			if (names.has(key)) return false;
			names.add(key);
			bytes += utf8.encode(name).length + utf8.encode(value).length;
		}
		return bytes <= 1024;
	}, 'Launch environment has duplicate names or exceeds its byte budget')
	.readonly();

export { WorkbenchAgentChoicesSchema };
/** What a person chose for one run of an Agent. */
type WorkbenchAgentChoices = z.output<typeof WorkbenchAgentChoicesSchema>;
/**
 * The person's first message to the Agent a start names, which the Server holds in memory: `send`
 * sends it once the Agent takes a message, `draft` only puts it in the Agent's prompt box. Its text
 * has the bounds of a Panel Agent interface text.
 */
export const WorkbenchAgentMessageSchema = z
	.strictObject({
		kind: z.enum(['send', 'draft']),
		text: z
			.string()
			.refine(
				(value) =>
					value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '').length > 0 &&
					!/[\p{Cc}\uD800-\uDFFF]/u.test(value.replace(/[\t\n]/gu, '')) &&
					utf8.encode(value).length <= 128 * 1024,
			),
	})
	.readonly();
/** The person's first message to an Agent a start names. */
type WorkbenchAgentMessage = z.output<typeof WorkbenchAgentMessageSchema>;

const WorkbenchLaunchOptionsSchema = z
	.strictObject({
		cwd: WorkbenchDirectoryPathSchema.nullable().optional(),
		pluginPanel: WorkbenchPluginPaneSelectorSchema.nullable().optional(),
		pluginContext: PluginInvocationContextSchema.nullable().optional(),
		environment: WorkbenchLaunchEnvironmentSchema.optional(),
		agentStart: WorkbenchAgentStartProviderSchema.nullable().optional(),
		// Only beside a non-null agentStart, and only to a Server that lists `agent-start-choices`.
		agentChoices: WorkbenchAgentChoicesSchema.nullable().optional(),
		// Only beside a non-null agentStart, and only to a Server that lists `agent-start-message`.
		agentMessage: WorkbenchAgentMessageSchema.nullable().optional(),
		// With true, tab.create and panel.split hold a draft of agentStart's start in their new
		// Presentation instead of starting a terminal; only to a Server that lists `agent-drafts`.
		agentDraft: z.boolean().optional(),
		closeOnExit: z.boolean().optional(),
		// Where the new terminal runs. A Workspace launch without one runs on this computer; any other
		// creation without one takes its parent's machine, and names one only where the Server lists
		// `machine-placement`.
		machine: WorkbenchPlacementSchema.nullable().optional(),
	})
	.refine(
		(value) => !value.pluginContext || Boolean(value.pluginPanel),
		'Plugin source context requires a Plugin Panel selector',
	)
	.refine(
		(value) => !value.pluginPanel || !value.agentStart,
		'A Plugin Panel launch cannot start an Agent',
	)
	.refine(
		(value) => Boolean(value.agentStart) || (!value.agentChoices && !value.agentMessage),
		'Agent choices and a first message need an Agent start',
	)
	.refine(
		(value) =>
			!value.agentStart ||
			((!value.agentChoices || workbenchAgentTakesChoices(value.agentStart, value.agentChoices)) &&
				(!value.agentMessage || workbenchAgentTakesMessage(value.agentStart))),
		'The Agent takes no such choice or first message',
	)
	.refine(
		(value) =>
			!value.agentDraft ||
			(Boolean(value.agentStart) &&
				!value.agentMessage &&
				!value.environment?.length &&
				!value.pluginPanel &&
				!value.pluginContext &&
				!value.closeOnExit),
		'An Agent draft names its Agent and holds no message, environment, plugin or exit rule',
	)
	.readonly();

export const WorkbenchTerminalLaunchFieldsSchema = z
	.strictObject({
		launch: WorkbenchLaunchSelectionSchema.nullable().optional(),
		profile: WorkbenchLaunchProfileSelectorSchema.nullable().optional(),
		options: WorkbenchLaunchOptionsSchema.optional(),
	})
	.refine(
		(value) =>
			value.launch === null ||
			value.launch === undefined ||
			value.profile === null ||
			value.profile === undefined,
		'Launch and profile are mutually exclusive',
	)
	.refine(
		(value) => !value.options?.pluginPanel || (!value.launch && !value.profile),
		'Plugin Panel launch excludes executable/profile',
	)
	.refine(
		(value) => !value.options?.agentDraft || (!value.launch && !value.profile),
		'An Agent draft starts no program of its own',
	);

type TerminalLaunchFields = z.output<typeof WorkbenchTerminalLaunchFieldsSchema>;
export const WorkbenchWorkspaceLaunchFieldsSchema = WorkbenchTerminalLaunchFieldsSchema.safeExtend({
	options: WorkbenchLaunchOptionsSchema.unwrap()
		.safeExtend({ cwd: WorkbenchDirectoryPathSchema })
		.readonly(),
})
	.refine(
		(value) => !value.options.pluginPanel && !value.options.pluginContext,
		'Workspace launch cannot launch a Plugin Panel',
	)
	.refine((value) => !value.options.agentDraft, 'Only tab.create and panel.split hold a draft');
type CanonicalTerminalLaunchFields = Readonly<{
	launch?: z.output<typeof WorkbenchLaunchSelectionSchema>;
	profile?: z.output<typeof WorkbenchLaunchProfileSelectorSchema>;
	options?: Readonly<{
		cwd?: z.output<typeof WorkbenchDirectoryPathSchema>;
		pluginPanel?: z.output<typeof WorkbenchPluginPaneSelectorSchema>;
		pluginContext?: z.output<typeof PluginInvocationContextSchema>;
		environment?: NonNullable<z.output<typeof WorkbenchLaunchOptionsSchema>['environment']>;
		agentStart?: z.output<typeof WorkbenchAgentStartProviderSchema>;
		agentChoices?: WorkbenchAgentChoices;
		agentMessage?: WorkbenchAgentMessage;
		agentDraft?: true;
		closeOnExit?: true;
		machine?: z.output<typeof WorkbenchPlacementSchema>;
	}>;
}>;

/** Normalize optional launch fields exactly as the native serializer does. */
export function normalizeWorkbenchTerminalLaunch<T extends TerminalLaunchFields>(
	value: T,
): Omit<T, keyof TerminalLaunchFields> & CanonicalTerminalLaunchFields {
	const { launch, profile, options, ...action } = value;
	return {
		...action,
		...(launch ? { launch } : {}),
		...(profile ? { profile } : {}),
		...(options &&
		(options.cwd ||
			options.environment?.length ||
			options.pluginPanel ||
			options.pluginContext ||
			options.agentStart ||
			options.closeOnExit ||
			options.machine)
			? {
					options: {
						...(options.cwd ? { cwd: options.cwd } : {}),
						...(options.pluginPanel ? { pluginPanel: options.pluginPanel } : {}),
						...(options.pluginContext
							? { pluginContext: normalizePluginInvocationContext(options.pluginContext) }
							: {}),
						...(options.environment?.length ? { environment: options.environment } : {}),
						...(options.agentStart ? { agentStart: options.agentStart } : {}),
						...(options.agentStart && options.agentDraft ? { agentDraft: true as const } : {}),
						...(options.agentStart && options.agentChoices
							? { agentChoices: options.agentChoices }
							: {}),
						...(options.agentStart && options.agentMessage
							? { agentMessage: options.agentMessage }
							: {}),
						...(options.closeOnExit ? { closeOnExit: true as const } : {}),
						...(options.machine ? { machine: options.machine } : {}),
					},
				}
			: {}),
	};
}

const terminalGeometryDimensionSchema = z.number().int().min(1).max(4096);
const terminalCellPixelDimensionSchema = z.number().int().min(0).max(4096);

export const WorkbenchTerminalGeometrySchema = z
	.strictObject({
		columns: terminalGeometryDimensionSchema,
		rows: terminalGeometryDimensionSchema,
		cellPixelWidth: terminalCellPixelDimensionSchema,
		cellPixelHeight: terminalCellPixelDimensionSchema,
	})
	.superRefine((geometry, context) => {
		if ((geometry.cellPixelWidth === 0) !== (geometry.cellPixelHeight === 0)) {
			context.addIssue({
				code: 'custom',
				message:
					'Workbench terminal cell pixel width and height must be both positive or both zero (pixels unknown)',
				path: ['cellPixelWidth'],
			});
		}
		if (geometry.columns * geometry.rows > 262_144) {
			context.addIssue({
				code: 'custom',
				message: 'Workbench terminal grid exceeds 262144 cells',
				path: ['columns'],
			});
		}
		if (geometry.columns * geometry.cellPixelWidth > 65_535) {
			context.addIssue({
				code: 'custom',
				message: 'Workbench terminal pixel width exceeds 65535',
				path: ['cellPixelWidth'],
			});
		}
		if (geometry.rows * geometry.cellPixelHeight > 65_535) {
			context.addIssue({
				code: 'custom',
				message: 'Workbench terminal pixel height exceeds 65535',
				path: ['cellPixelHeight'],
			});
		}
	})
	.readonly();

const WorkbenchTerminalUnavailableReasonSchema = z.enum([
	'terminal-runtime-unavailable',
	'server-busy',
]);

export const WorkbenchTerminalOutcomeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({ kind: z.literal('started'), geometry: WorkbenchTerminalGeometrySchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('unavailable'),
			reason: WorkbenchTerminalUnavailableReasonSchema,
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('failed'), reason: WorkbenchTerminalFailureReasonSchema })
		.readonly(),
	z.strictObject({ kind: z.literal('outcome-unknown') }).readonly(),
	// A draft's creation holds its new Presentation without a terminal.
	z.strictObject({ kind: z.literal('held') }).readonly(),
]);
