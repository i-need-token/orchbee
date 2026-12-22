// @vitest-environment jsdom

import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import {
	FileSessionRegistry,
	filePathKey,
	MemoryFileSessionPort,
	type FilePathRules,
	type FileResource,
} from '../../../file-session';
import { useWorkbenchMarkdownLinks } from '../useWorkbenchMarkdownLinks';

const WORKSPACE = '0123456789abcdef0123456789abcdef';
const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };

afterEach(cleanup);

// The preview shows an image beside its document wherever the document lies, so a path that leads out
// of that folder must not count as one: the session's scope decides about it.
it('counts as beside a document only the images in its own folder', async () => {
	const port = new MemoryFileSessionPort();
	port.setRoot(WORKSPACE, '/repo');
	const sessions = new FileSessionRegistry(port);
	const { result } = renderHook(() =>
		useWorkbenchMarkdownLinks({
			openExternal: undefined,
			revealInExplorer: vi.fn<(resource: FileResource) => void>(),
			sessions,
			workspaceId: WORKSPACE,
		}),
	);
	const path = '/outside/notes/read.md';
	const document = { key: filePathKey(path, RULES), path };
	const { signal } = new AbortController();
	const images = [
		'pic.png',
		'./images/pic.png',
		'../pic.png',
		'images/../../pic.png',
		'../notes-private/pic.png',
		'/pic.png',
	];
	const located = await Promise.all(
		images.map((image) => result.current.locate(document, image, signal, null)),
	);

	expect(located.map((image) => [image?.resource.path, image?.beside])).toEqual([
		['/outside/notes/pic.png', true],
		['/outside/notes/images/pic.png', true],
		['/outside/pic.png', false],
		['/outside/pic.png', false],
		['/outside/notes-private/pic.png', false],
		['/repo/pic.png', false],
	]);
});
