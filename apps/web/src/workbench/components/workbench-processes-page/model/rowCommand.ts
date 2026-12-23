import type { ActionInvocationSource } from '@orchbee/actions';
import type { ProductIconName } from '@orchbee/ui/components';

import type { WorkbenchProcessesPageCommand } from '../../../types/workbench-processes-page';

/** Something a row does, as its menus and its buttons offer it. */
export interface RowCommand {
	readonly destructive?: boolean | undefined;
	readonly disabled: boolean;
	readonly icon: ProductIconName;
	readonly id: string;
	readonly label: string;
	readonly run: (source: ActionInvocationSource) => void;
}

export interface RowCommands {
	/** Every command in the order of the row's menus, in groups. */
	readonly groups: readonly (readonly RowCommand[])[];
	/** The ones the row offers as buttons under the pointer. */
	readonly inline: readonly RowCommand[];
}

/** A command under its icon and name; none where it does not apply to its row. */
export function rowCommand(
	command: WorkbenchProcessesPageCommand | null,
	look: Omit<RowCommand, keyof WorkbenchProcessesPageCommand>,
): readonly RowCommand[] {
	return command === null ? [] : [{ ...look, ...command }];
}
