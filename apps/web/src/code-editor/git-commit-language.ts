import type { languages } from './monaco-entry';

type LanguageRegistration = Pick<
	typeof languages,
	'register' | 'setLanguageConfiguration' | 'setMonarchTokensProvider'
>;

/** VS Code's language for the message file Git hands its editor. */
export const GIT_COMMIT_LANGUAGE_ID = 'git-commit';

/**
 * The message as VS Code's grammar reads it: each block of lines outside Git's comments starts with a
 * subject, which is too long past 50 characters and more so past 72; a comment names the files of the
 * commit; and what a verbose commit adds from `diff --git` on is a patch.
 */
const GIT_COMMIT_TOKENS: languages.IMonarchLanguage = {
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

/** VS Code's language configuration: brackets, `#` comments and the pairs it closes. */
const GIT_COMMIT_CONFIGURATION: languages.LanguageConfiguration = {
	autoClosingPairs: [
		{ close: '}', open: '{' },
		{ close: ']', open: '[' },
		{ close: ')', open: '(' },
		{ close: "'", notIn: ['string', 'comment'], open: "'" },
		{ close: '"', notIn: ['string'], open: '"' },
		{ close: '`', notIn: ['string', 'comment'], open: '`' },
		{ close: ' */', notIn: ['string'], open: '/**' },
	],
	brackets: [
		['{', '}'],
		['[', ']'],
		['(', ')'],
	],
	comments: { lineComment: '#' },
};

/** Declares VS Code's language for a commit's message, with the names Git gives the message's file. */
export function registerGitCommitLanguage(target: LanguageRegistration): void {
	target.register({
		aliases: ['Git Commit Message', GIT_COMMIT_LANGUAGE_ID],
		filenames: ['COMMIT_EDITMSG', 'MERGE_MSG'],
		id: GIT_COMMIT_LANGUAGE_ID,
	});
	target.setMonarchTokensProvider(GIT_COMMIT_LANGUAGE_ID, GIT_COMMIT_TOKENS);
	target.setLanguageConfiguration(GIT_COMMIT_LANGUAGE_ID, GIT_COMMIT_CONFIGURATION);
}
