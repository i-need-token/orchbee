//! How high the curve stands: between which amounts its axis runs, the round ones beside it, and a
//! smooth line through its points that never swings past one of them. The rules are those of the web
//! client's page, `model/trendShapes.ts`.

// module-layer: values

use super::count::{Curve, Metric, Stretch, Sums};

/// A rate over less than this share of the average use says nothing and would stretch the axis.
const LEAST_USE: f64 = 0.01;
const RATE_STEP: f64 = 0.05;
/// What the steps of the scale are multiples of, by a power of ten.
const ROUND_STEPS: [f64; 7] = [1.0, 2.0, 2.5, 5.0, 10.0, 20.0, 50.0];
const ROUNDING: f64 = 1e-9;
/// With fewer points nobody has to be told which is the highest.
const PEAK_FROM: usize = 3;

/// A smooth line through what the points come to; it has a gap at those that say nothing.
struct Line {
    amounts: Vec<Option<f64>>,
    /// How steep it is at each.
    leans: Vec<f64>,
}

impl Line {
    fn through(amounts: Vec<Option<f64>>) -> Self {
        let slope = |from: usize| Some((*amounts.get(from + 1)?)? - amounts[from]?);
        let lean = |at: usize| match (at.checked_sub(1).and_then(slope), slope(at)) {
            (Some(before), Some(after)) if before * after > 0.0 => {
                2.0 * before * after / (before + after)
            }
            (Some(_), Some(_)) | (None, None) => 0.0,
            (Some(only), None) | (None, Some(only)) => only,
        };
        let leans = (0..amounts.len()).map(lean).collect();
        Self { amounts, leans }
    }

    /// How high it is at `place`, counted in points. A point beside a gap reaches `reach` into it.
    fn at(&self, place: f64, reach: f64) -> Option<f64> {
        let from = place.floor() as usize;
        let t = place.fract();
        let amount = |at: usize| self.amounts.get(at).copied().flatten();
        match (amount(from), amount(from + 1)) {
            (Some(left), Some(right)) => {
                let (squared, cubed) = (t * t, t * t * t);
                let turned = 3.0f64.mul_add(squared, -2.0 * cubed);
                Some(
                    left * (1.0 - turned)
                        + right * turned
                        + self.leans[from] * (cubed - 2.0 * squared + t)
                        + self.leans[from + 1] * (cubed - squared),
                )
            }
            (Some(left), None) if t <= reach => Some(left),
            (None, Some(right)) if 1.0 - t <= reach => Some(right),
            _ => None,
        }
    }
}

/// How one number went, on an axis from `low` to `high`.
pub(crate) struct Trend {
    metric: Metric,
    low: f64,
    high: f64,
    /// What the parts of the number come to, each on the ones below it; the number alone where it
    /// has none.
    edges: Vec<Line>,
    /// The points that are whole: beyond lies a time that is cut short, whose amount is not to be
    /// taken for a change.
    whole: Stretch,
    /// The highest point; nothing where that says nothing.
    pub(crate) peak: Option<usize>,
}

impl Trend {
    /// How `metric` went, which came to `total`. While older records are still being read it begins
    /// with the first point that has any: what was not read yet is not nothing.
    pub(crate) fn of(curve: &Curve, metric: Metric, total: &Sums, complete: bool) -> Self {
        let buckets = &curve.buckets;
        let count = buckets.len();
        let used = |bucket: &super::count::Bucket| bucket.sums.requests > 0.0;
        let began = if complete {
            0
        } else {
            buckets.iter().position(used).unwrap_or(count)
        };
        let rate = metric == Metric::CacheRate;
        let least = if rate {
            total.tokens / count.max(1) as f64 * LEAST_USE
        } else {
            0.0
        };
        let amounts: Vec<Option<f64>> = buckets
            .iter()
            .enumerate()
            .map(|(point, bucket)| {
                let says = point >= began && bucket.sums.tokens >= least;
                bucket.sums.of(metric).filter(|_| says)
            })
            .collect();
        let known = || amounts.iter().flatten().copied();
        let most = known().fold(0.0, f64::max);
        let (low, high) = if rate {
            // The rates of most days lie close together: the axis begins a little below the lowest.
            let lowest = known().fold(1.0, f64::min);
            let steps = (lowest / RATE_STEP - 0.2).floor();
            ((steps * RATE_STEP).max(0.0), 1.0)
        } else {
            (0.0, if most > 0.0 { most } else { 1.0 })
        };
        let peak = amounts
            .iter()
            .position(|amount| *amount == Some(most))
            .filter(|_| !rate && most > 0.0 && count >= PEAK_FROM);
        let parts = buckets.first().map_or(0, |_| curve.parts(0).len());
        let edges = if parts == 0 {
            vec![Line::through(amounts)]
        } else {
            let mut below = vec![0.0; count];
            (0..parts)
                .map(|part| {
                    let over = (0..count).map(|point| {
                        below[point] += curve.parts(point)[part];
                        (point >= began).then_some(below[point])
                    });
                    Line::through(over.collect())
                })
                .collect()
        };
        let cut = |point: Option<usize>| {
            count > 1 && point.is_some_and(|point| buckets[point].cut.is_some())
        };
        let last = count.checked_sub(1);
        Self {
            metric,
            low,
            high,
            edges,
            whole: Stretch {
                from: usize::from(cut(Some(0))),
                to: last.unwrap_or_default() - usize::from(cut(last)),
            },
            peak,
        }
    }

    /// How high `amount` stands, from 0 at the foot of the axis to 1 at its head.
    pub(crate) fn height(&self, amount: f64) -> f64 {
        ((amount - self.low) / (self.high - self.low)).clamp(0.0, 1.0)
    }

    /// How high each layer reaches at `place`, counted in points, from the lowest up; nothing where
    /// the curve has a gap, into which a point beside it reaches as far as `reach`.
    pub(crate) fn layers(&self, place: f64, reach: f64) -> Option<Vec<f64>> {
        let edges = self.edges.iter();
        edges
            .map(|edge| Some(self.height(edge.at(place, reach)?)))
            .collect()
    }

    /// Whether the curve at `place` only leads to a time that is cut short.
    pub(crate) fn leads_out(&self, place: f64) -> bool {
        place < self.whole.from as f64 || place > self.whole.to as f64
    }

    /// Round amounts above the foot of the axis, about as many as `lines`.
    pub(crate) fn ticks(&self, lines: usize) -> Vec<f64> {
        let lines = lines as f64;
        let reach = self.high - self.low;
        let power = 10_f64.powf((reach / lines).log10().floor());
        // A line of the rate stands at a whole percentage, and nobody makes half a request.
        let whole = |size: f64| (size - size.round()).abs() < ROUNDING;
        let stands = |step: f64| match self.metric {
            Metric::Requests | Metric::Conversations => step >= 1.0 && whole(step),
            Metric::CacheRate => whole(step * 100.0),
            Metric::Tokens | Metric::Cost => true,
        };
        let step = ROUND_STEPS
            .into_iter()
            .map(|round| round * power)
            .find(|step| stands(*step) && reach / step < lines + 1.0);
        let Some(step) = step else {
            return Vec::new();
        };
        let first = (self.low / step + ROUNDING).ceil() as u32;
        (first..)
            .map(|count| f64::from(count) * step)
            .take_while(|amount| *amount <= self.high + ROUNDING)
            .collect()
    }
}
