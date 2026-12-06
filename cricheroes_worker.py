"""Run one local CricHeroes browser session for queued player lookups."""
import json
import time
from getpass import getpass
from pathlib import Path
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright
from cricheroes_player import read_profile

LABELS = {
    "matches": "Matches", "runs": "Runs", "hundreds": "100's",
    "fifties": "50's", "thirties": "30's", "strike_rate": "SR",
    "average": "Avg", "wickets": "Wickets", "three_wickets": "3 Wkts",
    "five_wickets": "5 Wkts", "economy": "Economy", "catches": "Catches",
    "runouts": "Runouts",
}


def request_job(endpoint, secret, action, **values):
    payload = json.dumps(dict(action=action, secret=secret, **values)).encode()
    request = Request(endpoint, data=payload, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=45) as response:
        result = json.load(response)
    if result.get("error"):
        raise RuntimeError(result["error"])
    return result


def run():
    config = Path(__file__).parent / "public" / "config.json"
    endpoint = json.loads(config.read_text(encoding="utf-8-sig"))["apps_script_url"]
    secret = getpass("Apps Script CRIC_WORKER_KEY: ")
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(headless=False)
        page = browser.new_page()
        page.goto("https://cricheroes.com", wait_until="domcontentloaded")
        input("Sign in to CricHeroes PRO in this browser, then press Enter here. ")
        print("Waiting for profile links. Press Ctrl+C to stop.")
        while browser.is_connected():
            job = None
            try:
                job = request_job(endpoint, secret, "claimCricStats")["job"]
                if job:
                    record = read_profile(page, job["link"])
                    stats = {LABELS[key]: str(value)
                             for section in ("batting", "bowling", "fielding")
                             for key, value in record[section].items() if value is not None}
                    if record["warnings"] or len(stats) <= 3:
                        raise ValueError("Incomplete profile. Check the signed-in browser. Job will retry.")
                    result = request_job(endpoint, secret, "completeCricStats",
                                         key=job["key"], lease=job["lease"], stats=stats)
                    print("Updated statistics." if result.get("success") else "Skipped stale job.")
                    continue
            except (OSError, ValueError, RuntimeError, KeyError) as error:
                print(error)
            except Exception as error:
                print("Browser lookup failed:", type(error).__name__)
            if job:
                try:
                    request_job(endpoint, secret, "failCricStats", key=job["key"], lease=job["lease"])
                except Exception as failure:
                    print("Could not record sync error:", failure)
            time.sleep(30)


if __name__ == "__main__":
    run()
