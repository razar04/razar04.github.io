"""The program the resume page reads a PDF with: Mozilla's pdf.js, from the npm registry. It is served with the jobs, from this
site, so opening a resume asks no other site for anything. One exact version is used, checked against its published hash.
When it cannot be downloaded the last build's copy is used; without one the page asks for the resume's text instead."""
import base64
import hashlib
import io
import tarfile
import urllib.request

URL = "https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-4.10.38.tgz"
HASH = "/Y3fcFrXEAsMjJXeL9J8+ZG9U01LbuWaYypvDW2ycW1jL269L3js3DVBjDJ0Up9Np1uqDXsDrRihHANhZOlwdQ=="          # sha512
# served as .js: every web server knows that type
WANTED = {"pdf/pdf.js": "package/legacy/build/pdf.min.mjs", "pdf/worker.js": "package/legacy/build/pdf.worker.min.mjs", "pdf/LICENSE.txt": "package/LICENSE"}


def unpack(data):
    if base64.b64encode(hashlib.sha512(data).digest()).decode() != HASH:
        raise ValueError("the PDF reader is not the file it should be")
    with tarfile.open(fileobj=io.BytesIO(data)) as box:
        return {path: box.extractfile(member).read() for path, member in WANTED.items()}


def files(last):
    """{path: bytes} to serve. last: the folder of the last build."""
    if all((last / path).exists() for path in WANTED) and (last / "pdf/hash.txt").exists() and (last / "pdf/hash.txt").read_text() == HASH:
        found = {path: (last / path).read_bytes() for path in WANTED}
    else:
        try:
            with urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "job-market-dashboard/1.0"}), timeout=90) as reply:
                found = unpack(reply.read())
        except Exception as error:          # the jobs matter more: the page then asks for pasted text
            print(f"::warning title=No PDF reader today::{error}")
            return {}
    return {**found, "pdf/hash.txt": HASH}
