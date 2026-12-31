import { createMermaid, type InitializeConfig } from 'mermaid';

import type {
	MermaidDrawRequest,
	MermaidDrawResponse,
	MermaidTheme,
	MermaidWorkerMessage,
} from './mermaid-diagram-protocol';
import { asciiName, sankeyInAscii } from './sankey-ascii';

/** The longest text that is drawn, as Mermaid limits it. */
const SOURCE_LENGTH = 50_000;
/** The longest font list Mermaid writes; it draws in its own type for a longer one. */
const FONT_LIST_LENGTH = 200;
/** A font name Mermaid writes: letters, digits, spaces, quotes, `_`, `.` and `-`. */
const FONT_NAME = /^[\p{L}\p{N}\s'"_.-]+$/u;
/** The start tag of the drawing's root, its attribute values quoted. */
const ROOT = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/u;
/** A width or height the root states. */
const ROOT_SIZE = /\s(?:height|width)=(?:"[^"]*"|'[^']*')/gu;
/** How many colors Mermaid's numbered palettes hold, its Git palettes, and the tints of its series. */
const PALETTE_SLOTS = 12;
const GIT_SLOTS = 8;
const SERIES_TINTS = 8;
/** How much larger than its labels a chart's title is drawn. */
const TITLE_STEP = 2;
/**
 * How large a chart is drawn: near the width of a message in a Panel beside others, so that its
 * labels keep their size there, where Mermaid's own size would shrink them to two thirds.
 */
const CHART = { height: 320, width: 560 };
/** An axis without the marks its labels make plain, and the space between the two. */
const QUIET_AXIS = { axisLineWidth: 1, labelPadding: 8, showTick: false };
/** The size of the numbers along a chart's values, a dozen of which stand close together. */
const VALUE_FONT_SIZE = 12;

const mermaid = createMermaid();
// Text in a diagram can change none of these. Its links lead nowhere, and it names no image or
// font that a viewer of the drawing would load.
mermaid.initialize({
	linkSchemes: [],
	// The text is measured as it was written, which a Sankey diagram's names in ASCII outgrow.
	maxTextSize: Infinity,
	output: { cssVariables: false },
	securityLevel: 'strict',
});

/** As much of `family` as Mermaid writes, whole names from its start. */
function fontList(family: string): string {
	let list = '';
	for (const name of family.split(',').map((part) => part.trim())) {
		if (!FONT_NAME.test(name)) continue;
		const longer = list === '' ? name : `${list}, ${name}`;
		if (longer.length > FONT_LIST_LENGTH) break;
		list = longer;
	}
	return list;
}

/** `colors` over and over, to fill `slots`. */
function palette(colors: readonly string[], slots: number): string[] {
	return Array.from({ length: slots }, (_, index) => colors[index % colors.length] ?? '');
}

/** How bright a `#rrggbb` color is, as WCAG measures contrast. */
function luminance(color: string): number {
	const channel = (start: number): number => {
		const value = Number.parseInt(color.slice(start, start + 2), 16) / 255;
		return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** The contrast between two colors, at least 1. */
function contrast(one: string, other: string): number {
	const [first, second] = [luminance(one), luminance(other)];
	return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** Of `inks`, the one that reads best on all of `colors`: whose least contrast with them is most. */
function inkOn(colors: readonly string[], inks: readonly [string, string]): string {
	const least = (ink: string): number => Math.min(...colors.map((color) => contrast(ink, color)));
	return least(inks[0]) >= least(inks[1]) ? inks[0] : inks[1];
}

/** Mermaid's base theme in the application's colors and type. */
function themeConfig(theme: MermaidTheme): InitializeConfig {
	const fontFamily = fontList(theme.fontFamily);
	const { background, border, borderSubtle, fill, fillSecondary, fillTertiary, line, text } = theme;
	const inks: readonly [string, string] = [text, background];
	return {
		darkMode: theme.dark,
		fontFamily,
		fontSize: theme.fontSize,
		sankey: CHART,
		theme: 'base',
		themeVariables: {
			actorBkg: fill,
			actorBorder: border,
			arrowheadColor: line,
			background,
			// Without palettes of their own, the boxes of every kind of diagram share one color, as a
			// flowchart's do; only the parts colors tell apart take the series.
			cScale: palette(theme.seriesFills, PALETTE_SLOTS),
			cScaleInv: palette(theme.series, PALETTE_SLOTS),
			cScaleLabel: palette([text], PALETTE_SLOTS),
			clusterBkg: fillTertiary,
			clusterBorder: borderSubtle,
			darkMode: theme.dark,
			defaultLinkColor: line,
			edgeLabelBackground: background,
			fontFamily,
			fontSize: `${theme.fontSize}px`,
			git: palette(theme.lanes, GIT_SLOTS),
			gitBranchLabel: palette(
				theme.lanes.map((lane) => inkOn([lane], inks)),
				GIT_SLOTS,
			),
			gitInv: palette(theme.seriesFills, GIT_SLOTS),
			headingTextColor: text,
			lineColor: line,
			mainBkg: fill,
			nodeBorder: border,
			nodeTextColor: text,
			noteBkgColor: fillSecondary,
			noteBorderColor: borderSubtle,
			noteTextColor: text,
			// Slices part with the color they are drawn on, rather than Mermaid's black.
			pieLegendTextSize: theme.fontSize,
			pieOuterStrokeColor: background,
			pieSectionTextSize: theme.fontSize,
			pieStrokeColor: background,
			pieTitleTextSize: theme.fontSize + TITLE_STEP,
			plotColorArray: theme.series,
			primaryBorderColor: border,
			primaryColor: fill,
			primaryTextColor: text,
			scaleLabelColor: text,
			secondaryBorderColor: border,
			secondaryColor: fillSecondary,
			secondaryTextColor: text,
			seriesColorArray: [
				...palette(theme.series, PALETTE_SLOTS),
				...palette(theme.seriesFills, SERIES_TINTS),
			],
			seriesTextColor: inkOn(theme.series, inks),
			tertiaryBorderColor: borderSubtle,
			tertiaryColor: fillTertiary,
			tertiaryTextColor: text,
			textColor: text,
			titleColor: text,
		},
		xyChart: {
			...CHART,
			// Each bar says its value, above it, where the eye already is.
			showDataLabel: true,
			showDataLabelOutsideBar: true,
			xAxis: QUIET_AXIS,
			yAxis: { ...QUIET_AXIS, labelFontSize: VALUE_FONT_SIZE, showAxisLine: false },
		},
	};
}

/**
 * The drawing with its root sized as it was drawn, rather than as wide as where it shows, so that
 * an image of it has a size of its own; null for a drawing without a root.
 */
function sized(svg: string, width: number, height: number): string | null {
	const root = ROOT.exec(svg);
	if (root === null) return null;
	const start = root[0].replace(ROOT_SIZE, '');
	return (
		svg.slice(0, root.index) +
		`<svg width="${String(width)}" height="${String(height)}"${start.slice('<svg'.length)}` +
		svg.slice(root.index + root[0].length)
	);
}

/** The colors a Sankey diagram's settings give its nodes, by the names its rows have in ASCII. */
async function sankeyNodeColors(text: string): Promise<Record<string, string>> {
	const { nodeColors } = (await mermaid.parse(text)).config.sankey ?? {};
	return Object.fromEntries(
		Object.entries(nodeColors ?? {}).map(([name, color]) => [asciiName(name), color]),
	);
}

async function draw({
	requestId,
	source,
	theme,
}: MermaidDrawRequest): Promise<MermaidDrawResponse> {
	if (source.length > SOURCE_LENGTH) return { kind: 'failed', requestId };
	try {
		const config = themeConfig(theme);
		const text = mermaid.detectType(source) === 'sankey' ? sankeyInAscii(source) : source;
		if (text !== source) {
			config.sankey = { ...config.sankey, nodeColors: await sankeyNodeColors(text) };
		}
		const drawn = await mermaid.render('diagram', text, {
			config,
			// An icon or a layout that is not there draws as a placeholder.
			placeholders: true,
		});
		const svg = sized(drawn.svg, drawn.width, drawn.height);
		if (svg === null) return { kind: 'failed', requestId };
		return { height: drawn.height, kind: 'drawn', requestId, svg, width: drawn.width };
	} catch {
		// Mermaid's error says where the text went wrong; the code block shows the text itself.
		return { kind: 'failed', requestId };
	}
}

function post(message: MermaidWorkerMessage): void {
	globalThis.postMessage(message);
}

// The page that starts this worker is the only sender, so its messages carry the protocol's shape.
globalThis.addEventListener('message', (event: MessageEvent<MermaidDrawRequest>) => {
	void draw(event.data).then(post);
});
post({ kind: 'ready' });
