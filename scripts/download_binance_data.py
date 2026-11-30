"""
CoinLens research data downloader — official Binance spot candles from data.binance.vision (Binance's own free archive).

Run on your own computer (Python 3.8+, no extra packages):
    python download_binance_data.py

It creates a folder "coinlens-data" next to this script with one gzip CSV per coin and timeframe:
    coinlens-data/BTCUSDT_5m.csv.gz   (columns: time,open,high,low,close,volume — time in seconds, UTC)

What it downloads (≈ 0.6–1 GB, 20–60 minutes depending on your internet):
  • top 50 coins by 24h USDT volume (+ PAXG for gold), excluding stablecoins
  • swing + intraday: 5m, 15m, 30m, 1h, 4h, 12h, 1d  — from Jan 2020 (or the coin's listing) to today
  • scalping detail: 1m and 3m for the top 10 coins — last 12 months
Safe to stop and re-run: finished files are skipped.
"""
import csv, gzip, io, json, os, sys, time, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date

BASE = "https://data.binance.vision/data/spot"
API = "https://data-api.binance.vision/api/v3"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "coinlens-data")
SWING_TFS = ["5m", "15m", "30m", "1h", "4h", "12h", "1d"]
SCALP_TFS = ["1m", "3m"]
START = date(2020, 1, 1)
STABLE = {"USDC", "FDUSD", "TUSD", "DAI", "USDP", "BUSD", "EUR", "USDE", "AEUR", "EURI", "XUSD", "USD1", "BFUSD", "RLUSD", "USDS", "PYUSD"}


def get(url, tries=4):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "coinlens-research/1.0"}), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(2 + 3 * k)
        except Exception:
            time.sleep(2 + 3 * k)
    return None


def top_symbols(n=50):
    t = json.loads(get(f"{API}/ticker/24hr"))
    rows = [x for x in t if x["symbol"].endswith("USDT")]
    rows = [x for x in rows if x["symbol"][:-4] not in STABLE and not x["symbol"][:-4].endswith(("UP", "DOWN", "BULL", "BEAR"))]
    rows.sort(key=lambda x: -float(x["quoteVolume"]))
    syms = [x["symbol"] for x in rows[:n]]
    if "PAXGUSDT" not in syms:
        syms.append("PAXGUSDT")
    return syms


def months(start, end):
    y, m = start.year, start.month
    while (y, m) < (end.year, end.month):
        yield f"{y}-{m:02d}"
        m += 1
        if m == 13:
            y, m = y + 1, 1


def rows_from_zip(blob):
    out = []
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        for name in z.namelist():
            for line in io.TextIOWrapper(z.open(name), encoding="utf-8"):
                p = line.strip().split(",")
                if not p or not p[0].isdigit():
                    continue  # header line
                ts = int(p[0])
                ts = ts // 1_000_000 if ts > 10**14 else ts // 1000  # 2025+ files use microseconds
                out.append((ts, p[1], p[2], p[3], p[4], p[5]))
    return out


def recent_from_api(sym, tf, since_s):
    """the current month isn't in the monthly archive yet — fill it from the public API"""
    out, start = [], since_s * 1000
    while True:
        b = get(f"{API}/klines?symbol={sym}&interval={tf}&startTime={start}&limit=1000")
        if not b:
            break
        k = json.loads(b)
        if not k:
            break
        out += [(int(x[0]) // 1000, x[1], x[2], x[3], x[4], x[5]) for x in k]
        if len(k) < 1000:
            break
        start = int(k[-1][0]) + 1
    return out


def one(sym, tf, start):
    path = os.path.join(OUT, f"{sym}_{tf}.csv.gz")
    if os.path.exists(path):
        return f"skip {sym} {tf}"
    today = date.today()
    rows = []
    for mth in months(start, today):
        b = get(f"{BASE}/monthly/klines/{sym}/{tf}/{sym}-{tf}-{mth}.zip")
        if b:
            rows += rows_from_zip(b)
    last = rows[-1][0] if rows else int(time.mktime(start.timetuple()))
    rows += [r for r in recent_from_api(sym, tf, last + 1)]
    if not rows:
        return f"none {sym} {tf}"
    seen, clean = set(), []
    for r in sorted(rows):
        if r[0] not in seen:
            seen.add(r[0]); clean.append(r)
    tmp = path + ".part"
    with gzip.open(tmp, "wt", newline="") as f:
        w = csv.writer(f)
        w.writerow(["time", "open", "high", "low", "close", "volume"])
        w.writerows(clean)
    os.replace(tmp, path)
    return f"ok {sym} {tf} {len(clean)} candles"


def main():
    os.makedirs(OUT, exist_ok=True)
    print("Finding the top coins on Binance…")
    syms = top_symbols(50)
    print(f"{len(syms)} coins:", ", ".join(s[:-4] for s in syms))
    jobs = [(s, tf, START) for s in syms for tf in SWING_TFS]
    last_year = date(date.today().year - 1, date.today().month, 1)
    jobs += [(s, tf, last_year) for s in syms[:10] for tf in SCALP_TFS]
    done = 0
    with ThreadPoolExecutor(max_workers=6) as ex:
        for msg in ex.map(lambda j: one(*j), jobs):
            done += 1
            print(f"[{done}/{len(jobs)}] {msg}", flush=True)
    print(f"\nFinished. Data is in: {OUT}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped — run again to continue where it left off.")
        sys.exit(1)
