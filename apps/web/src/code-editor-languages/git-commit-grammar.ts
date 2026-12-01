import type { languages } from 'monaco-editor/editor/editor.api';

/**
 * The message as VS Code's grammar reads it: each block of lines outside Git's comments starts with a
 * subject, which is too long past 50 characters and more so past 72; a comment names the files of the
 * commit; and what a verbose commit adds from `diff --git` on is a patch.
 */
export const GIT_COMMIT_GRAMMAR: languages.IMonarchLanguage = {
	start: 'root',
	tokenizer: {
		body: [
			[/^#/u, { next: '@pop', token: '@rematch' }],
			[/^diff --git/u, { switchTo: '@patch', token: '' }],
			[/.+/u, ''],
		],
		patch: [
			[/^\+.*$/u, 'markup.inserted'],
			[/^-.*$/u, 'markup.deleted'],
			[/.+/u, ''],
		],
		root: [
			[/^(#\t)((?:modified|renamed):.*)$/u, ['comment.line', 'markup.changed']],
			[/^(#\t)(new file:.*)$/u, ['comment.line', 'markup.inserted']],
			[/^(#\t)(deleted.*)$/u, ['comment.line', 'markup.deleted']],
			// The files of a message Git wrote in another language.
			[/^(#\t)([^:]+)(: *)(.*)$/u, ['comment.line', 'keyword', 'comment.line', 'string']],
			[/^#.*$/u, 'comment.line'],
			[/^diff --git.*$/u, { next: '@patch', token: '' }],
			[
				/^(.{0,50})(.{0,22})(.*)$/u,
				['', 'invalid.deprecated', { next: '@body', token: 'invalid.illegal' }],
			],
		],
	},
	tokenPostfix: '.git-commit',
	unicode: true,
};
