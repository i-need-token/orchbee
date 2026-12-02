// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { findInMarkdown, readFindText } from '../markdown-find';

/** The text that each match of `query` covers in the document `html` makes. */
function found(html: string, query: string): readonly string[] {
	const root = document.createElement('div');
	root.innerHTML = html;
	return findInMarkdown(readFindText(root), query).map((match) => {
		const range = document.createRange();
		range.setStart(match.startContainer, match.startOffset);
		range.setEnd(match.endContainer, match.endOffset);
		return range.toString();
	});
}

describe('findInMarkdown', () => {
	it('finds every match in order, none over another', () => {
		expect(found('<p>aaaa</p><p>b</p><p>aa</p>', 'aa')).toEqual(['aa', 'aa', 'aa']);
		expect(found('<p>a</p>', '')).toEqual([]);
	});

	it('goes on through markup within a line of text, and stops where the line does', () => {
		expect(found('<p>one <b>two</b> <i>th</i>ree</p>', 'two three')).toEqual(['two three']);
		expect(found('<pre><code><span>a</span><span>b</span>c</code></pre>', 'abc')).toEqual(['abc']);
		const stops = [
			'<p>a</p><p>b</p>',
			'<p>a<br>b</p>',
			'<table><tr><td>a</td><td>b</td></tr></table>',
		];
		for (const html of [...stops, '<p>a<img>b</p>', '<ul><li>a<ul><li>b</li></ul></li></ul>']) {
			expect(found(html, 'ab')).toEqual([]);
			expect(found(html, 'a b')).toEqual([]);
		}
	});

	it('compares without case, accents and what does not show', () => {
		expect(found('<p>Café CAFE cafe\u0301</p>', 'cafe')).toEqual(['Café', 'CAFE', 'cafe\u0301']);
		expect(found('<p>cafe</p>', 'CAFÉ')).toEqual(['cafe']);
		expect(found('<p>Straße ﬁne</p>', 'STRASSE')).toEqual(['Straße']);
		expect(found('<p>Straße ﬁne</p>', 'fi')).toEqual(['ﬁ']);
		expect(found('<p>it’s “so”</p>', `it's "so"`)).toEqual(['it’s “so”']);
		expect(found('<p>co\u00ADop\u00A0now</p>', 'coop now')).toEqual(['co\u00ADop\u00A0now']);
	});

	it('takes a syllable for a whole', () => {
		expect(found('<p>각 か</p>', '가')).toEqual([]);
		expect(found('<p>각 が</p>', 'か')).toEqual([]);
		expect(found('<p>각 が</p>', '각 が')).toEqual(['각 が']);
	});

	it('takes whitespace as it shows', () => {
		expect(found('<p>\n  one\n\ttwo  </p>', 'one two')).toEqual(['one\n\ttwo']);
		expect(found('<p>one <b> two</b></p>', 'one two')).toEqual(['one  two']);
		expect(found('<pre>one  two</pre>', 'one two')).toEqual([]);
		expect(found('<pre>one  two</pre>', 'one  two')).toEqual(['one  two']);
	});

	it('leaves out the controls of the preview itself', () => {
		expect(found('<pre><code>a</code></pre><button>Copy</button>', 'copy')).toEqual([]);
	});
});
