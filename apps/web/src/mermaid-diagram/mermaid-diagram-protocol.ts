/**
 * The colors and type a diagram is drawn in, as the document's theme has them where the diagram
 * shows: every color opaque, as it looks over `background`.
 */
export interface MermaidTheme {
	/** Tells this theme from any other, for the drawings kept of each. */
	readonly key: string;
	readonly dark: boolean;
	/** The application's own type, which labels are measured and drawn in. */
	readonly fontFamily: string;
	/** In pixels. */
	readonly fontSize: number;
	/** What the diagram is drawn on, as its frame shows and its image is copied over. */
	readonly background: string;
	/** A shape's fill, and the fills of the second and third kinds of shape. */
	readonly fill: string;
	readonly fillSecondary: string;
	readonly fillTertiary: string;
	/** A shape's outline, and the outline of a group of shapes. */
	readonly border: string;
	readonly borderSubtle: string;
	/** Lines between shapes and the arrows that end them. */
	readonly line: string;
	readonly text: string;
	/** Colors told apart by hue, for the slices of a pie and a chart's series. */
	readonly series: readonly string[];
	/** The same hues, light enough under text, for the parts of a timeline or a mind map. */
	readonly seriesFills: readonly string[];
	/** The branches of a Git graph. */
	readonly lanes: readonly string[];
}

/** A diagram to draw, in the order the page asks. */
export interface MermaidDrawRequest {
	readonly requestId: number;
	readonly source: string;
	readonly theme: MermaidTheme;
}

/** What the worker says: that it has loaded and can draw, then what each diagram came to. */
export type MermaidWorkerMessage = MermaidDrawResponse | { readonly kind: 'ready' };

/** What drawing a diagram came to. */
export type MermaidDrawResponse =
	| {
			readonly kind: 'drawn';
			readonly requestId: number;
			/** The diagram as SVG, sized at the width and height it was drawn at. */
			readonly svg: string;
			readonly width: number;
			readonly height: number;
	  }
	| {
			readonly kind: 'failed';
			readonly requestId: number;
	  };
