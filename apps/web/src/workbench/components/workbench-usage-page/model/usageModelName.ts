/** How makers write the names of their models, by how an id begins. */
const MAKERS: ReadonlyMap<string, string> = new Map([
	['claude', 'Claude'],
	['deepseek', 'DeepSeek'],
	['gemini', 'Gemini'],
	['glm', 'GLM'],
	['gpt', 'GPT'],
	['grok', 'Grok'],
	['kimi', 'Kimi'],
	['mimo', 'MiMo'],
	['minimax', 'MiniMax'],
	['qwen', 'Qwen'],
]);
/** The makers who join the version to the name with a hyphen. */
const HYPHENATED: ReadonlySet<string> = new Set(['GLM', 'GPT']);

/** A gateway's or a maker's folder before the id, and a date or a size of the prompt behind it. */
const AROUND = /^.*\/|(?:[-@]\d{8}|-\d{4}-\d\d-\d\d)?(?:\[[^\]]*\])?$/gu;

/**
 * The name a person knows a model by, such as “Claude Opus 5.6” for `claude-opus-5-6`; the id itself
 * for a maker whose way of writing is not known.
 */
export function usageModelName(id: string): string {
	const bare = id.replace(AROUND, '');
	const [first = '', ...rest] = bare.split('-');
	const [, begin = '', glued = ''] = /^([a-z]+)(\d[\d.]*)?$/iu.exec(first) ?? [];
	const maker = MAKERS.get(begin.toLowerCase());
	if (maker === undefined) return bare;
	const words = glued === '' ? rest : [glued, ...rest];
	const written = (word: string): string =>
		/\d/u.test(word) ? word.toUpperCase() : `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
	if (maker === 'Claude') {
		// Anthropic's ids write a version as two numbers, once before the family and today behind it.
		const numbers = words.filter((word) => /^\d+$/u.test(word));
		const names = words.filter((word) => !/^\d+$/u.test(word));
		return [maker, ...names.map(written), numbers.join('.')].filter(Boolean).join(' ');
	}
	const [version = '', ...others] = words.map(written);
	const start =
		HYPHENATED.has(maker) && /^\d/u.test(version) ? `${maker}-${version}` : `${maker} ${version}`;
	return [start.trimEnd(), ...others].join(' ');
}
