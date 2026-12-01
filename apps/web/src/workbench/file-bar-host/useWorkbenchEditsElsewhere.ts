import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { DesktopHeldEdit, DesktopHeldEdits } from '../../file-session';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import { unsavedFileNames } from './unsavedFileNames';
import { WorkbenchEditsElsewhere, type WorkbenchEditsMachine } from './WorkbenchEditsElsewhere';

interface UseWorkbenchEditsElsewhereOptions {
	/** Where unsaved edits wait; absent outside Desktop. */
	readonly edits: DesktopHeldEdits | undefined;
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	/** Shows edits as new files of the shown Workspace; false when none shows. */
	readonly openAsNew: (edits: readonly DesktopHeldEdit[]) => boolean;
	/** The window's machines; absent where it holds one Session. */
	readonly otherMachines: WorkbenchOtherMachines | undefined;
}

/** This computer among the window's machines. */
const LOCAL_MACHINE = 'local';

/** Tells of the unsaved edits that wait for a machine the window does not show; null outside Desktop. */
export function useWorkbenchEditsElsewhere({
	edits,
	notifications,
	openAsNew,
	otherMachines,
}: UseWorkbenchEditsElsewhereOptions): WorkbenchEditsElsewhere | null {
	const intl = useOrchbeeIntl();
	const describe = useMemoizedFn(
		(machine: WorkbenchEditsMachine, held: readonly DesktopHeldEdit[]) => {
			const { formatMessage } = intl;
			const names = unsavedFileNames(held, intl);
			const discard = formatMessage(fileOverlayMessages.unsavedDiscard);
			if (machine.kind === 'saved') {
				return {
					buttons: [
						formatMessage(fileOverlayMessages.unsavedShowMachine, { machine: machine.name }),
						discard,
					] as const,
					message: formatMessage(fileOverlayMessages.unsavedElsewhere, {
						machine: machine.name,
						names,
					}),
				};
			}
			return {
				buttons: [
					formatMessage(fileOverlayMessages.unsavedOpenAsNew, { count: held.length }),
					discard,
				] as const,
				message: formatMessage(fileOverlayMessages.unsavedRemovedMachine, { names }),
			};
		},
	);
	const machines = useMemoizedFn(() => {
		const rows = otherMachines?.getSnapshot().change?.rows ?? null;
		if (rows === null) return null;
		return new Map(
			rows.map(({ machine, name }) => [machine === LOCAL_MACHINE ? null : machine, name]),
		);
	});
	const show = useMemoizedFn((machine: string | null, workspaceId: string) => {
		otherMachines?.open(machine ?? LOCAL_MACHINE, workspaceId);
	});
	const open = useMemoizedFn((held: readonly DesktopHeldEdit[]) => openAsNew(held));
	const notify = useMemoizedFn((request: Parameters<WorkbenchNotificationQueue['notify']>[0]) =>
		notifications.notify(request),
	);
	const elsewhere = React.useMemo(
		() =>
			edits === undefined
				? null
				: new WorkbenchEditsElsewhere({
						describe,
						edits,
						machines,
						notify,
						openAsNew: open,
						show,
					}),
		[describe, edits, machines, notify, open, show],
	);
	React.useEffect(() => {
		if (elsewhere === null) return undefined;
		elsewhere.refresh();
		const unsubscribes = [
			edits?.subscribe(elsewhere.refresh),
			otherMachines?.subscribe(elsewhere.refresh),
		];
		return () => {
			for (const unsubscribe of unsubscribes) unsubscribe?.();
			elsewhere.dispose();
		};
	}, [edits, elsewhere, otherMachines]);
	return elsewhere;
}
