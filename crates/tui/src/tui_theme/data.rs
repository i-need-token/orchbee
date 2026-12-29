//! The colors of a chart: one for each part of it, and a softer one while nobody points at it.

use super::{Color, ColorLevel, Style, Theme, quantize_color};

/// The parts a chart tells apart: five, and what these leave.
pub(crate) const DATA_PARTS: usize = 6;

/// How much of its color a part shows over the canvas: a filled area carries less contrast than
/// text needs. What the named parts leave is a weaker ink than the first one's.
const PART: f64 = 0.84;
const REST: f64 = 0.36;
/// How much of that an area shows at rest, so that the points a person looks at stand out of it.
const AT_REST: f64 = 0.75;

/// How much of itself a mark keeps beside the ones a person looks at.
const ASIDE: f64 = 0.28;

/// The first part is ink and the others take Tab group accents, in an order that keeps two that
/// follow each other apart for the common kinds of color blindness in most shipped themes; the
/// legend names every part beside its color.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct DataPalette {
    parts: [Color; DATA_PARTS],
    /// The same at rest; the parts' own colors where the theme has no canvas to mix them with.
    at_rest: [Color; DATA_PARTS],
}

fn over(color: [u8; 3], canvas: [u8; 3], share: f64) -> [u8; 3] {
    // The weighted channel stays within 0..=255, so rounding cannot truncate.
    let mix = |at: usize| {
        (f64::from(color[at]) * share + f64::from(canvas[at]) * (1.0 - share)).round() as u8
    };
    [mix(0), mix(1), mix(2)]
}

const fn rgb([red, green, blue]: [u8; 3]) -> Color {
    Color::Rgb(red, green, blue)
}

impl DataPalette {
    /// Named ANSI colors resolved by the host palette. They are marks and never text.
    pub(super) const TERMINAL: Self = Self::plain([
        Color::Reset,
        Color::LightBlue,
        Color::Yellow,
        Color::LightMagenta,
        Color::Green,
        Color::DarkGray,
    ]);

    const fn plain(parts: [Color; DATA_PARTS]) -> Self {
        Self {
            parts,
            at_rest: parts,
        }
    }

    pub(super) fn named(
        ink: [u8; 3],
        [blue, orange, pink, green]: [[u8; 3]; 4],
        canvas: [u8; 3],
    ) -> Self {
        let [first, second, third, fourth, fifth] =
            [ink, blue, orange, pink, green].map(|color| over(color, canvas, PART));
        let parts = [first, second, third, fourth, fifth, over(ink, canvas, REST)];
        Self {
            parts: parts.map(rgb),
            at_rest: parts.map(|color| rgb(over(color, canvas, AT_REST))),
        }
    }

    /// Only truecolor has a softer one for each. The nearest of sixteen colors may be the same for two
    /// parts, so that level names one for each.
    pub(super) fn quantize(self, level: ColorLevel) -> Self {
        match level {
            ColorLevel::Truecolor => self,
            ColorLevel::Ansi256 => {
                Self::plain(self.parts.map(|color| quantize_color(color, level)))
            }
            ColorLevel::Ansi16 => Self::TERMINAL,
            ColorLevel::Monochrome => Self::plain([Color::Reset; DATA_PARTS]),
        }
    }

    pub(crate) fn part(&self, part: usize) -> Color {
        self.parts[part.min(DATA_PARTS - 1)]
    }

    /// Whether color tells the parts apart; without it their marks do.
    pub(crate) fn colored(&self) -> bool {
        self.parts[1] != Color::Reset
    }

    pub(crate) fn at_rest(&self, part: usize) -> Color {
        self.at_rest[part.min(DATA_PARTS - 1)]
    }

    /// Whether a part has a softer color at rest. Without one, the others step back behind the points
    /// a person looks at.
    pub(crate) fn rests(&self) -> bool {
        self.at_rest != self.parts
    }
}

impl Theme {
    /// A chart's mark that steps back behind the ones a person looks at.
    pub(crate) fn data_aside(&self, mark: Style) -> Style {
        let mut aside = self.faded(mark, ASIDE, false);
        if let Some(ground) = mark.bg {
            aside.bg = self.faded(Style::new().fg(ground), ASIDE, false).fg;
        }
        aside
    }
}
