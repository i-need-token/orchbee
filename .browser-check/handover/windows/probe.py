"""A program to run inside a test terminal. Every line of its record is `<time> <pid> <what>`.

It proves by itself that it was never interrupted: a thread writes a beat every 100 ms, so a pause,
a restart or an end shows in the record whatever Orchbee says.
"""

import ctypes
import os
import subprocess
import sys
import threading
import time

mode, record = sys.argv[1], sys.argv[2]
args = sys.argv[3:]
lock = threading.Lock()
out = open(record, "a", buffering=1, encoding="utf-8")


def note(what):
    with lock:
        out.write(f"{time.time():.3f} {os.getpid()} {what}\n")


def beats():
    n = 0
    while True:
        n += 1
        note(f"beat {n}")
        time.sleep(0.1)


def put(text):
    sys.stdout.write(text)
    sys.stdout.flush()


def lines():
    """Reads lines for ever, records and echoes each."""
    while True:
        line = sys.stdin.readline()
        if line == "":
            note("eof")
            return
        line = line.rstrip("\r\n")
        note(f"line {line}")
        put(f"echo:{line}\n")
        if line == "quit":
            note("quit")
            os._exit(0)


if os.name == "posix":
    import signal

    signals = os.open(record, os.O_WRONLY | os.O_APPEND | os.O_CREAT)
    for name in ("SIGHUP", "SIGTERM", "SIGINT", "SIGWINCH", "SIGCONT", "SIGTSTP", "SIGPIPE"):
        def handler(number, frame, name=name):
            # Without the lock: a handler may interrupt this thread while it holds it.
            os.write(signals, f"{time.time():.3f} {os.getpid()} signal {name}\n".encode())
        signal.signal(getattr(signal, name), handler)

note("start " + mode)
threading.Thread(target=beats, daemon=True).start()

if mode == "echo":
    put("ready echo\n")
    lines()
elif mode == "noread":
    put("ready noread\n")
    while True:
        time.sleep(1)
elif mode == "tick":
    # A program that prints one line every so often, as a build or a server log does.
    every = float(args[0]) if args else 0.1
    threading.Thread(target=lines, daemon=True).start()
    n = 0
    while True:
        n += 1
        put(f"tick {n}\n")
        time.sleep(every)
elif mode == "flood":
    threading.Thread(target=lines, daemon=True).start()
    n = 0
    block = "".join(f"\x1b[3{i % 8}mflood {i:06d} {'x' * 60}\x1b[0m\r\n" for i in range(200))
    while True:
        n += 1
        put(block)
        if n % 50 == 0:
            note(f"flood {n}")
elif mode == "midseq":
    # Stops for ever inside a control sequence, as a program killed or paused in a write does.
    put("ready midseq\n")
    put(args[0].encode().decode("unicode_escape") if args else "\x1b]0;an unfinished title")
    lines()
elif mode == "tui":
    # A full-screen program: alternate screen, mouse, bracketed paste, a moving cursor.
    put("\x1b[?1049h\x1b[?1000h\x1b[?1006h\x1b[?2004h\x1b[?25l")
    threading.Thread(target=lines, daemon=True).start()
    n = 0
    while True:
        n += 1
        if n % 10 == 0:
            note(f"frame {n}")
        put(f"\x1b[H\x1b[2K\x1b[7m tui frame {n} \x1b[0m")
        for row in range(2, 20):
            put(f"\x1b[{row};1H\x1b[2K\x1b[38;5;{(n + row) % 256}mrow {row} value {n * row}\x1b[0m")
        time.sleep(0.1)
elif mode == "scroll":
    count = int(args[0]) if args else 20000
    for i in range(count):
        put(f"\x1b[38;2;{i % 256};{(i * 7) % 256};{(i * 13) % 256}mline {i}\x1b[0m \x1b]8;;https://example.com/{i}\x1b\\link {i}\x1b]8;;\x1b\\\n")
    put("ready scroll\n")
    note("ready")
    lines()
elif mode == "child":
    child = subprocess.Popen([sys.executable, "-I", "-u", __file__, "noread", record + ".child"])
    note(f"child {child.pid}")
    put("ready child\n")
    lines()
elif mode == "raw":
    # Asks the terminal for its cursor position again and again, as many prompts and TUIs do.
    threading.Thread(target=lines, daemon=True).start()
    while True:
        put("\x1b[6n")
        time.sleep(0.02)
elif mode == "image":
    import base64

    put("ready image\n")
    pixels = base64.b64encode(b"\xff\x00\x00" * 64 * 64).decode()
    chunks = [pixels[i:i + 4096] for i in range(0, len(pixels), 4096)]
    for i, chunk in enumerate(chunks):
        more = 1 if i < len(chunks) - 1 else 0
        head = "a=T,f=24,s=64,v=64,i=7," if i == 0 else ""
        put(f"\x1b_G{head}m={more};{chunk}\x1b\\")
    put("\n")
    lines()
elif mode == "imagehalf":
    # Transmits a Kitty image that is never finished.
    put("ready imagehalf\n")
    put("\x1b_Ga=T,f=24,s=64,v=64,i=9,m=1;" + "A" * 4096 + "\x1b\\")
    lines()
elif mode == "zh":
    for i in range(120):
        put(f"\x1b[3{i % 8}m第 {i} 行：更新时这一行要留在屏幕上 😀 {'字' * (i % 30)}\x1b[0m\n")
    put("ready zh\n")
    lines()
elif mode == "longseq":
    # Stops for ever inside a sequence longer than a Host carries.
    for i in range(30):
        put(f"before the sequence {i}\n")
    put("\x1b]52;c;" + "QUJD" * 25000)
    lines()
elif mode == "burst":
    # Writes so many megabytes as fast as the terminal takes them, a few times over.
    kind, size, rounds = args[0].split(":")
    line = {"plain": "a line of plain output {:06d} " + "x" * 50 + "\n",
            "color": "\x1b[3{0}m{1:06d}\x1b[0m \x1b[1;4{0}mpart\x1b[0m of a \x1b[38;5;{1}mcolored\x1b[0m line of a build\n",
            "wide": "第 {:06d} 行：更新时这一行要留在屏幕上，一个字都不能少，也不能慢\n"}[kind]
    rows = [line.format(i % 8, i % 256) if kind == "color" else line.format(i) for i in range(2000)]
    block = "".join(rows).encode()
    for n in range(int(rounds)):
        time.sleep(2)
        begun, left = time.time(), int(size) << 20
        while left > 0:
            # An unbuffered console takes a part of a large write only.
            rest = memoryview(block)
            while rest:
                rest = rest[sys.stdout.buffer.write(rest):]
            left -= len(block)
        sys.stdout.buffer.flush()
        note(f"burst {n} took {time.time() - begun:.3f}")
    note("bursts done")
    lines()
elif mode == "page":
    # A full-screen program that draws its picture once at its size and again only when that changes;
    # in between it writes no more than a counter, as an editor or an Agent does.
    size = None
    put("\x1b[?1049h\x1b[?2004h\x1b[?1000h\x1b[?1006h\x1b[?25l")
    threading.Thread(target=lines, daemon=True).start()
    n = 0
    while True:
        now = os.get_terminal_size()
        if now != size:
            size = now
            note(f"size {size.columns}x{size.lines}")
            put("\x1b[H\x1b[2J" + "".join(
                f"\x1b[{row};1H\x1b[3{row % 8}m" + f"{row:03d} {'页' * 5} ".ljust(size.columns - 5 - 4, "=") + "end\x1b[0m"
                for row in range(2, size.lines + 1)))
        n += 1
        put(f"\x1b[1;1Hcounter {n:06d} of {size.columns}x{size.lines}")
        time.sleep(0.1)
elif mode == "rawnoread":
    # A full-screen program that is busy and reads no input for now.
    import tty

    tty.setraw(0)
    put("ready rawnoread\r\n")
    while True:
        time.sleep(1)
elif mode == "lateread":
    # Reads no input until the file beside its record appears, then all of it, byte by byte as it came.
    import hashlib
    import select
    import tty

    tty.setraw(0)
    put("ready lateread\r\n")
    while not os.path.exists(record + ".go"):
        time.sleep(0.05)
    got, quiet = b"", 0
    while quiet < 40:
        if select.select([0], [], [], 0.1)[0]:
            part = os.read(0, 65536)
            if not part:
                break
            got, quiet = got + part, 0
        else:
            quiet += 1
    with open(record + ".got", "wb") as copy:
        copy.write(got)
    note(f"got {len(got)} {hashlib.sha256(got).hexdigest()}")
    while True:
        time.sleep(1)
else:
    raise SystemExit(f"unknown mode {mode}")
