import puppeteer from "puppeteer-extra"; 
import StealthPlugin from "puppeteer-extra-plugin-stealth"; 
import fs from "fs";
import { parse } from "json2csv";

puppeteer.use(StealthPlugin());

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function scrapeGoogleMaps(query, pages = 5) {
    const userDataDir = "/Users/imranmalik/puppeteer-profile";
    
    console.log("Launching browser using persistent, logged-in profile...");

    const browser = await puppeteer.launch({
        headless: true, 
        userDataDir: userDataDir,
        args: ["--start-maximized", "--disable-notifications"]
    });

    const page = await browser.newPage();
    
    await page.setUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );

    // --- OPEN MAPS SEARCH ---
    // Corrected URL construction (the issue was in the URL itself, not the template string)
    // The correct Google Maps search URL is typically: 
    // https://www.google.com/maps/search/magazine+austin
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
    console.log("Opening:", searchUrl);
    
    await page.goto(searchUrl, { waitUntil: "networkidle2" });
    
    // --- Scroll Container Fix ---
    // 1. Target the scroll container using the aria-label attribute, which usually contains the search term.
    const scrollContainerSelector = `div[aria-label^="Results for "]`;
    
    try {
        await page.waitForSelector(scrollContainerSelector, { timeout: 15000 });
    } catch (e) {
        console.error("Error: Could not find the search results scroll container. Stopping.");
        await browser.close();
        return;
    }

    const feed = await page.$(scrollContainerSelector);

    // --- Start Scroll Loop ---
    const targetResults = pages * 20;
    let previousCount = 0;
    let sameCountLoops = 0;

    console.log(`Scrolling to load ~${pages} pages (~${targetResults} results)`);

    while (true) {
        const currentCount = await page.$$eval(
            'div[role="article"]',
            els => els.length
        );

        console.log("Loaded results:", currentCount);

        if (currentCount >= targetResults) break;
        
        // CRITICAL: Scroll the targeted results container to the very bottom
        await page.evaluate(el => el.scrollTo(0, el.scrollHeight), feed);
        await sleep(3500); // Increased sleep time for heavy loading

        const newCount = await page.$$eval(
            'div[role="article"]',
            els => els.length
        );

        if (newCount === previousCount) {
            sameCountLoops++;
        } else {
            sameCountLoops = 0;
        }

        if (sameCountLoops >= 10) { // Increased tolerance for slow loading
            console.log("No more results loading after multiple attempts, stopping scroll.");
            break;
        }

        previousCount = newCount;
    }

    // --- COLLECT PLACE LINKS ---
    // The link collection logic remains sound.
    const placeLinks = await page.evaluate(() => {
        const links = [];
        document.querySelectorAll('a[href*="/maps/place/"]').forEach(a => {
            if (a.href) {
                // Ensure we only grab the unique, place-identifying part of the URL
                links.push(a.href.split('?')[0]); 
            }
        });
        return [...new Set(links)];
    });

    console.log(`Found ${placeLinks.length} unique place pages to visit`);

    const results = [];

    // --- VISIT EACH PLACE (unchanged, as it was working correctly) ---
    for (let i = 0; i < placeLinks.length; i++) {
        const link = placeLinks[i];
        const p = await browser.newPage();

        try {
            await p.goto(link, { waitUntil: "networkidle2" });
            await p.waitForSelector("h1", { timeout: 15000 });

            const data = await p.evaluate(() => {
                const name = document.querySelector("h1")?.innerText || "";

                let phone = "";
                document.querySelectorAll('button[data-item-id*="phone"], div[aria-label*="phone"]').forEach(el => {
                    const label = el.getAttribute("aria-label") || el.innerText || "";
                    if (label.toLowerCase().includes("phone:")) {
                        phone = label.replace(/phone[:\s]*/i, "").trim();
                    }
                });

                const websiteEl = document.querySelector(
                    'a[data-item-id="authority"]'
                );
                const website = websiteEl ? websiteEl.href : "";

                return { name, phone, website };
            });

            if (data.name) {
                results.push(data);
                console.log(`✔ ${i + 1}/${placeLinks.length}: ${data.name} | ${data.phone || "no phone"}`);
            }

            await sleep(1000); 
        } catch (error) {
            console.log(`❌ Skipped listing (${i + 1}/${placeLinks.length}). Details: ${error.message.substring(0, 50)}...`);
        } finally {
            await p.close();
        }
    }

    await browser.close();

    // --- SAVE CSV ---
    const csv = parse(results, {
        fields: ["name", "phone", "website"]
    });

    fs.writeFileSync("google_maps_data.csv", csv);
    console.log(`\n✅ SCRAPING COMPLETE! Saved ${results.length} records to google_maps_data.csv`);
}

// ---- RUN ----
scrapeGoogleMaps("Magazine austin", 5);