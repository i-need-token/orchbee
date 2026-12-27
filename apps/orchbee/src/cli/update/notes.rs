//! The release notes a feed names in `extensions.notes`: one document of what the offered version
//! and those before it changed, in the window's languages, which the window shows while it offers the
//! version. A run that found a newer version asks for it last, once the update is done and recorded,
//! and keeps it in the store root as `notes.json`, byte for byte as the feed signs it; a run that
//! finds it there asks for nothing. No answer of a run speaks of it: without it the window names the
//! version alone, and the next run that finds the version tries again.
use super::{
    Context,
    acquire::Source,
    feed::{Feed, NOTES_LIMIT},
    install::sha256,
};
use crate::release_store::{NOTES, ReleaseStore};
use orchbee_local_runtime::PrivateCache;
use std::path::Path;

/// Keeps the notes `feed` names in the store at `root`. A transfer that fails, a file other than the
/// signed one, a store another writer holds and a failed write leave the store as it was.
pub(super) fn keep(root: &Path, source: &Source, feed: &Feed, context: &mut Context) {
    let Some(named) = &feed.notes else {
        return;
    };
    let signed =
        |bytes: &Vec<u8>| bytes.len() as u64 == named.size && sha256(bytes) == named.sha256;
    let stored = PrivateCache::read_existing(root, NOTES, NOTES_LIMIT).ok();
    if stored.flatten().as_ref().is_some_and(signed) {
        return;
    }
    let fetched = source
        .artifact(&named.url)
        .ok()
        .and_then(|document| document.notes(context));
    let Some(bytes) = fetched.filter(signed) else {
        return;
    };
    if let Ok(mut store) = ReleaseStore::acquire(root) {
        let _ = store.replace_notes(&bytes);
    }
}
