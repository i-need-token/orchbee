import { describe, expect, it } from 'vitest';

import { FileSessionRegistry, MemoryFileSessionPort } from '../../../file-session';
import { TerminalFileLinkProbe } from '../TerminalFileLinkProbe';

const WORKSPACE = 'workspace-1';

describe('TerminalFileLinkProbe', () => {
	// A link shows only where following it opens a file, so the probe decides as following does.
	it('answers whether following a link opens a file, and grants nothing', async () => {
		const port = new MemoryFileSessionPort({
			capabilities: ['files', 'files-edit'],
			rules: { caseSensitive: true, os: 'linux', separator: '/' },
		});
		port.writeFile('/w/app/README.md', 'app');
		port.writeFile('/w/docs/guide.md', 'guide');
		port.writeFile('/w/app/logs/today.txt', 'today');
		port.writeFile('/w/logs', 'a different file at the root');
		// The memory machine's home is its root.
		port.writeFile('/notes/today.md', 'today');
		port.setRoot(WORKSPACE, '/w');
		const sessions = new FileSessionRegistry(port);
		const probes = new TerminalFileLinkProbe();
		const place = {
			presentationId: 'presentation-1',
			terminal: null,
			terminalDirectory: () => Promise.resolve('/w/app'),
			workspaceId: WORKSPACE,
		};
		const probe = (path: string) =>
			probes.probe(sessions, place, { path }, new AbortController().signal);

		await expect(probe('README.md')).resolves.toBe(true);
		// From `/w/app` it climbs out of the Workspace, so it is tried without the climb.
		await expect(probe('../../docs/guide.md')).resolves.toBe(true);
		await expect(probe('/notes/today.md')).resolves.toBe(true);
		await expect(probe('~/notes/today.md')).resolves.toBe(true);
		// An existing folder wins over an unrelated file at a fallback location.
		await expect(probe('logs')).resolves.toBe(false);
		await expect(probe('/notes')).resolves.toBe(false);
		await expect(probe('gone.md')).resolves.toBe(false);

		expect(port.grants()).toEqual([]);
		probes.clear();
	});

	// Copying a file's path gives what following its link opens, wherever the terminal stands.
	it('tells the whole path of what following a link comes to, as its machine writes it', async () => {
		const port = new MemoryFileSessionPort({
			rules: { caseSensitive: false, os: 'windows', separator: '\\' },
		});
		port.writeFile('C:\\w\\app\\README.md', 'app');
		port.writeFile('C:\\w\\docs\\guide.md', 'guide');
		port.writeFile('C:\\w\\app\\logs\\today.txt', 'today');
		port.setRoot(WORKSPACE, 'C:\\w');
		const sessions = new FileSessionRegistry(port);
		const probes = new TerminalFileLinkProbe();
		const place = {
			presentationId: 'presentation-1',
			terminal: null,
			terminalDirectory: () => Promise.resolve('C:\\w\\app'),
			workspaceId: WORKSPACE,
		};
		const wholePath = (path: string) =>
			probes.wholePath(sessions, place, { line: 3, path }, new AbortController().signal);

		await expect(wholePath('README.md')).resolves.toBe('C:\\w\\app\\README.md');
		await expect(wholePath('../../docs/guide.md')).resolves.toBe('C:\\w\\docs\\guide.md');
		await expect(wholePath('C:/w/docs/guide.md')).resolves.toBe('C:\\w\\docs\\guide.md');
		await expect(wholePath('logs/')).resolves.toBe('C:\\w\\app\\logs');
		// Written whole, it says where the file would be; of a relative one nothing tells.
		await expect(wholePath('C:/w/gone.md')).resolves.toBe('C:\\w\\gone.md');
		await expect(wholePath('gone.md')).resolves.toBeNull();
		probes.clear();
	});

	it('answers no for a home folder the session may not ask for', async () => {
		const port = new MemoryFileSessionPort({
			rules: { caseSensitive: true, os: 'linux', separator: '/' },
		});
		port.writeFile('/notes/today.md', 'today');
		port.setRoot(WORKSPACE, '/w');
		const probes = new TerminalFileLinkProbe();
		const place = {
			presentationId: 'presentation-1',
			terminal: null,
			terminalDirectory: () => Promise.resolve('/w'),
			workspaceId: WORKSPACE,
		};

		await expect(
			probes.probe(
				new FileSessionRegistry(port),
				place,
				{ path: '~/notes/today.md' },
				new AbortController().signal,
			),
		).resolves.toBe(false);
		probes.clear();
	});
});
