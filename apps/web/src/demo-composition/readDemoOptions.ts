/** What the demo page's address chooses; anything it does not name keeps its default. */
export interface DemoOptions {
	/** `eager=1`: terminals nobody shows keep their screens laid out as their programs change them. */
	readonly keepUnshownScreens: boolean;
	/** `lang=en-US` or `lang=zh-CN`; the browser's language otherwise. */
	readonly language: 'en-US' | 'system' | 'zh-CN';
	/** `theme=dark` or `theme=system`; light otherwise. */
	readonly theme: 'dark' | 'light' | 'system';
}

export function readDemoOptions(search: string): DemoOptions {
	const parameters = new URLSearchParams(search);
	const language = parameters.get('lang');
	const theme = parameters.get('theme');
	return {
		keepUnshownScreens: parameters.get('eager') === '1',
		language: language === 'en-US' || language === 'zh-CN' ? language : 'system',
		theme: theme === 'dark' || theme === 'system' ? theme : 'light',
	};
}
