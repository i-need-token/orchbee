//! Read-only views of terminals this window draws without holding them: the last line a
//! picture-in-picture shows, and the panes of an Area of Tabs it shows without the focus. A view's
//! viewer claims neither the terminal's size nor its input, and takes a frame only when the Server
//! hints that one is ready, so a quiet terminal costs nothing. Each set of views holds a bounded
//! number at a time; what it cannot hold shows without one.

// module-layer: workflow

pub mod target;

pub use target::ReadOnlyTarget;

use crate::terminal_projection::TerminalProjection;
use orchbee_client_exchange::time::Instant;
use orchbee_terminal_protocol::TerminalTextFrame;
use std::{
    io,
    rc::Rc,
    sync::{Arc, Mutex},
};

/// The pictures-in-picture of one window that may hold a view at a time.
pub const MAXIMUM_PICTURE_VIEWS: usize = 4;

/// The panes of the Areas one window shows without the focus that may hold a view at a time.
pub const MAXIMUM_PANEL_VIEWS: usize = 4;

/// What a view's run publishes for the window.
#[derive(Clone, Default)]
pub struct ReadOnlyLatest {
    /// Grows with each publication.
    pub serial: u64,
    /// The terminal as its last applied frame shows it.
    pub projection: Option<Arc<TerminalProjection>>,
    /// The run ended: the terminal left, its viewer was refused, or the connection failed.
    pub ended: bool,
}

/// What one view's run shares with the window that starts it.
pub struct ReadOnlyLaunch {
    pub target: ReadOnlyTarget,
    /// Where the run publishes.
    pub output: Arc<Mutex<ReadOnlyLatest>>,
    /// Wakes the window after each publication.
    pub wake: Arc<dyn Fn() + Send + Sync>,
}

/// Starts the runs behind read-only views on the Session's Server.
pub trait ReadOnlyViewOrigin {
    /// Starts the run `launch` describes; it publishes into `launch`'s output until it ends.
    fn read_only_run(&self, launch: ReadOnlyLaunch) -> io::Result<Box<dyn ReadOnlyRun>>;
}

/// One view's run, under way on its own.
pub trait ReadOnlyRun {
    /// Asks the run to detach and stop, without waiting.
    fn interrupt(&mut self);
    /// Process exit: observes the run's end against the shared deadline.
    fn join_before(&mut self, deadline: Instant) -> io::Result<()>;
}

struct View {
    target: ReadOnlyTarget,
    output: Arc<Mutex<ReadOnlyLatest>>,
    latest: ReadOnlyLatest,
    run: Box<dyn ReadOnlyRun>,
}

/// A set of read-only views one window holds, which follows what it draws.
pub(crate) struct ReadOnlyViews {
    bound: usize,
    /// The bound port answered that it runs no views.
    unsupported: bool,
    origin: Option<Rc<dyn ReadOnlyViewOrigin>>,
    wake: Option<Arc<dyn Fn() + Send + Sync>>,
    views: Vec<View>,
}

impl ReadOnlyViews {
    /// A set that holds at most `bound` views at a time.
    pub(crate) const fn new(bound: usize) -> Self {
        Self {
            bound,
            unsupported: false,
            origin: None,
            wake: None,
            views: Vec::new(),
        }
    }

    /// Binds the Server port and the window's wake; views held before end.
    pub(crate) fn set_origin(
        &mut self,
        origin: Rc<dyn ReadOnlyViewOrigin>,
        wake: Arc<dyn Fn() + Send + Sync>,
    ) {
        self.close();
        self.unsupported = false;
        self.origin = Some(origin);
        self.wake = Some(wake);
    }

    /// Whether a view can run: a port is bound and has not answered that it runs none.
    pub(crate) fn available(&self) -> bool {
        self.origin.is_some() && !self.unsupported
    }

    /// Holds a view of each target `wanted` names, the earliest first while the bound allows, and
    /// ends every other. An ended view stays while it is wanted, so a terminal whose viewer was
    /// refused is not attached again with every frame, and a port that answered that it runs no
    /// views starts none until the window binds again.
    pub(crate) fn want(&mut self, wanted: &[ReadOnlyTarget]) {
        let wanted = &wanted[..wanted.len().min(self.bound)];
        self.views.retain_mut(|view| {
            let keep = wanted.contains(&view.target);
            if !keep {
                view.run.interrupt();
            }
            keep
        });
        let (Some(origin), Some(wake)) = (&self.origin, &self.wake) else {
            return;
        };
        if self.unsupported {
            return;
        }
        for target in wanted {
            if self.views.iter().any(|view| &view.target == target) {
                continue;
            }
            let output = Arc::new(Mutex::new(ReadOnlyLatest::default()));
            let run = match origin.read_only_run(ReadOnlyLaunch {
                target: target.clone(),
                output: Arc::clone(&output),
                wake: Arc::clone(wake),
            }) {
                Ok(run) => run,
                Err(error) => {
                    // No run: the target shows without a view until the window binds again.
                    self.unsupported |= error.kind() == io::ErrorKind::Unsupported;
                    continue;
                }
            };
            self.views.push(View {
                target: target.clone(),
                output,
                latest: ReadOnlyLatest::default(),
                run,
            });
        }
    }

    /// Takes what each run published since; true when a view changed.
    pub(crate) fn tick(&mut self) -> bool {
        let mut changed = false;
        for view in &mut self.views {
            let Ok(latest) = view.output.try_lock() else {
                continue;
            };
            if latest.serial != view.latest.serial {
                view.latest = latest.clone();
                changed = true;
            }
        }
        changed
    }

    /// The terminal `target` names as its view's last applied frame shows it.
    pub(crate) fn frame(&self, target: &ReadOnlyTarget) -> Option<&TerminalTextFrame> {
        self.views
            .iter()
            .find(|view| &view.target == target)?
            .latest
            .projection
            .as_deref()?
            .frame()
    }

    /// The bottom-most row that shows any text, without its surrounding blanks, of the terminal
    /// `target` names as its view's last applied frame shows it; history rows never count.
    pub(crate) fn last_line(&self, target: &ReadOnlyTarget) -> Option<String> {
        last_line(self.frame(target)?)
    }

    /// Asks every run to stop without waiting.
    pub(crate) fn request_stop(&mut self) {
        for view in &mut self.views {
            view.run.interrupt();
        }
    }

    /// Process exit: observes every run's end against one deadline; the first failure is reported.
    pub(crate) fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.request_stop();
        self.views
            .iter_mut()
            .map(|view| view.run.join_before(deadline))
            .fold(Ok(()), io::Result::and)
    }

    /// Ends every view; the runs detach on their own.
    pub(crate) fn close(&mut self) {
        self.request_stop();
        self.views.clear();
    }
}

fn last_line(frame: &TerminalTextFrame) -> Option<String> {
    frame
        .rows
        .iter()
        .filter_map(|row| {
            // Spacer cells of wide characters carry no text of their own.
            let text: String = row
                .cells
                .iter()
                .filter(|cell| cell.width < 2)
                .map(|cell| {
                    if cell.text.is_empty() {
                        " "
                    } else {
                        &*cell.text
                    }
                })
                .collect();
            let text = text.trim();
            (!text.is_empty()).then(|| (row.index, text.to_owned()))
        })
        .max_by_key(|(index, _)| *index)
        .map(|(_, text)| text)
}

#[cfg(test)]
mod tests;
