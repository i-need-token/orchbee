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
});
