// @vitest-environment jsdom
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MarkdownPreview } from '../components/markdown-preview/MarkdownPreview';
import type { MarkdownPreviewPorts } from '../markdown-preview-ports';

class ResizeObserverStub {
	public disconnect(): void {}
	public observe(): void {}
	public unobserve(): void {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub);

afterEach(cleanup);

interface Preview {
	readonly content: HTMLElement;
	readonly ports: MarkdownPreviewPorts;
}

function preview(markdown: string): Preview {
	const ports = {
		highlight: vi.fn<MarkdownPreviewPorts['highlight']>(() => Promise.resolve(null)),
		holdImage: vi.fn<MarkdownPreviewPorts['holdImage']>(() => null),
		openImage: vi.fn<MarkdownPreviewPorts['openImage']>(),
		openLink: vi.fn<MarkdownPreviewPorts['openLink']>(),
		openSource: vi.fn<MarkdownPreviewPorts['openSource']>(),
	};
	const { container } = render(
		<OrchbeeI18nProvider locale='en-US'>
			<MarkdownPreview
				label='Preview'
				platform='standard'
				ports={ports}
				start={{ kind: 'line', line: 0 }}
				text={{ get: () => markdown, subscribe: () => () => undefined }}
				onHandle={() => undefined}
				onScroll={() => undefined}
			/>
		</OrchbeeI18nProvider>,
	);
	const content = container.querySelector<HTMLElement>('[data-slot="markdown-preview"]');
	if (content === null) throw new Error('The preview shows nothing.');
	return { content, ports };
}

/** Everything in the document below the preview itself, which carries the preview's own attributes. */
function elements(content: HTMLElement): readonly Element[] {
	return [...content.querySelectorAll('*')].filter((element) => element.closest('button') === null);
}

/** Markdown and HTML that would run, style, load, navigate or stand in for the page's own names. */
const HOSTILE = [
	'<script>window.ran = true</script>',
	'<SCRIPT SRC="https://example.com/x.js"></SCRIPT>',
	'<img src="x" onerror="window.ran = true">',
	'<img src=`x`onerror=window.ran=true>',
	'<a href="javascript:window.ran=true">script</a>',
	'<a href="JaVa&#9;Script:window.ran=true">script</a>',
	'<a href="data:text/html,<script>window.ran=true</script>">data</a>',
	'<a href="vbscript:x">vb</a> <a href="file:///etc/passwd">file</a>',
	'<a href="vscode:extension/x">other application</a>',
	'[script](javascript:window.ran=true) ![script](javascript:window.ran=true)',
	'<iframe src="https://example.com"></iframe><object data="x"></object><embed src="x">',
	'<style>body { display: none }</style><link rel="stylesheet" href="x"><base href="//x">',
	'<meta http-equiv="refresh" content="0;url=https://example.com">',
	'<p style="position:fixed" class="root" onclick="window.ran = true">styled</p>',
	'<div id="root" name="getElementById">named</div><a name="location">named</a>',
	'<form action="https://example.com"><input name="password"><button>Send</button></form>',
	'<textarea autofocus onfocus="window.ran=true"></textarea><select></select>',
	'<svg onload="window.ran=true"><script>window.ran=true</script><a xlink:href="x"/></svg>',
	'<math><mi xlink:href="data:x,<script>window.ran=true</script>"></mi></math>',
	'<math><mtext><table><mglyph><style><img src=x onerror=window.ran=true>',
	'<video src="x" autoplay onplay="window.ran=true"><source onerror="window.ran=true"></video>',
	'<audio src="x"></audio><template><img src=x onerror=window.ran=true></template>',
	'<details open ontoggle="window.ran=true">toggled</details>',
	'<img srcset="https://example.com/x.png 1x" src="https://example.com/x.png" alt="remote">',
	'<img src="file:///c:/x.png"><img src="data:text/html,x"><img src="blob:x">',
	'<table background="https://example.com/x.png"><tr><td background="x">cell</td></tr></table>',
	'<noscript><p title="</noscript><img src=x onerror=window.ran=true>"></noscript>',
	'<x-custom onclick="window.ran=true">custom</x-custom>',
	'<p aria-hidden="true" role="button" tabindex="1" contenteditable accesskey="s">control</p>',
].join('\n\n');

describe('MarkdownPreview', () => {
	it('shows nothing that runs, styles, navigates, names the page, or loads but an image over https', () => {
		const { content } = preview(HOSTILE);

		const forbidden =
			'script, style, link, base, meta, iframe, object, embed, form, input, textarea, select, ' +
			'svg, math, video, audio, source, template, noscript, x-custom';
		expect(content.querySelectorAll(forbidden)).toHaveLength(0);
		const attributes = elements(content).flatMap((element) =>
			element.getAttributeNames().map((name) => `${element.localName}[${name}]`),
		);
		// The preview gives its links, images and code blocks attributes of its own.
		const own = /^(?:a\[(?:class|role|tabindex)\]|(?:img|pre|div)\[class\])$/u;
		const kept = new Set(attributes.filter((attribute) => !own.test(attribute)));
		expect(
			[...kept].filter((attribute) => /\[(?:on|style|class|id|name|href)/u.test(attribute)),
		).toEqual([]);
		expect(
			[...kept].filter((attribute) =>
				/(?:background|srcset|aria-|role|contenteditable|accesskey)/u.test(attribute),
			),
		).toEqual([]);
		for (const image of content.querySelectorAll('img')) {
			expect(image.getAttribute('src') ?? 'data:image/').toMatch(/^(?:data:image\/|https:)/u);
		}
		expect(document.querySelectorAll('[id="root"], [name="location"]')).toHaveLength(0);
		expect('ran' in window).toBe(false);
	});

	it('keeps the markup a document is written with', () => {
		const { content } = preview(
			[
				'# Title & `code`',
				'',
				'| Left | Right |',
				'| :--- | ----: |',
				'| ~~a~~ | **b** |',
				'',
				'<table><tr><td colspan="2" rowspan="3">cell</td></tr></table>',
				'',
				'<details open><summary>More</summary>H<sub>2</sub>O <kbd>Ctrl</kbd></details>',
				'',
				'<ol start="3" reversed type="a"><li value="7">item</li></ol>',
				'',
				'<abbr title="Markdown">MD</abbr> <ins>in</ins> <del>out</del> <mark>marked</mark>',
				'',
				'<img src="data:image/png;base64,AAAA" alt="dot" width="20" height="50%">',
				'',
				'```ts',
				'const a = 1;',
				'```',
			].join('\n'),
		);

		expect(content.querySelector('h1')?.getAttribute('data-fragment')).toBe('title--code');
		expect([...content.querySelectorAll('th')].map((cell) => cell.getAttribute('align'))).toEqual([
			'left',
			'right',
		]);
		expect(content.querySelector('td s')?.textContent).toBe('a');
		const cell = content.querySelector('td[colspan="2"]');
		expect(cell?.getAttribute('rowspan')).toBe('3');
		expect(content.querySelector('details')?.hasAttribute('open')).toBe(true);
		expect(content.querySelector('details sub')?.textContent).toBe('2');
		const list = content.querySelector('ol');
		expect([list?.getAttribute('start'), list?.hasAttribute('reversed')]).toEqual(['3', true]);
		expect(content.querySelector('abbr')?.getAttribute('title')).toBe('Markdown');
		const image = content.querySelector('img');
		expect([image?.getAttribute('src'), image?.alt, image?.getAttribute('width')]).toEqual([
			'data:image/png;base64,AAAA',
			'dot',
			'20',
		]);
		const block = content.querySelector('pre');
		expect(block?.textContent).toBe('const a = 1;\n');
		expect([block?.getAttribute('data-line'), block?.getAttribute('data-end-line')]).toEqual([
			'16',
			'17',
		]);
	});

	it('loads an image from the web over https alone, and tells of one that does not show', () => {
		const { content } = preview(
			[
				'![described](https://example.com/a.png)',
				'![](https://example.com/b.png)',
				'![described](http://example.com/c.png)',
				'<img src="HTTP://example.com/d.png">',
				'<img src="ftp://example.com/e.png" alt="described">',
			].join('\n\n'),
		);
		const images = [...content.querySelectorAll('img')];
		const shown = () => images.map((image) => [image.getAttribute('src'), image.alt]);
		const unloaded = [
			[null, 'described'],
			[null, 'HTTP://example.com/d.png'],
			[null, 'described'],
		];

		expect(shown()).toEqual([
			['https://example.com/a.png', 'described'],
			['https://example.com/b.png', ''],
			...unloaded,
		]);
		for (const image of images) expect(image.getAttribute('referrerpolicy')).toBe('no-referrer');
		expect(content.querySelector('[role="note"]')).not.toBeNull();

		for (const image of images.slice(0, 2)) fireEvent.error(image);
		expect(shown()).toEqual([
			[null, 'described'],
			[null, 'https://example.com/b.png'],
			...unloaded,
		]);
		expect(preview('![](https://example.com/a.png)').content.querySelector('[role="note"]')).toBe(
			null,
		);
	});

	it('asks the application to open what a link names, and scrolls to its own places itself', () => {
		const { content, ports } = preview(
			'[web](https://example.com) [file](docs/a%20b.md#part) [place](#title) <a>none</a>',
		);
		const [web, file, place] = content.querySelectorAll('a[role="link"]');
		if (web === undefined || file === undefined || place === undefined) {
			throw new Error('A link is missing.');
		}

		fireEvent.click(web);
		fireEvent.keyDown(file, { key: 'Enter' });
		fireEvent.click(place);

		expect(ports.openLink).toHaveBeenCalledTimes(2);
		expect(ports.openLink).toHaveBeenCalledWith('https://example.com');
		expect(ports.openLink).toHaveBeenCalledWith('docs/a%20b.md#part');
		expect(content.querySelectorAll('a[href]')).toHaveLength(0);
	});
});
