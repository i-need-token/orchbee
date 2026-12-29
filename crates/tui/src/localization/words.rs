//! One message in every shipped locale, for the words a feature declares beside its own values.
use super::Locale;

/// One message in every shipped locale. A new locale adds a field here, so no declaration
/// compiles until it carries the new text.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Words {
    en_us: &'static str,
    zh_cn: &'static str,
}

/// The same message in `en-US` and `zh-CN`; commands, identifiers and placeholders stay as
/// written in both.
pub(crate) const fn words(en_us: &'static str, zh_cn: &'static str) -> Words {
    Words { en_us, zh_cn }
}

impl Locale {
    /// The shipped locale this one is not, whose names a search finds as well.
    pub(crate) const fn other(self) -> Self {
        match self {
            Self::EnUs => Self::ZhCn,
            Self::ZhCn => Self::EnUs,
        }
    }

    pub(crate) const fn words(self, words: Words) -> &'static str {
        match self {
            Self::EnUs => words.en_us,
            Self::ZhCn => words.zh_cn,
        }
    }

    /// `names` in a sentence. Chinese parts them by "、": its "和" would stand right against a Latin
    /// name.
    pub(crate) fn listed(self, names: &[String]) -> String {
        match (self, names) {
            (Self::EnUs, [first, second]) => format!("{first} and {second}"),
            (Self::EnUs, [first @ .., last]) if !first.is_empty() => {
                format!("{}, and {last}", first.join(", "))
            }
            (Self::EnUs, _) => names.concat(),
            (Self::ZhCn, _) => names.join("、"),
        }
    }
}
