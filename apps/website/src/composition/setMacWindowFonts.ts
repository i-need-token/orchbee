/**
 * The Latin letters, digits and punctuation the faces stand in for. A Mac's own fonts hold every
 * one of them, so a Mac never fetches a face; text beyond them keeps the system's own fonts.
 */
const LATIN =
	'U+0000-00FF, U+0131, U+0152-0153, U+02C6, U+02DA, U+02DC, U+2013-2014, U+2018-201A, U+201C-201E, U+2020-2022, U+2026, U+2030, U+2039-203A, U+2044, U+20AC, U+2122';

/**
 * The faces that stand in for a Mac's fonts, as the demo sets them (apps/web's setMacFonts), from
 * the demo build's `fonts` folder, where the home page's frame fetches them too: Inter for SF Pro
 * in the weights the product sets its text in, and DejaVu Sans Mono for SF Mono and Menlo, taken
 * from the system where it is installed.
 */
const FACES = [
	{ family: 'Orchbee Inter', file: 'Inter-Regular.woff2', local: [], weight: 400 },
	{ family: 'Orchbee Inter', file: 'Inter-Medium.woff2', local: [], weight: 500 },
	{ family: 'Orchbee Inter', file: 'Inter-SemiBold.woff2', local: [], weight: 600 },
	{ family: 'Orchbee Inter', file: 'Inter-Bold.woff2', local: [], weight: 700 },
	{
		family: 'Orchbee DejaVu Sans Mono',
		file: 'DejaVuSansMono.woff2',
		local: ['DejaVu Sans Mono', 'DejaVuSansMono'],
		weight: 400,
	},
	{
		family: 'Orchbee DejaVu Sans Mono',
		file: 'DejaVuSansMono-Bold.woff2',
		local: ['DejaVu Sans Mono Bold', 'DejaVuSansMono-Bold'],
		weight: 700,
	},
] as const;

const LICENSES = ['Inter-OFL.txt', 'DejaVu-LICENSE.txt'] as const;

/**
 * Sets the windows the pages draw as a Mac shows them in a Mac's fonts, for every visitor: the
 * root's `data-system-fonts` gives the product's type a Mac's fonts, and where the visitor's system
 * lacks them, free lookalikes stand in for their Latin text, fetched only as text asks for them.
 * The website's own type keeps its fonts.
 */
export function setMacWindowFonts(document: Document): void {
	document.documentElement.dataset['systemFonts'] = 'mac';
	for (const { family, file, local, weight } of FACES) {
		const source = [
			...local.map((name) => `local("${name}")`),
			`url("/demo/fonts/${file}") format("woff2")`,
		].join(', ');
		document.fonts.add(
			new FontFace(family, source, {
				display: 'block',
				style: 'normal',
				unicodeRange: LATIN,
				weight: String(weight),
			}),
		);
	}
	for (const file of LICENSES) {
		const link = document.createElement('link');
		link.href = `/demo/fonts/${file}`;
		link.rel = 'license';
		document.head.append(link);
	}
}
