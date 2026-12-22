import { ORCHBEE_LOCALES, type OrchbeeLocale } from '@orchbee/i18n';

/** What the demo page's address chooses; anything it does not name keeps its default. */
export interface DemoOptions {
	/** `eager=1`: terminals nobody shows keep their screens laid out as their programs change them. */
	readonly keepUnshownScreens: boolean;
	/** `lang=` one of the shipped locales, such as `zh-CN`; the browser's language otherwise. */
	readonly language: OrchbeeLocale | 'system';
	/** `paused`: the tour stands at its step without moving on. */
	readonly paused: boolean;
	/** `step=3`: the step the tour opens at, which the story's own count bounds; its start otherwise. */
	readonly step: number | null;
	/** `theme=dark` or `theme=system`; light otherwise. */
	readonly theme: 'dark' | 'light' | 'system';
}

/** The furthest step an address may name. */
const STEP_LIMIT = 99;

export function readDemoOptions(search: string): DemoOptions {
	const parameters = new URLSearchParams(search);
	const language = parameters.get('lang');
	const theme = parameters.get('theme');
	const step = Number(parameters.get('step') ?? Number.NaN);
	return {
		keepUnshownScreens: parameters.get('eager') === '1',
		language: ORCHBEE_LOCALES.find((locale) => locale === language) ?? 'system',
		paused: parameters.has('paused'),
		step: Number.isInteger(step) && step >= 0 && step <= STEP_LIMIT ? step : null,
		theme: theme === 'dark' || theme === 'system' ? theme : 'light',
	};
}
