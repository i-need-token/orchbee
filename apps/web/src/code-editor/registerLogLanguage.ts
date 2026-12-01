import type { languages } from './monaco-entry';

type LanguageRegistration = Pick<typeof languages, 'register' | 'setMonarchTokensProvider'>;

const LOG_LANGUAGE_ID = 'log';

/** What gives a line of a log its level, and the token that colors it. */
interface LogLevel {
	/** Stands in brackets, in any case. */
	readonly bracketed: readonly string[];
	/** Comes before a colon, in any case. */
	readonly label: readonly string[];
	readonly token: string;
	/** Stands by itself, as it is spelled. */
	readonly words: readonly string[];
}

const LEVELS: readonly LogLevel[] = [
	{
		bracketed: ['verbose', 'verb', 'vrb', 'vb', 'v'],
		label: [],
		token: 'comment',
		words: ['TRACE', 'Trace', 'trace'],
	},
	{
		bracketed: ['debug', 'dbug', 'dbg', 'de', 'd'],
		label: ['debug'],
		token: 'markup.changed',
		words: ['DEBUG', 'Debug'],
	},
	{
		bracketed: ['information', 'info', 'inf', 'in', 'i'],
		label: ['information', 'info'],
		token: 'markup.inserted',
		words: ['HINT', 'II', 'INFO', 'INFORMATION', 'Info', 'NOTICE'],
	},
	{
		bracketed: ['warning', 'warn', 'wrn', 'wn', 'w'],
		label: ['warning'],
		token: 'markup.deleted',
		words: ['WARN', 'WARNING', 'WW', 'Warn'],
	},
	{
		bracketed: ['error', 'eror', 'err', 'er', 'e', 'fatal', 'fatl', 'ftl', 'fa', 'f'],
		label: ['error'],
		token: 'invalid',
		words: [
			'ALERT',
			'CRITICAL',
			'EE',
			'EMERGENCY',
			'ERROR',
			'Error',
			'FAIL',
			'FAILURE',
			'FATAL',
			'Fatal',
		],
	},
];

/** A pattern of any of the words, in any case. */
function anyCase(words: readonly string[]): string {
	return words
		.map((word) => word.replaceAll(/./gu, (letter) => `[${letter.toUpperCase()}${letter}]`))
		.join('|');
}

function levelRules({
	bracketed,
	label,
	token,
	words,
}: LogLevel): languages.IMonarchLanguageRule[] {
	const rules: languages.IMonarchLanguageRule[] = [
		[new RegExp(String.raw`\[(?:${anyCase(bracketed)})\]`, 'u'), token],
		[new RegExp(String.raw`(?:${words.join('|')})\b:?`, 'u'), token],
	];
	if (label.length > 0) rules.push([new RegExp(`(?:${anyCase(label)}):`, 'u'), token]);
	return rules;
}

/**
 * A log as VS Code's grammar reads it: what gives a line its level, dates and times, hashes and other
 * values, quoted text, and the frames of a stack.
 */
const LOG_TOKENS: languages.IMonarchLanguage = {
	defaultToken: '',
	tokenizer: {
		root: [
			[/^[\t ]*at[\t ].*$/u, 'string.key'],
			...LEVELS.flatMap(levelRules),
			[/"[^"]*"|'[^']*'/u, 'string'],
			[/\d{4}-\d{2}-\d{2}(?=T|\b)/u, 'comment'],
			[/T?\d{1,2}:\d{2}(?::\d{2}(?:[,.]\d+)?)?(?:Z| ?[+-]\d{1,2}:\d{2})?\b/u, 'comment'],
			[/[\dA-Fa-f]{8}-?(?:[\dA-Fa-f]{4}-?){3}[\dA-Fa-f]{12}\b/u, 'constant'],
			[/[a-z]+:\/\/\S+/u, 'constant'],
			// The rest of a path holds no value.
			[/[\\/][\w.-]*/u, ''],
			[/(?:[\w-]+\.)+[\w-]+(?![\w\\/])/u, 'constant'],
			[/(?:[\dA-Fa-f]{40}|[\dA-Fa-f]{10}|[\dA-Fa-f]{7})\b/u, 'constant'],
			[/(?:0x[\dA-Fa-f]+|\d+|false|null|true)\b/u, 'constant'],
			[/\w+(?:'\w+)*/u, ''],
		],
	},
	tokenPostfix: '.log',
	unicode: true,
};

/** Declares VS Code's language for logs, which Monaco lists none of. */
export function registerLogLanguage(target: LanguageRegistration): void {
	target.register({ aliases: ['Log', LOG_LANGUAGE_ID], extensions: ['.log'], id: LOG_LANGUAGE_ID });
	target.setMonarchTokensProvider(LOG_LANGUAGE_ID, LOG_TOKENS);
}
