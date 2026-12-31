import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
	MermaidDrawRequest,
	MermaidTheme,
	MermaidWorkerMessage,
} from '../mermaid-diagram-protocol';

const THEME: MermaidTheme = {
	background: '#ffffff',
	border: '#999999',
	borderSubtle: '#cccccc',
	dark: false,
	fill: '#eeeeee',
	fillSecondary: '#dddddd',
	fillTertiary: '#f5f5f5',
	fontFamily: 'sans-serif',
	fontSize: 14,
	key: 'light',
	lanes: ['#ffb000'],
	line: '#666666',
	series: ['#ff0000'],
	seriesFills: ['#ffcccc'],
	text: '#111111',
};

/** What the worker answers to `source`, drawn by the Mermaid it runs in the window. */
async function draw(source: string): Promise<MermaidWorkerMessage> {
	vi.resetModules();
	const listeners: ((event: { readonly data: MermaidDrawRequest }) => void)[] = [];
	const listen = (_type: string, listener: (typeof listeners)[number]) => listeners.push(listener);
	vi.stubGlobal('addEventListener', listen);
	vi.stubGlobal('postMessage', () => undefined);
	await import('../mermaid-worker');
	return new Promise((resolve) => {
		vi.stubGlobal('postMessage', resolve);
		for (const listener of listeners) listener({ data: { requestId: 1, source, theme: THEME } });
	});
}

/** The labels of a drawing as its markup writes them, or null for a diagram that was not drawn. */
async function labels(source: string): Promise<readonly string[] | null> {
	const answer = await draw(source);
	if (answer.kind !== 'drawn') return null;
	return Array.from(
		answer.svg.matchAll(/<text\b[^>]*>(.*?)<\/text>/gsu),
		(match) => match[1] ?? '',
	);
}

afterEach(() => vi.unstubAllGlobals());

describe('the drawing worker', () => {
	it('draws a Sankey diagram whose names are in any script, one node for each name', async () => {
		await expect(
			labels(
				[
					'%% 流量',
					'sankey-beta',
					'推荐,读完,3200',
					'"推荐",　划走 ,1900',
					'%% 其余的, "引号',
					'読了 Élan,한국어 😀,1',
				].join('\n'),
			),
		).resolves.toEqual(['推荐 5100', '读完 3200', '划走 1900', '読了 Élan 1', '한국어 😀 1']);
	});

	it('keeps what a name holds as text', async () => {
		await expect(
			labels(
				[
					'sankey',
					'"推荐, ""首页""",推荐1,1',
					'推2x;3,推&amp;荐;,1',
					'推<script>alert(1)</script>,A < 推,1',
				].join('\n'),
			),
		).resolves.toEqual([
			'推荐, &quot;首页&quot; 1',
			'推荐1 1',
			'推2x;3 1',
			'推&amp;荐; 1',
			'推&lt;script&gt;alert(1)&lt;/script&gt; 1',
			'A &lt; 推 1',
		]);
	});

	it('reads the settings of a Sankey diagram by the names as written', async () => {
		const answer = await draw(
			[
				'---',
				'title: 推荐的流量',
				'config:',
				'  sankey:',
				'    showValues: false',
				'    nodeColors:',
				"      推荐: '#123456'",
				'---',
				'sankey-beta',
				'推荐,读完,1',
			].join('\n'),
		);
		expect(answer).toMatchObject({ kind: 'drawn', svg: expect.stringContaining('#123456') });
		expect(answer).toMatchObject({ svg: expect.stringContaining('>推荐的流量<') });
	});

	it("reads a Sankey diagram's value as its number, with a unit or a comment after it", async () => {
		await expect(
			labels(
				[
					'sankey-beta',
					'推荐,读完,3200 元',
					'A,B,"1.5€"',
					'推荐,划走,1900 次 %% 注 2024 万',
					'A,C,1 USD',
				].join('\n'),
			),
		).resolves.toEqual(['推荐 5100', '读完 3200', 'A 2.5', 'B 1.5', '划走 1900', 'C 1']);
	});

	it.each([
		'３２００',
		'3２００',
		'1，200',
		'元 3200',
		'1.2万',
		'3200 万元',
		'120ミリオン円',
		'1.2밀리언',
		'3点五',
		'1.2（亿）',
		'1.5천 원',
		'1.2 M€',
		'1.2 млн',
		'1 900 元',
		'12\u{A0}000',
		'12\u{202F}000 €',
	])(
		'draws no Sankey diagram whose value says another number than its digits, as in %s',
		async (value) => {
			await expect(labels(`sankey-beta\n推荐,读完,${value}`)).resolves.toBeNull();
		},
	);

	it('limits the text as it was written, in any script', async () => {
		const rows = (count: number): string =>
			`sankey-beta\n${Array.from({ length: count }, (_, row) => `推荐页面,第${row}个作品页,1`).join('\n')}`;
		const long = rows(900);
		expect(long.length).toBeLessThan(50_000);
		expect((await draw(long)).kind).toBe('drawn');
		expect((await draw(`${long}\n%%${' '.repeat(50_000)}`)).kind).toBe('failed');
	});
});
