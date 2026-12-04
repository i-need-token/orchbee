import type { DesktopPathRefusal } from '../server-connection';

/**
 * The bundled Client did not create the data root and Desktop's folder, so nothing in the root was
 * written by Main. `refusal` names the item the Client refused, when it named one.
 */
export class DesktopFolderNotCreated extends Error {
	readonly refusal: DesktopPathRefusal | undefined;
	readonly root: string;

	constructor(root: string, refusal: DesktopPathRefusal | undefined) {
		super('The bundled Client did not create the Desktop folder.');
		this.name = 'DesktopFolderNotCreated';
		this.refusal = refusal;
		this.root = root;
	}
}

/**
 * The variable that names the data root, `ORCHBEE_HOME`, or the home folder the root sits below
 * holds no path the bundled Client takes, so this environment has no data root; the Client refuses
 * the same environment.
 */
export class DesktopDataRootUnresolved extends Error {
	readonly variable: string;

	constructor(variable: string) {
		super(`${variable} holds no path the bundled Client takes for the data root.`);
		this.name = 'DesktopDataRootUnresolved';
		this.variable = variable;
	}
}

/**
 * Main could not prepare the data root `root` for a reason no refusal names, such as a record it
 * could not write; `cause` keeps the failure for standard error.
 */
export class DesktopDataRootNotPrepared extends Error {
	readonly root: string;

	constructor(root: string, cause: unknown) {
		super('The data root could not be prepared.', { cause });
		this.name = 'DesktopDataRootNotPrepared';
		this.root = root;
	}
}
