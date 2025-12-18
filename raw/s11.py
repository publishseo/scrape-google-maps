import time
import pandas as pd
from playwright.sync_api import sync_playwright

QUERY = "Magazine in austin"
OUTPUT_FILE = "google_maps_data.csv"
SCROLL_ATTEMPTS = 50  # number of scrolls to try

def scrape_google_maps(query):
    results = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--disable-blink-features=AutomationControlled"]
        )

        context = browser.new_context(
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                       "AppleWebKit/537.36 (KHTML, like Gecko) "
                       "Chrome/120.0.0.0 Safari/537.36"
        )

        page = context.new_page()

        search_url = f"https://www.google.com/maps/search/{query.replace(' ', '+')}"
        print("Opening:", search_url)
        page.goto(search_url, timeout=60000)
        time.sleep(5)

        # Identify main results feed
        scroll_container = page.locator('div[role="feed"]')
        collected_links = set()
        previous_count = 0

        # Scroll and collect links
        for i in range(SCROLL_ATTEMPTS):
            scroll_container.evaluate("(el) => el.scrollBy(0, 1000)")
            time.sleep(1)

            links = page.evaluate("""
                () => Array.from(document.querySelectorAll('a[href*="/maps/place/"]'))
                          .map(a => a.href.split('?')[0])
            """)
            links = set(links)

            if len(links) > previous_count:
                previous_count = len(links)
                collected_links = links
            else:
                # No new links, stop scrolling
                break

        print(f"Found {len(collected_links)} unique places")

        # Visit each place and scrape details
        for i, link in enumerate(collected_links, start=1):
            place_page = context.new_page()
            try:
                place_page.goto(link, timeout=60000)
                place_page.wait_for_selector("h1", timeout=15000)

                name = place_page.locator("h1").inner_text()

                phone = ""
                phone_elements = place_page.locator(
                    'button[data-item-id*="phone"], div[aria-label*="phone"]'
                )
                for j in range(phone_elements.count()):
                    txt = phone_elements.nth(j).get_attribute("aria-label") or ""
                    if "phone" in txt.lower():
                        phone = txt.replace("Phone:", "").strip()
                        break

                website = ""
                website_el = place_page.locator('a[data-item-id="authority"]')
                if website_el.count() > 0:
                    website = website_el.first.get_attribute("href")

                results.append({
                    "name": name,
                    "phone": phone,
                    "website": website
                })

                print(f"{i}/{len(collected_links)} ✔ {name}")
                time.sleep(1)

            except Exception:
                print(f"{i}/{len(collected_links)} ❌ skipped")
            finally:
                place_page.close()

        browser.close()

    df = pd.DataFrame(results)
    df.to_csv(OUTPUT_FILE, index=False)
    print(f"\nSaved {len(results)} records to {OUTPUT_FILE}")

if __name__ == "__main__":
    scrape_google_maps(QUERY)
