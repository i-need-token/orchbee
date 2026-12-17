/** VS Code's name for the language whose files have a preview. */
export const MARKDOWN_LANGUAGE_ID = 'markdown';

/** The file name endings VS Code's Markdown language has. */
const EXTENSIONS = [
	'.md',
	'.mkd',
	'.mkdn',
	'.mdwn',
	'.mdown',
	'.markdown',
	'.markdn',
	'.mdtxt',
	'.mdtext',
	'.litcoffee',
	'.ron',
	'.ronn',
	'.workbook',
];

/** The endings among them whose files mostly hold something else: code, data or a notebook. */
const OTHER_CONTENT_EXTENSIONS = ['.litcoffee', '.ron', '.ronn', '.workbook'];

function hasExtension(path: string, extensions: readonly string[]): boolean {
	const lowered = path.toLowerCase();
	return extensions.some((extension) => lowered.endsWith(extension));
}

/** Whether a file's name makes it a Markdown file, without loading the editor's languages. */
export function isMarkdownPath(path: string): boolean {
	return hasExtension(path, EXTENSIONS);
}

/** Whether a file's name makes it a document to read, which its preview shows best. */
export function isMarkdownDocumentPath(path: string): boolean {
	return isMarkdownPath(path) && !hasExtension(path, OTHER_CONTENT_EXTENSIONS);
}
