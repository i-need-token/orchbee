import { gitGraphOperationsMessages, type MessageDescriptor } from '@orchbee/i18n';

import { commitsOnlyOn } from '../facts/commits-left-behind';
import type { GraphPoint, NamedPoint } from '../facts/graph-points';
import type { GraphDialogBlock, GraphDialogContent } from '../types/graph-dialog';
import { operationWord, type StoppingOperation } from '../utils/operationWord';
import { shortCommit } from '../utils/shortCommit';
import { lostCommitsBlock, typedRevision } from './branch-dialogs';
import { gitCommand, gitCommands } from './git-command-line';
import { checkedName, filesBlock, fitsRequest, type GraphDialogView } from './graph-dialog-parts';

const messages = gitGraphOperationsMessages;

export interface TagChoices {
	readonly message: string;
	readonly name: string;
	readonly push: boolean;
}

/** A new tag at a commit, which `remote` can get at once; null where there is no remote. */
export function describeNewTag(
	view: GraphDialogView,
	point: GraphPoint,
	remote: string | null,
	{ message, name, push }: TagChoices,
	change: (changed: Partial<TagChoices>) => void,
): GraphDialogContent {
	const { history, words } = view;
	const { block, typed } = checkedName(view, 'tag', name);
	const start = typedRevision(history, point);
	const said = message.trim();
	return {
		blocks: [
			{
				...block,
				asks: true,
				id: 'name',
				kind: 'text',
				label: words.say(messages.dialogName),
				onChange: (value) => change({ name: value }),
				value: name,
			},
			{
				hint: words.say(messages.tagMessageHint),
				id: 'message',
				kind: 'text',
				label: words.say(messages.dialogMessage),
				onChange: (value) => change({ message: value }),
				optional: true,
				problem: fitsRequest(said) ? undefined : words.say(messages.messageLong),
				value: message,
			},
			...(remote === null
				? []
				: [
						{
							checked: push,
							id: 'push',
							kind: 'check' as const,
							label: words.say(messages.tagPush, { remote }),
							onChange: (checked: boolean) => change({ push: checked }),
						},
					]),
		],
		command: gitCommands(
			said === ''
				? gitCommand('tag', typed, start)
				: gitCommand('tag', '-a', typed, '-m', said, start),
			push && remote !== null && gitCommand('push', remote, typed),
		),
		primary: { label: words.say(messages.tagSubmit) },
		summary: null,
		title: words.say(messages.tagTitle, { name: words.point(point) }),
	};
}

export interface DeleteTagChoices {
	readonly remote: boolean;
}

/** Deleting a tag, which `usual`, the remote it would be on, can lose too. */
export function describeDeleteTag(
	view: GraphDialogView,
	point: NamedPoint,
	usual: string | null,
	{ remote }: DeleteTagChoices,
	change: (changed: Partial<DeleteTagChoices>) => void,
): GraphDialogContent {
	const { history, words } = view;
	const { reference: tag } = point;
	const commits = commitsOnlyOn(history, point, [tag]);
	const loses = commits.kind === 'only';
	return {
		blocks: [
			...(loses ? [lostCommitsBlock(view, commits.commits)] : []),
			...(usual === null
				? []
				: [
						{
							checked: remote,
							hint: remote ? words.say(messages.deleteRemoteHint) : undefined,
							id: 'remote',
							kind: 'check' as const,
							label: words.say(messages.tagDeleteRemote, { remote: usual }),
							onChange: (checked: boolean) => change({ remote: checked }),
						},
					]),
		],
		command: gitCommands(
			gitCommand('tag', '-d', tag.short),
			remote && usual !== null && gitCommand('push', usual, '--delete', tag.short),
		),
		primary: { destructive: loses, label: words.say(messages.tagDeleteSubmit) },
		summary: null,
		title: words.say(messages.tagDeleteTitle, { name: tag.short }),
	};
}

export interface StashChoices {
	readonly message: string;
	/** Whether open files with unsaved text are saved first. */
	readonly save: boolean;
	readonly untracked: boolean;
}

/** Putting the uncommitted changes aside; `unsaved` are open files with text that is not saved. */
export function describeStash(
	{ summary, words }: GraphDialogView,
	unsaved: readonly string[],
	{ message, save, untracked }: StashChoices,
	change: (changed: Partial<StashChoices>) => void,
): GraphDialogContent {
	const count = summary?.counts.untracked ?? 0;
	const said = message.trim();
	const [first] = unsaved;
	return {
		blocks: [
			{
				id: 'message',
				kind: 'text',
				label: words.say(messages.dialogMessage),
				onChange: (value) => change({ message: value }),
				optional: true,
				problem: fitsRequest(said) ? undefined : words.say(messages.messageLong),
				value: message,
			},
			...(count === 0
				? []
				: [
						{
							checked: untracked,
							id: 'untracked',
							kind: 'check' as const,
							label: words.say(messages.stashUntracked, { count }),
							onChange: (checked: boolean) => change({ untracked: checked }),
						},
					]),
			...(first === undefined
				? []
				: [
						{
							checked: save,
							hint: save ? undefined : words.say(messages.saveHint),
							id: 'save',
							kind: 'check' as const,
							label: words.say(messages.saveLabel, {
								count: unsaved.length,
								name: words.name(first),
							}),
							onChange: (checked: boolean) => change({ save: checked }),
						},
					]),
		],
		command: gitCommand(
			'stash',
			'push',
			untracked && count > 0 && '-u',
			...(said === '' ? [] : ['-m', said]),
		),
		primary: { label: words.say(messages.stashSubmit) },
		summary: words.say(messages.stashSummary),
		title: words.say(messages.stashTitle),
	};
}

export interface DiscardChoices {
	/** Whether new files are deleted too. */
	readonly untracked: boolean;
}

/** What becomes of which files, and how many there are; null while that is not known. */
function discardedFiles(
	view: GraphDialogView,
	untracked: boolean,
): { readonly block: GraphDialogBlock; readonly files: number | null } {
	const { reads, summary, words } = view;
	const status = summary === null ? null : reads.status(summary);
	const note = (message: MessageDescriptor, busy = false): GraphDialogBlock => ({
		busy,
		id: 'files',
		kind: 'note',
		text: words.say(message),
		tone: 'plain',
	});
	if (status === null || status.kind === 'reading') {
		return { block: note(messages.dialogReading, true), files: null };
	}
	if (status.kind === 'failed') return { block: note(messages.discardUnread), files: null };
	const changed = status.value.filter(({ x }) => x !== '?');
	const news = untracked ? status.value.filter(({ x }) => x === '?') : [];
	const files = changed.length + news.length;
	if (files === 0) return { block: note(messages.discardOnlyNew), files };
	const text = (): string => {
		if (news.length === 0) return words.say(messages.discardChanged, { count: changed.length });
		return changed.length === 0
			? words.say(messages.discardNew, { count: news.length })
			: words.say(messages.discardBoth, { count: changed.length, news: news.length });
	};
	const paths = [...changed, ...news].map(({ path }) => path);
	return { block: filesBlock(view, paths, { id: 'files', text: text(), tone: 'plain' }), files };
}

/** Throwing the uncommitted changes away, which goes through a stash so that it can be undone. */
export function describeDiscard(
	view: GraphDialogView,
	{ untracked }: DiscardChoices,
	change: (changed: Partial<DiscardChoices>) => void,
): GraphDialogContent {
	const { summary, words } = view;
	const news = summary?.counts.untracked ?? 0;
	const { block, files } = discardedFiles(view, untracked);
	return {
		blocks: [
			block,
			...(news === 0
				? []
				: [
						{
							checked: untracked,
							id: 'untracked',
							kind: 'check' as const,
							label: words.say(messages.discardUntracked, { count: news }),
							onChange: (checked: boolean) => change({ untracked: checked }),
						},
					]),
		],
		command: gitCommands(
			gitCommand('stash', 'push', untracked && '-u'),
			gitCommand('stash', 'drop'),
		),
		primary: {
			destructive: true,
			disabled: files === 0,
			label: words.say(messages.discardSubmit),
		},
		summary: null,
		title: words.say(messages.discardTitle),
	};
}

/** Undoing a change that the uncommitted changes, which wait in a stash as well, conflict with. */
export function describeBringBack(
	{ history, words }: GraphDialogView,
	from: string,
): GraphDialogContent {
	const branch = history.references.current?.short ?? '';
	return {
		blocks: [],
		command: gitCommands(
			gitCommand('reset', '--hard', shortCommit(from)),
			gitCommand('stash', 'pop'),
		),
		primary: { destructive: true, label: words.say(messages.undoSubmit) },
		summary: words.say(messages.undoAsideSummary, { branch }),
		title: words.say(messages.undoAsideTitle),
	};
}

/** Giving up an operation in progress. */
export function describeAbort(
	{ words }: GraphDialogView,
	stopped: StoppingOperation,
): GraphDialogContent {
	const operation = operationWord(stopped);
	return {
		blocks: [],
		command: gitCommand(stopped, '--abort'),
		primary: { destructive: true, label: words.say(messages.abortSubmit, { operation }) },
		summary: words.say(messages.abortSummary),
		title: words.say(messages.abortTitle, { operation }),
	};
}
