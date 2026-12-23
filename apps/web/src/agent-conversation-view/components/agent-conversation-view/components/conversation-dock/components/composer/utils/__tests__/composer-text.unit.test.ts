import { describe, expect, it } from 'vitest';

import { putBack } from '../composer-text';

const BACK = 'Find why the cart total is off by a cent.';

describe('a message that comes back into the input box', () => {
	it('goes before what the person typed, a blank line between, and leaves the caret where they left it', () => {
		const joined = `${BACK}\n\nAnd the tax line.`;
		// They were typing before "tax line.".
		expect(putBack(BACK, 'And the tax line.', 'And the '.length)).toEqual({
			caret: joined.indexOf('tax line.'),
			text: joined,
		});
		// One blank line, whatever blank space either brings.
		expect(putBack(`${BACK}\n`, '\n\nAnd the tax line.', 19)).toEqual({
			caret: joined.length,
			text: joined,
		});
		// With nothing typed, the caret goes after the message.
		expect(putBack(BACK, '', 0)).toEqual({ caret: BACK.length, text: BACK });
		// With nothing that came back, the box stays as it was.
		expect(putBack('', 'And the tax line.', 4)).toEqual({ caret: 4, text: 'And the tax line.' });
	});

	it('never becomes part of a command, nor a command of it, but two commands become one', () => {
		// A command goes after the message they typed, or typed before it came back.
		const joined = `${BACK}\n\n!npm test`;
		expect(putBack('!npm test', BACK, 5)).toEqual({ caret: 5, text: joined });
		expect(putBack(BACK, '!npm test', 4)).toEqual({
			caret: `${BACK}\n\n!npm`.length,
			text: joined,
		});
		// They were typing before "test".
		expect(putBack('!npm ci\n', '! npm test', '! npm '.length)).toEqual({
			caret: '!npm ci\nnpm '.length,
			text: '!npm ci\nnpm test',
		});
		// The sign alone has the message run as nothing.
		expect(putBack(BACK, '!', 1).text).toBe(`${BACK}\n\n!`);
	});
});
