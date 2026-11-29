// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import {
	hasWorkbenchExclusiveFocusSurface,
	isWorkbenchExclusiveFocusTarget,
	resolveWorkbenchFocusRegionFromTarget,
} from '../workbench-focus-dom';

describe('Workbench focus DOM boundaries', () => {
	it('accepts only descendants of a known semantic region marker', () => {
		const region = document.createElement('section');
		const child = document.createElement('button');
		region.dataset['workbenchFocusRegion'] = 'tab-strip';
		region.append(child);

		expect(resolveWorkbenchFocusRegionFromTarget(child)).toBe('tab-strip');
		region.dataset['workbenchFocusRegion'] = 'unknown';
		expect(resolveWorkbenchFocusRegionFromTarget(child)).toBeNull();
		expect(resolveWorkbenchFocusRegionFromTarget(null)).toBeNull();
	});

	it('recognizes product keyboard captures and shared exclusive surfaces', () => {
		const dialog = document.createElement('div');
		const dialogChild = document.createElement('input');
		dialog.role = 'dialog';
		dialog.append(dialogChild);
		const capture = document.createElement('div');
		capture.dataset['workbenchKeyboardCapture'] = 'true';
		const ordinary = document.createElement('button');

		expect(isWorkbenchExclusiveFocusTarget(dialogChild)).toBe(true);
		expect(isWorkbenchExclusiveFocusTarget(capture)).toBe(true);
		expect(isWorkbenchExclusiveFocusTarget(ordinary)).toBe(false);
		expect(isWorkbenchExclusiveFocusTarget(null)).toBe(false);

		// Monaco presents a code editor's find box as a dialog and keeps it once it closes.
		const editor = document.createElement('div');
		const findBox = document.createElement('div');
		const findInput = document.createElement('textarea');
		editor.className = 'monaco-editor';
		findBox.role = 'dialog';
		findBox.append(findInput);
		editor.append(findBox);
		expect(isWorkbenchExclusiveFocusTarget(findInput)).toBe(false);
		dialog.append(editor);
		expect(isWorkbenchExclusiveFocusTarget(findInput)).toBe(true);

		const root = document.createElement('main');
		root.append(ordinary, dialog);
		expect(hasWorkbenchExclusiveFocusSurface(root)).toBe(true);
		dialog.remove();
		root.append(editor);
		expect(hasWorkbenchExclusiveFocusSurface(root)).toBe(false);
	});
});
