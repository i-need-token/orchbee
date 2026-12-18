import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * The commands a person ran lately from Agent conversations' input boxes on this device, for each
 * Agent, which the "/" menu lists first. It keeps command names only, never what followed them, and
 * losing the record only empties that part of the menu.
 */
const WORKBENCH_AGENT_RECENT_COMMANDS_STORAGE_KEY = 'orchbee:workbench:agent-recent-commands:v1';
/** How many commands the "/" menu lists as used lately, for each Agent. */
export const WORKBENCH_AGENT_RECENT_COMMANDS_LIMIT = 5;

const CommandNameSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_:.-]{0,63}$/u);
const CommandNamesSchema = z
	.array(CommandNameSchema)
	.max(WORKBENCH_AGENT_RECENT_COMMANDS_LIMIT)
	.refine((names) => new Set(names).size === names.length);
const StoredRecentCommandsSchema = z.strictObject({
	agents: z
		.strictObject({
			antigravity: CommandNamesSchema,
			'claude-code': CommandNamesSchema,
			codex: CommandNamesSchema,
		})
		.partial(),
});

/** The commands each Agent's conversations ran lately, the latest first; an Agent without any is absent. */
export type WorkbenchAgentRecentCommands = z.output<typeof StoredRecentCommandsSchema>['agents'];

/** What this device last saved; nothing where it saved nothing or cannot read it. */
export function readWorkbenchAgentRecentCommands(
	storage?: WorkbenchLayoutStorage,
): WorkbenchAgentRecentCommands {
	if (storage === undefined) return {};

	try {
		const serializedValue = storage.getItem(WORKBENCH_AGENT_RECENT_COMMANDS_STORAGE_KEY);
		if (serializedValue === null) return {};
		const result = StoredRecentCommandsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.agents : {};
	} catch {
		return {};
	}
}

/** Keeps the commands each Agent's conversations ran lately, leaving out a name no Agent could take. */
export function writeWorkbenchAgentRecentCommands(
	storage: WorkbenchLayoutStorage | undefined,
	agents: WorkbenchAgentRecentCommands,
): void {
	if (storage === undefined) return;
	const kept = Object.fromEntries(
		Object.entries(agents).map(([agent, names]) => [
			agent,
			(names ?? []).filter((name) => CommandNameSchema.safeParse(name).success),
		]),
	);
	const result = StoredRecentCommandsSchema.safeParse({ agents: kept });
	if (!result.success) return;

	try {
		storage.setItem(WORKBENCH_AGENT_RECENT_COMMANDS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local menu memory is best effort and must not block the interface.
	}
}
