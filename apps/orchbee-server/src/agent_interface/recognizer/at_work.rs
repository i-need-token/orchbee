//! What goes on beside the conversation, as agy's footer counts it behind the model.
use super::super::AtWork;

/// The cells that both counts take at most: ` · 12 subagents · /agents · 12 task(s) · /tasks`.
const ROOM: usize = 48;

/// What `drawn`, the right part of a footer with `free` cells before it, counts; none where agy may
/// have left a count out, the first thing it does without in a narrow row. `asks` says that a
/// sub-agent waits for the person.
pub(super) fn counted(drawn: &str, free: usize, asks: bool) -> Option<AtWork> {
    let count = |whats: &[&str]| {
        let number = |part: &str| {
            let part = part.trim_start_matches("⚑ ");
            (whats.iter()).find_map(|what| part.strip_suffix(what)?.parse().ok())
        };
        drawn.split(" · ").find_map(number).unwrap_or(0)
    };
    // A sub-agent that waits may be counted as that alone, among the other conversations of this agy
    // that wait.
    let waiting: u16 = if asks {
        count(&[" needs you", " need you"])
    } else {
        0
    };
    let subagents = count(&[" subagent", " subagents", " subagent(s)"]).max(waiting);
    (free >= ROOM).then(|| AtWork {
        subagents,
        tasks: count(&[" task", " tasks", " task(s)"]),
    })
}
