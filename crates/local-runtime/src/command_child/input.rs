//! What a command reads on its standard input while it runs, shared by each platform's capture
//! loop. It is written between the drains of the outputs and never waits, so a command that does not
//! read it still ends by its own exit, its cancellation or its deadline.
use orchbee_local_ipc::ChildInputWriter;
use std::{
    io::{self, Write},
    process::Stdio,
};

/// The most one write takes.
const CHUNK: usize = 32 * 1024;
/// How often one turn of the loop writes, before the outputs are drained again.
const WRITES: usize = 8;

/// The standard input of a command.
#[derive(Clone, Copy)]
pub(crate) enum CommandInput<'a> {
    /// The null device.
    Nothing,
    /// These bytes, after which it ends.
    Whole(&'a [u8]),
    /// `opening`, and then what `dialogue` says.
    Asked {
        opening: &'a [u8],
        dialogue: Dialogue<'a>,
    },
}

impl<'a> From<Option<&'a [u8]>> for CommandInput<'a> {
    fn from(input: Option<&'a [u8]>) -> Self {
        input.map_or(Self::Nothing, Self::Whole)
    }
}

/// Questions to a command that answers them as they come and ends with its input.
#[derive(Clone, Copy)]
pub(crate) struct Dialogue<'a> {
    /// Whether all that was printed so far says that the command reads now.
    pub(crate) begun: &'a dyn Fn(&[u8]) -> bool,
    /// Written then.
    pub(crate) questions: &'a [u8],
    /// Whether all that was printed so far answers them. The input ends then.
    pub(crate) answered: &'a dyn Fn(&[u8]) -> bool,
}

/// The parent's end of a command's input.
pub(super) struct Feed<'a> {
    /// None once the input ended.
    pipe: Option<ChildInputWriter>,
    /// What is still to be written.
    rest: &'a [u8],
    dialogue: Option<Dialogue<'a>>,
    asked: bool,
    /// How much had been printed when the dialogue was looked at last.
    heard: usize,
}

impl<'a> Feed<'a> {
    /// Opens the input, whose other end the command gets.
    pub(super) fn open(input: CommandInput<'a>) -> io::Result<(Self, Stdio)> {
        let (rest, dialogue) = match input {
            CommandInput::Nothing => (None, None),
            CommandInput::Whole(bytes) => (Some(bytes), None),
            CommandInput::Asked { opening, dialogue } => (Some(opening), Some(dialogue)),
        };
        let (pipe, stdin) = match rest {
            Some(_) => ChildInputWriter::pipe().map(|(pipe, stdin)| (Some(pipe), stdin))?,
            None => (None, Stdio::null()),
        };
        let feed = Self {
            pipe,
            rest: rest.unwrap_or_default(),
            dialogue,
            asked: false,
            heard: 0,
        };
        Ok((feed, stdin))
    }

    /// Writes what the pipe takes now, and ends the input once nothing follows what the command
    /// `printed` so far.
    pub(super) fn write(&mut self, printed: &[u8]) -> io::Result<()> {
        for _ in 0..WRITES {
            if self.rest.is_empty() && !self.goes_on(printed) {
                self.pipe = None;
            }
            let Some(pipe) = self.pipe.as_mut().filter(|_| !self.rest.is_empty()) else {
                return Ok(());
            };
            match pipe.write(&self.rest[..self.rest.len().min(CHUNK)]) {
                Ok(0) => return Err(io::ErrorKind::WriteZero.into()),
                Ok(written) => self.rest = &self.rest[written..],
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => return Ok(()),
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                // A command can reject without consuming its input. Its output and its status
                // still count: closing its input is not a transport failure.
                Err(error) if error.kind() == io::ErrorKind::BrokenPipe => {
                    self.pipe = None;
                    return Ok(());
                }
                Err(error) => return Err(error),
            }
        }
        Ok(())
    }

    /// Whether more may follow, taking up what is to be written next.
    fn goes_on(&mut self, printed: &[u8]) -> bool {
        let Some(dialogue) = self.dialogue else {
            return false;
        };
        if printed.len() == self.heard {
            return true;
        }
        self.heard = printed.len();
        if self.asked {
            return !(dialogue.answered)(printed);
        }
        if (dialogue.begun)(printed) {
            self.asked = true;
            self.rest = dialogue.questions;
        }
        true
    }
}
