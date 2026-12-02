import { ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import type { fileTabIcon } from '../../../../../../../model';

interface FileTabIconProps {
	/** The name of the file whose icon the tab shows. */
	readonly fileName: string;
	/** The whole path of the file whose icon the tab shows. */
	readonly filePath: string;
	/**
	 * VS Code's icon of a multi-diff, Git's output, a Markdown preview or a search editor, in place of
	 * the file's.
	 */
	readonly icon: ReturnType<typeof fileTabIcon>;
}

/** A file tab's icon, in its row and on picture-in-picture, whose holder places and colors it. */
export function FileTabIcon({ fileName, filePath, icon }: FileTabIconProps): ReactNode {
	return icon === null ? <FileIcon name={fileName} path={filePath} /> : <ProductIcon name={icon} />;
}
