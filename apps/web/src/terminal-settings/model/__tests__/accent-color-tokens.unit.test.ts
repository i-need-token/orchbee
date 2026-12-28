import { readFileSync } from 'node:fs';

import { ACCENT_COLORS, accentColorTokens } from '@orchbee/design-tokens/accent-color';
import { channels, contrast, luminance } from '@orchbee/design-tokens/color-math';
import { terminalColorThemes, type TerminalColorTheme } from '@orchbee/terminal';
import { describe, expect, it } from 'vitest';

const TOKENS = new URL('../../../../../../packages/design-tokens/src/', import.meta.url);

function hex(packed: number): string {
	return `#${packed.toString(16).padStart(6, '0')}`;
}

function between(one: string, other: string): number {
	return contrast(luminance(channels(one)), luminance(channels(other)));
}

/** `oklch(L% 0 none)`, as the registry writes its neutrals, in the gray a screen shows. */
function grayHex(value: string): string {
	const lightness = Number(/^oklch\(([\d.]+)% 0 none\)$/u.exec(value)?.[1]) / 100;
	const gray = Math.round((1.055 * lightness ** (3 / 2.4) - 0.055) * 255);
	return `#${gray.toString(16).padStart(2, '0').repeat(3)}`;
}

/** The color a token of the first rule with `selector` comes to, through every reference. */
function declared(css: string, selector: string, token: string): string {
	const rule = css.slice(css.indexOf(`${selector} {`));
	let value = `var(${token})`;
	for (let name = token; value === `var(${name})`;) {
		const declaration = new RegExp(`^\\s*${name}:\\s*([^;]+);`, 'mu');
		value = (declaration.exec(rule) ?? declaration.exec(css))?.[1] ?? '';
		name = /^var\((.+)\)$/u.exec(value)?.[1] ?? '';
	}
	return value.startsWith('oklch') ? grayHex(value) : value;
}

describe('accentColorTokens', () => {
	it('makes every ready color readable on every theme', () => {
		const unread = terminalColorThemes.flatMap((theme) => {
			const { ground, others, panel, raised } = theme.window;
			const places = [ground, panel, raised, ...others].map(hex);
			return ACCENT_COLORS.flatMap(({ color, id }) => {
				const tokens = accentColorTokens(color, theme);
				const fill = tokens['--ob-sys-color-action-primary'];
				const least = [
					['fill', 3, ...places.map((place) => between(fill, place))],
					['label', 4.5, between(fill, tokens['--ob-sys-color-action-primary-text'])],
					[
						'line',
						3,
						...places.map((place) => between(tokens['--ob-sys-color-border-focus'], place)),
					],
					[
						'link',
						4.5,
						...places.map((place) => between(tokens['--ob-sys-color-text-link'], place)),
					],
				] as const;
				return least
					.filter(([, floor, ...ratios]) => ratios.some((ratio) => ratio < floor))
					.map(([role]) => `${id} ${role} on ${theme.id}`);
			});
		});
		expect(unread).toEqual([]);
	});

	it("fills an action as Orchbee's own themes fill it with the color they bring along", () => {
		const css = readFileSync(new URL('color-themes.generated.css', TOKENS), 'utf8');
		const own = terminalColorThemes.filter(
			({ family, group }) => group !== 'classic' && family !== 'orchbee',
		);
		const declaredTokens = (theme: TerminalColorTheme): readonly string[] =>
			['--ob-sys-color-action-primary', '--ob-sys-color-action-primary-text'].map((token) =>
				declared(css, `[data-theme='${theme.polarity}'][data-color-theme='${theme.id}']`, token),
			);
		const chosen = (theme: TerminalColorTheme): readonly string[] => {
			const [fill = ''] = declaredTokens(theme);
			const tokens = accentColorTokens(fill, theme);
			return [
				tokens['--ob-sys-color-action-primary'],
				tokens['--ob-sys-color-action-primary-text'],
			];
		};
		expect(own).not.toHaveLength(0);
		expect(own.map(chosen)).toEqual(own.map(declaredTokens));
	});

	it('knows what the window paints under the Orchbee pair, whose colors tokens.css writes', () => {
		const css = readFileSync(new URL('tokens.css', TOKENS), 'utf8');
		const pair = terminalColorThemes.filter(({ family }) => family === 'orchbee');
		const painted = pair.map(({ polarity }) => {
			const color = (token: string): string => declared(css, `[data-theme='${polarity}']`, token);
			return {
				ground: color('--ob-sys-color-surface-ground'),
				// Light text is a wash of its ink, so the ink itself is read.
				ink: color(
					polarity === 'dark' ? '--ob-sys-color-text-primary' : '--ob-ref-color-orchbee-light-text',
				),
				panel: color('--ob-sys-color-surface-canvas'),
				raised: color('--ob-sys-color-surface-overlay'),
			};
		});
		expect(pair).toHaveLength(2);
		expect(painted).toEqual(
			pair.map(({ window }) => ({
				ground: hex(window.ground),
				ink: hex(window.ink),
				panel: hex(window.panel),
				raised: hex(window.raised),
			})),
		);
	});
});
