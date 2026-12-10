//! A staging: the release of a followed version sent on an online link's `install` channel while
//! the link serves its other channels. On its own thread it picks the release held for the
//! remote's system or downloads one, then opens the channel, whose sender writes the release. The
//! Machine hears each step as it hears a copy's; giving the staging up, as ending the carrier
//! does, stops a download and keeps the release from being sent.
//! `docs/machines.md#following-this-computer` owns the rules.

use super::{
    super::{
        sources::{Downloads, Releases},
        state::Shared,
    },
    copy::{download, tell},
};
use crate::cli::update;
use orchbee_machine_protocol::{Token, hub::InstallFailure};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
};

/// Starts staging `releases` on the link of `carrier`, whose remote is of `platform` and
/// `architecture`, until it is `given_up`; false when its thread could not start.
pub(super) fn start(
    shared: &Arc<Shared>,
    carrier: u64,
    releases: Arc<Releases>,
    downloads: Option<Arc<Downloads>>,
    (platform, architecture): (Token, Token),
    given_up: &Arc<AtomicBool>,
) -> bool {
    let (shared, ended) = (shared.clone(), given_up.clone());
    thread::Builder::new()
        .name("orchbee-hub-stage".into())
        .spawn(move || {
            let held = releases.get(&platform, &architecture);
            let source = match held {
                Some(source) => source,
                None => match downloads
                    .as_deref()
                    .filter(|_| update::unpacks_machine_release(platform.as_str()))
                {
                    Some(downloads) => {
                        let remote = (&platform, &architecture, releases.version());
                        match download(&shared, downloads, carrier, remote, &ended) {
                            Some(source) => source,
                            None => return,
                        }
                    }
                    None => {
                        return tell(&shared, carrier, &ended, |machine, cx| {
                            machine.install_failed(carrier, InstallFailure::NoRelease, cx)
                        });
                    }
                },
            };
            let mut hub = shared.lock();
            // A staging given up meanwhile sends nothing; the Machine already settled it.
            if ended.load(Ordering::Acquire) {
                return;
            }
            let sending = hub.carriers.get_mut(&carrier).is_none_or(|handle| {
                handle.source = Some(source);
                handle.install(&shared, carrier)
            });
            if !sending {
                hub.machine_of(carrier, |machine, cx| {
                    machine.install_failed(carrier, InstallFailure::Failed, cx)
                });
            }
            drop(hub);
            shared.wake();
        })
        .is_ok()
}
