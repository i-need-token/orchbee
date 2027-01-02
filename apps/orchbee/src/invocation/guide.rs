//! Which page of the offline Agent guide an `orchbee --skill` invocation asks for. A topic follows
//! the command families it tells about, so a family's help can name its topic.

use super::{
    ExpectedValue, FailureEnvelope, ParseFailure, Request, UsageContext, UsageReason, grammar,
    unexpected_argument, usage_with,
};

pub(super) const CONTEXT: UsageContext = UsageContext::Literal("orchbee --skill");

/// What one invocation prints.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum GuidePage {
    /// The page to read first, which lists the topics.
    Start,
    Topic(GuideTopic),
    /// The start page and every topic.
    All,
}

/// One topic, by the word that asks for it and that marks its page in the guide.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct GuideTopic(&'static str);

/// Each topic with the command families it tells about, in the order of the guide.
const TOPICS: &[(&str, &[&str])] = &[
    ("agent", &["agent"]),
    ("terminal", &["terminal"]),
    ("port", &["port", "process"]),
    (
        "layout",
        &[
            "workspace",
            "tab",
            "panel",
            "content",
            "layout",
            "project",
            "worktree",
            "repository",
            "client",
            "launch-profile",
        ],
    ),
    (
        "session",
        &[
            "session",
            "server",
            "status",
            "doctor",
            "config",
            "operation",
            "update",
            "channel",
        ],
    ),
    ("machine", &["machine", "lent"]),
    ("browser", &["browser"]),
    ("plugin", &["plugin", "popup"]),
    ("events", &["events"]),
    ("output", &["api", "completion"]),
    ("changes", &[]),
];

impl GuideTopic {
    pub(crate) const fn as_str(self) -> &'static str {
        self.0
    }

    /// The topics this build has; a release leaves out those about surfaces it withholds.
    pub(crate) fn all() -> impl Iterator<Item = Self> {
        TOPICS
            .iter()
            .filter(|(name, _)| grammar::offered(&[name]))
            .map(|(name, _)| Self(name))
    }

    pub(crate) fn named(word: &str) -> Option<Self> {
        Self::all().find(|topic| topic.0 == word)
    }

    /// The topic that tells about the command family `family`.
    pub(crate) fn about(family: &str) -> Option<Self> {
        TOPICS
            .iter()
            .find(|(_, families)| families.contains(&family))
            .and_then(|(name, _)| Self::named(name))
    }
}

/// The request for the page that `words`, what follows `--skill`, name.
pub(super) fn request(words: &[&str], envelope: FailureEnvelope) -> Result<Request, ParseFailure> {
    let page = match words {
        [] => GuidePage::Start,
        ["all"] => GuidePage::All,
        [word] => GuidePage::Topic(GuideTopic::named(word).ok_or_else(|| {
            usage_with(
                UsageReason::InvalidValue {
                    context: CONTEXT,
                    option: "--skill",
                    value: (*word).to_owned(),
                    expected: ExpectedValue::GuideTopic,
                },
                envelope,
            )
        })?),
        [_, extra, ..] => return Err(unexpected_argument(CONTEXT, extra, envelope)),
    };
    Ok(Request::Skill(page))
}
