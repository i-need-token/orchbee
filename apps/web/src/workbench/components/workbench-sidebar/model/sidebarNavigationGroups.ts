import {
	deriveProjectNameFromPath,
	type ProjectWorkspaceState,
	type WorkbenchProject,
	type WorkbenchWorkspace,
	workspaceHoldsArea,
} from '../../../../project-workspace';
import type { WorkbenchProgress } from '../../../hooks/useWorkbenchProgress';
import { RECENTS_GROUP_KEY } from './sidebar-listed-group';

export interface SidebarNavigationGroup {
	readonly key: string;
	readonly project: WorkbenchProject | null;
	/** A heading only. A Project gains commands and a drag target when the Server assigns its ID. */
	readonly pendingTitle: string | null;
	readonly workspaces: WorkbenchWorkspace[];
	readonly creations: WorkbenchProgress[];
	readonly busy: Map<string, WorkbenchProgress>;
	progress?: WorkbenchProgress;
}

function group(
	key: string,
	project: WorkbenchProject | null,
	pendingTitle: string | null = null,
): SidebarNavigationGroup {
	return { key, project, pendingTitle, workspaces: [], creations: [], busy: new Map() };
}

/**
 * A close can leave the shared list before its reply. Anchor its display row to a surviving
 * neighbor, since earlier closes can already have shifted every index in the list.
 */
function keepDepartures<Row extends { readonly id: string }>(
	current: readonly Row[],
	before: readonly Row[],
	closing: (row: Row) => boolean,
): readonly Row[] {
	const present = new Set(current.map((row) => row.id));
	const after = new Map<string | null, Row[]>();
	let anchor: string | null = null;
	for (const row of before) {
		if (present.has(row.id)) anchor = row.id;
		else if (closing(row)) {
			const previous = after.get(anchor);
			if (previous === undefined) after.set(anchor, [row]);
			else previous.push(row);
		}
	}
	if (after.size === 0) return current;
	const rows = after.get(null) ?? [];
	for (const row of current) {
		rows.push(row);
		const retained = after.get(row.id);
		if (retained !== undefined) rows.push(...retained);
	}
	return rows;
}

/** A publication may beat its reply. One new Workspace can replace at most one matching placeholder. */
function published(
	bucket: SidebarNavigationGroup,
	item: WorkbenchProgress,
	claimed: Set<string>,
): boolean {
	const { target, before, name } = item;
	if (target.kind !== 'create' && target.kind !== 'alongside') return false;
	const previous = new Set(before.workspaces.map((row) => row.id));
	const row = bucket.workspaces.find(
		(workspace) =>
			!claimed.has(workspace.id) &&
			!previous.has(workspace.id) &&
			(name === '' ||
				workspace.name === name ||
				(target.path !== undefined && workspace.directory?.path === target.path)),
	);
	if (row === undefined) return false;
	claimed.add(row.id);
	return true;
}

/** Mirror the Server's placement without changing navigation, selection or drag targets. */
export function sidebarNavigationGroups(
	state: ProjectWorkspaceState,
	progress: readonly WorkbenchProgress[],
): readonly SidebarNavigationGroup[] {
	let { workspaces, projects: headings } = state;
	for (const { target, before } of progress) {
		if (target.kind !== 'close' && target.kind !== 'close-project') continue;
		const closing = (row: WorkbenchWorkspace) =>
			target.kind === 'close' ? target.workspaceId === row.id : target.projectId === row.projectId;
		workspaces = keepDepartures(workspaces, before.workspaces, closing);
		const projectId =
			target.kind === 'close-project'
				? target.projectId
				: before.workspaces.find(closing)?.projectId;
		if (projectId !== undefined && projectId !== null) {
			headings = keepDepartures(headings, before.projects, (project) => project.id === projectId);
		}
	}
	const projects = new Map(
		headings.map((project) => {
			const departed =
				headings !== state.projects && !state.projects.some((current) => current.id === project.id);
			return [
				project.id,
				departed ? group(project.id, null, project.name) : group(project.id, project),
			];
		}),
	);
	const pending = new Map<string, SidebarNavigationGroup>();
	const recents = group(RECENTS_GROUP_KEY, null);
	const destination = (id: string | null) => (id === null ? recents : projects.get(id));
	for (const workspace of workspaces) {
		destination(workspace.projectId)?.workspaces.push(workspace);
	}
	const claimed = new Set<string>();
	for (const item of progress) {
		const { target } = item;
		if (target.kind === 'create') {
			let bucket = destination(target.projectId);
			if (target.projectName !== undefined) {
				const project = state.projects.find(
					(row) =>
						row.name === target.projectName &&
						!item.before.projects.some((old) => old.id === row.id),
				);
				if (project === undefined) {
					const key = 'creating-project-' + item.id;
					bucket = group(key, null, target.projectName);
					pending.set(key, bucket);
				} else bucket = projects.get(project.id);
			}
			if (bucket !== undefined && !published(bucket, item, claimed)) bucket.creations.push(item);
		}
		if (target.kind !== 'alongside') continue;
		const existing =
			target.path === undefined
				? undefined
				: state.workspaces.find((row) => row.directory?.path === target.path);
		if (existing !== undefined) {
			destination(existing.projectId)?.busy.set(existing.id, item);
			continue;
		}
		const source = state.workspaces.find((row) => row.id === target.sourceWorkspaceId);
		if (source === undefined) continue;
		let bucket = destination(source.projectId);
		if (source.projectId === null) {
			bucket = pending.get(source.id);
			if (bucket === undefined) {
				const root = item.repositoryRoot ?? source.directory?.path;
				bucket = group(
					'pending-' + source.id,
					null,
					root === undefined ? source.name : deriveProjectNameFromPath(root),
				);
				recents.workspaces.splice(recents.workspaces.indexOf(source), 1);
				bucket.workspaces.push(source);
				pending.set(source.id, bucket);
			}
		}
		if (bucket !== undefined && !published(bucket, item, claimed)) bucket.creations.push(item);
	}
	const groups = [...projects.values(), ...pending.values()];
	if (recents.workspaces.length > 0 || recents.creations.length > 0) groups.push(recents);
	for (const item of progress) {
		const { target } = item;
		if (target.kind === 'create' || target.kind === 'alongside') continue;
		if (target.kind === 'project' || target.kind === 'close-project') {
			const bucket = projects.get(target.projectId);
			if (bucket !== undefined) bucket.progress = item;
			if (target.kind === 'project') continue;
		}
		for (const bucket of groups) {
			for (const row of bucket.workspaces) {
				let matches: boolean;
				if (target.kind === 'terminal') matches = workspaceHoldsArea(row, target.terminalContextId);
				else if (target.kind === 'close-project') matches = target.projectId === row.projectId;
				else matches = target.workspaceId === row.id;
				const current = bucket.busy.get(row.id)?.target.kind;
				if (matches && current !== 'close' && current !== 'close-project')
					bucket.busy.set(row.id, item);
			}
		}
	}
	return groups;
}
