// Removes the English translator descriptions from a descriptor group in `src/descriptors/`. They
// are source metadata for translators that react-intl never reads, so the package build and the
// package tests load every group through this function. It removes the second argument of each
// `message(id, description)` call, a string literal or the name of a constant, and each
// `description:` property that holds a string literal. Every line break stays, so the result keeps
// the source's line numbers. A form it does not recognize stops the build rather than ship a
// description or a damaged descriptor.

const IDENTIFIER_START = /[A-Za-z_$]/u;
const IDENTIFIER_PART = /[\w$]/u;
const CLOSERS = new Map([
	['(', ')'],
	['[', ']'],
	['{', '}'],
]);

/** A scan of one descriptor group that throws on a form it does not recognize. */
class Scanner {
	/**
	 * @param {string} source
	 * @param {string} file
	 */
	constructor(source, file) {
		this.source = source;
		this.file = file;
		this.index = 0;
	}

	/**
	 * @param {string} problem
	 * @returns {never}
	 */
	fail(problem) {
		const line = this.source.slice(0, this.index).split('\n').length;
		throw new Error(`${this.file}:${line}: ${problem}`);
	}

	/** @returns {string | undefined} */
	get current() {
		return this.source[this.index];
	}

	/** Moves past spaces, line breaks and comments. */
	skipTrivia() {
		const { source } = this;
		while (this.index < source.length) {
			if (/\s/u.test(source[this.index] ?? '')) {
				this.index += 1;
			} else if (source.startsWith('//', this.index)) {
				const end = source.indexOf('\n', this.index);
				this.index = end === -1 ? source.length : end;
			} else if (source.startsWith('/*', this.index)) {
				const end = source.indexOf('*/', this.index + 2);
				if (end === -1) this.fail('a block comment does not end');
				this.index = end + 2;
			} else {
				return;
			}
		}
	}

	/** Whether a string or template literal starts here. */
	atStringLiteral() {
		return this.current === "'" || this.current === '"' || this.current === '`';
	}

	/** Moves past the string or template literal that starts here. */
	skipStringLiteral() {
		const quote = this.current;
		const { source } = this;
		this.index += 1;
		while (this.index < source.length) {
			const character = source[this.index];
			if (character === '\\') {
				this.index += 2;
			} else if (character === quote) {
				this.index += 1;
				return;
			} else if (quote === '`' && source.startsWith('${', this.index)) {
				this.index += 2;
				this.skipBalanced('}');
			} else if (character === '\n' && quote !== '`') {
				this.fail('a string literal does not end on its line');
			} else {
				this.index += 1;
			}
		}
		this.fail('a string literal does not end');
	}

	/** Moves past balanced code up to and past `close`. */
	skipBalanced(close) {
		/** @type {string[]} */
		const closers = [close];
		while (this.index < this.source.length) {
			this.skipTrivia();
			const character = this.current;
			if (character === undefined) break;
			const closer = CLOSERS.get(character);
			if (this.atStringLiteral()) {
				this.skipStringLiteral();
			} else if (closer !== undefined) {
				closers.push(closer);
				this.index += 1;
			} else if (character === ')' || character === ']' || character === '}') {
				if (closers.pop() !== character) this.fail(`an unexpected ${character}`);
				this.index += 1;
				if (closers.length === 0) return;
			} else {
				this.refuseSlash();
				this.index += 1;
			}
		}
		this.fail(`a ${close} is missing`);
	}

	/** Moves past the identifier that starts here and returns it. */
	readIdentifier() {
		const start = this.index;
		while (IDENTIFIER_PART.test(this.current ?? '')) this.index += 1;
		return this.source.slice(start, this.index);
	}

	/** Moves past a description: a string or template literal, or the name of a constant. */
	skipDescription() {
		if (this.atStringLiteral()) this.skipStringLiteral();
		else if (IDENTIFIER_START.test(this.current ?? '')) this.readIdentifier();
		else this.fail('a description is neither a string literal nor a constant');
	}

	/** A regular expression could hide a quote, and a descriptor group never needs a `/`. */
	refuseSlash() {
		if (this.current === '/') this.fail('a / outside a comment');
	}
}

/**
 * The descriptor group `source` without its translator descriptions; `file` names it in an error.
 * @param {string} source
 * @param {string} file
 * @returns {string}
 */
export function stripTranslatorDescriptions(source, file) {
	const scanner = new Scanner(source, file);
	/** @type {(readonly [number, number])[]} */
	const removals = [];
	// The token before the current one: its last character, and its text when it is a word.
	let previous = '';
	let previousWord = '';
	while (scanner.index < source.length) {
		scanner.skipTrivia();
		const start = scanner.index;
		const character = scanner.current;
		if (character === undefined) break;
		const before = previous;
		const wordBefore = previousWord;
		previousWord = '';
		if (scanner.atStringLiteral()) {
			scanner.skipStringLiteral();
			previous = character;
			continue;
		}
		if (!IDENTIFIER_START.test(character)) {
			scanner.refuseSlash();
			scanner.index += 1;
			previous = character;
			continue;
		}
		const identifier = scanner.readIdentifier();
		const afterIdentifier = scanner.index;
		previous = 'a';
		previousWord = identifier;
		// A member, or the declaration of a function named `message`, is no call to the factory.
		if (before === '.' || wordBefore === 'function') continue;
		scanner.skipTrivia();
		if (identifier === 'message' && scanner.current === '(') {
			scanner.index += 1;
			scanner.skipTrivia();
			// The ID, or a parameter that holds one.
			if (scanner.atStringLiteral()) scanner.skipStringLiteral();
			else if (IDENTIFIER_START.test(scanner.current ?? '')) scanner.readIdentifier();
			else scanner.fail('message() takes an ID first');
			const afterId = scanner.index;
			scanner.skipTrivia();
			if (scanner.current === ',') {
				scanner.index += 1;
				scanner.skipTrivia();
				if (scanner.current !== ')') {
					scanner.skipDescription();
					removals.push([afterId, scanner.index]);
					scanner.skipTrivia();
					if (scanner.current === ',') {
						scanner.index += 1;
						scanner.skipTrivia();
					}
				}
			}
			if (scanner.current !== ')') scanner.fail('message() takes an ID and a description');
			scanner.index += 1;
			previous = ')';
			previousWord = '';
			continue;
		}
		if (
			identifier === 'description' &&
			scanner.current === ':' &&
			(before === '{' || before === ',')
		) {
			scanner.index += 1;
			scanner.skipTrivia();
			if (!scanner.atStringLiteral()) {
				// A message named `description`, such as `description: message(...)`, stays.
				scanner.index = afterIdentifier;
				continue;
			}
			scanner.skipStringLiteral();
			let end = scanner.index;
			scanner.skipTrivia();
			if (scanner.current === ',') end = scanner.index + 1;
			else if (scanner.current !== '}')
				scanner.fail('a description holds more than a string literal');
			removals.push([start, end]);
			scanner.index = end;
			previous = ',';
			previousWord = '';
			continue;
		}
		scanner.index = afterIdentifier;
	}
	let stripped = '';
	let kept = 0;
	for (const [from, to] of removals) {
		stripped += source.slice(kept, from) + source.slice(from, to).replaceAll(/[^\n]/gu, '');
		kept = to;
	}
	return stripped + source.slice(kept);
}
