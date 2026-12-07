import { codeEditorTextStyle } from '../code-editor';

/** The free face that stands in for a Mac's interface font, SF Pro: Inter. */
const SANS_LOOKALIKE = 'Orchbee Inter';

/** The free face that stands in for a Mac's monospaced fonts, SF Mono and Menlo: DejaVu Sans Mono. */
const MONO_LOOKALIKE = 'Orchbee DejaVu Sans Mono';

/**
 * The Latin letters, digits and punctuation the faces stand in for. A Mac's own fonts hold every
 * one of them, so a Mac never fetches a face; text beyond them keeps the system's own fonts.
 */
const LATIN =
	'U+0000-00FF, U+0131, U+0152-0153, U+02C6, U+02DA, U+02DC, U+2013-2014, U+2018-201A, U+201C-201E, U+2020-2022, U+2026, U+2030, U+2039-203A, U+2044, U+20AC, U+2122';

/** The longest the first view waits for the faces before it shows. */
const WAIT_MILLISECONDS = 3_000;

interface LookalikeFace {
	readonly family: string;
	/** Its file in the demo's `fonts` folder. */
	readonly file: string;
	/** The names a system that has the face installed knows it by, which it then takes from there. */
	readonly local: readonly string[];
	/** Whether the first view waits for it on a system that lacks a Mac's fonts. */
	readonly first: boolean;
	readonly weight: number;
}

/**
 * The weights the product sets its text in, upright: a Mac slants its own for italics, and so does
 * the browser for these.
 */
const FACES: readonly LookalikeFace[] = [
	{ family: SANS_LOOKALIKE, file: 'Inter-Regular.woff2', first: true, local: [], weight: 400 },
	{ family: SANS_LOOKALIKE, file: 'Inter-Medium.woff2', first: true, local: [], weight: 500 },
	{ family: SANS_LOOKALIKE, file: 'Inter-SemiBold.woff2', first: true, local: [], weight: 600 },
	{ family: SANS_LOOKALIKE, file: 'Inter-Bold.woff2', first: false, local: [], weight: 700 },
	{
		family: MONO_LOOKALIKE,
		file: 'DejaVuSansMono.woff2',
		first: true,
		local: ['DejaVu Sans Mono', 'DejaVuSansMono'],
		weight: 400,
	},
	{
		family: MONO_LOOKALIKE,
		file: 'DejaVuSansMono-Bold.woff2',
		first: false,
		local: ['DejaVu Sans Mono Bold', 'DejaVuSansMono-Bold'],
		weight: 700,
	},
];

/** The faces' licences, which the `fonts` folder carries beside them. */
const LICENSES = [
	{ file: 'Inter-OFL.txt', id: 'inter' },
	{ file: 'DejaVu-LICENSE.txt', id: 'dejavu' },
] as const;

function nextFrame(view: Window): Promise<void> {
	return new Promise((resolve) => {
		view.requestAnimationFrame(() => resolve());
	});
}

/**
 * Waits until the first view's text has its faces: on a system that lacks a Mac's fonts, the ones
 * it asked for and those the tour shows soon after, for `WAIT_MILLISECONDS` at most.
 */
async function arrive(
	view: Window,
	faces: readonly { readonly face: FontFace; readonly first: boolean }[],
): Promise<void> {
	// Two frames on, the first view has laid its text out and asked for the faces it needs.
	await nextFrame(view);
	await nextFrame(view);
	const lacking = faces.some(({ face }) => face.status !== 'unloaded');
	const loads = faces
		.filter(({ face, first }) => face.status !== 'unloaded' || (lacking && first))
		.map(({ face }) =>
			face.load().then(
				() => undefined,
				() => undefined,
			),
		);
	await Promise.race([
		Promise.all(loads),
		new Promise<void>((resolve) => {
			view.setTimeout(resolve, WAIT_MILLISECONDS);
		}),
	]);
}

/**
 * Sets the demo's text as a Mac sets it, for every visitor: the root's `data-system-fonts` gives the
 * product's type a Mac's fonts, Tailwind's own font families follow them, and the code editor takes
 * a Mac's. Where the visitor's system lacks those fonts, free lookalikes stand in for their Latin
 * text, fetched from the demo's `fonts` folder only as text asks for them. Returns what resolves
 * once the first view's text has its faces, so none of it changes face as it shows.
 */
export function setMacFonts(view: Window): () => Promise<void> {
	const { document } = view;
	const root = document.documentElement;
	root.dataset['systemFonts'] = 'mac';
	root.style.setProperty('--font-sans', 'var(--ob-sys-font-family-sans)');
	root.style.setProperty('--font-mono', 'var(--ob-sys-font-family-mono)');
	codeEditorTextStyle.setMac(MONO_LOOKALIKE);
	const faces = FACES.map(({ family, file, first, local, weight }) => {
		const source = [
			...local.map((name) => `local("${name}")`),
			`url("${new URL(`fonts/${file}`, document.baseURI).href}") format("woff2")`,
		].join(', ');
		const face = new FontFace(family, source, {
			display: 'block',
			style: 'normal',
			unicodeRange: LATIN,
			weight: String(weight),
		});
		document.fonts.add(face);
		return { face, first };
	});
	for (const license of LICENSES) {
		const link = document.createElement('link');
		link.dataset['orchbeeDemoFontLicense'] = license.id;
		link.href = new URL(`fonts/${license.file}`, document.baseURI).href;
		link.rel = 'license';
		document.head.append(link);
	}
	let arrival: Promise<void> | null = null;
	return () => {
		arrival ??= arrive(view, faces);
		return arrival;
	};
}
