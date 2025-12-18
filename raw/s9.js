import puppeteer from "puppeteer-extra"; // 1. Use puppeteer-extra
import StealthPlugin from "puppeteer-extra-plugin-stealth"; // 1. Import the stealth plugin
import fs from "fs";
import { parse } from "json2csv";

// Register the stealth plugin to hide automation characteristics
puppeteer.use(StealthPlugin());

// 2. REMOVED: GOOGLE_EMAIL and GOOGLE_PASSWORD are no longer needed
// const GOOGLE_EMAIL = "isavepak@gmail.com";
// const GOOGLE_PASSWORD = "Visha123#";

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// 3. REMOVED: The googleLogin function is replaced by the persistent user profile.
// async function googleLogin(page) { ... } 

async function scrapeGoogleMaps(query, pages = 5) {
    // IMPORTANT: Use the same UserDataDir that was warmed up with the manual login
    const userDataDir = "/Users/imranmalik/puppeteer-profile";
    
    console.log("Launching browser using persistent, logged-in profile...");

    const browser = await puppeteer.launch({
        // 4. Changed to headless: true for background scraping
        headless: true, 
        userDataDir: userDataDir,
        args: ["--start-maximized", "--disable-notifications"]
    });

    const page = await browser.newPage();
    
    // Set a good User-Agent
    await page.setUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );

    // 5. REMOVED: The automated googleLogin(page) call.

    // --- OPEN MAPS SEARCH ---
    // 6. FIXED: The search URL construction (was causing a JS error).
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
    console.log("Opening:", searchUrl);

    // 7. REMOVED: Redundant cookie loading via fs. The userDataDir handles the session.
    // const cookies = JSON.parse(fs.readFileSync("cookies.json", "utf8"));
    // await page.context().setCookie(...cookies);
    

    await page.goto(searchUrl, { waitUntil: "networkidle2" });
    
    // --- OPTIONAL: Handle Maps Consent Pop-up (common first-time issue) ---
    try {
        const consentButton = await page.waitForSelector('button[aria-label*="Agree"]', { timeout: 5000 });
        if (consentButton) {
            await consentButton.click();
            console.log("Clicked Maps consent button.");
            await sleep(2000); 
        }
    } catch (e) {
        // No consent pop-up found, continue
    }


    await page.waitForSelector('div[role="feed"]', { timeout: 20000 });

    const feed = await page.$('div[role="feed"]');

    const targetResults = pages * 20;
    let previousCount = 0;
    let sameCountLoops = 0;

    console.log(`Scrolling to load ~${pages} pages (~${targetResults} results)`);

    // --- SCROLL LOOP ---
    while (true) {
        const currentCount = await page.$$eval(
            'div[role="article"]',
            els => els.length
        );

        console.log("Loaded results:", currentCount);

        if (currentCount >= targetResults) break;

        // Optimized scroll amount and sleep time for better loading reliability
        await page.evaluate(el => el.scrollBy(0, 1500), feed);
        await sleep(2500); 

        const newCount = await page.$$eval(
            'div[role="article"]',
            els => els.length
        );

        if (newCount === previousCount) {
            sameCountLoops++;
        } else {
            sameCountLoops = 0;
        }

        // Increased loops to 8 for better reliability on slow loads
        if (sameCountLoops >= 8) { 
            console.log("No more results loading after multiple attempts, stopping scroll.");
            break;
        }

        previousCount = newCount;
    }

    // --- COLLECT PLACE LINKS ---
    const placeLinks = await page.evaluate(() => {
        const links = [];
        // Targeted a more specific link selector for accuracy
        document.querySelectorAll('a[href*="/maps/place/"]').forEach(a => {
            links.push(a.href);
        });
        return [...new Set(links)];
    });

    console.log(`Found ${placeLinks.length} unique place pages`);

    const results = [];

    // --- VISIT EACH PLACE ---
    for (let i = 0; i < placeLinks.length; i++) {
        const link = placeLinks[i];
        const p = await browser.newPage();

        try {
            await p.goto(link, { waitUntil: "networkidle2" });
            await p.waitForSelector("h1", { timeout: 15000 });

            const data = await p.evaluate(() => {
                const name = document.querySelector("h1")?.innerText || "";
                
                // --- IMPROVED PHONE EXTRACTION ---
                let phone = "";
                document.querySelectorAll('button[data-item-id*="phone"], div[aria-label*="phone"]').forEach(el => {
                    const label = el.getAttribute("aria-label") || el.innerText || "";
                    if (label.toLowerCase().includes("phone:")) {
                        // Extract only the number part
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
                console.log(`✔ ${data.name} | ${data.phone || "no phone"}`);
            }

            await sleep(1000); // Slightly reduced sleep for efficiency
        } catch (error) {
            console.log(`Skipped listing (${i + 1}/${placeLinks.length}). Details: ${error.message.substring(0, 50)}...`);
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
scrapeGoogleMaps("Magazine in austin", 5);