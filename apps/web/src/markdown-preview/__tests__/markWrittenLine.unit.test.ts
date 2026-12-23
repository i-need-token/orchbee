import { describe, expect, it } from 'vitest';

import { markWrittenLine } from '../markWrittenLine';

describe('the line of a message that is still being written', () => {
	it.each([
		['Round **each li', 'Round **each li**'],
		['Round **each line*', 'Round **each line**'],
		['Round **each *whole li', 'Round **each *whole li***'],
		['Round **', 'Round '],
		['中文**重点', '中文**重点**'],
		['- **Total** adds `cart/tot', '- **Total** adds `cart/tot`'],
		['Run ``a `b` ', 'Run ``a `b` ``'],
		['See [total.ts](file:///C:/cart/to', 'See total.ts'],
		['See **[total.', 'See **total.**'],
		[
			'See [total.ts](file:///C:/cart/total.ts) and',
			'See [total.ts](file:///C:/cart/total.ts) and',
		],
		['| 1 line | **3.0', '| 1 line | **3.0**'],
		['Escaped \\', 'Escaped '],
	])('shows %j as it will be', (written, shown) => {
		expect(markWrittenLine(written)).toBe(shown);
	});

	it.each(['a * b', 'snake_case and 2**3', 'src/*.ts matches', 'list[0] is first', '**done** now'])(
		'leaves %j as it is',
		(line) => {
			expect(markWrittenLine(line)).toBe(line);
		},
	);

	it.each(['-', '- ', '  2', '2.', '##', '- [', '- [ ]', '> ', '**', '---'])(
		'holds %j back, which says nothing yet',
		(line) => {
			expect(markWrittenLine(line)).toBe('');
		},
	);
});
