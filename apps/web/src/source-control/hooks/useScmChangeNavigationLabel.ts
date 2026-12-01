import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';

import type { VirtualTreeRow } from '../../virtual-tree';
import { SCM_GROUP_MESSAGES } from '../constants/scm-group-messages';
import { scmFileNavigationText } from '../model/scm-navigation-text';
import type { ScmTreeItem } from '../model/scm-tree';
import type { SourceControlState } from '../model/SourceControlModel';
import { scmRelativeFolder } from '../utils/scmRelativeFolder';

/**
 * What the find and typing match of a Changes row, as VS Code's Source Control: a group's or folder's
 * text, a file's name, and in list view its path too. A repository's row, commit input and action
 * button have none.
 */
export function useScmChangeNavigationLabel(
	state: SourceControlState | null,
): (row: VirtualTreeRow<string, ScmTreeItem>) => string | null {
	const intl = useOrchbeeIntl();
	return useMemoizedFn(({ element }: VirtualTreeRow<string, ScmTreeItem>) => {
		switch (element.kind) {
			case 'button':
			case 'input':
			case 'repository':
			case 'workspace':
				return null;
			case 'folder':
				return element.names.join('/');
			case 'group':
				return intl.formatMessage(SCM_GROUP_MESSAGES[element.group]);
			case 'resource': {
				if (state === null || state.view.mode === 'tree') return element.name;
				const separator = state.rules?.separator ?? '/';
				return scmFileNavigationText(
					element.name,
					scmRelativeFolder(element.resource.path, element.repository, separator),
				);
			}
		}
	});
}
