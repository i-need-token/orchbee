import { getOrchbeeTextDirection, type OrchbeeLocale } from '@orchbee/i18n';
import { orchbeeTerminalColorTheme, terminalColorThemeAnsi } from '@orchbee/terminal';

import { showTerminalPalette } from '../terminal-settings';

export type PreviewTheme = 'dark' | 'light';

/** How wide the conversation stands: a phone's width, a narrow panel's, its column's, or the page's. */
export type PreviewWidth = 320 | 480 | 760 | 'full';

export interface PreviewSettingsState {
	/** Whether the conversation is hidden, as in a Tab that is not in front. */
	readonly hidden: boolean;
	readonly internalSteps: boolean;
	readonly locale: OrchbeeLocale;
	readonly theme: PreviewTheme;
	/** Whether the conversation shows as on a touch screen, which has no hover. */
	readonly touch: boolean;
	readonly width: PreviewWidth;
}

/** The page's switches; the page's root element follows the language and theme they choose. */
export class PreviewSettings {
	readonly #root: HTMLElement;
	readonly #listeners = new Set<() => void>();
	#state: PreviewSettingsState;

	constructor(root: HTMLElement, initial: PreviewSettingsState) {
		this.#root = root;
		this.#state = initial;
		this.#apply();
	}

	readonly state = (): PreviewSettingsState => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	change(change: Partial<PreviewSettingsState>): void {
		this.#state = { ...this.#state, ...change };
		this.#apply();
		for (const listener of this.#listeners) listener();
	}

	#apply(): void {
		const { locale, theme } = this.#state;
		this.#root.lang = locale;
		this.#root.dir = getOrchbeeTextDirection(locale);
		this.#root.dataset['theme'] = theme;
		showTerminalPalette(this.#root.style, terminalColorThemeAnsi(orchbeeTerminalColorTheme(theme)));
	}
}
