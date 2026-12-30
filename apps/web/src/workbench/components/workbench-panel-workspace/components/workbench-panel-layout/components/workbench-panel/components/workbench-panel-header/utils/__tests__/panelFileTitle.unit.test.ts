import { describe, expect, it } from 'vitest';

import type { PanelFileContent } from '../../../../../../../../model/panel-layout-types';
import { panelFileTitle } from '../panelFileTitle';

const FOLDER = { machine: 'local', path: '/repo' };

function file(path: string | null, label: string, machine = 'local'): PanelFileContent {
	return { contentId: 'content', editor: null, kind: 'file', label, machine, path };
}

describe('panelFileTitle', () => {
	it("says the folder below the Workspace's before the file's name", () => {
		expect(panelFileTitle(file('/repo/docs/guides/notes.md', 'notes.md'), FOLDER)).toEqual({
			folder: 'docs/guides/',
			name: 'notes.md',
		});
		expect(
			panelFileTitle(file('c:\\repo\\docs\\notes.md', 'notes.md'), {
				machine: 'local',
				path: 'C:\\repo',
			}),
		).toEqual({ folder: 'docs\\', name: 'notes.md' });
	});

	it("keeps the words of a view of the file around the file's path", () => {
		expect(panelFileTitle(file('/repo/docs/notes.md', 'Preview notes.md'), FOLDER)).toEqual({
			folder: 'Preview docs/',
			name: 'notes.md',
		});
		expect(panelFileTitle(file('/repo/docs/notes.md', 'notes.md (Working Tree)'), FOLDER)).toEqual({
			folder: 'docs/',
			name: 'notes.md (Working Tree)',
		});
	});

	it('leaves the title of any other file as its Tab has it', () => {
		expect(panelFileTitle(file('/repo/notes.md', 'notes.md'), FOLDER)).toBeNull();
		expect(panelFileTitle(file('/repository/docs/notes.md', 'notes.md'), FOLDER)).toBeNull();
		expect(panelFileTitle(file('/repo/docs/notes.md', 'notes.md', 'other'), FOLDER)).toBeNull();
		expect(panelFileTitle(file('/repo/docs/notes.md', 'notes.md'), null)).toBeNull();
		expect(panelFileTitle(file(null, 'Search'), FOLDER)).toBeNull();
	});
});
