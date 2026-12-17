/**
 * The scripts operations run in a page's own script world through the DevTools protocol, which
 * runs them past the page's content security policy. They read the page and act only as the
 * operation asks; agent-browser's snapshot and actionability scripts (v0.45.0) are their model.
 */

import { MAXIMUM_READ_BYTES } from './page-operations';

/**
 * Elements a person can click or type into that the accessibility tree gives no interactive role:
 * `cursor: pointer` of their own, an `onclick`, a `tabindex` or `contenteditable`, in the document
 * and its open shadow roots. Native controls the tree covers are left out; the rest are marked, so
 * that the snapshot drops those the tree already gives an interactive role. Gives `{ infos, els }`.
 */
export const CURSOR_SCAN_EXPRESSION = `(() => {
	const infos = [];
	const els = [];
	const result = { infos, els };
	if (!document.body) return result;
	const interactiveRoles = new Set(['button', 'link', 'textbox', 'checkbox', 'radio', 'combobox',
		'listbox', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'searchbox', 'slider',
		'spinbutton', 'switch', 'tab', 'treeitem']);
	const interactiveTags = new Set(['a', 'button', 'input', 'select', 'textarea', 'details', 'summary']);
	const interactiveDescendant = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, ' +
		'[role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="tab"], ' +
		'[role="menuitem"], [role="switch"], [role="textbox"], [role="combobox"]';
	const hasInteractiveImplicitRole = (el, tagName) => {
		if (tagName === 'a') return el.hasAttribute('href');
		if (tagName === 'input') return el.type !== 'hidden';
		return tagName === 'button' || tagName === 'select' || tagName === 'textarea';
	};
	const isVisible = (el) => {
		if (el.closest('[hidden], [aria-hidden="true"]')) return false;
		const style = getComputedStyle(el);
		if (style.display === 'none' || style.visibility === 'hidden') return false;
		let rect;
		if (style.display === 'contents') {
			const range = document.createRange();
			range.selectNodeContents(el);
			rect = range.getBoundingClientRect();
		} else {
			rect = el.getBoundingClientRect();
		}
		return rect.width > 0 && rect.height > 0;
	};
	const hasVisibleControl = (el) => Array.from(el.querySelectorAll(interactiveDescendant)).some(isVisible);
	const scan = (root) => {
		for (const el of root.querySelectorAll('*')) {
			if (el.shadowRoot) scan(el.shadowRoot);
			if (el.closest && el.closest('[hidden], [aria-hidden="true"]')) continue;
			const tagName = el.tagName.toLowerCase();
			const role = el.getAttribute('role');
			const explicitRole = role ? role.trim().toLowerCase() : '';
			if (explicitRole && interactiveRoles.has(explicitRole)) continue;
			if (tagName === 'details') continue;
			const isNative = interactiveTags.has(tagName);
			if (isNative && !explicitRole && hasInteractiveImplicitRole(el, tagName)) continue;
			if (tagName === 'a' && !explicitRole && hasVisibleControl(el)) continue;
			const style = getComputedStyle(el);
			const hasCursorPointer = style.cursor === 'pointer';
			const hasOnClick = el.hasAttribute('onclick') || el.onclick !== null;
			const tabIndex = el.getAttribute('tabindex');
			const hasTabIndex = tabIndex !== null && tabIndex !== '-1';
			const editable = el.getAttribute('contenteditable');
			const isEditable = editable === '' || editable === 'true';
			if (!hasCursorPointer && !hasOnClick && !hasTabIndex && !isEditable) continue;
			if (hasCursorPointer && !hasOnClick && !hasTabIndex && !isEditable) {
				const parent = el.assignedSlot || el.parentElement || (el.parentNode && el.parentNode.host);
				if (parent && getComputedStyle(parent).cursor === 'pointer') continue;
			}
			const rect = el.getBoundingClientRect();
			if (rect.width === 0 || rect.height === 0) continue;
			let hiddenInputType = null;
			let hiddenInputChecked = null;
			const hiddenInput = el.querySelector('input[type="radio"], input[type="checkbox"]');
			if (hiddenInput) {
				const inputStyle = getComputedStyle(hiddenInput);
				if (inputStyle.display === 'none' || inputStyle.visibility === 'hidden' || hiddenInput.hidden) {
					hiddenInputType = hiddenInput.type;
					hiddenInputChecked = hiddenInput.indeterminate ? 'mixed' : String(hiddenInput.checked);
				}
			}
			els.push(el);
			infos.push({
				hasCursorPointer,
				hasOnClick,
				hasTabIndex,
				hiddenInputChecked,
				hiddenInputType,
				isEditable,
				isNative,
				text: (el.textContent || '').trim().slice(0, 100),
			});
		}
	};
	scan(document.body);
	return result;
})()`;

/**
 * A short description that tells a control apart from others with the same role and label: its
 * icon, its image's file, a stable test id, name or id, and the text of its row.
 */
export const HINT_FUNCTION = `function () {
	const tail = (s, sep) => (s || '').split(sep).pop();
	const use = this.querySelector('svg use');
	const svg = this.querySelector('svg[id], svg[data-icon]');
	const mark = this.querySelector('svg[class], i[class]');
	const img = this.querySelector('img[src]:not([src^="data:"])');
	const icon = use ? tail(use.getAttribute('href') || use.getAttribute('xlink:href'), '#')
		: svg ? svg.id || svg.dataset.icon
		: mark ? mark.getAttribute('class').split(/\\s+/).filter((c) => /^(lucide|fa|bi|mdi|ri|ti|icon)-/.test(c)).join(' ')
		: '';
	const file = img ? tail(img.getAttribute('src').split(/[?#]/)[0], '/').replace(/\\.\\w+$/, '') : '';
	const key = ['data-testid', 'name', 'id'].find((k) => /^(?!.*\\d{3})[a-z][\\w-]*$/i.test(this.getAttribute(k) || ''));
	const row = this.closest('tr, li, article, [role=row], [role=listitem]');
	const near = row ? row.innerText.replace(this.innerText, '').replace(/\\s+/g, ' ').trim() : '';
	return [icon && 'icon:' + icon, file && 'img:' + file, key && key + ':' + this.getAttribute(key), near && 'in:' + near]
		.filter(Boolean).map((s) => s.slice(0, 48)).join('; ');
}`;

/**
 * Where a pointer reaches the element, in CSS pixels of the top document's viewport: the centre of
 * its largest box, as an inline element has one per line, scrolled into view when outside it, once
 * it stops moving. Gives a reason instead while it is gone, hidden, disabled, outside the viewport,
 * or, with `hitTest`, covered by another element.
 */
export const POINT_FUNCTION = `async function (hitTest) {
	const el = this;
	if (!el.isConnected) return { reason: 'stale' };
	const frames = [];
	for (let view = el.ownerDocument.defaultView; view && view.frameElement; view = view.parent) {
		frames.push(view.frameElement);
	}
	const inset = (frame) => {
		const box = frame.getBoundingClientRect();
		const style = frame.ownerDocument.defaultView.getComputedStyle(frame);
		return {
			left: box.left + (parseFloat(style.borderLeftWidth) || 0) + (parseFloat(style.paddingLeft) || 0),
			top: box.top + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.paddingTop) || 0),
		};
	};
	const measure = () => {
		let rect = el.getBoundingClientRect();
		let area = 0;
		for (const box of el.getClientRects()) {
			if (box.width * box.height <= area) continue;
			area = box.width * box.height;
			rect = box;
		}
		let x = rect.left + rect.width / 2;
		let y = rect.top + rect.height / 2;
		let view = el.ownerDocument.defaultView;
		let inView = x >= 0 && y >= 0 && x < view.innerWidth && y < view.innerHeight;
		for (const frame of frames) {
			const offset = inset(frame);
			x += offset.left;
			y += offset.top;
			view = frame.ownerDocument.defaultView;
			inView = inView && x >= 0 && y >= 0 && x < view.innerWidth && y < view.innerHeight;
		}
		return { box: area > 0, inView, x, y };
	};
	const nextFrame = () => new Promise((resolve) => {
		requestAnimationFrame(() => requestAnimationFrame(resolve));
		setTimeout(resolve, 100);
	});
	const blocked = (doc, target, x, y) => {
		let hit = doc.elementFromPoint(x, y);
		let lx = x;
		let ly = y;
		while (hit && (hit.tagName === 'IFRAME' || hit.tagName === 'FRAME') && hit.contentDocument && hit !== target) {
			const offset = inset(hit);
			lx -= offset.left;
			ly -= offset.top;
			hit = hit.contentDocument.elementFromPoint(lx, ly);
		}
		if (!hit || hit === target) return false;
		const up = (node) => node.parentNode || node.host || null;
		for (let node = hit; node; node = up(node)) if (node === target) return false;
		for (let node = target; node; node = up(node)) if (node === hit) return false;
		const controls = 'button, a[href], area[href], input, select, textarea, summary, details, iframe, embed, ' +
			'object, [role], [onclick], [tabindex]:not([tabindex="-1"]), [contenteditable=""], [contenteditable="true"]';
		const isControl = (node) => !!node && ((node.matches && node.matches(controls)) || typeof node.onclick === 'function');
		const hitLabel = hit.closest ? hit.closest('label') : null;
		let controlInLabel = false;
		for (let node = hit; hitLabel && node && node !== hitLabel; node = up(node)) {
			if (isControl(node)) {
				controlInLabel = true;
				break;
			}
		}
		if (!controlInLabel && hitLabel && (hitLabel.control === target || hitLabel.contains(target))) return false;
		const targetLabel = target.closest ? target.closest('label') : null;
		return controlInLabel || !targetLabel || !targetLabel.contains(hit);
	};
	let point = measure();
	if (point.box && !point.inView) {
		el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
		for (const frame of [...frames].reverse()) {
			frame.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
		}
		point = measure();
	}
	for (let attempt = 0; attempt < 5; attempt += 1) {
		await nextFrame();
		const next = measure();
		const moved = next.x !== point.x || next.y !== point.y;
		point = next;
		if (!moved) break;
	}
	const style = el.ownerDocument.defaultView.getComputedStyle(el);
	if (!point.box || style.visibility === 'hidden' || style.visibility === 'collapse') return { reason: 'hidden' };
	if (el.disabled === true || (typeof el.matches === 'function' && el.matches(':disabled'))) {
		return { reason: 'disabled' };
	}
	if (!point.inView) return { reason: 'outside' };
	if (hitTest && blocked(window.top.document, el, point.x, point.y)) return { reason: 'covered' };
	return { reason: null, x: point.x, y: point.y };
}`;

/**
 * Moves the page's keyboard focus to the element, which never moves the person's keyboard into the
 * page; with `fill`, also selects what an editable element holds, so that the text replaces it.
 * Gives a reason instead while it is gone, hidden, disabled, or, with `fill`, not editable.
 */
export const FOCUS_FUNCTION = `function (fill) {
	const el = this;
	if (!el.isConnected) return 'stale';
	const view = el.ownerDocument.defaultView;
	const rect = el.getBoundingClientRect();
	const style = view.getComputedStyle(el);
	if ((rect.width <= 0 && rect.height <= 0) || style.visibility === 'hidden' || style.visibility === 'collapse') {
		return 'hidden';
	}
	if (el.disabled === true) return 'disabled';
	if (!fill) {
		el.focus();
		return null;
	}
	const typed = ['', 'email', 'number', 'password', 'search', 'tel', 'text', 'url'];
	if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
		if (el.readOnly || (el.tagName === 'INPUT' && !typed.includes(el.type))) return 'not-editable';
		el.focus();
		el.select();
		return null;
	}
	if (el.isContentEditable) {
		el.focus();
		const range = el.ownerDocument.createRange();
		range.selectNodeContents(el);
		const selection = view.getSelection();
		selection.removeAllRanges();
		selection.addRange(range);
		return null;
	}
	return 'not-editable';
}`;

/**
 * Picks the options of a `<select>` whose value, else label, is each of `values`, and tells the
 * page as a person's pick does. Gives a reason instead while it is gone, no select, hidden, disabled,
 * or when a value names no option, or more than one for a select of one.
 */
export const SELECT_FUNCTION = `function (values) {
	const el = this;
	if (!el.isConnected) return 'stale';
	if (el.tagName !== 'SELECT') return 'not-select';
	const rect = el.getBoundingClientRect();
	const style = el.ownerDocument.defaultView.getComputedStyle(el);
	if ((rect.width <= 0 && rect.height <= 0) || style.visibility === 'hidden' || style.visibility === 'collapse') {
		return 'hidden';
	}
	if (el.disabled) return 'disabled';
	const options = Array.from(el.options);
	const picked = [];
	for (const value of values) {
		const option = options.find((candidate) => candidate.value === value) ||
			options.find((candidate) => candidate.label === value);
		if (!option || option.disabled) return 'missing';
		picked.push(option);
	}
	if (!el.multiple && picked.length > 1) return 'single';
	for (const option of options) option.selected = picked.includes(option);
	el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
	el.dispatchEvent(new Event('change', { bubbles: true }));
	return null;
}`;

/** The text the page shows, enough of it to fill a read. */
export const TEXT_EXPRESSION = `(() => {
	const body = document.body;
	return body ? body.innerText.slice(0, ${MAXIMUM_READ_BYTES + 1}) : '';
})()`;

/** Whether the text the page shows holds `text`. */
export function holdsTextExpression(text: string): string {
	return `(() => {
	const body = document.body;
	return !!body && body.innerText.includes(${JSON.stringify(text)});
})()`;
}

/**
 * Scrolls the element's nearest container that can still scroll in `direction`, else its document,
 * by most of what that shows, as Page Down does. Gives `'stale'` for an element that is gone.
 */
export const SCROLL_FUNCTION = `function (direction) {
	const el = this;
	if (!el.isConnected) return 'stale';
	const doc = el.ownerDocument;
	const view = doc.defaultView;
	const vertical = direction === 'up' || direction === 'down';
	const sign = direction === 'down' || direction === 'right' ? 1 : -1;
	const root = doc.scrollingElement || doc.documentElement;
	const scroll = (target, extent) => {
		const amount = Math.round(extent * 0.8) * sign;
		target.scrollBy({ behavior: 'instant', left: vertical ? 0 : amount, top: vertical ? amount : 0 });
		return null;
	};
	const moves = (node) => {
		const style = view.getComputedStyle(node);
		const overflow = vertical ? style.overflowY : style.overflowX;
		if (overflow !== 'auto' && overflow !== 'scroll' && overflow !== 'overlay') return false;
		const position = vertical ? node.scrollTop : node.scrollLeft;
		const end = vertical ? node.scrollHeight - node.clientHeight : node.scrollWidth - node.clientWidth;
		return sign > 0 ? position < end - 1 : position > 0;
	};
	for (let node = el; node && node !== root; node = node.parentElement || (node.getRootNode() && node.getRootNode().host) || null) {
		if (node.nodeType === 1 && moves(node)) return scroll(node, vertical ? node.clientHeight : node.clientWidth);
	}
	return scroll(view, vertical ? view.innerHeight : view.innerWidth);
}`;

/**
 * Settles once the page drew two frames since, or after 100 ms: a window another application hides
 * draws none.
 */
export const SETTLE_EXPRESSION = `new Promise((resolve) => {
	requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
	setTimeout(() => resolve(true), 100);
})`;
