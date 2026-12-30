// Live QA audit. Set BASE_URL to audit another deployment, e.g. a local static server.
import { test as base, expect } from "@playwright/test";

const BASE_URL = process.env.BASE_URL || "https://civicguard.co.uk/";
const LOCALES = ["en-GB", "tr-TR", "pl-PL", "uk-UA", "ru-RU", "ro-RO", "pt-PT", "hi-IN", "ar-SA"];
const HIGH_RISK_LABEL = "High risk - Awaab's Law 24h / 7d timer activated";

// Every test fails on page errors, console errors and broken images.
const test = base.extend({
    page: async ({ page }, use) => {
        const problems = [];
        page.on("pageerror", error => problems.push(`pageerror: ${error.message}`));
        page.on("console", message => {
            if (message.type() === "error") problems.push(`console.error: ${message.text()} ${message.location().url}`);
        });
        await use(page);
        expect(problems, "Page errors and console errors").toEqual([]);
    }
});

test.use({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
test.setTimeout(120_000);

async function open(page, hash = "") {
    await page.goto(new URL(hash, BASE_URL).href, { waitUntil: "load" });
}

async function expectNoBrokenImages(page) {
    await expect.poll(() => page.evaluate(() => [...document.images]
        .filter(image => image.getAttribute("src") && (!image.complete || image.naturalWidth === 0))
        .map(image => image.src)), { message: "Broken images" }).toEqual([]);
}

// Headless browsers have no voices, so record utterances through a stand-in engine.
async function stubSpeech(page) {
    await page.addInitScript(locales => {
        window.spoken = [];
        const voices = locales.map(lang => ({ lang, name: `Microsoft Test ${lang}`, localService: true }));
        window.SpeechSynthesisUtterance = class {
            constructor(text) { this.text = text; }
        };
        Object.defineProperty(window, "speechSynthesis", {
            configurable: true,
            value: {
                speaking: false,
                pending: false,
                getVoices: () => voices,
                speak(utterance) {
                    window.spoken.push({ lang: utterance.lang, voice: utterance.voice.lang });
                },
                cancel() {},
                addEventListener() {},
                removeEventListener() {}
            }
        });
    }, LOCALES);
}

function tenantStrings(page) {
    return page.evaluate(() => {
        const strings = {};
        document.querySelectorAll("#tenantView, #guideDialog").forEach(root => {
            root.querySelectorAll("[data-i18n]").forEach((element, index) => {
                strings[`${root.id}:${element.dataset.i18n}:${index}`] = element.textContent.trim();
            });
            root.querySelectorAll("[data-i18n-placeholder]").forEach(element => {
                strings[`placeholder:${element.id}`] = element.placeholder;
            });
        });
        document.querySelectorAll("#category option").forEach(option => {
            strings[`category:${option.value}`] = option.textContent.trim();
        });
        document.querySelectorAll('input[name="vulnerability"]').forEach(input => {
            strings[`vulnerability:${input.value}`] = input.parentElement.textContent.trim();
        });
        return strings;
    });
}

async function openGuide(page) {
    // Choosing a category with a guide opens the dialog; re-open it if the category did not change.
    await page.selectOption("#category", "heating");
    if (!await page.locator("#guideDialog").isVisible()) await page.click("#openGuideButton");
    await page.check("#guideConsent");
    await page.click("#continueGuideButton");
    await expect(page.locator("#guideSteps li")).toHaveCount(2);
}

test("landing page shows only the hero and four role cards", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { level: 1, name: "Protecting Tenants. Shielding Councils." })).toBeVisible();
    await expect(page.locator(".portal-card")).toHaveCount(4);
    for (const id of ["#tenantView", "#dashboardView", "#fieldView", "#corporateView"]) {
        await expect(page.locator(id)).toBeHidden();
    }
    await expectNoBrokenImages(page);
});

test("every portal opens on its own and returns home", async ({ page }) => {
    const portals = { tenant: "#tenantView", officer: "#dashboardView", operative: "#fieldView", corporate: "#corporateView" };
    for (const [hash, selector] of Object.entries(portals)) {
        await open(page, `#${hash}`);
        for (const other of Object.values(portals)) {
            await expect(page.locator(other)).toBeVisible({ visible: other === selector });
        }
        await expectNoBrokenImages(page);
        await page.click("#backHomeButton");
        await expect(page.locator("#landingPortal")).toBeVisible();
        await expect(page.locator(selector)).toBeHidden();
    }
});

test("tenant portal translates fully in all 9 languages", async ({ page }) => {
    await stubSpeech(page);
    await open(page, "#tenant");
    const english = await tenantStrings(page);
    const samples = new Set();

    for (const locale of LOCALES) {
        await test.step(locale, async () => {
            await page.selectOption("#voiceLanguage", locale);
            const strings = await tenantStrings(page);
            for (const [key, value] of Object.entries(strings)) {
                expect.soft(value, `${locale} ${key} is empty`).not.toBe("");
                // The last alternative catches raw camelCase translation keys.
                expect.soft(value, `${locale} ${key}`).not.toMatch(/undefined|\[object|^[a-z]+[A-Z][A-Za-z]+$/);
                if (locale !== "en-GB") {
                    expect.soft(value, `${locale} ${key} is still English`).not.toBe(english[key]);
                }
            }
            await expect(page.locator("#tenantView")).toHaveAttribute("dir", locale === "ar-SA" ? "rtl" : "ltr");

            await page.click("#simulateVoiceButton");
            const sample = await page.inputValue("#originalTranscript");
            expect(sample.length, `${locale} sample voice report`).toBeGreaterThan(20);
            samples.add(sample);
            await expect(page.locator("#description")).toHaveValue(/mould/i);
            await expect(page.locator("#voiceStatus")).not.toHaveText(/^$|undefined/);

            await openGuide(page);
            const guideText = await page.locator("#quickFixGuide").innerText();
            const svgText = (await page.locator("#guideVisual svg text").allTextContents()).join(" ");
            expect(guideText + svgText).not.toMatch(/undefined|\{svg/);
            if (locale !== "en-GB") expect(guideText + svgText).not.toMatch(/Pressure gauge|Look at the pressure/);

            await page.evaluate(() => { window.spoken = []; });
            await page.click("#listenGuideButton");
            await expect.poll(() => page.evaluate(() => window.spoken.length), { message: `${locale} narration` }).toBe(2);
            const spoken = await page.evaluate(() => window.spoken);
            expect(spoken.every(item => item.lang === locale && item.voice === locale)).toBe(true);
            await page.click("#closeGuide");
        });
    }
    expect(samples.size, "Each language has its own sample report").toBe(LOCALES.length);
});

test("sample report and audio buttons work with the browser's own speech engine", async ({ page }) => {
    await open(page, "#tenant");
    for (const locale of LOCALES) {
        await page.selectOption("#voiceLanguage", locale);
        await page.click("#simulateVoiceButton");
        await openGuide(page);
        await page.click("#listenGuideButton");
        await page.click("#closeGuide");
    }
});

test("high-risk damp report flows through officer, field and export tools", async ({ page }) => {
    await open(page, "#tenant");
    await page.fill("#propertyAddress", "QA Test House, 1 Example Road (fictional)");
    await page.fill("#postcode", "CO4 3QE");
    await page.selectOption("#category", "damp");
    await page.selectOption("#area", "Greenstead");
    await page.check('input[value="child"]');
    await page.check('input[value="respiratory"]');
    await page.fill("#description", "QA audit: black mould spreading across the bedroom wall.");
    await page.click('#reportForm button[type="submit"]');
    await expect(page.locator("#reportConfirmationReference")).not.toBeEmpty();
    const reference = (await page.locator("#reportConfirmationReference").textContent()).trim();

    await page.click("#dashboardTab");
    const ticket = page.locator("#dashboardTickets .ticket", { hasText: "CO4 3QE" });
    await expect(ticket).toHaveCount(1);
    const badge = ticket.locator(".score-badge");
    await expect(badge).toContainText(HIGH_RISK_LABEL);
    const score = Number((await badge.textContent()).match(/(\d+)\/25/)[1]);
    expect(score).toBeGreaterThanOrEqual(15);
    await expect(ticket.locator(".timer.high").first()).toBeVisible();
    await expect(ticket).toContainText("24h");

    const filters = [
        ["#filterArea", "Greenstead", 1], ["#filterArea", "Monkwick", 0],
        ["#filterCategory", "damp", 1], ["#filterCategory", "electrical", 0],
        ["#filterPriority", "high", 1], ["#filterPriority", "low", 0]
    ];
    for (const [selector, value, count] of filters) {
        await page.selectOption(selector, value);
        await expect(ticket, `${selector}=${value}`).toHaveCount(count);
        await page.selectOption(selector, "all");
    }

    await page.click(".integration-preview summary");
    const payload = JSON.parse(await page.locator("#integrationPayloadPreview").textContent());
    expect(payload.demoOnly).toBe(true);
    expect(payload.caseReference).toBe(reference);
    expect(payload.property.postcode).toBe("CO4 3QE");

    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#exportButton")]);
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    expect(Buffer.concat(chunks).toString("utf8")).toContain("CO4 3QE");

    await ticket.locator(".audit-button").click();
    await expect(page.locator("#auditDocument")).toContainText("CO4 3QE");
    await page.evaluate(() => { window.print = () => { window.printed = true; }; });
    await page.click("#printAudit");
    expect(await page.evaluate(() => window.printed)).toBe(true);
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf();
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    await page.emulateMedia({ media: "screen" });
    await page.click("#closeAudit");

    await page.click("#fieldTab");
    await page.selectOption("#fieldTeam", "teamDamp");
    const job = page.locator("#fieldTickets .ticket", { hasText: "CO4 3QE" });
    await expect(job).toHaveCount(1);
    await job.locator("details.workflow-details summary").first().click();
    await job.locator('[data-workflow-field="status"]').selectOption("in_progress");
    await job.locator('[data-workflow-field="note"]').fill("QA audit: operative on site.");
    await job.locator('[data-action="update-work"]').click();
    await expect(job).toContainText("In progress");

    await page.click("#dashboardTab");
    await page.selectOption("#filterStatus", "in_progress");
    await expect(ticket).toHaveCount(1);
});

test("corporate view and brochure contain no placeholders", async ({ page }) => {
    await open(page, "#corporate");
    await expect(page.locator("#corporateView .initials-avatar")).toHaveText("AC");
    for (const selector of ["#corporateView", ".corporate-footer"]) {
        expect(await page.locator(selector).innerText()).not.toMatch(/\[|TODO|TBD/);
    }
    await expect(page.locator(".corporate-footer")).toContainText("Pre-incorporation / Pilot Phase");
    await expectNoBrokenImages(page);

    await open(page, "public/brochure.html");
    expect(await page.locator("body").innerText()).not.toMatch(/\[|TODO|TBD|\bCCH\b/);
    await expectNoBrokenImages(page);
});
