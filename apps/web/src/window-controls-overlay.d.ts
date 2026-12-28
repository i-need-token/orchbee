/** The Window Controls Overlay API, which TypeScript's DOM library leaves out. */
interface Navigator {
	readonly windowControlsOverlay?: {
		/** What the system's own buttons leave the page of its title row. */
		readonly getTitlebarAreaRect: () => DOMRect;
	};
}
