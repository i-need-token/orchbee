//! How much of a window is used where nobody says so, as Claude Code does only once it is used up.
//! What the account used in it is compared, at list prices, with what it could use in the last one
//! that was used up.

use super::accounts::{Account, Window};
use super::filters::{Filters, Gate};
use super::periods::{STEP_MINUTES, Span};
use super::ranges::{Moment, row_span};
use super::table::{Dimension, Table};

/// The share of what an account could use that others may have used unnoticed.
const DOUBT: f64 = 0.1;

/// Says how much of its long window each of `accounts` used, where that can be told.
pub(super) fn estimate(accounts: &mut [Account], table: &Table, moment: &Moment<'_>) {
    for account in accounts {
        let window = account.long.as_ref();
        let used = window.and_then(|window| used_of(account, window, table, moment));
        if let (Some(used), Some(window)) = (used, &mut account.long) {
            window.used = Some(used);
            window.estimated = true;
        }
    }
}

/// The share of `window` that `account` used.
fn used_of(account: &Account, window: &Window, table: &Table, moment: &Moment<'_>) -> Option<f64> {
    let span = window.span.filter(|_| window.used.is_none())?;
    let last = window.reached.last().filter(|last| last.to <= span.from)?;
    let full = Span {
        from: last.from,
        to: last.to + STEP_MINUTES,
    };
    let agent =
        Filters::default().with_only(Dimension::Agent, std::slice::from_ref(&account.agent));
    if !table.reaches_back(full.from, &Gate::of(table, &agent)) {
        return None;
    }
    let sums = |span: Span, accounts: &[String]| {
        let only = agent.with_only(Dimension::Account, accounts);
        table.sums(row_span(span, moment), &Gate::of(table, &only))
    };
    let could = sums(full, &account.members);
    let nobody = table.members[Dimension::Account].iter().filter(|member| {
        member.name.is_empty() && member.agent.as_deref() == Some(account.agent.as_str())
    });
    let nobody: Vec<String> = nobody.map(|member| member.key.clone()).collect();
    let doubt = if nobody.is_empty() {
        0.0
    } else {
        sums(full, &nobody).cost.max(sums(span, &nobody).cost)
    };
    // Conversations that cannot be told apart any more stand in rows of whole days.
    if could.folded || doubt > could.cost * DOUBT {
        return None;
    }
    let share = sums(span, &account.members).cost / could.cost;
    // More than all of it says that the allowance is another one now.
    (share <= 1.0).then_some(share)
}
