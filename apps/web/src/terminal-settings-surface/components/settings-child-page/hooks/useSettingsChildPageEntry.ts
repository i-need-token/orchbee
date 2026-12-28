import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { SettingsSurfaceSlotsContext } from '../../../contexts/settings-surface-slots';

/**
 * Holds the dialog's child-page slot while this page is mounted: the category hides under it, and
 * Escape runs the page's current Back. The dialog notes the control that opened the page before
 * the title takes focus, so going back returns focus there. Without a dialog the page renders where
 * it stands.
 */
export function useSettingsChildPageEntry(
	onBack: () => void,
	title: React.RefObject<HTMLElement | null>,
	draft: boolean,
): HTMLElement | null {
	const slots = React.useContext(SettingsSurfaceSlotsContext);
	const back = useMemoizedFn(onBack);
	const holdsDraft = useMemoizedFn(() => draft);
	const enter = slots?.enterChildPage;
	const host = slots?.childPageHost ?? null;
	React.useLayoutEffect(() => enter?.({ back, holdsDraft }), [back, enter, holdsDraft]);
	// A page that Settings opens on is there before the dialog's slot, and is drawn anew in it.
	React.useLayoutEffect(() => title.current?.focus({ preventScroll: true }), [host, title]);
	return host;
}
