import time
import random
import os
import pandas as pd
from playwright.sync_api import sync_playwright

QUERY = "Printing Services"
CITY = "Brooklyn"
OUTPUT_FILE = "google_maps_data.csv"
USER_DATA_DIR = "/Users/imranmalik/py-profile"

# Brooklyn coordinates
LAT = 40.6782
LNG = -73.9442
ZOOM = 10

# Function to generate a unique output filename
def get_unique_filename(base_file):
    if not os.path.exists(base_file):
        return base_file

    name, ext = os.path.splitext(base_file)
    i = 1
    while True:
        new_file = f"{name}_{i}{ext}"
        if not os.path.exists(new_file):
            return new_file
        i += 1

def scrape_google_maps(query):
    results = []
    output_file = get_unique_filename(OUTPUT_FILE)

    with sync_playwright() as p:
        context = p.chromium.launch_persistent_context(
            USER_DATA_DIR,
            headless=False,
            viewport={"width": 1280, "height": 800},
            args=[
                "--disable-blink-features=AutomationControlled",
                "--no-sandbox",
                "--disable-dev-shm-usage"
            ],
        )

        page = context.new_page()

        # Force city-level Maps URL with zoom
        search_url = f"https://www.google.com/maps/search/{query}+{CITY}/@{LAT},{LNG},{ZOOM}z"
        print("Opening:", search_url)
        page.goto(search_url, timeout=60000)
        time.sleep(6)

        # Accept consent if shown
        try:
            btn = page.locator('button[aria-label*="Agree"]')
            if btn.count():
                btn.first.click()
                time.sleep(2)
        except:
            pass

        # Wait for results feed
        feed = page.locator('div[role="feed"]')
        feed.wait_for(timeout=20000)

        collected_links = set()
        stable_rounds = 0
        last_count = 0

        print("Scrolling results...")

        while True:
            # Human-like scrolling
            for _ in range(4):
                feed.evaluate("(el) => el.scrollBy(0, 1000)")
                time.sleep(random.uniform(0.6, 1.1))

            time.sleep(random.uniform(2, 3))

            links = page.evaluate("""
                () => Array.from(
                    document.querySelectorAll('a[href*="/maps/place/"]')
                ).map(a => a.href.split('?')[0])
            """)

            links = set(links)
            count = len(links)
            print("Loaded:", count)

            if count > last_count:
                collected_links = links
                last_count = count
                stable_rounds = 0
            else:
                stable_rounds += 1
                if stable_rounds >= 6:
                    print("No more results loaded.")
                    break

        print(f"Found {len(collected_links)} places")

        # Visit each place
        for i, link in enumerate(collected_links, start=1):
            ppage = context.new_page()
            try:
                ppage.goto(link, timeout=60000)
                ppage.wait_for_selector("h1", timeout=15000)

                name = ppage.locator("h1").inner_text()

                phone = ""
                phone_items = ppage.locator(
                    'button[data-item-id*="phone"], div[aria-label*="phone"]'
                )
                for j in range(phone_items.count()):
                    txt = phone_items.nth(j).get_attribute("aria-label") or ""
                    if "phone" in txt.lower():
                        phone = txt.replace("Phone:", "").strip()
                        break

                website = ""
                site = ppage.locator('a[data-item-id="authority"]')
                if site.count():
                    website = site.first.get_attribute("href")

                results.append({
                    "name": name,
                    "phone": phone,
                    "website": website
                })

                print(f"{i}/{len(collected_links)} ✔ {name}")
                time.sleep(random.uniform(0.8, 1.4))

            except Exception:
                print(f"{i}/{len(collected_links)} ❌ skipped")
            finally:
                ppage.close()

        context.close()

    pd.DataFrame(results).to_csv(output_file, index=False)
    print(f"\nSaved {len(results)} records to {output_file}")


if __name__ == "__main__":
    scrape_google_maps(QUERY)
