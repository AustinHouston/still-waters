"""Server for the two apps: serves the pages and fetches Bible text for the scripture app.

Run:  python3 server/app.py     then open http://localhost:8770/scripture/

Standard library only, so it runs on any Raspberry Pi that has Python 3, with nothing to install.
Keys live in server/.env and never reach the app's pages. Verse text and a log of every call to a
Bible service are kept in server/data.db, which is what the usage screen reads.

Every /api route answers JSON. A failure is { "error": { "code", "message" } }, where code is one of
bad_ref, no_such_verse, not_in_version, no_key, limit (also "resets": a date), too_long (more verses than that version allows at once), upstream, offline,
bad_state, too_large and stale (a refused PUT /api/state), bad_message, too_large, busy and full (a refused
POST /api/message), private (the inbox, asked for by someone else), signin (sign in first), bad_signin, bad_name,
taken, bad_password, bad_invite and wait (a refused sign-in), bad_card (a refused PUT /api/card), bad_friend (a nibble, a verse or an
answer that makes no sense, or for nobody), already (a second nibble in one day), busy (a sixth verse in one day), full (too many wait for
that friend) and no_gift (not one that was sent to this person and waits), not_found (no such route) or server (a fault in this
file; the details are printed here).

People: until someone makes an account there is one record, kept for whoever comes. The first account made is the owner's and
takes that record over. From then on everything but signing in needs an account, and a new one needs the owner's friends link. That link
is the same for everyone and works until the owner makes another. A link for someone's new password works once, for a week.
Passwords are kept only as scrypt hashes, sign-ins and password links as SHA-256.

This is safe to put on the public internet through Tailscale Funnel (pi/public.sh). What that rests on: only 127.0.0.1 can connect here, so
every request from outside comes through Tailscale, which writes X-Forwarded-For itself; wrong passwords are counted per address, per name
and in all; a connection that stalls is dropped; and nothing but the app's own files is given to someone who has not signed in.

Friends: everyone with an account sees everyone else's name and card (streak, fish count, this week's days, the latest rare catch, the cabin wall),
which each phone sends by PUT /api/card. GET /api/friends answers all of them, with what waits for whoever asks. A nibble (POST /api/nibble) is a
hello, once a day for each friend; a gift (POST /api/gift) is a verse for someone else, by its place alone; POST /api/gift-done says it was taken or
put aside. The day is this machine's. Removing a person takes their card, nibbles and gifts along. No Bible text and no list of anyone's verses is in these tables.

The app's own record (weeks, days, fish; never Bible text) is copied here by PUT /api/state. Earlier copies stay in the
record table, so a bad one can be undone by hand: delete that person's newest rows and the one before them is current again.

Messages to the creator (help, bugs, ideas) come in by POST /api/message and wait in the message table. To read them:
    python3 server/app.py messages
or the Inbox line in the app's settings, which only this machine gets. To read it on a phone too, put CREATOR_TOKEN=<at least
16 characters that nobody can guess> in server/.env, restart, and type the same into that line once. Requests that Tailscale or
another proxy passes on also come from this machine; their forwarding headers and host name give them away, and they need the token.
"""

import gzip
import hashlib
import hmac
import http.client
import io
import json
import os
import re
import secrets
import sqlite3
import ssl
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get('PORT', 8770))
OFFLINE_KINDS = ('.html', '.js', '.css', '.woff2', '.png', '.webmanifest')  # what the offline copy keeps
APP_FOLDERS = ('/scripture/', '/garden/')  # the only folders served as pages; server/ holds keys and must never be served
REFRESH_DAYS = 25  # API.Bible asks for stored text to be refreshed at least every 30 days, so fetch again a little early
KEEP_SECONDS = REFRESH_DAYS * 86400  # what a phone is told about text whose publisher does not say how long it may be kept
API_BIBLE_MONTHLY_CALLS = 5000  # free Starter plan
API_BIBLE_LICENSED_BIBLES = 3
STATE_BYTES = 1_000_000  # the largest record accepted; a full year is about a tenth of this
MESSAGE_KINDS = ('help', 'bug', 'idea')
MESSAGE_FACTS = ('app', 'screen', 'browser', 'theme', 'tab', 'server', 'error')  # all that is kept of what comes with a bug
MESSAGE_BYTES, MESSAGE_CHARS, FACT_CHARS = 16_000, 2000, 200
MESSAGES_HOURLY, MESSAGES_KEPT = 20, 500  # from everyone together: behind a proxy one sender cannot be told from another
ACCOUNT_BYTES, NAME_CHARS, PASSWORD_CHARS = 2000, 24, (8, 200)
SIGN_IN_DAYS, INVITE_DAYS = 365, 7
PEOPLE = 20  # the friends link can be passed on, so there is an end to how many it lets in
TRIES_ADDRESS, TRIES_NAME, TRIES_ALL, TRIES_SECONDS = 10, 40, 300, 900  # wrong passwords allowed in a quarter of an hour: from one address, for one name, and in all
COMMON_PASSWORDS = 'password password1 password12 password123 passw0rd 12345678 123456789 1234567890 qwertyui qwerty12 qwerty123 qwertyuiop 1q2w3e4r iloveyou iloveyou1 sunshine princess football baseball superman welcome1 letmein1 trustno1 abcd1234 abc12345 jesus123 jesuschrist stillwaters'.split() + ['still waters']
STALL_SECONDS, BODY_SECONDS, CONNECTIONS = 15, 30, 200  # how long a silent connection is kept, how long a whole body may take, and how many are answered at once
PAGE_RULES = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"
CARD_BYTES, FRIEND_BYTES = 10_000, 500  # a full wall is about 4,000
CARD_DAYS, CARD_FISH, CARD_WALL = 5000, 200, 60  # the longest streak, the most fish found, and the most on a wall
WALL_FROM, WALL_TO = -2, 4  # where a fish may hang: 0 to 1 is the middle of the cabin, below it the door, above it the far end
SPECIES = '[A-Za-z_]{1,40}'  # the name of a fish, as in scripture/fish-1.js to fish-6.js
CHAPTERS, VERSES = 150, 176  # the most chapters in any book, and the most verses in any chapter
NIBBLE_DAYS, GIFTS_DAILY, GIFTS_WAITING = 7, 5, 20  # how long a nibble shows, how many verses one person sends in a day, and how many can wait for one person
TOKEN_CHARS = 16  # a shorter CREATOR_TOKEN could be guessed, so it opens nothing
STATE_COPIES, STATE_DAYS = 10, 30  # what is kept of it: the last copies, and the last one of each of the last days it changed
ESV_DAILY_CALLS, ESV_HOURLY_CALLS, ESV_STORED_VERSES = 5000, 1000, 500
BIBLICA_VERSES = 25  # Biblica's licence: the most verses of the NIV or NIrV shown at a time

# The python.org build of Python on a Mac does not know where the system keeps its root certificates, so name the file when it is there.
# Raspberry Pi OS needs nothing extra. Certificates are still checked either way.
TLS = ssl.create_default_context()
if Path('/etc/ssl/cert.pem').exists():
    TLS.load_verify_locations('/etc/ssl/cert.pem')

settings = dict(line.split('=', 1) for line in (ROOT / 'server' / '.env').read_text().splitlines() if '=' in line and not line.startswith('#'))

# Every version there is, in the order the app lists them: its label, which service serves it, which of that service's Bibles it is, and the most verses it may show at once.
VERSIONS = {
    'esv': {'label': 'ESV', 'provider': 'Crossway'},
    'niv': {'label': 'NIV', 'provider': 'YouVersion', 'bible_id': 111, 'most': BIBLICA_VERSES},
    'nlt': {'label': 'NLT', 'provider': 'API.Bible', 'bible_id': settings['API_BIBLE_NLT_ID']},
    'nasb': {'label': 'NASB', 'provider': 'API.Bible', 'bible_id': settings['API_BIBLE_NASB_ID']},  # the 2020 edition
    'kjv': {'label': 'KJV', 'provider': 'API.Bible', 'bible_id': settings.get('API_BIBLE_KJV_ID') or 'de4e12af7f28f599-02'},
    'nasb95': {'label': 'NASB95', 'provider': 'YouVersion', 'bible_id': 100},
    'amp': {'label': 'AMP', 'provider': 'YouVersion', 'bible_id': 1588},
    'nirv': {'label': 'NIrV', 'provider': 'YouVersion', 'bible_id': 110, 'most': BIBLICA_VERSES},
    'bsb': {'label': 'BSB', 'provider': 'YouVersion', 'bible_id': 3034},
    'web': {'label': 'WEB', 'provider': 'YouVersion', 'bible_id': 206},
    'asv': {'label': 'ASV', 'provider': 'YouVersion', 'bible_id': 12},
}
KEY_NAMES = {'API.Bible': 'API_BIBLE_KEY', 'Crossway': 'ESV_API_KEY', 'YouVersion': 'YOUVERSION_APP_KEY'}
BIBLES_URL = f'{settings["API_BIBLE_URL"]}/v1/bibles'
NASB_URL = f'{BIBLES_URL}/{VERSIONS["nasb"]["bible_id"]}'  # the Bible the book list and the verse counts are read from
YOUVERSION_URL = 'https://api.youversion.com/v1/bibles'
ESV_URL = 'https://api.esv.org/v3/passage/text/'
ESV_OPTIONS = 'include-passage-references=false&include-footnotes=false&include-headings=false&include-short-copyright=false&indent-paragraphs=0&indent-poetry=false'

# Book names as the app writes them -> the three-letter codes API.Bible uses in passage ids.
BOOK_NAMES = 'Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalm|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation'
BOOK_CODES = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'
BOOK_BY_CODE = dict(zip(BOOK_CODES.split(), BOOK_NAMES.split('|')))
BOOKS = {name: code for code, name in BOOK_BY_CODE.items()} | {'Psalms': 'PSA', 'Song of Songs': 'SNG'}

SCHEMA = """
CREATE TABLE IF NOT EXISTS verse_text (ref TEXT, version TEXT, text TEXT, copyright TEXT, fums_token TEXT, fetched_at TEXT, PRIMARY KEY (ref, version));
CREATE TABLE IF NOT EXISTS passage_text (book TEXT, chapter INTEGER, first INTEGER, last INTEGER, version TEXT, text TEXT, parts TEXT, copyright TEXT, fums_token TEXT, fetched_at TEXT, PRIMARY KEY (book, chapter, first, last, version));
CREATE TABLE IF NOT EXISTS youversion_text (book TEXT, chapter INTEGER, first INTEGER, last INTEGER, version TEXT, text TEXT, parts TEXT, copyright TEXT, fetched_at TEXT, keep INTEGER, expires REAL, PRIMARY KEY (book, chapter, first, last, version));
CREATE TABLE IF NOT EXISTS youversion_notice (version TEXT PRIMARY KEY, copyright TEXT, fetched_at TEXT);
CREATE TABLE IF NOT EXISTS book (position INTEGER PRIMARY KEY, id TEXT, name TEXT, abbr TEXT, chapters INTEGER);
CREATE TABLE IF NOT EXISTS chapter_verses (book TEXT, chapter INTEGER, verses INTEGER, PRIMARY KEY (book, chapter));
CREATE TABLE IF NOT EXISTS api_call (provider TEXT, at TEXT, status INTEGER);
CREATE TABLE IF NOT EXISTS state_history (saved_at INTEGER PRIMARY KEY, stored_at TEXT, state TEXT, verses TEXT);
CREATE TABLE IF NOT EXISTS record (person INTEGER, saved_at INTEGER, stored_at TEXT, state TEXT, verses TEXT, PRIMARY KEY (person, saved_at));
CREATE TABLE IF NOT EXISTS person (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE COLLATE NOCASE, salt BLOB, password BLOB, owner INTEGER, made_at TEXT);
CREATE TABLE IF NOT EXISTS sign_in (token TEXT PRIMARY KEY, person INTEGER, at TEXT);
CREATE TABLE IF NOT EXISTS invite (code TEXT PRIMARY KEY, person INTEGER, at TEXT);
CREATE TABLE IF NOT EXISTS friends_link (code TEXT);
CREATE TABLE IF NOT EXISTS card (person INTEGER PRIMARY KEY, card TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS nibble (sender INTEGER, receiver INTEGER, day TEXT, PRIMARY KEY (sender, receiver, day));
CREATE TABLE IF NOT EXISTS gift (id INTEGER PRIMARY KEY AUTOINCREMENT, sender INTEGER, receiver INTEGER, place TEXT, at TEXT, done INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS message (number INTEGER PRIMARY KEY, id TEXT UNIQUE, kind TEXT, text TEXT, facts TEXT, at TEXT, read INTEGER DEFAULT 0);
"""

wrong_tries = []  # (when, address, name) of each wrong password; forgotten at a restart
hashing = threading.Semaphore(2)  # each hash takes 16 MB and a moment of a whole core, so many at once wait their turn


def digest(secret):
    return hashlib.sha256(secret.encode()).hexdigest()


def scrypt(password, salt):
    with hashing:
        return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)


class ApiError(Exception):
    """A failure the app is told about: an HTTP status, a code it can act on, and a plain message."""

    def __init__(self, status, code, message, **extra):
        super().__init__(message)
        self.status = status
        self.body = {'error': {'code': code, 'message': message, **extra}}


def next_month(now):
    return (now.replace(day=1) + timedelta(days=32)).replace(day=1).date().isoformat()


def key_for(provider):
    key = settings.get(KEY_NAMES[provider])
    if not key:
        raise ApiError(503, 'no_key', f'There is no key for {provider} yet.')
    return key


def call(db, provider, url):
    """Make one request to a Bible service and log it, whether it worked or not, so the usage screen counts every call.

    Returns (200, body, headers) or (404, {}, headers): only the caller knows what a missing passage means. Every other failure is an ApiError.
    """
    key = key_for(provider)

    # The limits are checked before calling, so the app never runs into the service's own refusal.
    now = datetime.now()
    tomorrow = (now + timedelta(days=1)).date().isoformat()
    if provider == 'API.Bible':
        limits, resets = [('%Y-%m', API_BIBLE_MONTHLY_CALLS, next_month(now))], next_month(now)
        headers = {'api-key': key}
    elif provider == 'YouVersion':  # publishes no number, so there is nothing to check first; its refusal says how long to wait
        limits, headers = [], {'x-yvp-app-key': key}
    else:
        limits, resets = [('%Y-%m-%d', ESV_DAILY_CALLS, tomorrow), ('%Y-%m-%dT%H', ESV_HOURLY_CALLS, (now + timedelta(hours=1)).date().isoformat())], tomorrow
        headers = {'Authorization': f'Token {key}'}
    for period, limit, period_resets in limits:
        used = db.execute('SELECT COUNT(*) FROM api_call WHERE provider = ? AND at LIKE ?', (provider, now.strftime(period) + '%')).fetchone()[0]
        if used >= limit:
            raise ApiError(429, 'limit', f'{provider} has no calls left.', resets=period_resets)

    request = urllib.request.Request(url, headers=headers | {'User-Agent': 'verse-memory-server/1.0'})
    try:
        with urllib.request.urlopen(request, timeout=20, context=TLS) as response:
            status, raw, answered = response.status, response.read(), response.headers
    except urllib.error.HTTPError as error:  # a refused call (bad key, unknown passage, over the limit) still counts and is reported
        status, raw, answered = error.code, b'', error.headers
    except (OSError, http.client.HTTPException) as error:  # no answer at all: no network, no such host, timed out, cut off
        raise ApiError(502, 'offline', 'The words could not be fetched.') from error
    db.execute('INSERT INTO api_call VALUES (?, ?, ?)', (provider, datetime.now().isoformat(timespec='seconds'), status))
    db.commit()

    if status == 404:
        return 404, {}, answered
    if status == 429:
        if provider == 'YouVersion':
            wait = answered.get('Retry-After', '')
            resets = (now + timedelta(seconds=int(wait) if re.fullmatch('[0-9]{1,7}', wait) else 0)).date().isoformat()
        raise ApiError(429, 'limit', f'{provider} has no calls left.', resets=resets)
    if provider == 'YouVersion' and status in (401, 403):
        raise ApiError(503, 'no_key', 'This Bible is not licensed to this YouVersion app key.')
    if status != 200:
        raise ApiError(502, 'upstream', f'{provider} answered {status}.')
    try:
        return 200, json.loads(raw), answered
    except ValueError as error:
        raise ApiError(502, 'upstream', f'{provider} answered {status}, but not with JSON.') from error


def tidy(text):
    """Verse text on one line: the services' line breaks, indents and paragraph marks taken out, the words untouched."""
    return ' '.join(text.replace('¶', ' ').split())


def esv_verses(passage, psalm_119):
    """Crossway's text as (number, words) for each verse. A psalm's title stands before the first number and is not verse words; nor are the Hebrew letters that head each eight verses of Psalm 119, which come on a line of their own after the verse before."""
    pieces = re.split(r'\[([0-9]+)\]', passage)  # [what stands before the first number, number, words, number, words, ...]
    return [(int(number), re.sub(r'\n\s*\n[^\n]{1,20}\s*$', '', words) if psalm_119 and int(number) % 8 == 0 and at < len(pieces) // 2 - 1 else words) for at, (number, words) in enumerate(zip(pieces[1::2], pieces[2::2]))]


def leaves(items):
    """Walk API.Bible's JSON content and yield (verse id, text) for each run of words, and (None, ' ') where a line ends."""
    for item in items:
        style = item.get('attrs', {}).get('style')
        if item.get('name') == 'verse' or style == 'qa':  # a verse number, or an acrostic heading (Psalm 119's Hebrew letters), which is filed under the verse before it
            continue
        if item['type'] == 'text':
            yield item.get('attrs', {}).get('verseId'), item['text']
        else:
            yield from leaves(item.get('items', []))
            if item.get('name') != 'char':
                yield None, ' '


class YouVersionWords(HTMLParser):
    """Reads YouVersion's HTML into found = [[verse number, words], ...]. An empty <span class="yv-v" v="16"> stands where each verse starts.

    Left out: the printed verse number (yv-vlbl) and a psalm's title (d), which API.Bible leaves out as well.
    What is printed in small capitals comes in small letters: the name of God (nd, or in some versions sc for all but its first letter) and the NASB's and AMP's
    quotations of the Old Testament (sc). It is written in capitals here, as in the other versions, because LORD is another word than Lord.
    """

    def __init__(self):
        super().__init__()
        self.found, self.kinds = [[None, '']], []

    def handle_starttag(self, tag, attrs):
        about = dict(attrs)
        if tag != 'br':  # the one tag here that is never closed
            self.kinds.append(about.get('class'))
        if about.get('class') == 'yv-v':
            self.found.append([int(about['v']) if about['v'].isdigit() else None, ''])  # verses printed as one would be "20-21"

    def handle_endtag(self, tag):
        if tag != 'br':
            self.kinds.pop()
        if tag != 'span':  # a line ends
            self.found[-1][1] += ' '

    def handle_data(self, data):
        if 'yv-vlbl' not in self.kinds and 'd' not in self.kinds:
            self.found[-1][1] += data.upper() if 'nd' in self.kinds or 'sc' in self.kinds else data


def verse_count(db, book, chapter):
    """How many verses a chapter has. Asked of API.Bible once per chapter, ever."""
    row = db.execute('SELECT verses FROM chapter_verses WHERE book = ? AND chapter = ?', (book, chapter)).fetchone()
    if row:
        return row[0]
    status, body, _ = call(db, 'API.Bible', f'{NASB_URL}/chapters/{book}.{chapter}/verses')
    if status == 404 or not body['data']:
        raise ApiError(404, 'no_such_verse', f'{BOOK_BY_CODE[book]} has no chapter {chapter}.')
    verses = int(body['data'][-1]['id'].rsplit('.', 1)[1])  # the last verse's number, which is the count even if a number is skipped on the way
    db.execute('INSERT OR REPLACE INTO chapter_verses VALUES (?, ?, ?)', (book, chapter, verses))
    db.commit()
    return verses


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    extensions_map = SimpleHTTPRequestHandler.extensions_map | {'.webmanifest': 'application/manifest+json'}
    timeout = STALL_SECONDS
    path = ''  # for the answer to a request too broken to have one
    server_version, sys_version = 'StillWaters', ''  # which Python this is, is nobody's business

    def passed_on(self):
        """Whether Tailscale or another proxy handed this request on, so that it did not start on this machine."""
        return any(header.lower().startswith(('x-forwarded', 'x-real-ip', 'forwarded', 'via', 'tailscale-', 'cf-')) for header in self.headers)

    def body(self, length):
        """The request's body. One that trickles in is given up on, or a few hundred of them would keep everyone else out."""
        ends, got = time.monotonic() + BODY_SECONDS, b''
        while len(got) < length:
            piece = self.rfile.read1(length - len(got))
            if not piece or time.monotonic() > ends:
                raise ApiError(408, 'offline', 'That took too long to arrive.')
            got += piece
        return got

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Robots-Tag', 'noindex')
        self.send_header('Referrer-Policy', 'no-referrer')
        if not self.path.split('?')[0].endswith('-test.html'):  # the test pages have their scripts inside them
            self.send_header('Content-Security-Policy', PAGE_RULES)
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)

    def send_headers(self, status, kind, body, headers):
        """Send everything that comes before the body, and return the body as it should be sent: text is gzipped for a browser that takes it."""
        self.send_response(status)
        if kind.startswith('text/') or kind.endswith(('javascript', 'json')):
            self.send_header('Vary', 'Accept-Encoding')
            if 'gzip' in self.headers.get('Accept-Encoding', ''):
                body = gzip.compress(body, 6)
                self.send_header('Content-Encoding', 'gzip')
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        return body

    def send_head(self):
        """Pages: only the two app folders are served. The check is on the file the address leads to, so /scripture/../server/ is refused too.

        Every file carries a tag that changes with it, and the browser is told to ask each time: an unchanged file costs one short 304 answer.
        """
        place = self.translate_path(self.path)
        if not place.startswith(tuple(f'{ROOT}{folder}' for folder in APP_FOLDERS)) or (place.endswith('-test.html') and self.passed_on()):
            self.send_error(404)
            return None
        file = Path(place, 'index.html') if place.endswith('/') else Path(place)
        if not file.is_file():
            return super().send_head()  # its own 404, or the redirect to a folder's address
        if file.name == 'sw.js':  # the offline copy starts from a list of every file it needs, each with its hash, so it can tell a whole version from half of one
            kept = [f for f in sorted(file.parent.rglob('*')) if f.suffix in OFFLINE_KINDS and f != file and '@' not in str(f.relative_to(file.parent)) and not f.name.endswith('-test.html') and not f.name.startswith('start-')]
            files = {f.relative_to(file.parent).as_posix(): hashlib.sha256(f.read_bytes()).hexdigest() for f in kept}
            release = {'version': hashlib.sha256(json.dumps(files).encode()).hexdigest()[:12], 'files': files}
            return io.BytesIO(self.send_headers(200, 'text/javascript', f'self.RELEASE = {json.dumps(release)};\n'.encode() + file.read_bytes(), {'Cache-Control': 'no-cache'}))
        about = file.stat()
        headers = {'ETag': f'W/"{about.st_mtime_ns:x}-{about.st_size:x}"', 'Cache-Control': 'no-cache'}
        if headers['ETag'] in self.headers.get('If-None-Match', ''):
            self.send_response(304)
            for name, value in headers.items():
                self.send_header(name, value)
            self.end_headers()
            return None
        return io.BytesIO(self.send_headers(200, self.guess_type(str(file)), file.read_bytes(), headers))

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path == '/':
            self.send_response(302)
            self.send_header('Location', '/scripture/')
            self.end_headers()
            return
        if not url.path.startswith('/api/'):
            super().do_GET()
            return

        self.serve_api(url)

    def do_PUT(self):
        self.serve_api(urllib.parse.urlparse(self.path))

    do_POST = do_PUT

    def serve_api(self, url):
        status, self.cookie = 200, None
        db = sqlite3.connect(ROOT / 'server' / 'data.db')
        try:
            db.executescript(SCHEMA)
            payload = self.answer(db, url.path, dict(urllib.parse.parse_qsl(url.query)))
        except ApiError as error:
            status, payload = error.status, error.body
        except TimeoutError:
            status, payload = 408, {'error': {'code': 'offline', 'message': 'That took too long to arrive.'}}
        except Exception:  # a fault here, or an answer from a service in a shape never seen before: the app still gets JSON, and the details are printed
            traceback.print_exc()
            status, payload = 500, {'error': {'code': 'server', 'message': 'The server could not make sense of that.'}}
        finally:
            db.close()
        self.wfile.write(self.send_headers(status, 'application/json', json.dumps(payload).encode(), {'Cache-Control': 'no-store'} | ({'Set-Cookie': self.cookie} if self.cookie else {})))

    def answer(self, db, path, query):
        """The JSON for one /api address."""
        now = datetime.now()
        token = re.search(r'(?:^|; )stillwaters=([\w-]+)', self.headers.get('Cookie', ''))
        since = (now - timedelta(days=SIGN_IN_DAYS)).isoformat(timespec='seconds')
        me = token and db.execute('SELECT person.id, name, owner FROM sign_in JOIN person ON person.id = person WHERE token = ? AND at > ?', (digest(token[1]), since)).fetchone()
        accounts = bool(db.execute('SELECT 1 FROM person').fetchone())

        # /api/me : who is signed in, whether there are accounts here at all, and for the owner everyone who has one
        # /api/sign-in { name, password } ; /api/join { name, password, code } ; /api/sign-out {}
        # For the owner: /api/invite { person }, a code for a new password of that person's, or with null a new friends link, which ends the one before ; /api/remove { person }
        if (self.command, path) in (('GET', '/api/me'), ('POST', '/api/sign-in'), ('POST', '/api/join'), ('POST', '/api/sign-out'), ('POST', '/api/invite'), ('POST', '/api/remove')):
            if self.command == 'POST':
                if self.headers.get_content_type() != 'application/json':  # a form on some other site can post here, but not as JSON
                    raise ApiError(415, 'bad_signin', 'Send it as JSON.')
                length = self.headers.get('Content-Length', '')
                if not re.fullmatch('[0-9]{1,4}', length) or int(length) > ACCOUNT_BYTES:
                    raise ApiError(413, 'bad_signin', 'That is too long.')
                try:
                    body = json.loads(self.body(int(length)))
                    name, password, code = (body.get(part, '') for part in ('name', 'password', 'code'))
                    name, wanted = ' '.join(name.split()), body.get('person')
                    json.dumps([name, password, code], ensure_ascii=False).encode()  # half of a surrogate pair is not text
                    good = type(password) is str and type(code) is str and type(wanted) in (int, type(None)) and len(password) <= PASSWORD_CHARS[1]
                except (ValueError, RecursionError, TypeError, AttributeError):  # not JSON, or not in the shape read here
                    good = False
                if not good:
                    raise ApiError(400, 'bad_signin', 'That is not something this app would send.')

            if path == '/api/invite':
                if not me or not me[2]:
                    raise ApiError(403, 'private', 'Only the owner can invite.')
                if wanted is not None and not db.execute('SELECT 1 FROM person WHERE id = ?', (wanted,)).fetchone():
                    raise ApiError(404, 'bad_name', 'There is nobody like that.')
                code = secrets.token_urlsafe(18)
                if wanted is None:
                    db.execute('DELETE FROM friends_link')
                    db.execute('INSERT INTO friends_link VALUES (?)', (code,))
                    db.commit()
                    return {'code': code}
                db.execute('DELETE FROM invite WHERE person = ?', (wanted,))
                db.execute('INSERT INTO invite VALUES (?, ?, ?)', (digest(code), wanted, now.isoformat(timespec='seconds')))
                db.commit()
                return {'code': code, 'days': INVITE_DAYS}

            if path == '/api/remove':
                if not me or not me[2] or wanted == me[0]:
                    raise ApiError(403, 'private', 'Only the owner can remove someone else.')
                for table, column in (('sign_in', 'person'), ('invite', 'person'), ('card', 'person'), ('nibble', 'sender'), ('nibble', 'receiver'), ('gift', 'sender'), ('gift', 'receiver'), ('person', 'id')):  # their record stays, in case it was a mistake: numbers are never given out twice
                    db.execute(f'DELETE FROM {table} WHERE {column} = ?', (wanted,))
                db.commit()

            if path == '/api/sign-out':
                if token:
                    db.execute('DELETE FROM sign_in WHERE token = ?', (digest(token[1]),))
                    db.commit()
                self.cookie = 'stillwaters=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict'
                return {'person': None, 'accounts': accounts}

            if path == '/api/sign-in':
                address = self.headers.get('X-Forwarded-For', self.client_address[0])
                wrong_tries[:] = [one for one in wrong_tries if one[0] > time.time() - TRIES_SECONDS]
                if len(wrong_tries) >= TRIES_ALL or sum(one[1] == address for one in wrong_tries) >= TRIES_ADDRESS or sum(one[2] == name.lower() for one in wrong_tries) >= TRIES_NAME:
                    raise ApiError(429, 'wait', 'Too many wrong tries. Wait 15 minutes.')
                attempt = (time.time(), address, name.lower())
                wrong_tries.append(attempt)  # counted before the slow part, so that many at once are counted too
                row = db.execute('SELECT id, name, owner, salt, password FROM person WHERE name = ?', (name,)).fetchone()
                right = hmac.compare_digest(scrypt(password, row[3] if row else b'nobody'), row[4] if row else b'')  # as slow for a name that is not there
                if not right:
                    raise ApiError(403, 'bad_signin', 'That name and password do not match.')
                wrong_tries[:] = [one for one in wrong_tries if one is not attempt]  # only this one: a friend could otherwise wipe the count by signing in between guesses
                me = row[:3]

            if path == '/api/join':
                invited = db.execute('SELECT person FROM invite WHERE code = ? AND at > ?', (digest(code), (now - timedelta(days=INVITE_DAYS)).isoformat(timespec='seconds'))).fetchone()
                friends = db.execute('SELECT code FROM friends_link').fetchone()
                friend = bool(friends) and hmac.compare_digest(friends[0].encode(), code.encode())
                if accounts and not invited and not friend:
                    raise ApiError(403, 'bad_invite', 'That link does not work any more. Ask for a new one.')
                if len(password) < PASSWORD_CHARS[0]:
                    raise ApiError(400, 'bad_password', f'Use at least {PASSWORD_CHARS[0]} characters.')
                if password.lower() in COMMON_PASSWORDS or len(set(password)) < 5 or (name and password.lower().strip('0123456789!. ') == name.lower()):
                    raise ApiError(400, 'bad_password', 'That one is easy to guess. Try three or four words.')
                salt = secrets.token_bytes(16)
                hashed = scrypt(password, salt)
                db.execute('BEGIN IMMEDIATE')  # from here on nobody else can use the same invitation, or be first as well
                if invited and not db.execute('DELETE FROM invite WHERE code = ?', (digest(code),)).rowcount:
                    raise ApiError(403, 'bad_invite', 'That link was used already. Ask for a new one.')
                if not accounts and db.execute('SELECT 1 FROM person').fetchone():
                    raise ApiError(403, 'bad_invite', 'Someone was first. Ask for the friends link.')
                if invited and invited[0]:  # a new password: whoever was signed in with the old one is not any more
                    db.execute('UPDATE person SET salt = ?, password = ? WHERE id = ?', (salt, hashed, invited[0]))
                    db.execute('DELETE FROM sign_in WHERE person = ?', (invited[0],))
                    me = db.execute('SELECT id, name, owner FROM person WHERE id = ?', (invited[0],)).fetchone()
                else:
                    if not 0 < len(name) <= NAME_CHARS or not name.isprintable():
                        raise ApiError(400, 'bad_name', f'Use a name of up to {NAME_CHARS} letters.')
                    if db.execute('SELECT 1 FROM person WHERE name = ?', (name,)).fetchone():
                        raise ApiError(409, 'taken', 'That name is taken. Add a last initial, or sign in if it is you.')
                    if db.execute('SELECT COUNT(*) FROM person').fetchone()[0] >= PEOPLE:
                        raise ApiError(403, 'full', 'There is no room for more people. Ask the owner.')
                    number = db.execute('INSERT INTO person (name, salt, password, owner, made_at) VALUES (?, ?, ?, ?, ?)', (name, salt, hashed, not accounts, now.isoformat(timespec='seconds'))).lastrowid
                    if not accounts:
                        db.execute('UPDATE record SET person = ? WHERE person = 0', (number,))  # what was kept here before there were accounts is the owner's
                    me = (number, name, int(not accounts))
                accounts = True

            if path in ('/api/sign-in', '/api/join'):
                fresh = secrets.token_urlsafe(32)
                db.execute('DELETE FROM sign_in WHERE at <= ?', (since,))
                db.execute('INSERT INTO sign_in VALUES (?, ?, ?)', (digest(fresh), me[0], now.isoformat(timespec='seconds')))
                db.commit()
                secure = '; Secure' if self.headers.get('X-Forwarded-Proto') == 'https' else ''
                self.cookie = f'stillwaters={fresh}; Path=/; Max-Age={SIGN_IN_DAYS * 86400}; HttpOnly; SameSite=Strict{secure}'
            people = db.execute('SELECT id, name FROM person ORDER BY id').fetchall() if me and me[2] else []
            has = bool(me and db.execute('SELECT 1 FROM record WHERE person = ?', (me[0],)).fetchone())
            return {'person': me and {'id': me[0], 'name': me[1], 'owner': bool(me[2]), 'record': has}, 'accounts': accounts, 'people': [{'id': number, 'name': friend} for number, friend in people],
                'link': db.execute('SELECT code FROM friends_link').fetchone()[0] if people and db.execute('SELECT 1 FROM friends_link').fetchone() else None}

        if accounts and not me and path != '/api/messages':
            raise ApiError(401, 'signin', 'Sign in first.')

        # /api/message : a message to the creator, { id, kind, text, facts }. The phone makes up the id, so one sent twice because the answer got lost is kept once.
        # /api/messages : all of them, newest first, for the creator only. A POST of { "read": [numbers] } marks those as read.
        if (self.command, path) in (('POST', '/api/message'), ('POST', '/api/messages'), ('GET', '/api/messages')):
            if path == '/api/messages':
                # Asked on this machine itself: from its own address, under its own name, and passed on by nobody. Anything else needs the token.
                name = re.sub(r':[0-9]+$', '', self.headers.get('Host', ''))
                here = self.client_address[0] == '127.0.0.1' and name in ('localhost', '127.0.0.1') and not self.passed_on()
                token = settings.get('CREATOR_TOKEN', '').strip()
                known = len(token) >= TOKEN_CHARS and hmac.compare_digest(token.encode(), self.headers.get('X-Creator-Token', '').encode())
                if not here and not known and not (me and me[2]):
                    raise ApiError(403, 'private', 'Only the creator can read these.', token=len(token) >= TOKEN_CHARS)
            body = {}
            if self.command == 'POST':
                if self.headers.get_content_type() != 'application/json':  # a form on some other site can post here, but not as JSON
                    raise ApiError(415, 'bad_message', 'Send it as JSON.')
                length = self.headers.get('Content-Length', '')
                if not re.fullmatch('[0-9]{1,12}', length):
                    raise ApiError(411, 'bad_message', 'Say how long the message is.')
                if int(length) > MESSAGE_BYTES:
                    raise ApiError(413, 'too_large', 'That message is too long.')
                try:
                    body = json.loads(self.body(int(length)))
                    if path == '/api/message':
                        facts = {fact: body['facts'][fact] for fact in MESSAGE_FACTS if fact in body['facts']}
                        good = bool(re.fullmatch('[a-z0-9]{8,40}', body['id'])) and body['kind'] in MESSAGE_KINDS and 0 < len(body['text'].strip()) <= MESSAGE_CHARS
                        good = good and all(type(value) is str and len(value) <= FACT_CHARS for value in facts.values())
                        json.dumps([body['text'], facts], ensure_ascii=False).encode()  # half of a surrogate pair is not text, and could not be stored
                    else:
                        good = len(body['read']) <= MESSAGES_KEPT and all(type(number) is int and 0 < number < 2**53 for number in body['read'])
                except (ValueError, RecursionError, KeyError, TypeError, AttributeError):  # not JSON, or not in the shape read here
                    good = False
                if not good:
                    raise ApiError(400, 'bad_message', 'That is not a message this app would send.')

            if path == '/api/message':
                if db.execute('SELECT 1 FROM message WHERE id = ?', (body['id'],)).fetchone():
                    return {'ok': True}
                # When there is no room the oldest message already read makes way; an unread one never does. One statement each, so that messages arriving together are all counted.
                db.execute('DELETE FROM message WHERE number IN (SELECT number FROM message WHERE read ORDER BY number LIMIT (SELECT MAX(0, COUNT(*) + 1 - ?) FROM message))', (MESSAGES_KEPT,))
                stored = db.execute("""INSERT OR IGNORE INTO message (id, kind, text, facts, at) SELECT ?, ?, ?, ?, ?
                    WHERE (SELECT COUNT(*) FROM message WHERE at > ?) < ? AND (SELECT COUNT(*) FROM message) < ?""", (body['id'], body['kind'], body['text'].strip(), json.dumps(({'from': f'from {me[1]}'} if me else {}) | facts), now.isoformat(timespec='seconds'), (now - timedelta(hours=1)).isoformat(timespec='seconds'), MESSAGES_HOURLY, MESSAGES_KEPT)).rowcount
                db.commit()
                if not stored and db.execute('SELECT COUNT(*) FROM message').fetchone()[0] >= MESSAGES_KEPT:
                    raise ApiError(429, 'full', 'The inbox is full.')
                if not stored and not db.execute('SELECT 1 FROM message WHERE id = ?', (body['id'],)).fetchone():
                    raise ApiError(429, 'busy', 'Too many messages this hour.')
                return {'ok': True}

            db.executemany('UPDATE message SET read = 1 WHERE number = ?', [(number,) for number in body.get('read', [])])
            db.commit()
            rows = db.execute('SELECT number, kind, text, facts, at, read FROM message ORDER BY number DESC').fetchall()
            return {'messages': [{'number': number, 'kind': kind, 'text': text, 'facts': json.loads(facts), 'at': at, 'read': bool(read)} for number, kind, text, facts, at, read in rows]}

        # /api/card : a PUT of the sender's own card, { streak, best, fish, week, today, catch, wall }, as app.js makes it. ?who= as for /api/state, but it may be left out.
        # /api/nibble { to } ; /api/gift { to, place: { book, chapter, first, last } } ; /api/gift-done { id }
        # Without accounts there is nobody to send to, so these want someone signed in even then.
        if (self.command, path) in (('PUT', '/api/card'), ('POST', '/api/nibble'), ('POST', '/api/gift'), ('POST', '/api/gift-done')):
            code, most = ('bad_card', CARD_BYTES) if path == '/api/card' else ('bad_friend', FRIEND_BYTES)
            if not me or query.get('who', str(me[0])) != str(me[0]):
                raise ApiError(401, 'signin', 'Someone else is signed in.' if me else 'Sign in first.')
            if self.headers.get_content_type() != 'application/json':  # a form on some other site can post here, but not as JSON
                raise ApiError(415, code, 'Send it as JSON.')
            length = self.headers.get('Content-Length', '')
            if not re.fullmatch('[0-9]{1,12}', length):
                raise ApiError(411, code, 'Say how long it is.')
            if int(length) > most:
                raise ApiError(413, code, 'That is too long.')
            try:
                body = json.loads(self.body(int(length)))
                if path == '/api/card':
                    week, wall, latest = body['week'], body['wall'], body['catch']
                    counts = [(body['streak'], CARD_DAYS), (body['best'], CARD_DAYS), (body['fish'], CARD_FISH), (body['today'], 1), *((day, 1) for day in week)]
                    good = body.keys() == {'streak', 'best', 'fish', 'week', 'today', 'catch', 'wall'} and len(week) == 7 and len(wall) <= CARD_WALL
                    good = good and type(week) is type(wall) is list and all(type(count) is int and 0 <= count <= top for count, top in counts)
                    good = good and all(one.keys() == {'fish', 'x', 'y'} and re.fullmatch(SPECIES, one['fish']) for one in wall)
                    good = good and all(type(one[side]) in (int, float) and WALL_FROM <= one[side] <= WALL_TO for one in wall for side in 'xy')
                    if good and latest is not None:
                        good = latest.keys() == {'fish', 'tier', 'day'} and re.fullmatch(SPECIES, latest['fish']) and latest['tier'] in ('rare', 'legendary')
                        good = good and re.fullmatch('[0-9]{4}-[0-9]{2}-[0-9]{2}', latest['day']) and date.fromisoformat(latest['day'])
                elif path == '/api/gift-done':
                    good = body.keys() == {'id'} and type(body['id']) is int and 0 < body['id'] < 2**53
                else:
                    good = body.keys() == ({'to'} if path == '/api/nibble' else {'to', 'place'}) and type(body['to']) is int and 0 < body['to'] < 2**53
                    if good and path == '/api/gift':
                        place = body['place']
                        good = place.keys() == {'book', 'chapter', 'first', 'last'} and place['book'] in BOOK_BY_CODE and all(type(place[part]) is int for part in ('chapter', 'first', 'last'))
                        good = good and 0 < place['chapter'] <= CHAPTERS and 0 < place['first'] <= place['last'] <= VERSES
            except (ValueError, RecursionError, KeyError, TypeError, AttributeError):  # not JSON, or not in the shape read here
                good = False
            if not good:
                raise ApiError(400, code, 'That is not something this app would send.')

            at, today = now.isoformat(timespec='seconds'), now.date().isoformat()
            db.execute('BEGIN IMMEDIATE')  # what is counted here stays so until it is stored
            if path in ('/api/nibble', '/api/gift'):
                if body['to'] == me[0]:
                    raise ApiError(400, 'bad_friend', 'That is you.')
                if not db.execute('SELECT 1 FROM person WHERE id = ?', (body['to'],)).fetchone():
                    raise ApiError(404, 'bad_friend', 'There is nobody like that.')
            if path == '/api/card':
                db.execute('INSERT OR REPLACE INTO card VALUES (?, ?, ?)', (me[0], json.dumps(body), at))
            if path == '/api/nibble':
                if not db.execute('INSERT OR IGNORE INTO nibble VALUES (?, ?, ?)', (me[0], body['to'], today)).rowcount:
                    raise ApiError(409, 'already', 'Once a day. Try again tomorrow.')
                db.execute('DELETE FROM nibble WHERE day <= ?', ((now - timedelta(days=NIBBLE_DAYS)).date().isoformat(),))
            if path == '/api/gift':
                if db.execute('SELECT COUNT(*) FROM gift WHERE sender = ? AND at >= ?', (me[0], today)).fetchone()[0] >= GIFTS_DAILY:
                    raise ApiError(429, 'busy', f'{GIFTS_DAILY} verses a day is the most. Try again tomorrow.')
                if db.execute('SELECT COUNT(*) FROM gift WHERE receiver = ? AND NOT done', (body['to'],)).fetchone()[0] >= GIFTS_WAITING:
                    raise ApiError(429, 'full', 'Too many verses wait there already.')
                db.execute('DELETE FROM gift WHERE done AND at < ?', (today,))  # those of today still count
                db.execute('INSERT INTO gift (sender, receiver, place, at) VALUES (?, ?, ?, ?)', (me[0], body['to'], json.dumps(place), at))
            if path == '/api/gift-done' and not db.execute('UPDATE gift SET done = 1 WHERE id = ? AND receiver = ? AND NOT done', (body['id'], me[0])).rowcount:
                raise ApiError(404, 'no_gift', 'No such verse waits for you.')
            db.commit()
            return {'ok': True}

        if self.command == 'POST':
            raise ApiError(404, 'not_found', 'Nothing can be sent to that address.')

        # /api/state : the newest copy of the app's record. A PUT with the same body stores a newer one.
        # Asked with ?who=<the person the phone takes itself to be>, so that a page left open while someone else signed in cannot write over their record.
        if path == '/api/state':
            person = me[0] if me else 0
            if query.get('who', '0') != str(person):
                raise ApiError(401, 'signin', 'Someone else is signed in.')
            if self.command == 'PUT':
                length = self.headers.get('Content-Length', '')
                if not re.fullmatch('[0-9]{1,12}', length):
                    raise ApiError(411, 'bad_state', 'Say how long the record is.')
                if int(length) > STATE_BYTES:
                    raise ApiError(413, 'too_large', 'That record is too large.')
                # The body comes from outside, so its shape is checked before anything is stored. The chosen verses may hold references only: no Bible text can end up in here.
                try:
                    copy = json.loads(self.body(int(length)))
                    state, verses = copy['state'], copy['verses']
                    places = [*verses['added'], verses['last'] or {}]
                    good = type(copy['savedAt']) is int and 0 < copy['savedAt'] < 2**53 and type(copy.get('base', 0)) is int and abs(copy.get('base', 0)) < 2**53 and state['v'] == 1 and isinstance(state['weeks'], dict) and isinstance(state['days'], dict)
                    good = good and verses.keys() == {'added', 'last'} and all(place.keys() <= {'id', 'book', 'chapter', 'first', 'last'} and len(json.dumps(place)) < 200 for place in places)
                except (ValueError, RecursionError, KeyError, TypeError, AttributeError):  # not JSON, or not in the shape read here
                    good = False
                if not good:
                    raise ApiError(400, 'bad_state', 'That is not a record this app would send.')
                row = (person, copy['savedAt'], now.isoformat(timespec='seconds'), json.dumps(copy['state']), json.dumps(copy['verses']))
                # One statement, so that two copies arriving together cannot pass each other.
                # base is the copy this one was made from: if another phone has stored one since, this is refused, and the phone puts the two together.
                stored = db.execute("""INSERT OR REPLACE INTO record SELECT ?, ?, ?, ?, ? FROM (SELECT COALESCE(MAX(saved_at), 0) AS newest FROM record WHERE person = ?)
                    WHERE ? >= newest AND COALESCE(?, newest) = newest""", (*row, person, copy['savedAt'], copy.get('base'))).rowcount
                if not stored:
                    raise ApiError(409, 'stale', 'A newer record is stored here already.')
                db.execute("""DELETE FROM record WHERE person = :who AND saved_at NOT IN (SELECT saved_at FROM record WHERE person = :who ORDER BY saved_at DESC LIMIT :copies)
                    AND saved_at NOT IN (SELECT MAX(saved_at) FROM record WHERE person = :who GROUP BY date(stored_at) ORDER BY 1 DESC LIMIT :days)""", {'who': person, 'copies': STATE_COPIES, 'days': STATE_DAYS})
                db.commit()
            row = db.execute('SELECT saved_at, state, verses FROM record WHERE person = ? ORDER BY saved_at DESC LIMIT 1', (person,)).fetchone() or (0, 'null', 'null')
            return {'savedAt': row[0], 'state': json.loads(row[1]), 'verses': json.loads(row[2])}

        if self.command == 'PUT':
            raise ApiError(404, 'not_found', 'Nothing can be stored at that address.')

        # /api/friends : everyone else with their card, and what waits for whoever asks. Nobody at all while there are no accounts.
        if path == '/api/friends':
            if not me:
                return {'me': None, 'friends': [], 'nibbles': [], 'gifts': []}
            nibbled = {row[0] for row in db.execute('SELECT receiver FROM nibble WHERE sender = ? AND day = ?', (me[0], now.date().isoformat()))}
            people = db.execute('SELECT id, name, owner, card, at FROM person LEFT JOIN card ON person = id WHERE id != ? ORDER BY id', (me[0],)).fetchall()
            nibbles = db.execute('SELECT sender, name, day FROM nibble JOIN person ON id = sender WHERE receiver = ? AND day > ? ORDER BY day DESC, sender', (me[0], (now - timedelta(days=NIBBLE_DAYS)).date().isoformat())).fetchall()
            gifts = db.execute('SELECT gift.id, sender, name, place, at FROM gift JOIN person ON person.id = sender WHERE receiver = ? AND NOT done ORDER BY gift.id', (me[0],)).fetchall()
            return {'me': {'id': me[0], 'name': me[1], 'owner': bool(me[2])},
                'friends': [{'id': number, 'name': name, 'owner': bool(owner), 'card': card and json.loads(card), 'at': at, 'nibbled': number in nibbled} for number, name, owner, card, at in people],
                'nibbles': [{'from': number, 'name': name, 'day': day} for number, name, day in nibbles],
                'gifts': [{'id': gift, 'from': number, 'name': name, 'place': json.loads(place), 'at': at} for gift, number, name, place, at in gifts]}

        # /api/bibles?find=NLT : the English Bibles this key can use, to look up the ids that go in server/.env
        if path == '/api/bibles':
            status, body, _ = call(db, 'API.Bible', f'{BIBLES_URL}?language=eng')
            wanted = query.get('find', '').lower()
            return {'status': status, 'bibles': [{'id': b['id'], 'abbreviation': b['abbreviation'], 'name': b['name']} for b in body.get('data', []) if wanted in (b['abbreviation'] + ' ' + b['name']).lower()]}

        # /api/books : the 66 books in order, with how many chapters each has. One call, ever.
        if path == '/api/books':
            rows = db.execute('SELECT id, name, abbr, chapters FROM book ORDER BY position').fetchall()
            if not rows:
                status, body, _ = call(db, 'API.Bible', f'{NASB_URL}/books?include-chapters=true')
                rows = [(b['id'], b['name'], b['abbreviation'], sum(c['number'].isdigit() for c in b['chapters'])) for b in body['data']]  # each book also lists a chapter called "intro"
                db.executemany('INSERT OR REPLACE INTO book VALUES (?, ?, ?, ?, ?)', [(position, *row) for position, row in enumerate(rows)])
                db.commit()
            return [{'id': book, 'name': name, 'abbr': abbr, 'chapters': chapters} for book, name, abbr, chapters in rows]

        # /api/chapter?book=ROM&chapter=8 : how many verses the chapter has
        if path == '/api/chapter':
            book, chapter = query.get('book', '').upper(), query.get('chapter', '')
            if book not in BOOK_BY_CODE or not re.fullmatch('[1-9][0-9]{0,2}', chapter):
                raise ApiError(400, 'bad_ref', 'Ask for a book code and a chapter number, such as book=ROM&chapter=8.')
            return {'book': book, 'chapter': int(chapter), 'verses': verse_count(db, book, int(chapter))}

        # /api/passage?book=ROM&chapter=8&first=28&last=30&version=nlt : stored text, whole and verse by verse, fetched first if missing or due for its refresh.
        # keep is how many seconds after fetchedAt the phone may go on using its copy.
        if path == '/api/passage':
            book, version = query.get('book', '').upper(), query.get('version', '').lower()
            numbers = [query.get('chapter', ''), query.get('first', ''), query.get('last') or query.get('first', '')]
            if book not in BOOK_BY_CODE or version not in VERSIONS or not all(re.fullmatch('[1-9][0-9]{0,2}', number) for number in numbers):
                raise ApiError(400, 'bad_ref', 'Ask for a passage such as book=ROM&chapter=8&first=28&last=30&version=nlt.')
            chapter, first, last = map(int, numbers)
            if first > last:
                raise ApiError(400, 'bad_ref', 'The first verse comes after the last one.')
            ref = f'{BOOK_BY_CODE[book]} {chapter}:{first}' + (f'-{last}' if last > first else '')
            label, provider, place = VERSIONS[version]['label'], VERSIONS[version]['provider'], (book, chapter, first, last, version)
            most = VERSIONS[version].get('most', VERSES)
            if last - first + 1 > most:
                raise ApiError(400, 'too_long', f'This version allows {most} verses at a time.')
            if provider == 'YouVersion':  # its text may be used only for as long as it said when it sent it, so what is past that goes first, whoever's it was
                db.execute('DELETE FROM youversion_text WHERE expires <= ?', (time.time(),))
                db.commit()
                row = db.execute("SELECT text, parts, copyright, '', fetched_at, keep FROM youversion_text WHERE book = ? AND chapter = ? AND first = ? AND last = ? AND version = ?", place).fetchone()
            else:
                row = db.execute('SELECT text, parts, copyright, fums_token, fetched_at, ? FROM passage_text WHERE book = ? AND chapter = ? AND first = ? AND last = ? AND version = ?', (KEEP_SECONDS, *place)).fetchone()
            if not row or (provider == 'API.Bible' and datetime.fromisoformat(row[4]) < now - timedelta(days=REFRESH_DAYS)):
                try:
                    key_for(provider)  # without one there is no point in counting verses
                    if last > verse_count(db, book, chapter):
                        raise ApiError(404, 'no_such_verse', f'{BOOK_BY_CODE[book]} {chapter} has {verse_count(db, book, chapter)} verses.')

                    # Each branch ends with found = [(verse number, text), ...] in reading order. A verse number of None marks words that belong to no single verse.
                    keep = KEEP_SECONDS
                    if provider == 'API.Bible':
                        # Asked for as JSON, where every run of words names its verse, rather than as text with [28] markers in it.
                        options = 'content-type=json&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=true'
                        status, body, _ = call(db, provider, f'{BIBLES_URL}/{VERSIONS[version]["bible_id"]}/passages/{book}.{chapter}.{first}-{book}.{chapter}.{last}?{options}')
                        found = []
                        for verse_id, words in leaves(body['data']['content'] if status == 200 else []):
                            match = re.fullmatch(rf'{book}\.{chapter}\.([0-9]+)', verse_id or '')
                            number = int(match[1]) if match else None  # verses printed as one ("20-21" in the NLT's Numbers 1) have an id of another form
                            if found and (not words.strip() or found[-1][0] == number):
                                found[-1] = (found[-1][0], found[-1][1] + words)
                            elif words.strip():
                                found.append((number, words))
                        notice, token = (body['data']['copyright'], body['meta']['fumsToken']) if status == 200 else ('', '')
                    elif provider == 'YouVersion':
                        # The notice comes with the Bible, not with the passage, so it is asked for once and kept apart from the text.
                        bible = f'{YOUVERSION_URL}/{VERSIONS[version]["bible_id"]}'
                        known = db.execute('SELECT copyright, fetched_at FROM youversion_notice WHERE version = ?', (version,)).fetchone()
                        if not known or datetime.fromisoformat(known[1]) < now - timedelta(days=REFRESH_DAYS):
                            try:
                                status, body, _ = call(db, provider, bible)
                                known = (body.get('copyright') or '',)  # the ASV has none
                                db.execute('INSERT OR REPLACE INTO youversion_notice VALUES (?, ?, ?)', (version, known[0], now.isoformat(timespec='seconds')))
                                db.commit()
                            except ApiError:
                                if not known:
                                    raise
                        notice, token = known[0], ''
                        verses = f'{first}-{last}' if last > first else first
                        status, body, answered = call(db, provider, f'{bible}/passages/{book}.{chapter}.{verses}?format=html&include_headings=false&include_notes=false')
                        reader = YouVersionWords()
                        reader.feed(body.get('content', ''))
                        reader.close()
                        found = [(number, words) for number, words in reader.found if words.strip()]  # a verse this version leaves out comes as a number without words
                        # Their rule: max-age, less the Age it already had on arrival. Without one, or when it is not for sharing, it serves this one answer only.
                        rules = answered.get('Cache-Control', '').lower()
                        age, most_age = re.fullmatch('[0-9]+', answered.get('Age', '')), re.search('(?<![a-z-])max-age=([0-9]+)', rules)
                        keep = max(0, int(most_age[1]) - int(age[0] if age else 0)) if most_age and not re.search('private|no-store|no-cache', rules) else 0
                    else:
                        status, body, _ = call(db, provider, f'{ESV_URL}?q={urllib.parse.quote(ref)}&include-verse-numbers=true&include-first-verse-numbers=true&{ESV_OPTIONS}')
                        found = esv_verses(''.join(body.get('passages', [])), (book, chapter) == ('PSA', 119))
                        notice, token = 'ESV', ''
                    if not found:
                        raise ApiError(404, 'not_in_version', f'The {label} does not have {ref}.')

                    parts = [{'n': number, 'text': tidy(words)} for number, words in found]
                    text = ' '.join(part['text'] for part in parts)
                    order = [part['n'] for part in parts]
                    if order != sorted(set(order)) or order[0] < first or order[-1] > last:  # not a clean run of verses: keep it whole rather than guess
                        parts = [{'n': first, 'text': text}]
                    row = (text, json.dumps(parts), ' '.join(notice.split()), token, now.isoformat(timespec='seconds'), keep)
                    if provider != 'YouVersion':
                        db.execute('INSERT OR REPLACE INTO passage_text VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', (*place, *row[:5]))
                    elif keep:
                        db.execute('INSERT OR REPLACE INTO youversion_text VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', (*place, *row[:3], row[4], keep, now.timestamp() + keep))
                    db.commit()
                except ApiError:
                    if not row:  # a refresh that fails keeps the stored text
                        raise
            return {'ref': ref, 'version': version, 'text': row[0], 'parts': json.loads(row[1]), 'copyright': row[2], 'fumsToken': row[3], 'fetchedAt': row[4], 'keep': row[5]}

        # /api/verse?ref=John 3:16&version=nlt : the same for a reference as the app writes it, as one string
        if path == '/api/verse':
            ref, version = query.get('ref', ''), query.get('version', '').lower()
            match = re.fullmatch(r'(.+?) ([1-9][0-9]{0,2}):([1-9][0-9]{0,2})(?:-([1-9][0-9]{0,2}))?', ref)
            if not match or match[1] not in BOOKS or version not in VERSIONS or int(match[4] or match[3]) < int(match[3]):
                raise ApiError(400, 'bad_ref', 'Ask for a verse such as ref=John 3:16&version=nlt.')
            label, provider = VERSIONS[version]['label'], VERSIONS[version]['provider']
            if provider == 'YouVersion':  # one call brings the text whole and in verses, so the passage's copy serves here too
                whole = self.answer(db, '/api/passage', {'book': BOOKS[match[1]], 'chapter': match[2], 'first': match[3], 'last': match[4] or match[3], 'version': version})
                return {'ref': ref} | {field: whole[field] for field in ('version', 'text', 'copyright', 'fumsToken', 'fetchedAt', 'keep')}
            row = db.execute('SELECT text, copyright, fums_token, fetched_at FROM verse_text WHERE ref = ? AND version = ?', (ref, version)).fetchone()
            if not row or (provider == 'API.Bible' and datetime.fromisoformat(row[3]) < now - timedelta(days=REFRESH_DAYS)):
                try:
                    if provider == 'API.Bible':
                        book, (chapter, first, last) = BOOKS[match[1]], match.groups()[1:]
                        options = 'content-type=text&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=false'
                        status, body, _ = call(db, provider, f'{BIBLES_URL}/{VERSIONS[version]["bible_id"]}/passages/{book}.{chapter}.{first}-{book}.{chapter}.{last or first}?{options}')
                        fetched = status == 200 and (body['data']['content'], body['data']['copyright'], body['meta']['fumsToken'])
                    else:
                        status, body, _ = call(db, provider, f'{ESV_URL}?q={urllib.parse.quote(ref)}&include-verse-numbers=true&include-first-verse-numbers=true&{ESV_OPTIONS}')
                        words = ' '.join(words for _, words in esv_verses(''.join(body.get('passages', [])), (BOOKS[match[1]], match[2]) == ('PSA', '119')))
                        fetched = bool(words.strip()) and (words, 'ESV', '')
                    if not fetched:
                        raise ApiError(404, 'not_in_version', f'The {label} does not have {ref}.')
                    row = (tidy(fetched[0]), ' '.join(fetched[1].split()), fetched[2], now.isoformat(timespec='seconds'))
                    db.execute('INSERT OR REPLACE INTO verse_text VALUES (?, ?, ?, ?, ?, ?)', (ref, version, *row))
                    db.commit()
                except ApiError:
                    if not row:
                        raise
            return {'ref': ref, 'version': version, 'text': row[0], 'copyright': row[1], 'fumsToken': row[2], 'fetchedAt': row[3], 'keep': KEEP_SECONDS}

        # /api/usage : calls against each limit, in the shape scripture/usage.js describes, and the ids of the versions there is a key for
        if path == '/api/usage':
            days = [(now - timedelta(days=back)).date().isoformat() for back in range(29, -1, -1)]
            providers = []
            for name in KEY_NAMES:
                versions = [version for version, about in VERSIONS.items() if about['provider'] == name]
                calls = db.execute('SELECT at, status FROM api_call WHERE provider = ? ORDER BY at', (name,)).fetchall()
                times = [at for at, status in calls]
                last = calls and {'time': calls[-1][0], 'ok': calls[-1][1] == 200, 'code': calls[-1][1]}
                if name == 'API.Bible':
                    oldest = db.execute(f'SELECT MIN(fetched_at) FROM (SELECT version, fetched_at FROM verse_text UNION ALL SELECT version, fetched_at FROM passage_text) WHERE version IN ({", ".join("?" * len(versions))})', versions).fetchone()[0]
                    meters = [
                        {'key': 'month', 'label': 'this month', 'used': sum(at.startswith(now.strftime('%Y-%m')) for at in times), 'limit': API_BIBLE_MONTHLY_CALLS, 'resets': next_month(now)},
                        {'key': 'age', 'label': 'oldest copy', 'used': (now - datetime.fromisoformat(oldest)).days if oldest else 0, 'limit': 30, 'unit': 'days'},
                        {'key': 'bibles', 'label': 'Bibles', 'used': 2, 'limit': API_BIBLE_LICENSED_BIBLES, 'unit': 'Bibles'},  # the NLT and the NASB: the KJV is in the public domain and needs no licence
                    ]
                elif name == 'YouVersion':  # publishes no number to measure against, so this one has no limit
                    meters = [{'key': 'day', 'label': 'today', 'used': sum(at.startswith(now.strftime('%Y-%m-%d')) for at in times)}]
                else:
                    meters = [
                        {'key': 'day', 'label': 'today', 'used': sum(at.startswith(now.strftime('%Y-%m-%d')) for at in times), 'limit': ESV_DAILY_CALLS},
                        {'key': 'hour', 'label': 'this hour', 'used': sum(at.startswith(now.strftime('%Y-%m-%dT%H')) for at in times), 'limit': ESV_HOURLY_CALLS},
                        {'key': 'stored', 'label': 'stored', 'used': db.execute("SELECT (SELECT COUNT(*) FROM verse_text WHERE version = 'esv') + (SELECT COALESCE(SUM(last - first + 1), 0) FROM passage_text WHERE version = 'esv')").fetchone()[0], 'limit': ESV_STORED_VERSES, 'unit': 'verses'},
                    ]
                providers.append({'name': name, 'versions': [VERSIONS[version]['label'] for version in versions], 'key': bool(settings.get(KEY_NAMES[name])), 'lastCall': last or None, 'meters': meters, 'daily': [sum(at.startswith(day) for at in times) for day in days]})
            return {'providers': providers, 'versions': [version for version, about in VERSIONS.items() if settings.get(KEY_NAMES[about['provider']])]}

        raise ApiError(404, 'not_found', 'There is no such address.')


class Server(ThreadingHTTPServer):
    request_queue_size = 128  # a first visit asks for some 30 files at once, and the usual 5 waiting places would drop some of them
    places = threading.BoundedSemaphore(CONNECTIONS)

    def process_request(self, request, client_address):
        if self.places.acquire(blocking=False):
            super().process_request(request, client_address)
        else:
            self.shutdown_request(request)

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.places.release()


if __name__ == '__main__':
    if sys.argv[1:] == ['messages']:
        db = sqlite3.connect(ROOT / 'server' / 'data.db')
        db.executescript(SCHEMA)
        for number, kind, text, facts, at, read in db.execute('SELECT number, kind, text, facts, at, read FROM message ORDER BY number').fetchall():
            shown = '\n'.join([f'{"" if read else "NEW  "}{at.replace("T", " ")}  {kind}', *text.splitlines(), *(f'  {fact}: {value}' for fact, value in json.loads(facts).items())])
            print(''.join(letter for letter in shown if letter == '\n' or letter.isprintable()) + '\n')  # what strangers write must not be able to steer this terminal
            db.execute('UPDATE message SET read = 1 WHERE number = ?', (number,))
        db.commit()
        print(f'{db.execute("SELECT COUNT(*) FROM message").fetchone()[0]} messages')
    else:
        db = sqlite3.connect(ROOT / 'server' / 'data.db')
        db.executescript(SCHEMA)
        db.execute('INSERT INTO record SELECT 0, * FROM state_history WHERE NOT EXISTS (SELECT 1 FROM record)')  # from before there were people
        db.execute('DELETE FROM youversion_text WHERE expires <= ?', (time.time(),))
        # Until 2026-12-29 an ESV psalm was stored with its title, or in Psalm 119 its Hebrew letter, in front of the words. Those copies go, and are fetched again when next read.
        db.execute("DELETE FROM verse_text WHERE version = 'esv' AND ref LIKE 'Psalm %' AND fetched_at < '2026-12-30'")
        db.execute("DELETE FROM passage_text WHERE version = 'esv' AND book = 'PSA' AND fetched_at < '2026-12-30'")
        db.commit()
        db.close()
        Server(('127.0.0.1', PORT), Handler).serve_forever()
