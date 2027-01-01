//! The windows of an account's allowances, as an Agent tells them one by one.

use super::{Limits, Window};

pub(super) const FIVE_HOURS: u32 = 5 * 60;
pub(super) const WEEK: u32 = 7 * 24 * 60;
/// Names the windows for all models together: an account that has one of them no longer is not told
/// of it.
pub(super) const ALL_MODELS: &str = "all-models";

/// One window of an allowance.
pub(super) struct Row {
    /// The models it is for, when it is not for all.
    pub(super) models: Option<String>,
    pub(super) window: Window,
}

/// A window of `minutes`, of which `percent` is used.
pub(super) fn row(
    minutes: u32,
    models: Option<String>,
    percent: f64,
    resets_at: Option<u64>,
) -> Row {
    let window = Window {
        minutes: Some(minutes),
        used: Window::hundredths(percent),
        resets_at,
    };
    Row { models, window }
}

/// Puts the windows of the same models together, those of an account on `plan` where that is known.
pub(super) fn gathered(
    rows: impl Iterator<Item = Row>,
    plan: Option<&str>,
    at: u64,
) -> Vec<Limits> {
    let mut gathered: Vec<Limits> = Vec::new();
    for Row { models, window } in rows {
        if let Some(limits) = gathered.iter_mut().find(|limits| limits.models == models) {
            limits.windows.push(window);
            continue;
        }
        gathered.push(Limits {
            id: models.clone().unwrap_or_else(|| ALL_MODELS.to_owned()),
            models,
            plan: plan.map(str::to_owned),
            at,
            refused: false,
            windows: vec![window],
        });
    }
    gathered
}
