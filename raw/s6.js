import puppeteer from "puppeteer";
import fs from "fs";
import { parse } from "json2csv";

/**
 * Scrapes Google Maps search results
 * Stops automatically when end of list is reached
 * @param {string} query - Search term
 * @param {number} pages - Desired number of pages (~15 results per page)
 */
async function scrapeGoogleMaps(query, pages = 5) {
    const browser = await puppeteer.launch({
        headless: false,
        defaultViewport: null,
        args: ["--start-maximized"]
    });

    const page = await browser.newPage();
    await page.setUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
    );

    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
    console.log("Opening:", searchUrl);

    await page.goto(searchUrl, { waitUntil: "networkidle2" });
    await page.waitForSelector('div[role="feed"]', { timeout: 20000 });

    // --- Dynamic scrolling with end-of-list detection ---
    const feed = await page.$('div[role="feed"]');
    let previousCount = 0;
    let scrollAttempts = 0;
    const targetResults = pages * 15;

    console.log(`Scrolling to load ~${pages} pages (~${targetResults} results)`);

    while (true) {
        // Check current number of listings
        const currentCount = await page.$$eval('div[role="article"]', els => els.length);
        if (currentCount >= targetResults) break;

        // Check if "end of list" message is visible
        const endReached = await page.evaluate(() => {
            const xpath = "//*[contains(text(), 'end of the list')]";
            const result = document.evaluate(xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
            return result.snapshotLength > 0;
        });

        if (endReached) {
            console.log("Reached the end of the list.");
            break;
        }

        // Scroll the feed
        await page.evaluate(feed => feed.scrollBy(0, 1500), feed);

        // Wait for new results to load
        await new Promise(resolve => setTimeout(resolve, 1500));

        const newCount = await page.$$eval('div[role="article"]', els => els.length);
        if (newCount === previousCount) scrollAttempts++;
        else scrollAttempts = 0;

        if (scrollAttempts > pages * 10) {
            console.log("No more new results detected, stopping scroll.");
            break;
        }

        previousCount = newCount;
    }

    const finalCount = await page.$$eval('div[role="article"]', els => els.length);
    console.log(`Total listings loaded: ${finalCount}`);

    // --- Extract place links ---
    const placeLinks = await page.evaluate(() => {
        const links = [];
        document.querySelectorAll('a[href*="/maps/place"]').forEach(a => links.push(a.href));
        return [...new Set(links)];
    });

    console.log(`Found ${placeLinks.length} unique place URLs`);

    const results = [];

    // --- Scrape each place page ---
    for (const link of placeLinks) {
        const placePage = await browser.newPage();
        try {
            await placePage.goto(link, { waitUntil: "networkidle2" });
            await placePage.waitForSelector('h1', { timeout: 15000 });

            const data = await placePage.evaluate(() => {
                const name = document.querySelector('h1')?.innerText || "";

                let phone = "";
                document.querySelectorAll('button, div').forEach(el => {
                    const label = el.getAttribute('aria-label') || "";
                    if (label.toLowerCase().startsWith("phone")) {
                        phone = label.replace(/phone[:\s]*/i, "").trim();
                    }
                });

                const websiteEl = document.querySelector('a[data-item-id="authority"]');
                const website = websiteEl ? websiteEl.href : "";

                return { name, phone, website };
            });

            if (data.name) {
                results.push(data);
                console.log(`Scraped: ${data.name} | ${data.phone || "no phone"}`);
            }

            await new Promise(resolve => setTimeout(resolve, 1000)); // optional delay
        } catch {
            console.log("Skipped one place");
        } finally {
            await placePage.close();
        }
    }

    await browser.close();

    // --- Save CSV ---
    const fields = ["name", "phone", "website"];
    const csv = parse(results, { fields });
    fs.writeFileSync("google_maps_data.csv", csv);
    console.log(`Saved ${results.length} records`);
}

// --- RUN ---
// Example: 5 pages
scrapeGoogleMaps("software house austin", 5);
