import type { DesktopHeldEdit, DesktopHeldEdits } from '../../file-session';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';

/** A machine that edits wait for: its name, or why it has none. */
export type WorkbenchEditsMachine =
	| { readonly kind: 'removed' | 'unknown' }
	| { readonly kind: 'saved'; readonly name: string };

/** A file whose unsaved edits wait for a machine the window does not show, as a question names it. */
export interface WorkbenchFileElsewhere {
	readonly id: string;
	readonly machine: WorkbenchEditsMachine;
	readonly name: string;
}

interface WorkbenchEditsElsewhereOptions {
	/** What the card about a machine's edits says, with Show, or Open as New Files once it is removed. */
	readonly describe: (
		machine: WorkbenchEditsMachine,
		edits: readonly DesktopHeldEdit[],
	) => { readonly buttons: readonly [show: string, discard: string]; readonly message: string };
	readonly edits: Pick<DesktopHeldEdits, 'drop' | 'elsewhere'>;
	/** The saved machines' names, with this computer's as null; null until they are known. */
	readonly machines: () => ReadonlyMap<string | null, string> | null;
	readonly notify: WorkbenchNotificationQueue['notify'];
	/** Shows edits as new files of the shown Workspace; false when none shows. */
	readonly openAsNew: (edits: readonly DesktopHeldEdit[]) => boolean;
	/** Shows a machine at a Workspace of it. */
	readonly show: (machine: string | null, workspaceId: string) => void;
}

interface MachineCard {
	/** The card; null once the person answered or closed it. */
	card: AbortController | null;
	/** What it told, so that it comes back once that changes. */
	told: string;
}

/**
 * Unsaved edits that wait for a machine the window does not show, as after a reload, which shows this
 * computer first. A card per machine offers to show it, which brings them back, or to discard them;
 * edits of a machine that was removed can only open as new files. A card the person closes leaves the
 * edits where they are, and what leaves the window asks about them.
 */
export class WorkbenchEditsElsewhere {
	private readonly cards = new Map<string | null, MachineCard>();
	private readonly options: WorkbenchEditsElsewhereOptions;

	public constructor(options: WorkbenchEditsElsewhereOptions) {
		this.options = options;
	}

	/** The files whose edits wait, machine by machine. */
	public files(): readonly WorkbenchFileElsewhere[] {
		return this.options.edits.elsewhere().flatMap(({ edits, machine }) =>
			edits.map(({ name }, index) => ({
				id: `${machine ?? ''}:${String(index)}`,
				machine: this.machine(machine),
				name,
			})),
		);
	}

	/** Shows the cards as the edits that wait and the saved machines are now. */
	public readonly refresh = (): void => {
		if (this.options.machines() === null) return;
		const elsewhere = this.options.edits.elsewhere();
		for (const [machine, { card }] of this.cards) {
			if (elsewhere.some((each) => each.machine === machine)) continue;
			this.cards.delete(machine);
			card?.abort();
		}
		for (const { edits, machine } of elsewhere) this.show(machine, edits);
	};

	/** Shows every card again, as what the person closed one about now keeps the window from leaving. */
	public showAgain(): void {
		this.dispose();
		this.refresh();
	}

	/** Withdraws every card, as the File Bar goes. */
	public dispose(): void {
		for (const { card } of this.cards.values()) card?.abort();
		this.cards.clear();
	}

	private machine(machine: string | null): WorkbenchEditsMachine {
		const machines = this.options.machines();
		if (machines === null) return { kind: 'unknown' };
		const name = machines.get(machine);
		return name === undefined ? { kind: 'removed' } : { kind: 'saved', name };
	}

	private show(machine: string | null, edits: readonly DesktopHeldEdit[]): void {
		const named = this.machine(machine);
		const told = JSON.stringify([named, edits.map(({ name }) => name)]);
		const before = this.cards.get(machine);
		if (before?.told === told) return;
		before?.card?.abort();
		const card = new AbortController();
		const shown: MachineCard = { card, told };
		this.cards.set(machine, shown);
		void this.options
			.notify({
				...this.options.describe(named, edits),
				severity: 'warning',
				signal: card.signal,
			})
			.then((outcome) => {
				if (shown.card !== card) return;
				shown.card = null;
				if (outcome.kind !== 'chosen') return;
				if (outcome.index === 1) this.options.edits.drop(machine);
				else if (named.kind === 'saved') {
					this.options.show(machine, edits[0]?.workspaceId ?? '');
				} else if (this.options.openAsNew(edits)) {
					this.options.edits.drop(machine);
				}
			});
	}
}
