import { describe, expect, it } from 'vitest';

import { validateExplorerName } from '../explorer-name-validation';
import fixture from './fixtures/vscode-explorer-names.json';

/** A new item in a folder that holds `alles.klar`, whose machine ignores case. */
const taken = (name: string): boolean => name.toLowerCase() === 'alles.klar';
const SYSTEMS = [
	{ invalid: [...fixture.both.invalid, ...fixture.windows.invalid], os: 'Windows', valid: [] },
	{ invalid: fixture.both.invalid, os: 'other systems', valid: fixture.other.valid },
];

// The pinned VS Code's verdicts on a typed name, which may name folders below the item's folder.
describe.each(SYSTEMS)('validateExplorerName on $os', ({ invalid, os, valid }) => {
	const windows = os === 'Windows';
	const check = (value: string) => validateExplorerName(value, { current: '', taken, windows });

	it.each(fixture.both.empty)('asks for a name for %j', (value) => {
		expect(check(value)).toEqual({ kind: 'empty' });
	});

	it.each(fixture.both.slash)('refuses a leading slash in %j', (value) => {
		expect(check(value)).toEqual({ kind: 'slash' });
	});

	it.each([...fixture.both.valid, ...valid])('takes %j', (value) => {
		expect(check(value)).toBeNull();
	});

	it.each(invalid)('refuses %j', (value) => {
		expect(check(value)?.kind).toBe('invalid');
	});

	it('refuses a name another item of the folder bears, but not the item its own', () => {
		expect(check('Alles.klar')).toEqual({ kind: 'exists', name: 'Alles.klar' });
		const renaming = { current: 'alles.klar', taken, windows };
		expect(validateExplorerName('alles.klar', renaming)).toBeNull();
	});
});

describe('validateExplorerName on other systems', () => {
	it.each(fixture.other.whitespace)('warns of the whitespace in %j', (value) => {
		expect(validateExplorerName(value, { current: '', taken, windows: false })).toEqual({
			kind: 'whitespace',
		});
	});
});
