import { describe, expect, it } from 'vitest';

import { attachedAtEnd, fileNames, messagePieces } from '../message-files';

describe('the files a person’s message names', () => {
	it('are the paths after `@`, and every other word stays as written', () => {
		expect(
			messagePieces('Fix @src/cart/totals.ts, then bump @types/node and ask @alice.', []),
		).toEqual([
			{ kind: 'text', text: 'Fix ' },
			{ kind: 'file', path: 'src/cart/totals.ts' },
			{ kind: 'text', text: ', then bump @types/node and ask @alice.' },
		]);
		// A path with a space goes in quotes; a whole path needs no extension.
		expect(messagePieces('Read @"C:\\My notes\\plan.md" and @/home/me/Makefile', [])).toEqual([
			{ kind: 'text', text: 'Read ' },
			{ kind: 'file', path: 'C:\\My notes\\plan.md' },
			{ kind: 'text', text: ' and ' },
			{ kind: 'file', path: '/home/me/Makefile' },
		]);
		// An address, a resource of the Agent's and an email name no file.
		const elsewhere = 'See @https://example.com/a.ts, @github:repos/a.md and me@example.com';
		expect(messagePieces(elsewhere, [])).toEqual([{ kind: 'text', text: elsewhere }]);
		// One the Agent's record says the message attached is a file whatever it looks like.
		expect(messagePieces('Run @Makefile', ['Makefile'])).toEqual([
			{ kind: 'text', text: 'Run ' },
			{ kind: 'file', path: 'Makefile' },
		]);
	});

	it('attached at the end are a last paragraph of files alone, which the text then goes without', () => {
		expect(attachedAtEnd('Look at these.\n\n@C:\\a\\one.ts @"C:\\a b\\two.md"\n', [])).toEqual({
			body: 'Look at these.',
			files: ['C:\\a\\one.ts', 'C:\\a b\\two.md'],
		});
		expect(attachedAtEnd('@src/a.ts', [])).toEqual({ body: '', files: ['src/a.ts'] });
		// A paragraph with words keeps its files among them.
		const compared = 'Why?\n\nCompare @src/a.ts with @src/b.ts';
		expect(attachedAtEnd(compared, [])).toEqual({ body: compared, files: [] });
	});

	it('go by their names, with the folders that keep two of one name apart', () => {
		const names = fileNames(['src/cart/index.ts', 'C:\\shop\\src\\tax\\index.ts', 'README.md']);
		expect([...names.values()]).toEqual(['cart/index.ts', 'tax/index.ts', 'README.md']);
	});
});
