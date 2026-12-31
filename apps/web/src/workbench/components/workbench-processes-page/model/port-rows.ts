import type {
	WorkbenchMachineMark,
	WorkbenchWorkspaceMachineMark,
} from '../../../types/workbench-other-machines';
import type {
	WorkbenchPortForward,
	WorkbenchPortHolder,
	WorkbenchPortsReport,
	WorkbenchService,
} from '../../../types/workbench-processes';
import { commandBeside } from '../utils/commandBeside';
import { titleSays } from '../utils/titleSays';
import { matchesFilter, type PageFilter } from './page-filter';
import type { PageMachines } from './page-machines';
import type { PageTerminal } from './pageTerminals';

/** A service as its row says it. */
interface ServiceItem {
	/**
	 * What was typed, without the program's name the row says already; empty for nothing more, and where
	 * the terminal's title says it, as a shell's does while a command runs in it.
	 */
	readonly command: string;
	readonly forward: WorkbenchPortForward | null;
	readonly key: string;
	readonly kind: 'service';
	/** Its machine, where that is not its Workspace's. */
	readonly mark: WorkbenchMachineMark | null;
	readonly service: WorkbenchService;
	/** Whether its machine cannot be reached, so that this is what ran there before. */
	readonly stale: boolean;
	readonly terminal: PageTerminal;
}

/** The services of a Workspace, under its name. */
export interface WorkspaceItem {
	readonly key: string;
	readonly kind: 'workspace';
	/** Its machine, where that is not this computer. */
	readonly mark: WorkbenchWorkspaceMachineMark | null;
	readonly name: string;
	readonly rows: readonly ServiceItem[];
	readonly workspaceId: string;
}

/** A forwarded port whose service is not listed, which can still be ended. */
interface ForwardItem {
	readonly forward: WorkbenchPortForward;
	readonly key: string;
	readonly kind: 'forward';
	readonly mark: WorkbenchMachineMark | null;
}

interface ForwardsItem {
	readonly key: string;
	readonly kind: 'forwards';
	readonly rows: readonly ForwardItem[];
}

/** A program that holds a port and is no service, which only its own terminal can be gone to. */
interface HolderItem {
	/** What a program outside the terminals runs, without its name the row says already. */
	readonly command: string;
	readonly holder: WorkbenchPortHolder;
	readonly key: string;
	readonly kind: 'holder';
	readonly mark: WorkbenchMachineMark | null;
	readonly stale: boolean;
	/** The terminal it runs in; null for one outside the Session's terminals. */
	readonly terminal: PageTerminal | null;
}

export interface HoldersItem {
	readonly key: string;
	readonly kind: 'holders';
	readonly rows: readonly HolderItem[];
}

export type PortsItem =
	| ForwardItem
	| ForwardsItem
	| HolderItem
	| HoldersItem
	| ServiceItem
	| WorkspaceItem
	| typeof PORTS_ROOT;

export const PORTS_ROOT = { key: '', kind: 'root' } as const;

/** The group of what else holds a port, before anything of it is read. */
export const NO_HOLDERS: HoldersItem = { key: 'holders', kind: 'holders', rows: [] };

interface PortRowsInput {
	readonly filter: PageFilter | null;
	readonly machines: PageMachines;
	readonly report: WorkbenchPortsReport;
	/** Every terminal of the Session by its Presentation, in the sidebar's order. */
	readonly terminals: ReadonlyMap<string, PageTerminal>;
	/** The Workspace the page is in, whose services come first. */
	readonly workspaceId: string | null;
}

export function portRowsOf(item: PortsItem): readonly PortsItem[] | null {
	return 'rows' in item ? item.rows : null;
}

/**
 * The ports: the services under their Workspaces, the page's own first and the others in the
 * sidebar's order, by port; then the forwarded ports no listed service has; then the other programs
 * that hold a port, which a filter alone shows without opening their group.
 */
export function portRows({
	filter,
	machines,
	report,
	terminals,
	workspaceId,
}: PortRowsInput): readonly PortsItem[] {
	const forwards = new Map<string, WorkbenchPortForward>(
		report.forwards.map((forward) => [`${forward.machine} ${forward.port}`, forward] as const),
	);
	const services = new Map<string, ServiceItem[]>();
	const seen = new Map<string, number>();
	for (const service of [...report.services].sort((left, right) => left.port - right.port)) {
		const terminal = terminals.get(service.presentationId);
		// A terminal this window shows no more, or not yet: the next change brings its place.
		if (terminal === undefined) continue;
		const place = `${service.machine} ${service.port}`;
		const forward = forwards.get(place) ?? null;
		forwards.delete(place);
		// Two programs of a terminal can hold one port, on an address each.
		const name = `service ${place} ${service.presentationId}`;
		const nth = seen.get(name) ?? 0;
		seen.set(name, nth + 1);
		const item: ServiceItem = {
			command: titleSays(terminal.name, service.command)
				? ''
				: commandBeside(service.program, service.command),
			forward,
			key: nth === 0 ? name : `${name} ${nth}`,
			kind: 'service',
			mark: machines.markBeside(service.machine, terminal.workspaceId),
			service,
			stale: machines.away(service.machine),
			terminal,
		};
		if (
			!matchesFilter(filter, {
				numbers: [service.port, ...(forward === null ? [] : [forward.localPort])],
				texts: [
					service.program,
					service.command,
					terminal.workspaceName,
					terminal.name,
					machines.nameOf(service.machine),
				],
			})
		) {
			continue;
		}
		const listed = services.get(terminal.workspaceId);
		if (listed === undefined) services.set(terminal.workspaceId, [item]);
		else listed.push(item);
	}
	const workspaces: WorkspaceItem[] = [];
	for (const terminal of terminals.values()) {
		const rows = services.get(terminal.workspaceId);
		if (rows === undefined) continue;
		services.delete(terminal.workspaceId);
		const workspace: WorkspaceItem = {
			key: `workspace ${terminal.workspaceId}`,
			kind: 'workspace',
			mark: machines.markOfWorkspace(terminal.workspaceId),
			name: terminal.workspaceName,
			rows,
			workspaceId: terminal.workspaceId,
		};
		if (terminal.workspaceId === workspaceId) workspaces.unshift(workspace);
		else workspaces.push(workspace);
	}
	const forwarded = [...forwards.values()]
		.filter((forward) =>
			matchesFilter(filter, {
				numbers: [forward.port, forward.localPort],
				texts: [machines.nameOf(forward.machine)],
			}),
		)
		.map(
			(forward): ForwardItem => ({
				forward,
				key: `forward ${forward.machine} ${forward.port}`,
				kind: 'forward',
				mark: machines.mark(forward.machine),
			}),
		);
	const holders = (report.others ?? [])
		.map(
			(holder): HolderItem => ({
				command:
					holder.kind !== 'outside' || holder.program === null || holder.command === null
						? ''
						: commandBeside(holder.program, holder.command),
				holder,
				key: `holder ${holder.machine} ${holder.port} ${holder.pid ?? ''} ${holder.addresses.join(' ')}`,
				kind: 'holder',
				mark: machines.mark(holder.machine),
				stale: machines.away(holder.machine),
				terminal:
					holder.presentationId === undefined
						? null
						: (terminals.get(holder.presentationId) ?? null),
			}),
		)
		.filter(({ holder, terminal }) =>
			matchesFilter(filter, {
				numbers: [holder.port],
				texts: [
					holder.program ?? '',
					holder.command ?? '',
					machines.nameOf(holder.machine),
					...(terminal === null ? [] : [terminal.name, terminal.workspaceName]),
				],
			}),
		)
		.sort((left, right) => left.holder.port - right.holder.port);
	const rows: PortsItem[] = [...workspaces];
	if (forwarded.length > 0) rows.push({ key: 'forwards', kind: 'forwards', rows: forwarded });
	if (filter === null || holders.length > 0) {
		rows.push({ ...NO_HOLDERS, rows: holders });
	}
	return rows;
}
