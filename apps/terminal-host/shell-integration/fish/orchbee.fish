# Orchbee's managed fish startup. The Terminal Host gives an interactive fish one more argument,
# --init-command, which reads this file after fish has read every startup file of the person's and
# before the first prompt. None of those files is ever written. It runs in fish 3.1 and later; the
# Host gives it to no older one. The marks use the managed PowerShell's private grammar:
#   before each prompt: APC ready, then the prompt ends with OSC 133 P and OSC 133 B, and a right
#     prompt, which fish draws after it, stands between OSC 133 P;k=r and OSC 133 B;
#   when a line runs: OSC 133 C, then APC start;<token> once ORCHBEE_RUN_TOKEN holds it;
#   after it: OSC 133 D;<status>, APC finish;<token>;<status>, and the token unset.
# fish writes OSC 133 A, C and D itself since 4.0 and B since 4.3, unless its mark-prompt feature is
# off, so this file adds only what the running fish leaves out. The prompt functions carry marks
# while a prompt waits and are the person's own again while a command runs.
# A line Orchbee submits starts with ": orchbee-run:<32 hex digits>; ", a no-op that names its
# token; that line is removed from the history. The Agent start the launch carried runs once, before
# the first prompt, after every startup file and every prompt event handler. It runs from here since
# fish gives the terminal to no program that an event handler or a prompt function starts.
# `agy` becomes the program ORCHBEE_ANTIGRAVITY names, which starts Antigravity so that it hands over
# its limits. A function, which an alias is in fish, and a script of the person's of that name stay
# theirs.

# Read again only by what asks fish where a prompt function copied below came from.
set -q __orchbee_seed
and exit

set -g __orchbee_start $ORCHBEE_AGENT_START
set -e ORCHBEE_AGENT_START
set -e ORCHBEE_RUN_TOKEN

set -g __orchbee_run ''
set -g __orchbee_count 0
# Run tokens are this seed, read once, and a counter, so every token is unique and nonzero.
set -g __orchbee_seed (command od -An -N12 -tx1 /dev/urandom 2>/dev/null | string replace -ar '[^0-9a-f]' '' | string join '')
if test (string length "$__orchbee_seed") -ne 24
    set __orchbee_seed (for i in 1 2 3 4 5 6
        builtin printf '%04x\n' (builtin random 0 65535)
    end | string join '')
end

# What the running fish leaves out: the marks that end a prompt, and those around a command.
set -g __orchbee_prompt_end
set -g __orchbee_marks_commands
status test-feature mark-prompt 2>/dev/null
if test $status -eq 1; or string match -q '3.*' -- $version
    set __orchbee_prompt_end \e']133;P'\a\e']133;B'\a
    set __orchbee_marks_commands 1
else if string match -qr '^4\.[0-2](\D|$)' -- $version
    set __orchbee_prompt_end \e']133;B'\a
end

function __orchbee_mint
    set __orchbee_count (builtin math $__orchbee_count + 1)
    set __orchbee_run (builtin printf '%s%08x' $__orchbee_seed $__orchbee_count)
end

function __orchbee_mark_start
    builtin printf '\e_orchbee.command.v1;start;%s\e\\' $__orchbee_run
end

function __orchbee_mark_finish --argument-names code
    builtin printf '\e_orchbee.command.v1;finish;%s;%s\e\\' $__orchbee_run $code
    set __orchbee_run ''
end

function __orchbee_prompt --on-event fish_prompt
    set -l code $status
    test "$argv" = __orchbee
    and return
    # The prompt of a `read`, which fish up to 3.4 reports too, in a command, named by `$_`, or in
    # the start. A command that runs no more was ended by Ctrl+C: fish 3.1 reports no end of it.
    if set -q ORCHBEE_RUN_TOKEN
        test "$_" = fish; and not set -q __orchbee_start[1]
        or return
        __orchbee_end_command $code
    end
    # Ctrl+C ended the start, which takes the function that runs it along.
    set -q __orchbee_start[1]
    and __orchbee_end_start $code
    __orchbee_mark_prompts
    # fish 4.0 turns bracketed paste on only after it drew the prompt, and a line can come sooner.
    string match -q '3.*' -- $version
    or builtin printf '\e[?2004h'
    builtin printf '\e_orchbee.command.v1;ready\e\\'
end

function __orchbee_preexec --on-event fish_preexec
    __orchbee_restore_prompts
    test -n "$__orchbee_marks_commands"
    and builtin printf '\e]133;C\a'
    # Tide reads its prompt again from the file that defined it, which fish forgets in a copy.
    string match -q 'tide *' -- $argv[1]; and set -q __orchbee_prompt_file
    and builtin source $__orchbee_prompt_file
    if set __orchbee_run (__orchbee_submitted $argv[1])
        builtin history delete --exact --case-sensitive -- $argv[1]
        # fish wrote the line to its file before this, and takes it out there only when it saves.
        builtin history save
    else
        __orchbee_mint
    end
    set -gx ORCHBEE_RUN_TOKEN $__orchbee_run
    __orchbee_mark_start
end

function __orchbee_postexec --on-event fish_postexec
    set -l code $status
    set -q ORCHBEE_RUN_TOKEN
    and __orchbee_end_command $code
end

function __orchbee_end_command --argument-names code
    test -n "$__orchbee_marks_commands"
    and builtin printf '\e]133;D;%s\a' $code
    __orchbee_mark_finish $code
    set -e ORCHBEE_RUN_TOKEN
end

# Prints the token of a line Orchbee submitted.
function __orchbee_submitted --argument-names line
    string match -qr '^: orchbee-run:[0-9a-f]{32}; ' -- $line
    and string sub -s 15 -l 32 -- $line
end

# Lets the prompt functions end in marks, until the next command runs.
function __orchbee_mark_prompts
    __orchbee_restore_prompts
    if test -n "$__orchbee_prompt_end"; and builtin functions -q fish_prompt
        set -l file (builtin functions --details fish_prompt)
        string match -q '/*' -- $file; and test $file != (status filename)
        and set -g __orchbee_prompt_file $file
        builtin functions --copy fish_prompt __orchbee_fish_prompt
        function fish_prompt --description __orchbee
            set -l text (__orchbee_fish_prompt $argv)
            set -q text[1]
            or set text ''
            set text[-1] "$text[-1]$__orchbee_prompt_end"
            string join \n -- $text
        end
    end
    if builtin functions -q fish_right_prompt
        builtin functions --copy fish_right_prompt __orchbee_fish_right_prompt
        function fish_right_prompt --description __orchbee
            set -l text (__orchbee_fish_right_prompt $argv)
            builtin printf '\e]133;P;k=r\a%s\e]133;B\a' (string join '' -- $text)
        end
    end
end

function __orchbee_restore_prompts
    for name in fish_prompt fish_right_prompt
        builtin functions -q __orchbee_$name
        or continue
        # One defined anew since then stays.
        set -l details (builtin functions --details --verbose $name)
        if test "$details[5]" = __orchbee
            builtin functions -e $name
            builtin functions --copy __orchbee_$name $name
        end
        builtin functions -e __orchbee_$name
    end
end

function __orchbee_run_start
    builtin emit fish_prompt __orchbee
    set -g __orchbee_job_control interactive
    status is-full-job-control
    and set __orchbee_job_control full
    status is-no-job-control
    and set __orchbee_job_control none
    status job-control full
    __orchbee_mint
    # A local, so it is gone when Ctrl+C ends this function before its end.
    set -lx ORCHBEE_RUN_TOKEN $__orchbee_run
    # fish 3 turned bracketed paste on with the event above.
    builtin printf '\e[?2004l'
    __orchbee_mark_start
    builtin eval $__orchbee_start
    __orchbee_end_start $status
end

function __orchbee_end_start --argument-names code
    if test -z "$__orchbee_run"
        __orchbee_mint
        __orchbee_mark_start
    end
    __orchbee_mark_finish $code
    set -e __orchbee_start
    if set -q __orchbee_job_control
        status job-control $__orchbee_job_control
        set -e __orchbee_job_control
    end
    # The first prompt goes over a line the start left unfinished, so that line is ended here.
    set -l size (command stty size 2>/dev/null | string split ' ')
    and builtin printf '%*s\r\e[K' (builtin math $size[2] - 1) ''
    return $code
end

if set -q ORCHBEE_ANTIGRAVITY[1]; and not builtin functions -q agy; and command -sq agy
    set -l head (command head -c 2 (command -s agy) 2>/dev/null)
    if test "$head" != '#!'
        # Nothing follows the program, so Ctrl+Z stops it as it stops a program they typed.
        function agy --description 'Antigravity, whose limits Orchbee shows'
            if test -x "$ORCHBEE_ANTIGRAVITY"
                $ORCHBEE_ANTIGRAVITY $argv
            else
                command agy $argv
            end
        end
    end
end

# `if`, so the first prompt finds no failure when there is no start.
if set -q __orchbee_start[1]
    __orchbee_run_start
end
