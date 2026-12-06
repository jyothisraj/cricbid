"""Read public CricHeroes career statistics. Requires playwright and Chromium."""
import argparse
import json
import re
import sys
from urllib.parse import urlsplit

FIELDS = {
    "batting": {"matches": ["matches"], "runs": ["runs"], "hundreds": ["100s"],
                "fifties": ["50s"], "thirties": ["30s"], "strike_rate": ["sr", "strike rate"],
                "average": ["avg", "average"]},
    "bowling": {"wickets": ["wickets", "wkts"], "three_wickets": ["3w", "3 wkts", "3 wickets"],
                "five_wickets": ["5w", "5 wkts", "5 wickets"], "economy": ["econ", "economy"]},
    "fielding": {"catches": ["catches"], "runouts": ["run outs", "runouts", "run outs effected"]},
}


def extract(text, fields):
    lines = [line.strip().lower() for line in text.splitlines() if line.strip()]
    result = dict.fromkeys(fields)
    for key, aliases in fields.items():
        for value, label in zip(lines, lines[1:]):
            if label in aliases and re.fullmatch(r"[\d,]+(?:\.\d+)?", value):
                number = value.replace(",", "")
                result[key] = float(number) if "." in number else int(number)
                break
    return result


def fetch(url, login=False):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(headless=not login)
        page = browser.new_page()
        if login:
            page.goto("https://cricheroes.com", wait_until="domcontentloaded")
            print("Sign in to CricHeroes in the browser window. Once signed in, press Enter here.", file=sys.stderr, flush=True)
            input()
        return read_profile(page, url)


def read_profile(page, url):
    from playwright.sync_api import TimeoutError as BrowserTimeout

    page.goto(url, wait_until="domcontentloaded")
    profile = re.compile(r"https://(?:www\.)?cricheroes\.com/player-profile/\d+/[^/?#]+", re.I)
    if not profile.match(page.url):
        link = page.locator('a[href*="cricheroes.com/player-profile/"]').first
        try:
            link.wait_for(state="attached", timeout=5000)
            url = link.get_attribute("href") or ""
        except Exception:
            url = page.url
    else:
        url = page.url
    match = profile.match(url)
    if not match:
        raise ValueError("Share link did not open a public profile. Pass the full CricHeroes player-profile URL.")
    stats_url = match.group() + "/stats"
    response = page.goto(stats_url, wait_until="domcontentloaded")
    if response and response.status >= 400:
        raise ValueError(f"CricHeroes returned HTTP {response.status} at {page.url}")
    result = {"profile": stats_url, "warnings": []}
    body = page.locator("body")
    summary = {}
    for section, fields in FIELDS.items():
        tab = page.get_by_text(re.compile("^" + section + "$", re.I)).filter(visible=True).first
        result[section] = dict.fromkeys(fields)
        try:
            tab.click(timeout=10000)
            marker = {"batting": "SR|Strike Rate|Highest Runs", "bowling": "Econ|Economy", "fielding": "Catches"}[section]
            page.get_by_text(re.compile("^(" + marker + ")$", re.I)).filter(visible=True).first.wait_for(timeout=5000)
            result[section] = extract(body.inner_text(), fields)
        except BrowserTimeout:
            result["warnings"].append(f"{section.capitalize()} details unavailable on the displayed page.")
        if section == "batting":
            text = body.inner_text()
            for value, label in re.findall(r"(?im)^\s*([\d,]+)\s+(matches|runs|wickets)\s*$", text):
                summary.setdefault(label.lower(), int(value.replace(",", "")))
            if "unlock more with pro" in text.lower():
                result["warnings"].append("CricHeroes displays a PRO notice for detailed statistics.")
    for key, value in summary.items():
        section = "bowling" if key == "wickets" else "batting"
        if result[section][key] is None:
            result[section][key] = value
    if not any(value is not None for section in FIELDS for value in result[section].values()):
        raise ValueError(f"No public statistics found at {page.url} (page title: {page.title()!r}).")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="https://chshare.link/player/jMLIFJ")
    parser.add_argument("--login", action="store_true", help="Open a browser for manual CricHeroes sign-in before fetching stats")
    args = parser.parse_args()
    url = args.url
    if urlsplit(url).hostname not in {"chshare.link", "cricheroes.com", "www.cricheroes.com"}:
        parser.error("Enter a CricHeroes player profile or share URL.")
    try:
        print(json.dumps(fetch(url, login=args.login), indent=2))
    except Exception as exc:
        parser.exit(1, f"Could not fetch player stats: {exc}\n")
