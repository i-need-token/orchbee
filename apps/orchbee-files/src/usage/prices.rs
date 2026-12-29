//! What providers charge for a model's tokens, from the list `scripts/update-usage-prices.mjs`
//! keeps and this build carries. A price holds for a time, for prompts up to a length and for the
//! provider's usual service; the list says how much more or less its other services cost. A model
//! the list does not name has no price, and none is guessed from its relatives.

use std::collections::HashMap;

use orchbee_agent_records::usage::Speed;

const LIST: &str = include_str!("prices.tsv");
/// The lengths of a prompt, in tokens, past which some model of the list costs more. Rows keep
/// only between which of them their prompts lie, so a new bound needs every record read again.
const BOUNDS: [u64; 7] = [32_000, 100_000, 128_000, 200_000, 256_000, 272_000, 512_000];

/// How many of [`BOUNDS`] a prompt passes.
pub(super) fn class(prompt: u64) -> u8 {
    let passed = BOUNDS.iter().filter(|bound| prompt > **bound).count();
    u8::try_from(passed).unwrap_or(u8::MAX)
}

/// US dollars for a million tokens of each kind.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(super) struct Rates {
    pub(super) input: f64,
    pub(super) cache_write: f64,
    pub(super) cache_write_hour: f64,
    pub(super) cache_read: f64,
    pub(super) output: f64,
}

/// What some answers of one model are charged at.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(super) struct Price {
    pub(super) rates: Rates,
    /// US dollars for a thousand web searches.
    pub(super) search: f64,
    /// Whether it is the price of prompts so long that they cost more.
    pub(super) long: bool,
    /// How many times the usual service's price it is, for one that has its own.
    pub(super) multiple: Option<f64>,
}

pub(super) struct Prices {
    /// The day the list was made, as `YYYY-MM-DD`.
    pub(super) checked: &'static str,
    models: HashMap<String, Model>,
}

pub(super) struct Model {
    /// The provider's own spelling.
    pub(super) name: &'static str,
    /// In the order of time, and within a period by the length of the prompt.
    tiers: Vec<Tier>,
}

struct Tier {
    /// The first day since 1970 the price no longer holds on.
    until: Option<u32>,
    /// How many of [`BOUNDS`] a prompt passes at least.
    class: u8,
    rates: Rates,
    search: f64,
    /// What the fast, the ultrafast and the flexible service cost as a multiple.
    factors: [Option<f64>; 3],
}

impl Prices {
    pub(super) fn bundled() -> Self {
        // The list is part of this build, and a test reads it.
        Self::parse(LIST).expect("the bundled price list is well formed")
    }

    fn parse(list: &'static str) -> Option<Self> {
        let mut lines = list.lines();
        let checked = lines.next()?;
        let _columns = lines.next()?;
        let mut models: HashMap<String, Model> = HashMap::new();
        for line in lines {
            let mut cells = line.split('\t');
            let name = cells.next()?;
            let tier = Tier::parse(cells)?;
            let model = models.entry(plain(name)).or_insert_with(|| Model {
                name,
                tiers: Vec::new(),
            });
            // Two spellings of one name are one model at one price.
            if model.name == name {
                model.tiers.push(tier);
            }
        }
        Some(Self { checked, models })
    }

    /// The model an Agent calls `name`. A gateway puts the maker in front of a name; a cloud, a dated
    /// release and an Agent that says how hard the model is to think put something behind it.
    pub(super) fn find(&self, name: &str) -> Option<&Model> {
        let mut name = name;
        let steps: [fn(&str) -> &str; 8] = [
            |name| name,
            |name| name.rsplit('/').next().unwrap_or(name),
            |name| {
                name.rsplit_once("anthropic.")
                    .map_or(name, |(_, name)| name)
            },
            |name| name.split(['[', '@']).next().unwrap_or(name),
            |name| cut_number(name, ":").unwrap_or(name),
            |name| cut_number(name, "-v").unwrap_or(name),
            undated,
            without_effort,
        ];
        steps.iter().find_map(|step| {
            name = step(name);
            self.models.get(&plain(name))
        })
    }
}

impl Model {
    /// What an answer costs that came on `day` since 1970 to a prompt of `class` at `speed`. A
    /// service the list names no price of is charged as the usual one.
    pub(super) fn price(&self, day: u32, class: u8, speed: Speed) -> Option<Price> {
        let holds = |tier: &&Tier| tier.until.is_none_or(|until| day < until);
        let until = self.tiers.iter().find(holds)?.until;
        let tier = self
            .tiers
            .iter()
            .rfind(|tier| tier.until == until && tier.class <= class)?;
        let [fast, ultrafast, flex] = tier.factors;
        let multiple = match speed {
            Speed::Standard => None,
            Speed::Fast => fast,
            Speed::Ultrafast => ultrafast,
            Speed::Flex => flex,
        };
        let factor = multiple.unwrap_or(1.0);
        let rates = tier.rates;
        Some(Price {
            rates: Rates {
                input: rates.input * factor,
                cache_write: rates.cache_write * factor,
                cache_write_hour: rates.cache_write_hour * factor,
                cache_read: rates.cache_read * factor,
                output: rates.output * factor,
            },
            search: tier.search,
            long: tier.class > 0,
            multiple,
        })
    }
}

impl Tier {
    fn parse<'a>(mut cells: impl Iterator<Item = &'a str>) -> Option<Self> {
        const NONE: &str = "-";
        let until = match cells.next()? {
            NONE => None,
            day => Some(day_of(day)?),
        };
        let above: u64 = cells.next()?.parse().ok()?;
        let class = match above {
            0 => 0,
            above => u8::try_from(BOUNDS.iter().position(|bound| *bound == above)? + 1).ok()?,
        };
        let mut number = || match cells.next()? {
            NONE => Some(None),
            cell => cell.parse::<f64>().ok().map(Some),
        };
        let tier = Self {
            until,
            class,
            rates: Rates {
                input: number()??,
                cache_write: number()??,
                cache_write_hour: number()??,
                cache_read: number()??,
                output: number()??,
            },
            search: number()??,
            factors: [number()?, number()?, number()?],
        };
        cells.next().is_none().then_some(tier)
    }
}

/// `name` as it is compared: some write `5.6` where others write `5-6`.
fn plain(name: &str) -> String {
    name.to_ascii_lowercase().replace('.', "-")
}

/// `name` without `mark` and the number behind it at its end.
fn cut_number<'a>(name: &'a str, mark: &str) -> Option<&'a str> {
    let (start, number) = name.rsplit_once(mark)?;
    let digits = !number.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit());
    digits.then_some(start)
}

/// `name` without the day of its release at its end, as in `-20251001` or `-2026-03-05`.
fn undated(name: &str) -> &str {
    let dated = |length: usize| {
        let (start, day) = name.split_at_checked(name.len().checked_sub(length)?)?;
        let digits = day.bytes().filter(u8::is_ascii_digit).count();
        (day.starts_with('-') && digits == 8 && day.len() - digits == length - 8).then_some(start)
    };
    dated("-20251001".len())
        .or_else(|| dated("-2026-03-05".len()))
        .unwrap_or(name)
}

/// `name` without how hard the model is to think, which does not change what a token costs.
fn without_effort(name: &str) -> &str {
    let (start, effort) = name.rsplit_once('-').unwrap_or((name, ""));
    match effort {
        "minimal" | "low" | "medium" | "high" | "xhigh" | "max" => start,
        _ => name,
    }
}

/// Whether a gateway gives the model `name` away, which it then says in the name.
pub(super) fn is_free(name: &str) -> bool {
    name.ends_with("-free") || name.ends_with(":free")
}

/// The days from 1970-01-01 to `day`, written `YYYY-MM-DD`.
fn day_of(day: &str) -> Option<u32> {
    let milliseconds = orchbee_agent_records::rfc3339_milliseconds(&format!("{day}T00:00:00Z"))?;
    u32::try_from(milliseconds / 86_400_000).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundled_list_is_well_formed_and_names_no_model_twice_at_different_prices() {
        let prices = Prices::parse(LIST).unwrap();
        assert!(day_of(prices.checked).is_some());
        for model in prices.models.values() {
            // The last price holds until further notice, each from the shortest prompt on.
            assert_eq!(model.tiers.last().unwrap().until, None, "{}", model.name);
            assert!(
                model.price(0, 0, Speed::Standard).is_some(),
                "{}",
                model.name
            );
            let periods: Vec<u32> = model.tiers.iter().filter_map(|tier| tier.until).collect();
            assert!(periods.is_sorted(), "{}", model.name);
        }
    }

    #[test]
    fn a_model_is_found_under_the_names_gateways_and_releases_give_it() {
        let prices = Prices::bundled();
        let found = |name: &str| prices.find(name).map(|model| model.name);
        for name in [
            "claude-opus-5-6",
            "claude-opus-5-6[1m]",
            "anthropic/claude-opus-5.6",
            "us.anthropic.claude-opus-5-6-20261101-v1:0",
            "claude-opus-5-6@20261101",
        ] {
            assert_eq!(found(name), Some("claude-opus-5-6"), "{name}");
        }
        assert_eq!(found("openai/gpt-5.4-2026-03-05"), Some("gpt-5.4"));
        assert_eq!(found("gemini-4-hydrogen-xhigh"), Some("gemini-4-hydrogen"));
        assert_eq!(found("qwen3.7-max"), Some("qwen3.7-max"));
        // A relative is no price.
        assert_eq!(found("claude-opus-9"), None);
        assert_eq!(found("codex-auto-review"), None);
    }

    #[test]
    fn a_price_follows_the_day_the_prompt_and_the_service() {
        let list = concat!(
            "2026-12-23\n",
            "model\tuntil\tabove\tinput\twrite\twrite-hour\tread\toutput\tsearch\tfast\tultrafast\tflex\n",
            "m\t1970-01-11\t0\t4\t5\t5\t1\t20\t10\t2\t-\t0.5\n",
            "m\t1970-01-11\t272000\t8\t10\t10\t2\t30\t10\t2\t-\t0.5\n",
            "m\t-\t0\t5\t6\t6\t1\t30\t10\t2\t6\t-\n",
        );
        let prices = Prices::parse(list).unwrap();
        let model = prices.find("m").unwrap();
        let input = |day, prompt, speed| {
            let price = model.price(day, class(prompt), speed).unwrap();
            (price.rates.input, price.long)
        };
        assert_eq!(input(9, 272_000, Speed::Standard), (4.0, false));
        assert_eq!(input(9, 272_001, Speed::Standard), (8.0, true));
        assert_eq!(input(9, 272_001, Speed::Fast), (16.0, true));
        assert_eq!(input(9, 1, Speed::Flex), (2.0, false));
        assert_eq!(input(10, 272_001, Speed::Standard), (5.0, false));
        assert_eq!(input(10, 1, Speed::Ultrafast), (30.0, false));
        assert_eq!(input(10, 1, Speed::Flex), (5.0, false));
    }
}
