import { agentObservationMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import {
	resolveWorkbenchAgentTitle,
	type WorkbenchAgentTitleSource,
} from '../model/resolveWorkbenchAgentTitle';
import type {
	WorkbenchAgentNames,
	WorkbenchAgentObservation,
} from '../types/workbench-agent-observation';

/** Product names for the labels the Server reports for the providers it recognizes. */
const AGENT_NAMES: ReadonlyMap<string, MessageDescriptor> = new Map<string, MessageDescriptor>([
	['agy', agentObservationMessages.providerAntigravityCli],
	['amp', agentObservationMessages.providerAmp],
	['atomcode', agentObservationMessages.providerAtomCode],
	['claude', agentObservationMessages.providerClaudeCode],
	['cline', agentObservationMessages.providerCline],
	['codebuddy', agentObservationMessages.providerCodeBuddy],
	['codex', agentObservationMessages.providerCodex],
	['command-code', agentObservationMessages.providerCommandCode],
	['copilot', agentObservationMessages.providerGitHubCopilotCli],
	['cursor', agentObservationMessages.providerCursor],
	['deveco', agentObservationMessages.providerDevEco],
	['devin', agentObservationMessages.providerDevin],
	['doubao', agentObservationMessages.providerDoubaoCli],
	['droid', agentObservationMessages.providerDroid],
	['gemini', agentObservationMessages.providerGeminiCli],
	['grok', agentObservationMessages.providerGrok],
	['hermes', agentObservationMessages.providerHermes],
	['jcode', agentObservationMessages.providerJcode],
	['kilo', agentObservationMessages.providerKilo],
	['kimi', agentObservationMessages.providerKimi],
	['kiro', agentObservationMessages.providerKiroCli],
	['letta', agentObservationMessages.providerLetta],
	['maki', agentObservationMessages.providerMaki],
	['mastracode', agentObservationMessages.providerMastracode],
	['mimo', agentObservationMessages.providerMimo],
	['minimax-code', agentObservationMessages.providerMinimaxCode],
	['mothx', agentObservationMessages.providerMothx],
	['muse', agentObservationMessages.providerMuse],
	['omp', agentObservationMessages.providerOmp],
	['openclaw', agentObservationMessages.providerOpenClaw],
	['opencode', agentObservationMessages.providerOpenCode],
	['pi', agentObservationMessages.providerPi],
	['prime-agent', agentObservationMessages.providerPrimeAgent],
	['qodercli', agentObservationMessages.providerQoderCli],
	['qwen', agentObservationMessages.providerQwenCode],
	['reasonix', agentObservationMessages.providerReasonix],
	['snow', agentObservationMessages.providerSnow],
]);

/** The provider-registry IDs whose report label differs, as the Server's `report_label` maps them. */
const PROVIDER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
	['antigravity', 'agy'],
	['claude-code', 'claude'],
	['github-copilot', 'copilot'],
	['qwen-code', 'qwen'],
]);

/**
 * The Agents whose own terminal title only reports their state and working folder, never a task:
 * Gemini CLI writes `◇  Ready (<folder>)`, `✦  Working… (<folder>)` and the like.
 */
const STATE_TITLE_AGENTS: ReadonlySet<string> = new Set(['gemini']);

/** Whether this Agent's own terminal title can name it, as the TUI decides. */
function workbenchAgentTitleNamesAgent(agent: string): boolean {
	return !STATE_TITLE_AGENTS.has(agent);
}

/** The commands that start a provider where they differ from its report label and registry ID. */
const PROVIDER_COMMANDS: ReadonlyMap<string, readonly string[]> = new Map([
	['cursor', ['agent']],
	['kiro', ['kiro-cli']],
	['minimax-code', ['mcode']],
	// The second is its edition for China.
	['qodercli', ['qoder', 'qoderclicn']],
]);

/**
 * Every name that only names this Agent's provider, as the TUI compares them: its report label,
 * its product name, its provider-registry ID and the commands that start it.
 */
export function listWorkbenchAgentProviderNames(intl: IntlShape, agent: string): readonly string[] {
	const registryIds = [...PROVIDER_LABELS].flatMap(([id, label]) => (label === agent ? [id] : []));
	return [
		agent,
		formatWorkbenchAgentName(intl, agent),
		...registryIds,
		...(PROVIDER_COMMANDS.get(agent) ?? []),
	];
}

/** A custom report's Agent keeps the name it reported. */
export function formatWorkbenchAgentName(intl: IntlShape, agent: string): string {
	const name = AGENT_NAMES.get(agent);
	return name === undefined ? agent : intl.formatMessage(name);
}

/** An Agent's row name, using only reported names from the same terminal incarnation. */
export function resolveWorkbenchAgentRowName(
	intl: IntlShape,
	terminal: WorkbenchAgentTitleSource,
	observation: WorkbenchAgentObservation,
	names: WorkbenchAgentNames | undefined,
): { readonly agentLabel: string; readonly titleLabel: string } {
	return {
		agentLabel: formatWorkbenchAgentName(intl, observation.agent),
		titleLabel:
			resolveWorkbenchAgentTitle(
				terminal,
				names?.binding === observation.binding ? names : undefined,
				listWorkbenchAgentProviderNames(intl, observation.agent),
				workbenchAgentTitleNamesAgent(observation.agent),
			) ?? '',
	};
}

/** The label under which the Server reports the Agent of a provider-registry ID. */
export function workbenchAgentLabel(providerId: string): string {
	return PROVIDER_LABELS.get(providerId) ?? providerId;
}

/** The product name for a provider-registry ID, such as an Agent session's provider. */
export function formatWorkbenchAgentProvider(intl: IntlShape, providerId: string): string {
	return formatWorkbenchAgentName(intl, workbenchAgentLabel(providerId));
}

/** One name for one Agent; a generic name once different Agents share a summary. */
export function formatWorkbenchAgentGroupName(intl: IntlShape, agents: readonly string[]): string {
	const [only, ...others] = agents;
	return only !== undefined && others.length === 0
		? formatWorkbenchAgentName(intl, only)
		: intl.formatMessage(agentObservationMessages.providerAgents);
}
