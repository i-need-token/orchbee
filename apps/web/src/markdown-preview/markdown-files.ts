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

/** Whether a file's name makes it a Markdown file, without loading the editor's languages. */
export function isMarkdownPath(path: string): boolean {
	const lowered = path.toLowerCase();
	return EXTENSIONS.some((extension) => lowered.endsWith(extension));
}
