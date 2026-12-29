import { afterEach, describe, expect, it } from 'vitest';

import { mayNavigate } from '../mayNavigate';
import { mayReadFile } from '../mayReadFile';
import { keptFileAddress, type PageFrame } from '../page-files';
import { relayRefusal } from '../relayRefusal';

const ownPlatform = process.platform;

function runOn(platform: NodeJS.Platform): void {
	Object.defineProperty(process, 'platform', { value: platform });
}

afterEach(() => runOn(ownPlatform));

function frame(origin: string, url: string, parent: PageFrame | null = null): PageFrame {
	return { origin, parent, url };
}

const COMPUTERS = [
	{
		elsewhere: [
			'file://host/share/a.html',
			'file://HOST/C:/a.html',
			'file://localhost/share/a.html',
			'file:////host/share/a.html',
			'file:///host/share/a.html',
			'file:///C:/site/a.lnk',
			'file:///C:/site/a.%6Cnk?x#y',
			'file:///C:/site/a.LNK/',
		],
		own: 'file:///C:/site/index.html',
		platform: 'win32',
	},
	{
		elsewhere: ['file://host/home/me/a.html', 'file:////host/home/me/a.html'],
		own: 'file:///home/me/index.html',
		platform: 'linux',
	},
] as const;

const web = frame('https://example.com', 'https://example.com/');
/** Documents of the web, and those that name no site but belong to a page of the web. */
const WEB_FRAMES = [
	web,
	frame('https://example.com', 'about:blank', web),
	frame('null', 'about:srcdoc', web),
	frame('null', 'data:text/html,x', web),
	frame('https://example.com', 'blob:https://example.com/1', web),
];
const RESOURCES = [
	'mainFrame',
	'subFrame',
	'image',
	'script',
	'stylesheet',
	'xhr',
	'other',
] as const;

/** Every way a document could take its page, or something it loads, to the file at `address`. */
function waysTo(address: string, initiator: PageFrame): readonly string[] {
	return [
		...(mayNavigate(address, true, initiator) ? ['page'] : []),
		...(mayNavigate(address, false, initiator) ? ['frame'] : []),
		...(relayRefusal('Page.navigate', { url: address }, initiator) === null ? ['debug'] : []),
		...RESOURCES.filter((resourceType) =>
			mayReadFile({
				frame: initiator,
				initiatorOrigin: initiator.origin,
				resourceType,
				url: address,
			}),
		),
	];
}

describe.each(COMPUTERS)('a page and the files of a $platform computer', (computer) => {
	const { elsewhere, own, platform } = computer;
	const file = frame('file://', own);

	it('never takes a page of the web to a file, nor loads one into it', () => {
		runOn(platform);

		const reached = [own, ...elsewhere].flatMap((address) =>
			WEB_FRAMES.flatMap((initiator) =>
				waysTo(address, initiator).map((way) => `${initiator.url} ${way} ${address}`),
			),
		);

		expect(reached).toEqual([]);
		expect(mayNavigate(own, true, null)).toBe(false);
	});

	it.each([
		['the page of a file', file],
		['a document that page made', frame('null', 'about:srcdoc', file)],
	])('takes %s to every file of its own computer and none elsewhere', (_name, initiator) => {
		runOn(platform);

		expect(waysTo(own, initiator)).toEqual(['page', 'frame', 'debug', ...RESOURCES]);
		expect(elsewhere.filter((address) => waysTo(address, initiator).length > 0)).toEqual([]);
	});

	it('reads a file without an initiator only as a page or a frame that Orchbee opens', () => {
		runOn(platform);
		const read = (url: string): readonly string[] =>
			RESOURCES.filter((resourceType) => mayReadFile({ resourceType, url }));

		expect(read(own)).toEqual(['mainFrame', 'subFrame']);
		expect(elsewhere.filter((address) => read(address).length > 0)).toEqual([]);
	});

	it('lets no debug connection put a file in place of what a page asked for', () => {
		runOn(platform);
		const spelled = [own, ...elsewhere, ` ${own}`, own.replace('file', 'FI\tLE')];

		for (const page of [web, file]) {
			expect(
				spelled.filter((url) => relayRefusal('Fetch.continueRequest', { url }, page) === null),
			).toEqual([]);
			expect(relayRefusal('Fetch.continueRequest', {}, page)).toBeNull();
		}
	});
});

describe('keptFileAddress', () => {
	it('names the same file in a form the Workbench keeps, or none', () => {
		expect(keptFileAddress('file:///C:/100%/a.html?q=1#top')).toBe(
			'file:///C:/100%25/a.html?q=1#top',
		);
		expect(keptFileAddress(`file:///C:/a.html?${'q'.repeat(9000)}`)).toBe('file:///C:/a.html');
		expect(keptFileAddress(`file:///C:/${'a'.repeat(9000)}.html`)).toBeUndefined();
		expect(keptFileAddress('file://host/a.html')).toBeUndefined();
	});
});
