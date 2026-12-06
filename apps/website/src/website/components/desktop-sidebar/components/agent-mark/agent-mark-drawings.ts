/** A product mark: its view box, its one path, and how that path is filled. */
export interface AgentMarkDrawing {
	readonly viewBox: string;
	readonly path: string;
	readonly evenOdd: boolean;
	/** The text color, one color, or a linear gradient along a line in the view box's units. */
	readonly paint:
		| { readonly kind: 'text' }
		| { readonly kind: 'color'; readonly color: string }
		| {
				readonly kind: 'gradient';
				readonly line: readonly [x1: string, y1: string, x2: string, y2: string];
				readonly stops: readonly (readonly [offset: string, color: string])[];
		  };
}

// The marks the product's sidebar draws for the Agents the drawings run, by the provider name the
// drawings give them, with the product's view boxes and paints. The product adapted them from Lobe
// Icons; the notice is in THIRD_PARTY_NOTICES.md. A provider missing here is named instead.
export const AGENT_MARK_DRAWINGS: ReadonlyMap<string, AgentMarkDrawing> = new Map<
	string,
	AgentMarkDrawing
>([
	[
		'Claude Code',
		{
			viewBox: '1.33 1.83 21.33 21.33',
			path: 'M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z',
			evenOdd: true,
			paint: { kind: 'color', color: '#D97757' },
		},
	],
	[
		'Codex',
		{
			viewBox: '0.92 0.92 22.15 22.15',
			path: 'M9.064 3.344a4.578 4.578 0 012.285-.312c1 .115 1.891.54 2.673 1.275.01.01.024.017.037.021a.09.09 0 00.043 0 4.55 4.55 0 013.046.275l.047.022.116.057a4.581 4.581 0 012.188 2.399c.209.51.313 1.041.315 1.595a4.24 4.24 0 01-.134 1.223.123.123 0 00.03.115c.594.607.988 1.33 1.183 2.17.289 1.425-.007 2.71-.887 3.854l-.136.166a4.548 4.548 0 01-2.201 1.388.123.123 0 00-.081.076c-.191.551-.383 1.023-.74 1.494-.9 1.187-2.222 1.846-3.711 1.838-1.187-.006-2.239-.44-3.157-1.302a.107.107 0 00-.105-.024c-.388.125-.78.143-1.204.138a4.441 4.441 0 01-1.945-.466 4.544 4.544 0 01-1.61-1.335c-.152-.202-.303-.392-.414-.617a5.81 5.81 0 01-.37-.961 4.582 4.582 0 01-.014-2.298.124.124 0 00.006-.056.085.085 0 00-.027-.048 4.467 4.467 0 01-1.034-1.651 3.896 3.896 0 01-.251-1.192 5.189 5.189 0 01.141-1.6c.337-1.112.982-1.985 1.933-2.618.212-.141.413-.251.601-.33.215-.089.43-.164.646-.227a.098.098 0 00.065-.066 4.51 4.51 0 01.829-1.615 4.535 4.535 0 011.837-1.388zm3.482 10.565a.637.637 0 000 1.272h3.636a.637.637 0 100-1.272h-3.636zM8.462 9.23a.637.637 0 00-1.106.631l1.272 2.224-1.266 2.136a.636.636 0 101.095.649l1.454-2.455a.636.636 0 00.005-.64L8.462 9.23z',
			evenOdd: false,
			paint: {
				kind: 'gradient',
				line: ['12', '3', '12', '21'],
				stops: [
					['0', '#B1A7FF'],
					['.5', '#7A9DFF'],
					['1', '#3941FF'],
				],
			},
		},
	],
	[
		'Antigravity CLI',
		{
			viewBox: '-1.63 -1.56 27.26 27.26',
			path: 'M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z',
			evenOdd: false,
			paint: { kind: 'text' },
		},
	],
	[
		'OpenCode',
		{
			viewBox: '-0.31 -0.31 24.62 24.62',
			path: 'M16 6H8v12h8V6zm4 16H4V2h16v20z',
			evenOdd: true,
			paint: { kind: 'text' },
		},
	],
]);
