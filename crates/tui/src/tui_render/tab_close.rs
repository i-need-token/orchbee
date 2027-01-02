//! Paints the admitted Tab close modal and returns token-bound control geometry and
//! presentation evidence. It does not accept a close decision or perform terminal lifecycle
//! effects.

use super::close_question::{self, CloseQuestion};
use super::modal::DialogRow;
use crate::localization::Locale;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_presentation::ModalPresentation;
use crate::tui_theme::{Role, Theme};
use crate::workbench_client::CloseConfirmationView;
use crate::workbench_state::{CloseConfirmationToken, CloseSetScope};
use ratatui::{Frame, layout::Rect};

pub(super) struct ModalDraw {
    pub(super) area: Rect,
    pub(super) prompt: ModalPresentation<CloseConfirmationToken>,
    /// Whether it showed the question's box.
    pub(super) boxed: bool,
}

pub(super) fn render(
    frame: &mut Frame<'_>,
    locale: Locale,
    confirmation: &CloseConfirmationView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> ModalDraw {
    // An Area or a floating window closes with all its Tabs, and its confirmation names it.
    let title = match (confirmation.set_scope(), confirmation.set_count()) {
        (Some(CloseSetScope::Area), _) => locale.close_area_title().to_owned(),
        (Some(CloseSetScope::FloatingWindow), _) => locale.close_floating_window_title().to_owned(),
        (_, Some(count)) => locale.close_set_title(count),
        (_, None) => locale.close_title().to_owned(),
    };
    let question = CloseQuestion {
        title: &title,
        rows: &|| rows(confirmation, locale),
        controls: confirmation.controls(),
        target: &|control| HitTarget::TabClose {
            token: confirmation.token(),
            control,
        },
    };
    close_question::paint(frame, &question, locale, theme, hits).map_or(
        ModalDraw {
            area: Rect::default(),
            prompt: ModalPresentation::NotPresented,
            boxed: false,
        },
        |draw| ModalDraw {
            area: draw.area,
            prompt: ModalPresentation::Presented(confirmation.token()),
            boxed: draw.boxed,
        },
    )
}

/// The Tabs that close, then what closing them ends.
fn rows<'a>(confirmation: &CloseConfirmationView<'a>, locale: Locale) -> Vec<DialogRow<'a>> {
    let mut rows = Vec::new();
    if let Some(count) = confirmation.set_count() {
        // Names are previews, not target identities; each truncates to the dialog width.
        for (position, label) in confirmation
            .set_labels(locale)
            .unwrap_or_default()
            .into_iter()
            .take(3)
        {
            rows.push(DialogRow::Item(
                format!("#{position} · {label}").into(),
                Role::TextPrimary,
            ));
        }
        if count > 3 {
            rows.push(DialogRow::Item(
                locale.close_set_more(count - 3).into(),
                Role::TextSecondary,
            ));
        }
    } else {
        rows.push(DialogRow::Target(confirmation.target_label(locale)));
    }
    rows.push(DialogRow::Blank);
    rows.push(DialogRow::Prose(
        locale.close_warning(confirmation.impact()).into(),
    ));
    rows
}
