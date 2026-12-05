import type { DemoSceneChoice } from '../workbench-client';

/** The many-Agent scene's Agents when the address names no number. */
const DEFAULT_SWARM_AGENTS = 100;
const MAXIMUM_SWARM_AGENTS = 400;

/** What the demo page's address chooses; anything it does not name keeps its default. */
export interface DemoOptions {
	/** `eager=1`: terminals nobody shows keep their screens laid out as their programs change them. */
	readonly keepUnshownScreens: boolean;
	/** `lang=en-US` or `lang=zh-CN`; the browser's language otherwise. */
	readonly language: 'en-US' | 'system' | 'zh-CN';
	/** `scene=swarm`, with `agents=<count>` Agents in all; the first chapter otherwise. */
	readonly scene: DemoSceneChoice;
	/** `theme=dark` or `theme=system`; light otherwise. */
	readonly theme: 'dark' | 'light' | 'system';
}

export function readDemoOptions(search: string): DemoOptions {
	const parameters = new URLSearchParams(search);
	const agents = Number.parseInt(parameters.get('agents') ?? '', 10);
	const language = parameters.get('lang');
	const theme = parameters.get('theme');
	return {
		keepUnshownScreens: parameters.get('eager') === '1',
		language: language === 'en-US' || language === 'zh-CN' ? language : 'system',
		scene:
			parameters.get('scene') === 'swarm'
				? {
						agents: Number.isFinite(agents)
							? Math.min(MAXIMUM_SWARM_AGENTS, Math.max(1, agents))
							: DEFAULT_SWARM_AGENTS,
						kind: 'swarm',
					}
				: { kind: 'chapter-one' },
		theme: theme === 'dark' || theme === 'system' ? theme : 'light',
	};
}
