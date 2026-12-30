"""Fetches chosen columns of a Parquet file over the web by byte range, into a local file with the gaps left
empty, which DuckDB then reads as usual."""
import concurrent.futures as cf, os, struct, subprocess, time, urllib.request

AGENT = "job-market-dashboard/1.0"


# ---------- downloading only the columns needed ----------

class Compact:
    """Just enough of Thrift's compact protocol to read a Parquet file's index."""

    def __init__(self, data):
        self.data, self.at = data, 0

    def byte(self):
        self.at += 1
        return self.data[self.at - 1]

    def varint(self):
        number = shift = 0
        while True:
            part = self.byte()
            number |= (part & 127) << shift
            shift += 7
            if part < 128:
                return number

    def signed(self):
        number = self.varint()
        return (number >> 1) ^ -(number & 1)

    def value(self, kind, listed=False):
        if kind in (1, 2):
            return self.byte() == 1 if listed else kind == 1
        if kind == 3:
            return self.byte()
        if kind in (4, 5, 6):
            return self.signed()
        if kind == 7:
            self.at += 8
            return None
        if kind == 8:
            size = self.varint()
            self.at += size
            return self.data[self.at - size:self.at]
        if kind in (9, 10):
            head = self.byte()
            size = head >> 4
            if size == 15:
                size = self.varint()
            return [self.value(head & 15, True) for _ in range(size)]
        if kind == 11:
            size = self.varint()
            if not size:
                return {}
            head = self.byte()
            return {self.value(head >> 4, True): self.value(head & 15, True) for _ in range(size)}
        if kind == 12:
            return self.struct()
        raise ValueError(f"unknown Thrift type {kind}")

    def struct(self):
        out, field = {}, 0
        while True:
            head = self.byte()
            if not head:
                return out
            field = field + (head >> 4) if head >> 4 else self.signed()
            out[field] = self.value(head & 15)


def ranges(meta, wanted, gap=1 << 16):
    """The byte ranges holding the wanted columns, from a Parquet file's parsed index; near neighbours joined."""
    found, names = [], set()
    for group in meta[4]:
        for chunk in group[1]:
            column = chunk[3]
            name = column[3][0].decode()
            if name not in wanted:
                continue
            names.add(name)
            start = min(x for x in (column.get(11), column[9]) if x)     # dictionary page, if any, comes first
            found.append((start, start + column[7]))
    if set(wanted) - names:
        raise ValueError(f"the dataset no longer has: {', '.join(sorted(set(wanted) - names))}")
    joined = []
    for start, end in sorted(found):
        if joined and start - joined[-1][1] <= gap:
            joined[-1][1] = max(joined[-1][1], end)
        else:
            joined.append([start, end])
    return joined


def get(url, span=None, method="GET"):
    headers = {"User-Agent": AGENT, **({"Range": f"bytes={span}"} if span else {})}
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers, method=method), timeout=90) as reply:
        if span and reply.status != 206:
            raise ValueError("the server ignored the byte range")
        return reply.headers if method == "HEAD" else reply.read()


def download(url, path, columns):
    """Writes the wanted columns at their real positions in an otherwise empty file, which DuckDB can read."""
    head = get(url, method="HEAD")
    total, version = int(head["Content-Length"]), head.get("ETag")
    tail = get(url, f"{total - 8}-{total - 1}")
    if tail[4:] != b"PAR1":
        raise ValueError("not a Parquet file")
    size = struct.unpack("<I", tail[:4])[0]
    footer = get(url, f"{total - size - 8}-{total - 1}")
    wanted = ranges(Compact(footer[:-8]).struct(), columns)
    path.write_bytes(b"")
    if os.name == "nt":       # otherwise Windows fills the gaps with real zeros
        subprocess.run(["fsutil", "sparse", "setflag", str(path)], check=True, stdout=subprocess.DEVNULL)

    def part(span):
        for attempt in range(4):
            try:
                data = get(url, f"{span[0]}-{span[1] - 1}")
                if len(data) != span[1] - span[0]:
                    raise ValueError("short reply")
                return span[0], data
            except Exception:
                if attempt == 3:
                    raise
                time.sleep(2 * (attempt + 1))

    with open(path, "r+b") as file, cf.ThreadPoolExecutor(6) as pool:
        file.seek(total - len(footer))       # not truncate(): that would write every byte of the gap
        file.write(footer)
        file.seek(0)
        file.write(b"PAR1")
        for batch in range(0, len(wanted), 24):     # a few at a time, so gigabytes are not held in memory
            for at, data in pool.map(part, wanted[batch:batch + 24]):
                file.seek(at)
                file.write(data)
    if get(url, method="HEAD").get("ETag") != version:
        raise ValueError("the dataset changed while downloading; run again")
    return sum(end - start for start, end in wanted)
