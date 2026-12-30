import type { UsageDimension, UsageMember } from './usage-table';

/** The makers of models, by the words that name their models. */
const MODEL_HUES = {
	chatgpt: 'openai',
	claude: 'anthropic',
	codestral: 'mistral',
	codex: 'openai',
	deepseek: 'deepseek',
	devstral: 'mistral',
	gemini: 'google',
	gemma: 'google',
	glm: 'zai',
	gpt: 'openai',
	grok: 'xai',
	kimi: 'moonshot',
	llama: 'meta',
	magistral: 'mistral',
	mai: 'microsoft',
	minimax: 'minimax',
	mistral: 'mistral',
	moonshot: 'moonshot',
	muse: 'meta',
	nemotron: 'nvidia',
	nova: 'amazon',
	// Before its number: o1, o3 and so on.
	o: 'openai',
	phi: 'microsoft',
	qwen: 'alibaba',
	qwq: 'alibaba',
	titan: 'amazon',
} as const;

/** The Agents by their keys: each has the color of its own mark, which stands beside its name. */
const AGENT_HUES = {
	antigravity: 'google',
	'claude-code': 'anthropic',
	cline: 'cline',
	codex: 'codex',
	gemini: 'gemini',
	'github-copilot': 'github-copilot',
	grok: 'xai',
	kimi: 'kimi',
	omp: 'omp',
	opencode: 'opencode',
	pi: 'pi',
	'qwen-code': 'qwen-code',
} as const;

/** What a part has that nobody made, in the order they are given: as many as a chart names parts. */
const PLAIN_HUES = ['data-1', 'data-2', 'data-3', 'data-4', 'data-5'] as const;

/** A fixed color by its name in the stylesheet. */
export type UsageHue =
	| (typeof AGENT_HUES)[keyof typeof AGENT_HUES]
	| (typeof MODEL_HUES)[keyof typeof MODEL_HUES]
	| (typeof PLAIN_HUES)[number]
	| 'unknown';

const HUE_OF_MODEL: ReadonlyMap<string, UsageHue> = new Map(Object.entries(MODEL_HUES));
const HUE_OF_AGENT: ReadonlyMap<string, UsageHue> = new Map(Object.entries(AGENT_HUES));

/** How a part of the chart looks wherever something stands for it. */
export interface UsageColor {
	/** Its place from the ground up, which a name lights it by; `rest` for the gray of the others. */
	readonly part: number | 'rest';
	readonly hue?: UsageHue;
	/** How many steps it is from the full color towards the canvas; none for a color without steps. */
	readonly step?: number;
}

/** What the parts that are drawn leave. */
export const REST_COLOR: UsageColor = { part: 'rest' };

/** The color of the part at `place` that nobody made; the only one of a chart without parts too. */
export function plainColor(place: number, part: number = place): UsageColor {
	return { hue: PLAIN_HUES[place] ?? 'unknown', part };
}

/** The color of an Agent, by its key. */
export function agentHue(agent: string): UsageHue {
	return HUE_OF_AGENT.get(agent) ?? 'unknown';
}

/** The color of the maker or the Agent behind `member`; null where there is neither. */
export function makerHue(dimension: UsageDimension, member: UsageMember): UsageHue | null {
	switch (dimension) {
		case 'account':
			return agentHue(member.agent ?? '');
		case 'agent':
			return agentHue(member.key);
		case 'model': {
			const words = member.name.toLowerCase().match(/[a-z]+/gu) ?? [];
			return words.map((word) => HUE_OF_MODEL.get(word)).find(Boolean) ?? 'unknown';
		}
		default:
			return null;
	}
}
