import MarkdownIt from 'markdown-it';
import { describe, expect, it } from 'vitest';

import { fenceClosed } from '../fenceClosed';

/** Whether each code block of `markdown` has its closing fence, in order. */
function closures(markdown: string): readonly boolean[] {
	return new MarkdownIt()
		.parse(markdown, {})
		.filter((token) => token.type === 'fence')
		.map((token) => fenceClosed(token));
}

describe('fenceClosed', () => {
	// A diagram draws only from a block whose closing fence is written, never from one still being
	// written; markdown-it reads both as code blocks alike.
	it('tells a block whose closing fence is written from one that ends without it', () => {
		expect(closures('```mermaid\nA-->B\n```')).toEqual([true]);
		expect(closures('```mermaid\nA\n\nB\n```\ntext\n~~~\nC\n~~~~\n')).toEqual([true, true]);
		expect(closures('````\nA\n```\n````\n')).toEqual([true]);
		expect(closures('```mermaid\n```')).toEqual([true]);
		expect(closures('```mermaid\nA-->B\n')).toEqual([false]);
		expect(closures('```mermaid\nA-->B\n\n\n')).toEqual([false]);
		expect(closures('```mermaid')).toEqual([false]);
		expect(closures('````\nA\n```\n')).toEqual([false]);
	});

	it('reads a block in a list or a quote, which may end with it rather than with a fence', () => {
		expect(closures('- item\n  ```mermaid\n  A-->B\n  ```\n- next')).toEqual([true]);
		expect(closures('- item\n  ```mermaid\n  A-->B\n- next')).toEqual([false]);
		expect(closures('> ```mermaid\n> A-->B\n> ```\n')).toEqual([true]);
		expect(closures('> ```mermaid\n> A-->B\n\nafter')).toEqual([false]);
	});
});
