/** How a made-up picture is laid out: a page with a header, a list and a total. */
const WIDTH = 720;
const HEIGHT = 450;

/**
 * A picture drawn for a file a scenario names, as the page reads no files: a made-up page, in a hue
 * of its own for each path; null for a file the scenario says is gone.
 */
export async function drawnPicture(view: Window, path: string): Promise<Blob | null> {
	if (path.includes('gone')) return null;
	const canvas = view.document.createElement('canvas');
	canvas.width = WIDTH;
	canvas.height = HEIGHT;
	const context = canvas.getContext('2d');
	if (context === null) return null;
	let hue = 0;
	for (const character of path) hue = (hue * 31 + (character.codePointAt(0) ?? 0)) % 360;
	const block = (color: string, x: number, y: number, width: number, height: number): void => {
		context.fillStyle = color;
		context.fillRect(x, y, width, height);
	};
	block(`hsl(${String(hue)} 45% 96%)`, 0, 0, WIDTH, HEIGHT);
	block(`hsl(${String(hue)} 55% 45%)`, 0, 0, WIDTH, 64);
	for (let row = 0; row < 4; row += 1) {
		block(`hsl(${String(hue)} 25% 84%)`, 48, 104 + row * 64, 420 - row * 48, 24);
		block(`hsl(${String(hue)} 25% 70%)`, 584, 104 + row * 64, 88, 24);
	}
	block(`hsl(${String(hue)} 55% 45%)`, 536, 372, 136, 32);
	return new Promise((resolve) => {
		canvas.toBlob(resolve, 'image/png');
	});
}
