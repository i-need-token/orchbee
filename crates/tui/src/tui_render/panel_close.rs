//! Paints the admitted Panel close confirmation and returns only controls and draw proof tied
//! to its exact confirmation token. It does not submit closure or infer physical disposal from
//! the displayed state.

use super::close_question::{self, CloseQuestion};
use super::modal::DialogRow;
use crate::confirmation_control::CloseControls;
use crate::localization::Locale;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_presentation::ModalPresentation;
use crate::tui_theme::{Role, Theme};
use crate::workbench_client::PanelCloseConfirmationView;
use crate::workbench_state::PanelCloseConfirmationToken;
use ratatui::{Frame, layout::Rect};

pub(super) struct PanelModalDraw {
    pub(super) area: Rect,
    pub(super) prompt: ModalPresentation<PanelCloseConfirmationToken>,
    /// Whether it showed the question's box.
    pub(super) boxed: bool,
}

/// The localized decision a Panel close presents, resolved before geometry.
struct PanelCloseCopy {
    title: String,
    /// The closed Panel and its Tab, as target and context rows. A child terminal's or a
    /// content's question names it itself and has neither, as the GUI asks it.
    target: Option<(String, String)>,
    /// Every content the close of a Panel holding several ends, in their order; empty otherwise.
    contents: Vec<String>,
    dissolves_tab: bool,
    consequence: String,
}

/// How many of a closed Panel's contents its question names before it counts the rest.
const LISTED_CONTENTS: usize = 3;

pub(super) fn render(
    frame: &mut Frame<'_>,
    locale: Locale,
    confirmation: &PanelCloseConfirmationView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> PanelModalDraw {
    let (title, target) = match (
        confirmation.content_name(locale),
        confirmation.child_name(locale),
    ) {
        (Some(name), _) => (locale.content_close_title(&name), None),
        (None, Some(name)) => (locale.child_terminal_close_title(&name), None),
        (None, None) => (
            locale.panel_close_title().to_owned(),
            Some((
                locale.panel_close_target(
                    confirmation.panel_position(),
                    &confirmation.panel_label(locale),
                ),
                locale.panel_close_tab(&confirmation.tab_label(locale)),
            )),
        ),
    };
    let copy = PanelCloseCopy {
        title,
        target,
        contents: confirmation
            .contents(locale)
            .into_iter()
            .map(std::borrow::Cow::into_owned)
            .collect(),
        dissolves_tab: confirmation.dissolves_tab(),
        consequence: locale.close_warning(confirmation.impact()),
    };
    render_prepared(
        frame,
        locale,
        (confirmation.token(), confirmation.controls()),
        &copy,
        theme,
        hits,
    )
}

/// The same atomic admission and paint the production compositor uses, from resolved copy.
fn render_prepared(
    frame: &mut Frame<'_>,
    locale: Locale,
    (token, controls): (PanelCloseConfirmationToken, CloseControls),
    copy: &PanelCloseCopy,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> PanelModalDraw {
    let question = CloseQuestion {
        title: &copy.title,
        rows: &|| rows(copy, locale),
        controls,
        target: &|control| HitTarget::PanelClose { token, control },
    };
    close_question::paint(frame, &question, locale, theme, hits).map_or(
        PanelModalDraw {
            area: Rect::default(),
            prompt: ModalPresentation::NotPresented,
            boxed: false,
        },
        |draw| PanelModalDraw {
            area: draw.area,
            prompt: ModalPresentation::Presented(token),
            boxed: draw.boxed,
        },
    )
}

/// What closes and where, then what closing it ends.
fn rows(copy: &PanelCloseCopy, locale: Locale) -> Vec<DialogRow<'_>> {
    let mut rows = Vec::new();
    if let Some((target, tab)) = &copy.target {
        rows.extend([
            DialogRow::Target(target.as_str().into()),
            DialogRow::Context(tab.as_str().into()),
            DialogRow::Blank,
        ]);
    }
    // A Panel holding several contents names each it closes, as a set of Tabs names its Tabs.
    if !copy.contents.is_empty() {
        for name in copy.contents.iter().take(LISTED_CONTENTS) {
            rows.push(DialogRow::Item(
                crate::terminal_text::sanitize_terminal_text(name),
                Role::TextPrimary,
            ));
        }
        if let Some(more) = copy
            .contents
            .len()
            .checked_sub(LISTED_CONTENTS)
            .filter(|more| *more > 0)
        {
            rows.push(DialogRow::Item(
                locale.panel_close_more_contents(more).into(),
                Role::TextSecondary,
            ));
        }
        rows.push(DialogRow::Blank);
    }
    if copy.dissolves_tab {
        rows.push(DialogRow::Prose(locale.panel_close_last_panel().into()));
    }
    rows.push(DialogRow::Prose(copy.consequence.as_str().into()));
    rows
}

#[cfg(test)]
mod tests;
