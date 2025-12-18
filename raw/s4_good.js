import puppeteer from "puppeteer";
import fs from "fs";
import { parse } from "json2csv";

async function scrapeGoogleMaps(query) {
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

    // Scroll results
    await page.evaluate(async () => {
        const feed = document.querySelector('div[role="feed"]');
        for (let i = 0; i < 10; i++) {
            feed.scrollBy(0, 1200);
            await new Promise(r => setTimeout(r, 1200));
        }
    });

    // Collect place links
    const placeLinks = await page.evaluate(() => {
        const links = [];
        document.querySelectorAll('a[href*="/maps/place"]').forEach(a => {
            links.push(a.href);
        });
        return [...new Set(links)];
    });

    console.log(`Found ${placeLinks.length} place pages`);

    const results = [];

    for (const link of placeLinks) {
        const placePage = await browser.newPage();
        try {
            await placePage.goto(link, { waitUntil: "networkidle2" });
            await placePage.waitForSelector('h1', { timeout: 15000 });

            const data = await placePage.evaluate(() => {
                const name = document.querySelector('h1')?.innerText || "";

                // PHONE: read from aria-label
                let phone = "";
                document.querySelectorAll('button, div').forEach(el => {
                    const label = el.getAttribute('aria-label') || "";
                    if (label.toLowerCase().startsWith("phone")) {
                        phone = label.replace(/phone[:\s]*/i, "").trim();
                    }
                });

                // WEBSITE
                const websiteEl = document.querySelector('a[data-item-id="authority"]');
                const website = websiteEl ? websiteEl.href : "";

                return { name, phone, website };
            });

            if (data.name) {
                results.push(data);
                console.log(`Scraped: ${data.name} | ${data.phone || "no phone"}`);
            }

        } catch (err) {
            console.log("Skipped one place");
        } finally {
            await placePage.close();
        }
    }

    await browser.close();

    const fields = ["name", "phone", "website"];
    const csv = parse(results, { fields });

    fs.writeFileSync("google_maps_data.csv", csv);
    console.log(`Saved ${results.length} records`);
}

// RUN
scrapeGoogleMaps("software house austin");
