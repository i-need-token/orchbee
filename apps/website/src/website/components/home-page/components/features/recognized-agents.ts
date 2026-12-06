import { agentObservationMessages, type MessageDescriptor } from '@orchbee/i18n';

/**
 * The Agent CLIs the product recognizes, by the names the product shows. Each name is the
 * product's own descriptor, and the set is the provider descriptors of `agentObservationMessages`
 * (`packages/i18n/src/descriptors/agent-observation.ts`), which the desktop application's
 * `AGENT_NAMES` (`apps/web/src/workbench/utils/workbench-agent-names.ts`) maps every recognized
 * provider to, as the Server's `Provider` list
 * (`crates/agent-observation-protocol/src/report_values/provider.rs`) reports them. A provider
 * added there is added here too. The order is the owner's ranking by use: the seven most used
 * first, the CLIs with models of their own before the general frameworks, then the rest.
 */
export const RECOGNIZED_AGENTS: readonly MessageDescriptor[] = [
	agentObservationMessages.providerClaudeCode,
	agentObservationMessages.providerCodex,
	agentObservationMessages.providerAntigravityCli,
	agentObservationMessages.providerGrok,
	agentObservationMessages.providerOmp,
	agentObservationMessages.providerPi,
	agentObservationMessages.providerOpenCode,
	agentObservationMessages.providerGeminiCli,
	agentObservationMessages.providerGitHubCopilotCli,
	agentObservationMessages.providerCline,
	agentObservationMessages.providerQwenCode,
	agentObservationMessages.providerKilo,
	agentObservationMessages.providerCursor,
	agentObservationMessages.providerQoderCli,
	agentObservationMessages.providerMastracode,
	agentObservationMessages.providerDroid,
	agentObservationMessages.providerKimi,
	agentObservationMessages.providerLetta,
	agentObservationMessages.providerDevin,
	agentObservationMessages.providerHermes,
	agentObservationMessages.providerKiroCli,
	agentObservationMessages.providerAmp,
	agentObservationMessages.providerMaki,
	agentObservationMessages.providerMuse,
	agentObservationMessages.providerAtomCode,
	agentObservationMessages.providerCodeBuddy,
	agentObservationMessages.providerCommandCode,
	agentObservationMessages.providerDevEco,
	agentObservationMessages.providerMimo,
	agentObservationMessages.providerReasonix,
	agentObservationMessages.providerSnow,
	agentObservationMessages.providerMinimaxCode,
	agentObservationMessages.providerMothx,
	agentObservationMessages.providerJcode,
	agentObservationMessages.providerOpenClaw,
	agentObservationMessages.providerPrimeAgent,
];

/** The agents the home page names first, the seven most used, in the same order; the rest fold away. */
export const FEATURED_AGENTS: readonly MessageDescriptor[] = [
	agentObservationMessages.providerClaudeCode,
	agentObservationMessages.providerCodex,
	agentObservationMessages.providerAntigravityCli,
	agentObservationMessages.providerGrok,
	agentObservationMessages.providerOmp,
	agentObservationMessages.providerPi,
	agentObservationMessages.providerOpenCode,
];
