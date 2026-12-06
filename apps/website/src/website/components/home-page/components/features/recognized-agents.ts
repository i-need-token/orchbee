import { agentObservationMessages, type MessageDescriptor } from '@orchbee/i18n';
import {
	compareAgentsByPopularity,
	WorkbenchAgentStartProviderSchema,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

/**
 * The product's name for each Agent CLI it starts, keyed by the start catalog's provider ids: the
 * provider descriptors of `agentObservationMessages`, as the desktop application's `AGENT_NAMES`
 * (`apps/web/src/workbench/utils/workbench-agent-names.ts`) names the same providers. A provider
 * the catalog adds fails the typecheck here until it is named.
 */
const AGENT_NAMES = {
	amp: agentObservationMessages.providerAmp,
	antigravity: agentObservationMessages.providerAntigravityCli,
	atomcode: agentObservationMessages.providerAtomCode,
	'claude-code': agentObservationMessages.providerClaudeCode,
	cline: agentObservationMessages.providerCline,
	codebuddy: agentObservationMessages.providerCodeBuddy,
	codex: agentObservationMessages.providerCodex,
	'command-code': agentObservationMessages.providerCommandCode,
	cursor: agentObservationMessages.providerCursor,
	deveco: agentObservationMessages.providerDevEco,
	devin: agentObservationMessages.providerDevin,
	droid: agentObservationMessages.providerDroid,
	gemini: agentObservationMessages.providerGeminiCli,
	'github-copilot': agentObservationMessages.providerGitHubCopilotCli,
	grok: agentObservationMessages.providerGrok,
	hermes: agentObservationMessages.providerHermes,
	jcode: agentObservationMessages.providerJcode,
	kilo: agentObservationMessages.providerKilo,
	kimi: agentObservationMessages.providerKimi,
	kiro: agentObservationMessages.providerKiroCli,
	letta: agentObservationMessages.providerLetta,
	maki: agentObservationMessages.providerMaki,
	mastracode: agentObservationMessages.providerMastracode,
	mimo: agentObservationMessages.providerMimo,
	'minimax-code': agentObservationMessages.providerMinimaxCode,
	mothx: agentObservationMessages.providerMothx,
	muse: agentObservationMessages.providerMuse,
	omp: agentObservationMessages.providerOmp,
	openclaw: agentObservationMessages.providerOpenClaw,
	opencode: agentObservationMessages.providerOpenCode,
	pi: agentObservationMessages.providerPi,
	'prime-agent': agentObservationMessages.providerPrimeAgent,
	qodercli: agentObservationMessages.providerQoderCli,
	'qwen-code': agentObservationMessages.providerQwenCode,
	reasonix: agentObservationMessages.providerReasonix,
	snow: agentObservationMessages.providerSnow,
} as const satisfies Record<WorkbenchAgentStartProvider, MessageDescriptor>;

/** How many of the first Agents the home page names before the rest fold away. */
const FEATURED_COUNT = 7;

/**
 * The name a provider sorts by: its product name as the descriptor's English default, which both
 * locales share, or its id.
 */
function productName(provider: WorkbenchAgentStartProvider): string {
	const name = AGENT_NAMES[provider].defaultMessage;
	return typeof name === 'string' ? name : provider;
}

/**
 * The Agent CLIs the product recognizes, by the names the product shows, in the order its own Agent
 * lists take: the product's ranking, `compareAgentsByPopularity`, then the rest A–Z by product name.
 */
export const RECOGNIZED_AGENTS: readonly MessageDescriptor[] =
	WorkbenchAgentStartProviderSchema.options
		.map((providerId) => ({ productName: productName(providerId), providerId }))
		.sort(compareAgentsByPopularity)
		.map(({ providerId }) => AGENT_NAMES[providerId]);

/** The agents the home page names first, the seven most used, in the same order; the rest fold away. */
export const FEATURED_AGENTS: readonly MessageDescriptor[] = RECOGNIZED_AGENTS.slice(
	0,
	FEATURED_COUNT,
);
