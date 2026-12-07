/** The marks the tour's pointer leaves on what it is over and on what it presses. */
export const DEMO_HOVER_MARK = 'data-demo-hover';
export const DEMO_ACTIVE_MARK = 'data-demo-active';

/** The states as pseudo-classes, not as the escaped words of a class name such as `dark:hover:…`. */
const HOVER = /(?<!\\):hover(?![\w-])/gu;
const ACTIVE = /(?<!\\):active(?![\w-])/gu;

/**
 * Lets the tour's pointer marks count as `:hover` and `:active` in every stylesheet of the page, so
 * what the tour's pointer is over or presses looks as it does under a person's mouse. The page's
 * own rules stay where they are, in their order and at their specificity: each selector that names
 * `:hover` or `:active` comes to name the state or its mark, and the rules of a stylesheet that
 * loads later follow as it loads. A rule whose state follows a pseudo-element, which admits no
 * alternative, keeps its selector. Returns what stops the watch for later stylesheets.
 */
export function styleDemoPointerMarks(document: Document): () => void {
	const view = document.defaultView;
	if (view === null) return () => undefined;
	const styled = new WeakSet<CSSStyleSheet>();
	const restyle = (rules: CSSRuleList): void => {
		for (const rule of rules) {
			if (rule instanceof view.CSSStyleRule) {
				const selector = rule.selectorText;
				if (!selector.includes(DEMO_HOVER_MARK) && !selector.includes(DEMO_ACTIVE_MARK)) {
					const marked = selector
						.replace(HOVER, `:is(:hover,[${DEMO_HOVER_MARK}])`)
						.replace(ACTIVE, `:is(:active,[${DEMO_ACTIVE_MARK}])`);
					if (marked !== selector) rule.selectorText = marked;
				}
			}
			// Group rules hold rules, and so does a style rule that nests others.
			if (rule instanceof view.CSSGroupingRule) restyle(rule.cssRules);
		}
	};
	const style = (sheet: CSSStyleSheet | null): void => {
		if (sheet === null || styled.has(sheet)) return;
		let rules: CSSRuleList;
		try {
			rules = sheet.cssRules;
		} catch {
			// Another origin's stylesheet keeps its rules to itself.
			return;
		}
		styled.add(sheet);
		restyle(rules);
	};
	for (const sheet of document.styleSheets) style(sheet);
	const observer = new view.MutationObserver((records) => {
		for (const record of records) {
			for (const node of record.addedNodes) {
				if (node instanceof view.HTMLStyleElement) style(node.sheet);
				if (!(node instanceof view.HTMLLinkElement)) continue;
				if (node.sheet === null) {
					node.addEventListener('load', () => style(node.sheet), { once: true });
				} else {
					style(node.sheet);
				}
			}
		}
	});
	observer.observe(document.head, { childList: true });
	return () => observer.disconnect();
}
