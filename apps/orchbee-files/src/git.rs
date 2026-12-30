//! The File Bar's Git engine: repository discovery, status and its refresh schedule, reads,
//! operations and the credential and editor relay, each run through the Git command line.

mod blame;
mod branching;
mod command;
mod commits;
mod consents;
mod discovery;
mod engine;
mod errors;
mod gitmodules;
mod graph;
mod graph_writes;
mod helper;
mod history;
mod json;
mod line_counts;
mod mutations;
mod native_paths;
mod output;
mod porcelain;
pub(crate) mod ports;
mod preview;
mod reads;
mod records;
mod reflog;
mod refresh;
mod relay;
mod remote;
mod runner;
mod searched_paths;
mod serve;
mod show;
mod status;
mod workspace;
mod worktrees;

pub(crate) use self::{helper::helper, serve::Service};

#[cfg(test)]
mod tests;
