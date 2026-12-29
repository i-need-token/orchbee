import { open } from 'node:fs/promises';

import { filePrivilegeFuses } from './electron-file-privileges';

/** Whether a page loaded over `file:` may read other files in the Electron program at `program`. */
export async function electronGrantsFilePrivileges(program: string): Promise<boolean> {
	const file = await open(program, 'r');
	try {
		return (await filePrivilegeFuses(file)).some((fuse) => fuse.on);
	} finally {
		await file.close();
	}
}
