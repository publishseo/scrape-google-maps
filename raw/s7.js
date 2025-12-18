import puppeteer from "puppeteer";
import fs from "fs";
import { parse } from "json2csv";

const GOOGLE_EMAIL = "isavepak@gmail.com";
const GOOGLE_PASSWORD = "Visha123#";

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function googleLogin(page) {
    console.log("Logging into Google...");

    await page.goto("https://accounts.google.com/", { waitUntil: "networkidle2" });

    // --- Enter email ---
    await page.waitForSelector('input[type="email"]', { visible: true, timeout: 30000 });
    await page.type('input[type="email"]', GOOGLE_EMAIL, { delay: 80 });
    await page.keyboard.press("Enter");

    // --- Wait for password input ---
    try {
        await page.waitForSelector('input[type="password"]', { visible: true, timeout: 30000 });
    } catch {
        console.log("Password input not found. Checking for account selection screen...");
        const accountButton = await page.$(`div[aria-label="${GOOGLE_EMAIL}"]`);
        if (accountButton) {
            await accountButton.click();
            await page.waitForSelector('input[type="password"]', { visible: true, timeout: 20000 });
        } else {
            throw new Error("Cannot find password input. Login flow may have changed or captcha triggered.");
        }
    }

    await page.type('input[type="password"]', GOOGLE_PASSWORD, { delay: 80 });
    await page.keyboard.press("Enter");

    console.log("Waiting for login to complete...");
    await new Promise(resolve => setTimeout(resolve, 8000));
}

async function scrapeGoogleMaps(query, pages = 5) {
    const browser = await puppeteer.launch({
        headless: false,
        userDataDir: "/Users/imranmalik/puppeteer-profile",
        // defaultViewport: null,
        args: ["--start-maximized"]
    });

    const page = await browser.newPage();
    await page.setUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
    );

    // --- LOGIN ---
    await googleLogin(page);

    // --- OPEN MAPS SEARCH ---
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
    console.log("Opening:", searchUrl);

    // const cookies = JSON.parse(fs.readFileSync("cookies.json", "utf8"));
    const cookies = JSON.parse(fs.readFileSync("cookies.json", "utf8"));

    await page.context().setCookie(...cookies);

    // // await page.setCookie(...cookies);
    // const context = page.context();

    // // Set cookies in the browser context
    // await context.setCookie(...cookies);


    await page.goto(searchUrl, { waitUntil: "networkidle2" });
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

        await page.evaluate(el => el.scrollBy(0, 2000), feed);
        await sleep(2000);

        const newCount = await page.$$eval(
            'div[role="article"]',
            els => els.length
        );

        if (newCount === previousCount) {
            sameCountLoops++;
        } else {
            sameCountLoops = 0;
        }

        if (sameCountLoops >= 5) {
            console.log("No more results loading, stopping scroll.");
            break;
        }

        previousCount = newCount;
    }

    // --- COLLECT PLACE LINKS ---
    const placeLinks = await page.evaluate(() => {
        const links = [];
        document.querySelectorAll('a[href*="/maps/place"]').forEach(a => {
            links.push(a.href);
        });
        return [...new Set(links)];
    });

    console.log(`Found ${placeLinks.length} place pages`);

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

                let phone = "";
                document.querySelectorAll("button, div").forEach(el => {
                    const label = el.getAttribute("aria-label") || "";
                    if (label.toLowerCase().startsWith("phone")) {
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

            await sleep(1200);
        } catch {
            console.log("Skipped one listing");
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
    console.log(`Saved ${results.length} records`);
}

// ---- RUN ----
scrapeGoogleMaps("software house austin", 5);
