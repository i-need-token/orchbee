import { fileTimelineMessages, type IntlShape } from '@orchbee/i18n';

import { splitFileTabPath } from '../../file-overlay';
import type { TimelineTarget } from '../types/timeline';

/** What the section calls what its timeline is of: the file's or folder's name, or Workspace. */
export function timelineTargetName(intl: IntlShape, target: TimelineTarget): string {
	switch (target.kind) {
		case 'file':
			return splitFileTabPath(target.resource.path).name;
		case 'unsaved':
			return target.name;
		case 'workspace':
			return intl.formatMessage(fileTimelineMessages.workspace);
	}
}
