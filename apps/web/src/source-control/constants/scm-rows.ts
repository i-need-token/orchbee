import { VIRTUAL_TREE_ROW_HEIGHT } from '../../virtual-tree';

/** Every Source Control row's height in CSS pixels, a list row's for repository, group and file rows. */
export const SCM_ROW_HEIGHT = VIRTUAL_TREE_ROW_HEIGHT;

/**
 * A commit input's editor at its smallest: one line of 20 px with 3 px above and below, which with
 * its box's edges is a field as high as the button below it.
 */
export const SCM_COMMIT_INPUT_MIN_HEIGHT = 26;

/** What a commit input's row adds around its editor: its box's edges and 4 px above and below. */
export const SCM_INPUT_ROW_PADDING = 10;

/** An action button's row: a 28 px button with 4 px above and below. */
export const SCM_BUTTON_ROW_HEIGHT = 36;

/** The repositories the Repositories list fits before it scrolls, VS Code's `scm.repositories.visible`. */
export const SCM_VISIBLE_REPOSITORIES = 10;
