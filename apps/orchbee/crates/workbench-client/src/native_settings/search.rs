//! The settings Search lists: every setting a category of the Settings window shows, in the
//! window's order, each with what it is set to. A theme list is the one setting that names the
//! theme in use. Search goes to a setting and changes nothing.

use super::catalog::{Category, Filter, Group};
use super::text::setting_value;
use super::{Confirmed, Row};
use crate::client_actions::{SearchEntry, SearchRow};
use crate::localization::Locale;

/// Every row Search can list, whatever the values: each category's setting rows in the window's
/// order. A row's place here names it, so it stays the same row while values come and go.
fn catalog() -> impl Iterator<Item = (Category, Group, Row)> {
    Category::all()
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
                    // About's version and update control are facts, which Search does not list.
                    .filter(|row| !matches!(row, Row::Version | Row::Updates))
                    .map(move |row| (*category, *group, row))
            })
        })
}

/// The category and the row of the setting Search lists at `place`.
pub(super) fn landing(place: u16) -> Option<(Category, Row)> {
    catalog()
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
pub(super) fn entries(confirmed: &Confirmed, unlisted: bool, locale: Locale) -> Vec<SearchEntry> {
    let filter = Filter::of("", &confirmed.values, unlisted, &confirmed.published);
    let categories = Category::all();
    catalog()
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
            // The window's own search finds a row by its description, group and category too, in
            // either language; what shows as the detail matches as the detail.
            let mut aliases: Vec<String> = Vec::new();
            for each in [locale, locale.other()] {
                for alias in [
                    Some(row.description(each)),
                    group.heading(each),
                    Some(category.name(each)),
                ]
                .into_iter()
                .flatten()
                {
                    if !alias.is_empty()
                        && alias != detail
                        && !aliases.iter().any(|kept| kept == alias)
                    {
                        aliases.push(alias.to_owned());
                    }
                }
            }
            // The prompt is the person's own words, which Search never shows.
            let end = (row != Row::QuotaResumePrompt)
                .then(|| {
                    setting_value(
                        &confirmed.values,
                        row,
                        row.text_key().and_then(|key| confirmed.text(key)),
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
