import { ORCHBEE_TERMINAL_TEXT_FONT_FAMILY } from '../terminal-presentation';

/**
 * The faces the demo's terminals set their text in: the product's JetBrains Mono, upright and
 * italic, converted losslessly to WOFF2, which a visitor downloads at two-thirds the size. No step
 * of the story draws a symbol that only Symbols Nerd Font holds, so the demo leaves out that face,
 * the largest file it would fetch after the terminal interface; a step that shows one needs the
 * face here again.
 */
const FACES = [
	{
		source: new URL('./terminal-fonts/JetBrainsMono-Variable.woff2', import.meta.url),
		style: 'normal',
	},
	{
		source: new URL('./terminal-fonts/JetBrainsMono-VariableItalic.woff2', import.meta.url),
		style: 'italic',
	},
] as const;

const LICENSE = new URL('./terminal-fonts/JetBrainsMono-OFL.txt', import.meta.url);

/**
 * Registers the demo's terminal faces under the product's family and starts fetching them at once,
 * before any terminal asks for them. Resolves once both have loaded, or failed to.
 */
export function registerDemoTerminalFonts(document: Document): Promise<void> {
	const loads = FACES.map(({ source, style }) => {
		const face = new FontFace(
			ORCHBEE_TERMINAL_TEXT_FONT_FAMILY,
			`url("${source.href}") format("woff2")`,
			{ style, weight: '100 800' },
		);
		document.fonts.add(face);
		return face.load().then(
			() => undefined,
			() => undefined,
		);
	});
	const link = document.createElement('link');
	link.dataset['orchbeeDemoFontLicense'] = 'jetbrains-mono';
	link.href = LICENSE.href;
	link.rel = 'license';
	document.head.append(link);
	return Promise.all(loads).then(() => undefined);
}
