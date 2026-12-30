import {
	filePathName,
	isFilePathWithin,
	relativeFilePath,
	type FilePathRules,
} from '../../../../../../../../../../file-session';
import type { WorkbenchPanelFileFolder } from '../../../../../../../../../types/workbench-panel-file';
import type { PanelFileContent } from '../../../../../../../model/panel-layout-types';

/** A file's title in two parts, of which the first gives way where the room runs out. */
interface PanelFileTitle {
	/** The folder below the Workspace's, after any words its Tab says before the file's name. */
	readonly folder: string;
	/** The file's name, with any words its Tab says after it. */
	readonly name: string;
}

/** The rules a machine's folder is spelled by, as every path of that machine then is. */
function rulesOf(folder: string): FilePathRules {
	return folder.includes('\\')
		? { caseSensitive: false, os: 'windows', separator: '\\' }
		: { caseSensitive: true, os: 'linux', separator: '/' };
}

/**
 * The title of a file below the Workspace's folder, with where in that folder it is; null where its
 * Tab's name says all there is, as for a file right in that folder, one outside it or on another
 * machine, and a view of no one file.
 */
export function panelFileTitle(
	{ label, machine, path }: PanelFileContent,
	folder: WorkbenchPanelFileFolder | null,
): PanelFileTitle | null {
	if (path === null || folder === null || folder.machine !== machine) return null;
	const rules = rulesOf(folder.path);
	if (!isFilePathWithin(path, folder.path, rules)) return null;
	const name = filePathName(path, rules);
	const below = relativeFilePath(path, folder.path, rules).slice(0, -name.length);
	const at = label.lastIndexOf(name);
	if (name === '' || below === '' || at < 0) return null;
	return { folder: `${label.slice(0, at)}${below}`, name: label.slice(at) };
}
