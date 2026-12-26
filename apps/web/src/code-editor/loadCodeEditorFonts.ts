/** The longest the first editor waits for the faces of its text before it shows in the system's own. */
const ARRIVAL_MILLISECONDS = 1000;

/**
 * Fetches `faces`, CSS `font` values of the editors' text. A page registers its faces without
 * fetching them, and one that has shown no terminal yet has fetched none, while Monaco measures a
 * font once, as the first editor shows. Resolves once the faces are there, as one fails, or after
 * `ARRIVAL_MILLISECONDS`: an editor that waits for it measures its text in the face it keeps.
 */
export async function loadCodeEditorFonts(view: Window, faces: readonly string[]): Promise<void> {
	if (faces.length === 0) return;
	const arrival = new Promise<void>((resolve) => {
		view.setTimeout(resolve, ARRIVAL_MILLISECONDS);
	});
	try {
		await Promise.race([Promise.all(faces.map((face) => view.document.fonts.load(face))), arrival]);
	} catch {
		// A face that cannot be fetched leaves the text in the system's own font, which Monaco then
		// measures: the editor loads all the same.
	}
}
