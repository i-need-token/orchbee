// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import type { CodeEditorOverlayDocuments } from '../../../../../../../../../../code-editor';
import type { FileSessionRegistry } from '../../../../../../../../../../file-session';
import { fileTabId } from '../../../../../../../../../model';
import {
	FileOverlayRegistry,
	FileTabContentRegistry,
} from '../../../../../../../../../workspace-stores';
import { useFileTabDocuments } from '../useFileTabDocuments';

vi.mock('../../../../../../../../../../code-editor', async (importOriginal) => ({
	...(await importOriginal<object>()),
	loadCodeEditor: () => new Promise(() => undefined),
}));

afterEach(cleanup);

const image = (path: string) => ({ kind: 'file', resource: { key: path, path } }) as const;

// The content that shows a Panel's file has the keys, and drops them if it goes even for one render.
it("goes over to the file that takes another's place in a Panel without a render that has none", () => {
	const store = new FileOverlayRegistry().store('w');
	const sessions = { has: () => false, subscribe: () => () => undefined };
	const contents = new FileTabContentRegistry(
		sessions as unknown as FileSessionRegistry,
		() => () => {
			throw new Error('No tab here is a search editor.');
		},
	).of('w', store);
	const documents = {
		dispose: () => undefined,
		open: () => ({ document: {}, kind: 'image', release: () => undefined }),
	};
	contents.attach(() => documents as unknown as CodeEditorOverlayDocuments);
	const rendered: (string | undefined)[] = [];
	const show = (path: string): string => {
		const input = image(path);
		store.dispatch({ input, preview: true, type: 'file-opened' });
		return fileTabId(input, undefined);
	};
	const first = show('/w/a.png');
	const { rerender } = renderHook(
		({ tabId }) => {
			rendered.push(useFileTabDocuments(contents, tabId).shown?.path);
			// As the Panels' views do, once they show the tab.
			useEffect(() => contents.showVisible(new Set([tabId])), [tabId]);
		},
		{
			initialProps: { tabId: first },
			wrapper: ({ children }) => (
				<OrchbeeI18nProvider locale='en-US'>{children}</OrchbeeI18nProvider>
			),
		},
	);
	expect(rendered.at(-1)).toBe('/w/a.png');
	rendered.length = 0;
	act(() => {
		rerender({ tabId: show('/w/b.png') });
	});
	expect(new Set(rendered)).toEqual(new Set(['/w/b.png']));
	contents.dispose();
});
