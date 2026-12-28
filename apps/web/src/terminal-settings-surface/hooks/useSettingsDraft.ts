import * as React from 'react';

import { SettingsSurfaceSlotsContext } from '../contexts/settings-surface-slots';

/** While `holds` is set, typed values not yet saved stand here, and a press beside Settings closes nothing. */
export function useSettingsDraft(holds: boolean): void {
	const holdDraft = React.useContext(SettingsSurfaceSlotsContext)?.holdDraft;
	React.useLayoutEffect(() => (holds ? holdDraft?.() : undefined), [holdDraft, holds]);
}
