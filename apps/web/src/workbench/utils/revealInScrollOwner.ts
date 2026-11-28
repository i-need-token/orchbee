/**
 * Scrolls one scroll owner just enough to show a descendant at its nearer edge, and no other
 * ancestor, unlike `scrollIntoView`. A target already in view, a target taller than the view, and a
 * target without geometry cause no scroll. A transform that scales both, such as a dialog's opening
 * zoom, scales their bounds but not the scroll, so the distances are measured back at full size.
 */
export function revealInScrollOwner(scrollOwner: HTMLElement, target: HTMLElement): void {
	if (!scrollOwner.contains(target)) return;
	const viewportHeight = scrollOwner.clientHeight;
	const targetBounds = target.getBoundingClientRect();
	if (viewportHeight <= 0 || targetBounds.height <= 0) return;
	const ownerBounds = scrollOwner.getBoundingClientRect();
	const scale = scrollOwner.offsetHeight > 0 ? ownerBounds.height / scrollOwner.offsetHeight : 1;
	if (scale <= 0) return;
	const viewportStart = ownerBounds.top + scrollOwner.clientTop * scale;
	const startDelta = (targetBounds.top - viewportStart) / scale;
	const endDelta = (targetBounds.bottom - viewportStart) / scale - viewportHeight;
	if ((startDelta >= 0 && endDelta <= 0) || (startDelta <= 0 && endDelta >= 0)) return;
	const delta = Math.abs(startDelta) < Math.abs(endDelta) ? startDelta : endDelta;
	scrollOwner.scrollTop = Math.max(
		0,
		Math.min(scrollOwner.scrollTop + delta, scrollOwner.scrollHeight - viewportHeight),
	);
}
