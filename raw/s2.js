import puppeteer from "puppeteer";
import fs from "fs";
import { parse } from "json2csv";

/**
 * Scrape Google Maps results
 * @param {string} query
 */
async function scrapeGoogleMaps(query) {
    const browser = await puppeteer.launch({
        headless: false,              // IMPORTANT
        defaultViewport: null,
        args: ["--start-maximized"]
    });

    const page = await browser.newPage();

    await page.setUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
    );

    const encodedQuery = encodeURIComponent(query);
    const url = `https://www.google.com/maps/search/${encodedQuery}`;

    console.log("Opening:", url);
    await page.goto(url, { waitUntil: "networkidle2" });

    // Wait for results panel
    await page.waitForSelector('div[role="feed"]', { timeout: 20000 });

    // Scroll results to load more places
    await page.evaluate(async () => {
        const scrollable = document.querySelector('div[role="feed"]');
        for (let i = 0; i < 10; i++) {
            scrollable.scrollBy(0, 1000);
            await new Promise(r => setTimeout(r, 1200));
        }
    });

    // Extract data
    const results = await page.evaluate(() => {
        const places = [];
        const items = document.querySelectorAll('div[role="article"]');

        items.forEach(el => {
            const name = el.querySelector('div.fontHeadlineSmall')?.innerText || "";
            const address = el.querySelector('div.fontBodyMedium')?.innerText || "";

            const websiteBtn = el.querySelector('a[data-item-id="authority"]');
            const website = websiteBtn ? websiteBtn.href : "";

            places.push({
                name,
                address,
                website
            });
        });

        return places;
    });

    await browser.close();

    console.log(`Found ${results.length} places`);

    // Save CSV
    const fields = ["name", "address", "website"];
    const csv = parse(results, { fields });

    fs.writeFileSync("google_maps_data.csv", csv);
    console.log("Saved to google_maps_data.csv");
}

// RUN
scrapeGoogleMaps("software house austin");
