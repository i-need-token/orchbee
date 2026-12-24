import { expect, test } from 'vitest';

import { plainText } from '../plainText';

test('a paste keeps its lines, however the clipboard ends them', () => {
	expect(plainText('first\r\n\tsecond\rthird\n')).toBe('first\n\tsecond\nthird\n');
});

test('a paste keeps no character that a person can’t see and the Session refuses', () => {
	const log =
		'\u001b[31merror\u001b[0m: no file\r\n\u001b]0;title\u0007at line 3\u0000\u009b \ud83d';
	expect(plainText(log)).toBe('error: no file\nat line 3 ');
	expect(plainText(log)).not.toMatch(/[^\P{Cc}\t\n]|\p{Cs}/u);
});
