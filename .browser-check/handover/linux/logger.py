"""A plain log writer: prints Chinese or colored lines through a pipe, so its output leaves in blocks, then idles."""
import sys, time
kind, count = sys.argv[1], int(sys.argv[2])
for n in range(count):
    if kind == "zh":
        print(f"第{n}行 正在处理请求，状态正常，耗时{n % 97}毫秒")
    else:
        print(f"\x1b[32mINFO\x1b[0m \x1b[36mrequest {n}\x1b[0m handled in \x1b[33m{n % 97}ms\x1b[0m")
time.sleep(100000)
