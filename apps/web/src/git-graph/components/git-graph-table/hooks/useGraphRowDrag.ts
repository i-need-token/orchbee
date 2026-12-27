import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

import {
	dragScrollStep,
	registerPointerDropTarget,
	startPointerDrag,
	type PointerDrag,
	type PointerDragCargo,
	type PointerDragPoint,
	type PointerDropTarget,
} from '../../../../pointer-drag';
import type { useGraphDrops } from '../../../hooks/useGraphDrops';
import type { GitGraphModel } from '../../../model/GitGraphModel';
import { GRAPH_DRAG } from '../../../model/graph-drag';
import { rowTarget } from '../../../model/graph-row-keys';
import type { ShownHistory } from '../../../model/shown-history';
import type { GraphDropPlace } from '../../../types/graph-menu';
import { SHORT_COMMIT } from '../../../utils/short-commit';
import { hitLabel, hitLabelsButton, hitMenuButton, hitRow } from '../utils/graph-row-hit';

/** A place in the list something can be dropped on. */
interface GraphRowPlace {
	/** The row, by its key. */
	readonly key: string;
	/** The branch or tag on it that takes the drop, by its full name; null for the commit. */
	readonly label: string | null;
}

interface GraphRowDragOptions {
	/** The commits that go together with a row's: the whole choice it is part of, or its own. */
	readonly commitsWith: (key: string) => readonly string[];
	readonly drops: ReturnType<typeof useGraphDrops>;
	readonly history: ShownHistory;
	/** Whether there is a list. */
	readonly listed: boolean;
	readonly model: GitGraphModel;
	readonly scroller: RefObject<HTMLElement | null>;
}

interface GraphRowDrag {
	/** Where what is dragged now would be dropped; null where it cannot be. */
	readonly place: GraphRowPlace | null;
	readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
}

/** The place's answer, which holds while the drag stays there and the history stays what it is. */
interface PlaceAnswer extends GraphRowPlace {
	readonly drag: PointerDrag;
	readonly history: ShownHistory;
	readonly takes: boolean;
}

function dropPlace({ key, label }: GraphRowPlace): GraphDropPlace {
	return label === null ? { commit: key, kind: 'commit' } : { kind: 'reference', name: label };
}

/**
 * Drags branches and tags by their labels and commits by their rows, and takes drags of the graph on
 * them. A commit with one label takes a drop for its branch, wherever on the row it lands but on a
 * remote's name in that label, which takes it for the remote branch.
 */
export function useGraphRowDrag({
	commitsWith,
	drops,
	history,
	listed,
	model,
	scroller,
}: GraphRowDragOptions): GraphRowDrag {
	const intl = useOrchbeeIntl();
	const [place, setPlace] = useState<GraphRowPlace | null>(null);
	const answer = useRef<PlaceAnswer | null>(null);

	const cargoOf = (pressed: EventTarget | null): PointerDragCargo | null => {
		const name = hitLabel(pressed);
		if (name !== null) {
			const reference = history.references.byName.get(name);
			return reference === undefined
				? null
				: GRAPH_DRAG.carry({ dragged: { kind: 'reference', name }, model }, reference.short);
		}
		const key = hitRow(history, pressed);
		if (key === null || rowTarget(key).kind !== 'commit') return null;
		const commits = commitsWith(key);
		const label =
			commits.length > 1
				? intl.formatMessage(gitGraphMessages.dragCommits, { count: commits.length })
				: (model.summaries.of(key)?.subject ?? key.slice(0, SHORT_COMMIT));
		return GRAPH_DRAG.carry({ dragged: { commits, kind: 'commits' }, model }, label);
	};
	const onPointerDown = useMemoizedFn((event: PointerEvent<HTMLElement>) => {
		const { currentTarget, nativeEvent, pointerType, target } = event;
		// A touch that moves scrolls the list.
		if (pointerType === 'touch' || hitMenuButton(target) !== null || hitLabelsButton(target)) {
			return;
		}
		startPointerDrag(nativeEvent, currentTarget, () => cargoOf(target));
	});

	const placeAt = (element: Element): GraphRowPlace | null => {
		const key = hitRow(history, element);
		if (key === null || rowTarget(key).kind !== 'commit') return null;
		const labels = history.references.labels.get(key) ?? [];
		const only = labels.length === 1 ? labels[0]?.reference.name : undefined;
		return { key, label: hitLabel(element) ?? only ?? null };
	};
	const clear = useMemoizedFn(() => {
		answer.current = null;
		setPlace(null);
	});
	const over = useMemoizedFn((drag: PointerDrag, { clientY, element }: PointerDragPoint) => {
		const list = scroller.current;
		if (list === null) return false;
		const step = dragScrollStep(clientY - list.getBoundingClientRect().top, list.clientHeight);
		if (step !== 0) list.scrollTop += step;
		const at = placeAt(element);
		if (at === null) {
			clear();
			return false;
		}
		const last = answer.current;
		if (
			last !== null &&
			last.drag === drag &&
			last.history === history &&
			last.key === at.key &&
			last.label === at.label
		) {
			return last.takes;
		}
		const takes = drops.offers(drag, dropPlace(at));
		answer.current = { ...at, drag, history, takes };
		setPlace(takes ? at : null);
		return takes;
	});
	const drop = useMemoizedFn((drag: PointerDrag, point: PointerDragPoint) => {
		const at = placeAt(point.element);
		clear();
		if (at !== null) drops.drop(drag, dropPlace(at), point, at.key);
	});
	const { takes } = drops;
	useEffect(() => {
		const list = scroller.current;
		if (list === null || !listed) return undefined;
		const target: PointerDropTarget = { drop, leave: clear, over, takes };
		return registerPointerDropTarget(list, target);
	}, [clear, drop, listed, over, scroller, takes]);
	return { onPointerDown, place };
}
