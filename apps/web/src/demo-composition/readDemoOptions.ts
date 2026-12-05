/** What the demo page's address chooses; anything it does not name keeps its default. */
export interface DemoOptions {
	/** `ch=3`: the chapter the tour opens at, from 1; the first otherwise. Kept as an index from 0. */
	readonly chapter: number;
	/** `eager=1`: terminals nobody shows keep their screens laid out as their programs change them. */
	readonly keepUnshownScreens: boolean;
	/** `lang=en-US` or `lang=zh-CN`; the browser's language otherwise. */
	readonly language: 'en-US' | 'system' | 'zh-CN';
	/** `paused`: the tour opens at its chapter without playing. */
	readonly paused: boolean;
	/** `theme=dark` or `theme=system`; light otherwise. */
	readonly theme: 'dark' | 'light' | 'system';
}

/** The tour's chapters, which `ch` counts from 1. */
const CHAPTER_COUNT = 5;

export function readDemoOptions(search: string): DemoOptions {
	const parameters = new URLSearchParams(search);
	const language = parameters.get('lang');
	const theme = parameters.get('theme');
	const chapter = Number.parseInt(parameters.get('ch') ?? '', 10);
	return {
		chapter:
			Number.isInteger(chapter) && chapter >= 1 && chapter <= CHAPTER_COUNT ? chapter - 1 : 0,
		keepUnshownScreens: parameters.get('eager') === '1',
		language: language === 'en-US' || language === 'zh-CN' ? language : 'system',
		paused: parameters.has('paused'),
		theme: theme === 'dark' || theme === 'system' ? theme : 'light',
	};
}
