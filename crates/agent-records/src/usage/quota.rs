//! How Antigravity says what is left of its account's limits, in the answer to a question and to the
//! command of its status line alike: by the names of the windows, each for a family of models.

use super::rows::{FIVE_HOURS, Row, WEEK, row};
use crate::times::rfc3339_milliseconds;
use serde::{Deserialize, Serialize};

/// The families of models whose windows the account may have: Google's own, which are the Agent's,
/// and those of other makers. Only the answer to a question gives them a name, which is made for a
/// headline.
const OWN: &str = "gemini";
const OTHERS: &str = "3p";
const OTHER_MODELS: &str = "Claude, GPT";

/// What is left of one window.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub(super) struct Bucket {
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    disabled: bool,
    /// How much is left, where that is told as a share.
    #[serde(skip_serializing_if = "Option::is_none")]
    remaining_fraction: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reset_time: Option<String>,
}

impl Bucket {
    /// What it says of the window `name`, such as `gemini-5h` or `3p-weekly`. A family that is not
    /// known goes by the name `group`, where that is given.
    pub(super) fn row(&self, name: &str, group: Option<&str>) -> Option<Row> {
        let (family, lasts) = name.rsplit_once('-').unwrap_or(("", name));
        let minutes = match lasts {
            "weekly" => WEEK,
            "5h" => FIVE_HOURS,
            _ => return None,
        };
        let models = match family {
            OWN => None,
            OTHERS => Some(OTHER_MODELS),
            _ => match group? {
                group if family.is_empty() && group.starts_with("Gemini") => None,
                group => Some(group),
            },
        };
        let left = self.remaining_fraction.filter(|_| !self.disabled)?;
        let models = models.map(str::to_owned);
        let resets_at = self.reset_time.as_deref().and_then(rfc3339_milliseconds);
        Some(row(minutes, models, (1.0 - left) * 100.0, resets_at))
    }
}
