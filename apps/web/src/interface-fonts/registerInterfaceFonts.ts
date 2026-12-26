/**
 * The family the type tokens name for Latin interface text where a system has no Mac's fonts:
 * Inter, under a name of the interface's own, so a page that serves Inter for something else, as
 * the website does for the windows it draws, keeps its own type.
 */
const INTERFACE_FONT_FAMILY = 'Orchbee Interface';

/**
 * The Latin letters, digits and punctuation the faces are cut to. Text beyond them keeps the
 * system's own fonts.
 */
const LATIN =
	'U+0000-00FF, U+0131, U+0152-0153, U+02C6, U+02DA, U+02DC, U+2013-2014, U+2018-201A, U+201C-201E, U+2020-2022, U+2026, U+2030, U+2039-203A, U+2044, U+20AC, U+2122';

/** The longest a first view waits for its faces before it shows in the system's own. */
const ARRIVAL_MILLISECONDS = 1_000;

/**
 * The weights the interface sets its text in, upright; the browser slants them for italics. The
 * first view waits for the ones it sets ordinary text in.
 */
const interfaceFontFaces = [
	{
		first: true,
		source: new URL('../../../../resources/fonts/Inter-Regular.woff2', import.meta.url),
		weight: '400',
	},
	{
		first: true,
		source: new URL('../../../../resources/fonts/Inter-Medium.woff2', import.meta.url),
		weight: '500',
	},
	{
		first: true,
		source: new URL('../../../../resources/fonts/Inter-SemiBold.woff2', import.meta.url),
		weight: '600',
	},
	{
		first: false,
		source: new URL('../../../../resources/fonts/Inter-Bold.woff2', import.meta.url),
		weight: '700',
	},
] as const;

const interfaceFontLicense = {
	id: 'inter',
	source: new URL('../../../../resources/fonts/Inter-OFL.txt', import.meta.url),
} as const;

/**
 * Gives a document the interface's own Latin face, with its licence. A system with a Mac's fonts
 * sets its text in those and never fetches the face. Elsewhere the returned promise resolves once
 * the faces of ordinary text are there, or after `ARRIVAL_MILLISECONDS`: a first view that waits
 * for it measures and shows its text in the face it keeps.
 */
export function registerInterfaceFonts(view: Window, systemHasMacFonts: boolean): Promise<void> {
	const { document } = view;
	const faces = interfaceFontFaces.map(({ first, source, weight }) => {
		const face = new FontFace(INTERFACE_FONT_FAMILY, `url("${source.href}") format("woff2")`, {
			display: 'block',
			style: 'normal',
			unicodeRange: LATIN,
			weight,
		});
		document.fonts.add(face);
		return { face, first };
	});
	if (
		document.head.querySelector(
			`link[data-orchbee-interface-font-license="${interfaceFontLicense.id}"]`,
		) === null
	) {
		const link = document.createElement('link');
		link.dataset['orchbeeInterfaceFontLicense'] = interfaceFontLicense.id;
		link.href = interfaceFontLicense.source.href;
		link.rel = 'license';
		document.head.append(link);
	}
	if (systemHasMacFonts) return Promise.resolve();
	const loads = faces
		.filter(({ first }) => first)
		.map(({ face }) =>
			face.load().then(
				() => undefined,
				() => undefined,
			),
		);
	return Promise.race([
		Promise.all(loads).then(() => undefined),
		new Promise<void>((resolve) => {
			view.setTimeout(resolve, ARRIVAL_MILLISECONDS);
		}),
	]);
}
