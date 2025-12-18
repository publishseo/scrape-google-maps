import puppeteer from "puppeteer";
import fs from "fs";
import { parse } from "json2csv";
import { setTimeout } from 'timers/promises';

/**
 * Scrapes Google Maps search results for a given query.
 * @param {string} query The search term (e.g., "burger shop in islamabad").
 * @param {number} pages Number of pages to attempt to scrape (currently only scrapes page 1).
 */
async function scrapeGoogleMaps(query, pages = 10) {
    // Launch browser with new setting for better stability
    const browser = await puppeteer.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const page = await browser.newPage();
    const data = [];

    // Set a proper user agent to mimic a real browser
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36');

    // We only scrape the first page because Maps pagination requires complex scrolling/clicking
    for (let i = 0; i < 1; i++) {
        const encodedQuery = encodeURIComponent(query);

        // **********************************************
        // ******* CORRECT GOOGLE MAPS SEARCH URL *******
        // **********************************************
        // const url = `https://www.google.com/maps/search/${encodedQuery}`;
        // Line 21 in your code:
        // const url = `https://www.google.com/maps/search/$search/${encodedQuery}`;

        // Uses ${} to correctly inject the encoded query variable
        // const url = `https://www.google.com/maps/search/$search/$${encodedQuery}`;
        const url = `https://www.google.com/maps/search/${encodedQuery}`;


        console.log(url);

        console.log(`Navigating to URL: ${url}`);

        // Go to the URL and wait for the network to be mostly idle
        await page.goto(url, { waitUntil: "networkidle2" });

        // Define the selector for the search results elements
        const resultSelector = "div[jsaction*='mouseover:pane.place']";

        try {
            // Wait up to 15 seconds for the results panel to load
            await page.waitForSelector(resultSelector, { timeout: 15000 });
            console.log("Results container loaded. Starting scrape...");
        } catch (error) {
            console.error("Timeout waiting for search results. The page may have loaded no data or changed its structure.");
            // We use setTimeout here as a fallback delay, but waitForSelector is better
            await setTimeout(3000);
        }

        const pageData = await page.evaluate((selector) => {
            const results = [];

            // The selector for result elements in the list pane
            const elements = document.querySelectorAll(selector);

            elements.forEach(el => {
                // Name is usually in the first H3 or H1
                const name = el.querySelector("h3")?.innerText || el.querySelector("h1")?.innerText || "";

                // Phone numbers and websites are found by traversing up/down, 
                // but usually the first link/span in the card gives the data.

                // This is a simplified selector strategy. Real Maps scraping is complex.
                // We'll look for common links for websites
                const websiteEl = el.querySelector("a[data-item-id='authority']");
                const website = websiteEl?.getAttribute('href') || "";

                // Phone numbers are often embedded or hidden.
                // We'll keep the basic phone query, though it often fails on Maps.
                const phone = el.querySelector("span[jsan*='phone']")?.innerText || "";

                results.push({ name, phone, website });
            });
            return results;
        }, resultSelector); // Pass the selector into the evaluate function

        data.push(...pageData);

        // Since Maps pagination is complex, we exit after the first page
        if (i === 0) break;
    }

    await browser.close();
    console.log(`Scraping complete. Found ${data.length} records.`);

    // --- CSV Parsing ---
    // Define the fields/columns explicitly to prevent the "Data should not be empty" error
    const fields = ['name', 'phone', 'website'];

    // Save to CSV
    try {
        const csv = parse(data, { fields });
        fs.writeFileSync("google_maps_data.csv", csv);
        console.log(`Data successfully saved to google_maps_data.csv with ${data.length} entries.`);
    } catch (err) {
        console.error("Error generating CSV:", err.message);
        if (data.length === 0) {
            console.log("No data was found. CSV file will still be created with headers.");
            // Create a file with just headers if no data was found
            const csv = parse([], { fields });
            fs.writeFileSync("google_maps_data.csv", csv);
        }
    }
}

// Ensure you have installed the necessary modules: npm install puppeteer json2csv
scrapeGoogleMaps("software house austin", 1);