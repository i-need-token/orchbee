/**
 * The `#rrggbb` an element's background is shown in: a theme's token may be written in any CSS
 * color space, and only the screen says which color that is. Null where nothing can be drawn.
 */
export function shownColor(element: HTMLElement): string | null {
	const context = document.createElement('canvas').getContext('2d');
	if (context === null) return null;
	context.fillStyle = getComputedStyle(element).backgroundColor;
	context.fillRect(0, 0, 1, 1);
	const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
	return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/** The `#rrggbb` a CSS color, such as a theme's token, is shown in at this moment. */
export function shownCssColor(color: string): string | null {
	const probe = document.createElement('span');
	probe.style.background = color;
	document.body.append(probe);
	const shown = shownColor(probe);
	probe.remove();
	return shown;
}
