import puppeteer from "puppeteer-extra"; // Use puppeteer-extra
import StealthPlugin from "puppeteer-extra-plugin-stealth"; // Import the stealth plugin

// Register the stealth plugin to hide automation characteristics
puppeteer.use(StealthPlugin());

async function warmUpProfile() {
    const userDataDir = "/Users/imranmalik/puppeteer-profile"; // Your path

    console.log("Launching browser with Stealth mode enabled...");

    const browser = await puppeteer.launch({
        headless: false, // Must be false for manual login
        userDataDir: userDataDir,
        args: [
            "--start-maximized",
            "--disable-infobars",           // Hides the "Chrome is being controlled..." banner
            "--no-sandbox",
            "--disable-setuid-sandbox",
            // Crucial: Hides the Automation flags, though StealthPlugin often handles this
        ],
        // Use a persistent browser state to make it look less like a fresh, automated launch
        defaultViewport: null, 
    });

    const [page] = await browser.pages(); // Get the initial blank page

    if (!page) {
        // If the initial page is closed, create a new one
        page = await browser.newPage();
    }
    
    // Set a known User-Agent
    await page.setUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );

    // Go to a Google login page. You will log in manually.
    await page.goto("https://accounts.google.com/", { waitUntil: "networkidle2" });

    console.log("---");
    console.log("Please manually log into Google in the opened browser window.");
    console.log("If you see the login screen, complete it.");
    console.log("When you are done and see your Google homepage, close the browser window.");
    console.log("---");

    // The script will now remain running until you manually close the browser window.
}

warmUpProfile();