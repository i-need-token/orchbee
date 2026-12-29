import { open } from 'node:fs/promises';

import { filePrivilegeFuses } from '../electron-file-privileges.ts';

/** How the program's list says that a fuse is off. */
const OFF = Buffer.from('0');

/**
 * Turns the fuse off in the Electron program at `program`, a copy of Orchbee's own that nothing runs
 * or has signed yet.
 */
export async function withdrawElectronFilePrivileges(program: string): Promise<void> {
	const file = await open(program, 'r+');
	try {
		for (const { on, position } of await filePrivilegeFuses(file)) {
			if (on) await file.write(OFF, 0, 1, position);
		}
	} finally {
		await file.close();
	}
}
