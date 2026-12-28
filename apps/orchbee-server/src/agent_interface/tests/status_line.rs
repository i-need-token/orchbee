//! A status line of the person's own under the recorded screens, printed as public status lines for
//! agy print theirs, and as rows that look like agy's own: under agy's footer and in its place,
//! close under the screen and with blank rows between.
use orchbee_workbench_protocol::{AgentInterface, AgentInterfaceSurface};

use super::super::{Recognizers, interface};
use super::screens::MODEL;
use super::{Capture, RECORDED, capture, screen};

/// What a command prints for a window `columns` wide, as rows, each under a name. Those of `true`
/// look like rows that agy draws at the foot of a page or of a menu.
fn printed(columns: usize) -> Vec<(&'static str, bool, Vec<String>)> {
    let rows = |rows: &[&str]| rows.iter().map(|row| (*row).to_owned()).collect::<Vec<_>>();
    let rule = "─".repeat(columns);
    let edge = format!(" {:>1$}", "ctx 72% · 5h 45% · 7d 12%", columns - 1);
    let mut tall = vec!["~/work/demo on main".to_owned()];
    tall.extend((1..24).map(|row| format!("  worker {row}  ok  {}%", row * 4)));
    vec![
        ("one word", false, rows(&["main"])),
        (
            "a row of parts",
            false,
            rows(&[
                "● READY ╱ Sample 4 Argon ╱ main*  │   ctx ██████░········ 42.5% · tasks 1 · sandbox off",
            ]),
        ),
        (
            "a frame",
            false,
            rows(&[
                "╭─ ◆ THINKING ╱ Sample 4 Argon ╱ main*",
                "├─ [████████░░░░░░░░░░░░] 84.2k/200k (42%)",
                "╰─ 5h 42% · 7d 18% ───────────",
            ]),
        ),
        (
            "a table",
            false,
            rows(&[
                "someone@example.com │ demo │ ⎇ main │ Sample 4 Argon (high) │ Today $1.23",
                "  ───────────────────────────────────────────────────────────────────",
                "  Sample 5h   [█████░]  83% ~2h4m  │ Other 5h   [██████] 100% ~4h59m",
                "  ≈ Budget (Sample): 5h ~$163.01/$196.49 │ week ~$362.25/$732.44",
            ]),
        ),
        (
            "one space before every row",
            false,
            rows(&[
                " fbce29fe │ [tool_use] │ my-project │ artifacts:2 │ Sample Plan",
                " [Sample 4 Argon (High)] │ v1.0.2 │ ↑116.7k ↓35.4k",
                "",
                " ctx ##############------ 72% >200k │ 5h #########-|--------- 45% (2h30m)",
            ]),
        ),
        ("a row that ends at the edge", false, vec![edge]),
        (
            "blank rows between",
            false,
            rows(&[
                "\u{e0b6} 🌿 ● feature|REBASE 2/5 ⇡1 \u{e0b4} 📝 Lines: +128 −34 \u{e0b4}",
                " ",
                "\u{e0b6} ⏳ 5h: ●●●●●●●●•••• 72.0% rem \u{e0b4}",
                " ",
                "\u{e0b6} main \u{e0b4}",
            ]),
        ),
        (
            "an error of agy's",
            false,
            rows(&[
                "⚠ Statusline Error",
                "command failed: exit status 1 (stderr: error: too many arguments.)",
            ]),
        ),
        (
            "counts after arrows",
            false,
            rows(&["↑ 116.7k · ↓ 35.4k", "f1 87%  f2 12%"]),
        ),
        ("24 rows", false, tall),
        ("a rule", true, vec![rule.clone(), "main".to_owned(), rule]),
        (
            "a turning mark",
            true,
            rows(&["⠋ Building the site", "  ⣾ 3 of 5"]),
        ),
        ("a marked choice", true, rows(&["> main", "  main"])),
        (
            "a sentence of keys",
            true,
            rows(&["Press Enter to retry or Esc to close."]),
        ),
        ("key hints", true, rows(&["  ↑/↓ Navigate · enter Select"])),
    ]
}

/// `rows` as far as a window `columns` wide shows them.
fn cut(rows: &[String], columns: usize) -> Vec<String> {
    let wide = |c: char| c > '\u{1f000}' || c == '⏳';
    (rows.iter())
        .map(|row| {
            let mut left = columns;
            row.chars()
                .take_while(|c| {
                    let cells = if wide(*c) { 2 } else { 1 };
                    let fits = left >= cells;
                    left = left.saturating_sub(cells);
                    fits
                })
                .collect()
        })
        .collect()
}

/// Whether `row` is agy's footer: what it says on the left, or the model.
pub(super) fn is_footer(row: &str) -> bool {
    let left = row.trim_start().split("  ").next().unwrap_or_default();
    let says = [" for shortcuts", " to cancel", " queued messages"];
    row.ends_with(MODEL)
        || row.contains(&format!("{MODEL} · "))
        || says.iter().any(|said| left.ends_with(said))
}

/// `given` without what only agy's footer tells: the mode, the model and what goes on in the
/// background, and whether the turn itself still runs beside a sub-agent's request, which then counts
/// as if it did.
pub(super) fn without_footer(mut given: AgentInterface) -> AgentInterface {
    if let AgentInterface::Read {
        surface:
            AgentInterfaceSurface::Main {
                busy,
                subagent,
                mode,
                model,
                at_work,
                ..
            },
        ..
    } = &mut given
    {
        (*mode, *model, *at_work) = (None, None, None);
        *busy |= subagent.is_some();
    }
    given
}

/// The title of the page `given` shows.
fn page(given: &AgentInterface) -> Option<&str> {
    match given {
        AgentInterface::Read {
            surface: AgentInterfaceSurface::Page { page },
            ..
        } => Some(&page.title),
        _ => None,
    }
}

/// Under agy's footer a status line hides nothing, whatever it looks like. In the footer's place it
/// hides what only the footer tells, and one that looks like agy's own rows may leave a screen
/// unread or add to a page that names no keys of its own, but no screen reads as another one.
#[test]
fn a_status_line_hides_no_more_than_the_footer_tells() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let read = |capture: &Capture| recognizers.read(&screen(capture), None);
    let mut unsure = Vec::new();
    for (at, (name, text)) in RECORDED.iter().enumerate() {
        let recorded = capture(text);
        let last = (recorded.rows.iter()).rposition(|row| !row.is_empty());
        let Some(foot) = last.filter(|&foot| is_footer(&recorded.rows[foot])) else {
            continue;
        };
        let columns = usize::from(recorded.columns);
        let alone = interface(read(&recorded).as_ref(), &recorded.rows);
        for (line, (kind, alike, rows)) in printed(columns).into_iter().enumerate() {
            let rows = cut(&rows, columns);
            // Every line stands under every screen in one of the places, which take turns.
            let (under, blank) = [(true, 0), (false, 0), (true, 2), (false, 2)][(at + line) % 4];
            let case = format!("{name}, {kind}, under the footer: {under}, {blank} blank rows");
            let from = if under { foot + 1 } else { foot };
            let mut shown = recorded.clone();
            let drawn = std::iter::repeat_n(String::new(), blank).chain(rows.iter().cloned());
            shown.rows.splice(from..=foot, drawn);
            // Where no text field has the cursor, agy hides it under the last row it drew.
            shown.cursor = (shown.cursor).filter(|(_, row)| usize::from(*row) < foot);
            let reading = read(&shown);
            let found = interface(reading.as_ref(), &shown.rows);
            let line = from + blank..from + blank + rows.len();
            let told = reading.map(|reading| reading.status_line.rows);
            if under {
                assert_eq!(found, alone, "{case}");
            } else {
                let more = page(&found).is_some() && page(&found) == page(&alone);
                let found = without_footer(found);
                let whole = without_footer(alone.clone());
                let same = found == whole && told.as_ref().is_none_or(|told| *told == line);
                if alike && !same && (more || told.is_none()) {
                    unsure.push(case);
                    continue;
                }
                assert_eq!(found, whole, "{case}");
            }
            if let Some(told) = told {
                assert_eq!(told, line, "{case}");
            }
        }
    }
    assert!(unsure.len() < 20, "{unsure:#?}");
}
