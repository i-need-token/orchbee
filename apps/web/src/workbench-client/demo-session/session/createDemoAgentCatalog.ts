import {
	WorkbenchAgentStartProviderSchema,
	type WorkbenchAgentCatalog,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

/** The Session's Agent catalog as the Workbench reads it, without the revision a reader keeps. */
type DemoAgentCatalog = Omit<WorkbenchAgentCatalog, 'revision'>;

/**
 * Each startable Agent's product name and the command that starts it, with its fixed arguments, as
 * the Server's registry gives them. Product names are not translated.
 */
const AGENTS: Readonly<
	Record<WorkbenchAgentStartProvider, readonly [productName: string, command: string]>
> = {
	pi: ['Pi', 'pi'],
	'claude-code': ['Claude Code', 'claude'],
	codex: ['Codex', 'codex'],
	gemini: ['Gemini CLI', 'gemini'],
	cursor: ['Cursor', 'cursor-agent'],
	devin: ['Devin', 'devin'],
	antigravity: ['Antigravity CLI', 'agy'],
	cline: ['Cline', 'cline'],
	omp: ['OMP', 'omp'],
	mastracode: ['Mastracode', 'mastracode'],
	opencode: ['OpenCode', 'opencode'],
	'github-copilot': ['GitHub Copilot CLI', 'copilot'],
	kimi: ['Kimi', 'kimi'],
	kiro: ['Kiro CLI', 'kiro-cli'],
	droid: ['Droid', 'droid'],
	amp: ['Amp', 'amp'],
	grok: ['Grok', 'grok'],
	hermes: ['Hermes', 'hermes'],
	kilo: ['Kilo', 'kilo'],
	qodercli: ['Qoder CLI', 'qoder'],
	'qwen-code': ['Qwen Code', 'qwen'],
	letta: ['Letta', 'letta'],
	maki: ['Maki', 'maki'],
	muse: ['Muse', 'muse'],
	atomcode: ['AtomCode', 'atomcode'],
	codebuddy: ['CodeBuddy Code', 'codebuddy'],
	'command-code': ['Command Code', 'command-code'],
	deveco: ['DevEco Code', 'deveco'],
	mimo: ['MiMo Code', 'mimo'],
	reasonix: ['Reasonix', 'reasonix'],
	snow: ['Snow CLI', 'snow'],
	'minimax-code': ['MiniMax Code', 'mcode'],
	mothx: ['MothX', 'mothx'],
	jcode: ['J-Code', 'jcode'],
	openclaw: ['OpenClaw', 'openclaw chat'],
	'prime-agent': ['Prime Agent', 'prime-agent'],
	doubao: ['Doubao CLI', 'doubao'],
};

/**
 * The simulated machine's Agent catalog after its lookup: one row for every Agent the Server can
 * start, in the catalog's order, of which the `installed` ones were found and the rest were not.
 */
export function createDemoAgentCatalog(
	installed: ReadonlySet<WorkbenchAgentStartProvider>,
	recent: readonly WorkbenchAgentStartProvider[],
): DemoAgentCatalog {
	return {
		agents: WorkbenchAgentStartProviderSchema.options.map((providerId) => {
			const [productName, command] = AGENTS[providerId];
			const state = installed.has(providerId) ? 'found' : 'not-found';
			return { command, productName, providerId, state };
		}),
		lookup: { checkedAt: Date.now(), status: 'complete' },
		recent,
		startable: true,
	};
}
