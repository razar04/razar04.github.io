"""Reads the text of the ads on every processor there is: pay, years, facts, skills and whether the job manages people.

That is nearly all the work of a build, and one ad has nothing to do with the next. On one processor it took 10 to 17 minutes,
depending on the machine GitHub gave, and the whole job has 20."""
import itertools
import multiprocessing
import os
import typing

import facts
import industries
import pay_text
import people
import skills
import years

BATCH, CHUNK = 20_000, 200          # ads held at once, and handed to a processor at a time


class Said(typing.NamedTuple):
    """What an ad's text says, as far as the build wants to know."""
    pay: tuple | None          # as pay_text.read gives it
    filing: bool               # that figure is a visa filing's
    mentions: bool             # it talks of pay, whether or not a figure could be read
    years: int | None
    facts: dict
    people: int
    about: str                 # the part that says who the employer is, for scripts/industries.py


def one(ad):
    """ad: (title, employer, text). Returns what its text says, and the skills it names."""
    title, company, text = ad
    if not text:         # no text came with the ad, so nothing can be said of it
        return Said(None, False, False, None, {"n": 1}, people.read(""), ""), tuple(skills.read(title, "", company))
    said, pay = pay_text.plain(text), pay_text.read(text)
    return (Said(pay, bool(pay and pay_text.filing(said)), "$" in text and bool(pay_text.mentions(said)), years.read(said), facts.read(said) if said else {"n": 1},
                 people.read(said), industries.part(said)), tuple(skills.read(title, said, company)))


def ahead(records, ask, workers=None):
    """(record, its ask, what it says), in the order given. ask(record): (title, employer, text), or None for an ad that is not
    wanted, which is left out. workers: how many processors, all of them unless given."""
    workers = workers or os.cpu_count() or 1
    if workers == 1:
        for record in records:
            if wanted := ask(record):
                yield record, wanted, one(wanted)
        return
    # new processes rather than copies of this one: DuckDB has threads, which a copy would not
    with multiprocessing.get_context("spawn").Pool(workers) as pool:
        records = iter(records)
        while batch := list(itertools.islice(records, BATCH)):
            batch = [(record, wanted) for record in batch if (wanted := ask(record))]
            for (record, wanted), said in zip(batch, pool.imap(one, [wanted for _, wanted in batch], CHUNK)):
                yield record, wanted, said
