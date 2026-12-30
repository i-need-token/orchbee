//! The settings Search lists: every setting a category of the Settings window shows, in the
//! window's order, each with what it is set to. A theme list is the one setting that names the
//! theme in use. Search goes to a setting and changes nothing.

use super::catalog::{Category, Filter, Group, Offers, found_by};
use super::text::setting_value;
use super::{Confirmed, Row};
use crate::client_actions::{SearchEntry, SearchRow};
use crate::localization::Locale;

/// Every row Search can list, whatever the values: each category's setting rows in the window's
/// order. A row's place here names it, so it stays the same row while values come and go.
fn catalog(saved_machines: bool) -> impl Iterator<Item = (Category, Group, Row)> {
    Category::all(saved_machines)
        .iter()
        .filter(|category| category.searched())
        .flat_map(|category| {
            category.groups().iter().flat_map(move |group| {
                let rows = match group {
                    Group::LightThemes => vec![Row::LightTheme],
                    Group::DarkThemes => vec![Row::DarkTheme],
                    group => group.rows(),
                };
                rows.into_iter()
                    // About's version, update control and pages are no settings; Search lists the
                    // pages among the Actions.
                    .filter(|row| !matches!(row, Row::Version | Row::Updates | Row::HintPage(_)))
                    .map(move |row| (*category, *group, row))
            })
        })
}

/// The category and the row of the setting Search lists at `place`.
pub(super) fn landing(place: u16, saved_machines: bool) -> Option<(Category, Row)> {
    catalog(saved_machines)
        .nth(usize::from(place))
        .map(|(category, _, row)| (category, row))
}

/// A row named after an Agent, which only its group tells apart from the same Agent's other rows.
const fn named_after_agent(row: Row) -> bool {
    matches!(
        row,
        Row::AutoAllowClaude
            | Row::AutoAllowCodex
            | Row::AutoAllowGemini
            | Row::AutoAllowOpenCode
            | Row::AgentLaunchProvider(_)
    )
}

/// The settings `confirmed` shows now, as Search lists them in `locale`.
pub(super) fn entries(
    confirmed: &Confirmed,
    offers: Offers,
    saved_machines: bool,
    locale: Locale,
) -> Vec<SearchEntry> {
    let filter = Filter::of(
        "",
        locale,
        &confirmed.values,
        confirmed.plan_limits(),
        offers,
        &confirmed.published,
    );
    let categories = Category::all(saved_machines);
    catalog(saved_machines)
        .enumerate()
        .filter(|(_, (_, _, row))| filter.shows(*row))
        .filter_map(|(place, (category, group, row))| {
            let row_place = u16::try_from(place).ok()?;
            let name = row.name(locale);
            let alternate = row.name(locale.other());
            let detail = match group.heading(locale) {
                Some(heading) if named_after_agent(row) => heading,
                _ => category.name(locale),
            };
            // What finds a row in the window finds it here; what shows as the detail matches as
            // the detail.
            let aliases = found_by(row, category, group, detail)
                .into_iter()
                .map(str::to_owned)
                .collect();
            // The prompt is the person's own words, which Search never shows.
            let end = (row != Row::QuotaResumePrompt)
                .then(|| {
                    setting_value(
                        &confirmed.values,
                        row,
                        row.key().and_then(|key| confirmed.scalar(key)),
                    )
                })
                .flatten()
                .map(|value| locale.settings_value(value))
                .filter(|value| !value.is_empty());
            let order = categories
                .iter()
                .position(|each| *each == category)
                .unwrap_or(categories.len());
            Some(SearchEntry {
                row: SearchRow::Setting(row_place),
                name: name.to_owned(),
                alternate: (alternate != name).then(|| alternate.to_owned()),
                aliases,
                detail: detail.to_owned(),
                end,
                group: Some((order, category.words())),
                waiting: None,
                current: false,
                order: place,
                disconnected: false,
                glyph: None,
            })
        })
        .collect()
}
