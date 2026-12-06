import type { ActivationContext } from '../../../../activation';
import { applyTerminalTheme } from '../../../terminal-text/applyTerminalTheme';

// Gives each drawn window in a feature row the terminal theme it carries.
export function activateFeatures({ document }: ActivationContext): void {
	for (const window of document.querySelectorAll<HTMLElement>(
		'[data-feature] [data-terminal-theme]',
	))
		applyTerminalTheme(window, window);
}
