import { test as base, expect, devices } from "@playwright/test";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173/";
const ADDRESS = "Site Health Test House, 1 Example Road";
const POSTCODE = "CO4 3QE";

const test = base.extend({
    page: async ({ page }, use) => {
        const errors = [];
        page.on("pageerror", error => errors.push(`Sayfa hatası: ${error.message}`));
        page.on("console", message => {
            if (message.type() === "error") errors.push(`Konsol hatası: ${message.text()}`);
        });
        await page.addInitScript(() => {
            window.siteHealthPrintCalls = 0;
            window.print = () => { window.siteHealthPrintCalls += 1; };
        });
        await use(page);
        expect(errors, "Konsol ve yakalanmamış sayfa hataları").toEqual([]);
    }
});

test.setTimeout(60_000);
test.use({ screenshot: "only-on-failure" });

async function openTenant(page) {
    await page.goto(new URL("#tenant", BASE_URL).href, { waitUntil: "load" });
    await expect(page.locator("#tenantView")).toBeVisible();
}

async function fillSampleReport(page) {
    await openTenant(page);
    await page.selectOption("#voiceLanguage", "tr-TR");
    await expect(page.locator("#tenantView")).toHaveAttribute("lang", "tr-TR");
    await page.click("#simulateVoiceButton");
    await expect(page.locator("#originalTranscript")).not.toBeEmpty();
    await expect(page.locator("#description")).not.toBeEmpty();
    await page.check('input[name="vulnerability"][value="child"]');
    await page.check('input[name="vulnerability"][value="respiratory"]');
    await page.fill("#propertyAddress", ADDRESS);
    await page.fill("#postcode", POSTCODE);
}

async function submitSampleReport(page) {
    await fillSampleReport(page);
    await page.click('#reportForm button[type="submit"]');
    await expect(page.locator("#reportConfirmation")).toBeVisible();
    const reference = (await page.locator("#reportConfirmationReference").innerText()).trim();
    expect(reference).toMatch(/^CBH-/);
    return reference;
}

async function openSubmittedDashboard(page) {
    const reference = await submitSampleReport(page);
    await page.click("#dashboardTab");
    const ticket = page.locator("#dashboardTickets .ticket", { hasText: reference });
    await expect(ticket).toHaveCount(1);
    return { reference, ticket };
}

async function checkPdfButton(page, selector, title) {
    const previousCalls = await page.evaluate(() => window.siteHealthPrintCalls);
    await page.locator(selector).click();
    await expect.poll(() => page.evaluate(() => window.siteHealthPrintCalls)).toBe(previousCalls + 1);
    await expect(page.locator("#printDocument")).toContainText(title);
    const generatedAt = await page.locator("#printDocument > p time").first().getAttribute("datetime");
    await page.emulateMedia({ media: "print" });
    try {
        await expect(page.locator("#printDocument")).toBeVisible();
        await checkPrintHeader(page, generatedAt);
        const pdf = await page.pdf();
        expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    } finally {
        await page.emulateMedia({ media: "screen" });
        await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    }
}

async function checkPrintHeader(page, generatedAt) {
    const header = page.locator("#printPageHeader");
    await expect(header).toBeVisible();
    await expect(header).toHaveCSS("position", "fixed");
    await expect(header).toContainText("DEMO / SIMULATION");
    expect(generatedAt).toBeTruthy();
    await expect(page.locator("#printGeneratedAt")).toHaveAttribute("datetime", generatedAt);
    await expect(page.locator("#printGeneratedAt")).not.toBeEmpty();
}

async function expectNoPageOverflow(page, view) {
    const overflow = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        width: document.documentElement.scrollWidth,
        elements: [...document.querySelectorAll("body *")]
            .filter(element => {
                const rect = element.getBoundingClientRect();
                if (!rect.width || !rect.height || rect.right + window.scrollX <= document.documentElement.clientWidth + 1) return false;
                let parent = element.parentElement;
                while (parent && parent !== document.body) {
                    if (["auto", "scroll"].includes(getComputedStyle(parent).overflowX)) return false;
                    parent = parent.parentElement;
                }
                return getComputedStyle(element).visibility !== "hidden";
            })
            .slice(0, 8)
            .map(element => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${String(element.className).split(" ").join(".")}`)
    }));
    const candidates = overflow.elements.length ? `; olası öğeler: ${overflow.elements.join(", ")}` : "";
    expect(overflow.width, `${view}: yatay sayfa taşması${candidates}`)
        .toBeLessThanOrEqual(overflow.viewport + 1);
}

const iPhone = devices["iPhone 13"];
const viewports = [
    { name: "Masaüstü", options: { viewport: { width: 1280, height: 900 } } },
    {
        name: "iPhone (Chromium emülasyonu)",
        options: {
            viewport: iPhone.viewport,
            deviceScaleFactor: iPhone.deviceScaleFactor,
            isMobile: true,
            hasTouch: true,
            userAgent: iPhone.userAgent
        }
    }
];

for (const viewport of viewports) {
    test.describe(viewport.name, () => {
        test.use(viewport.options);

        test("Dört sekme sırayla açılıyor", async ({ page }) => {
            await openTenant(page);
            for (const [tab, panel] of [
                ["#tenantTab", "#tenantView"],
                ["#dashboardTab", "#dashboardView"],
                ["#fieldTab", "#fieldView"],
                ["#corporateTab", "#corporateView"]
            ]) {
                await page.click(tab);
                await expect(page.locator(panel)).toBeVisible();
                await expect(page.locator(tab)).toHaveAttribute("aria-selected", "true");
            }
        });

        test("Dil, örnek sesli bildirim ve 15+ riskli rapor gönderimi", async ({ page }) => {
            const reference = await submitSampleReport(page);
            await page.click("#dashboardTab");
            const ticket = page.locator("#dashboardTickets .ticket", { hasText: reference });
            await expect(ticket).toHaveCount(1);
            const scoreText = await ticket.locator(".score-badge").innerText();
            const score = scoreText.match(/(\d+)\s*\/\s*25/);
            expect(score, `Risk puanı okunamadı: ${scoreText}`).not.toBeNull();
            expect(Number(score[1])).toBeGreaterThanOrEqual(15);
        });

        test("Yeni vakada 15+ risk puanı ve 24 saatlik sayaç görünür", async ({ page }) => {
            const { ticket } = await openSubmittedDashboard(page);
            const badge = ticket.locator(".score-badge");
            await expect(badge).toBeVisible();
            const score = (await badge.innerText()).match(/(\d+)\s*\/\s*25/);
            expect(score).not.toBeNull();
            expect(Number(score[1])).toBeGreaterThanOrEqual(15);
            const responseTimer = ticket.locator(".meta-chip.timer.high").filter({ hasText: "24h response timer" });
            await expect(responseTimer).toBeVisible();
            await expect(responseTimer).toContainText(/24h response timer:\s+\d+(?:d|h|m)/);
            await expect(ticket.locator(".dispatch-sla-target")).toBeVisible();
            await expect(ticket.locator(".dispatch-sla-target")).toContainText("24-hour");
            await expect(ticket.locator(".sla-status-chip")).toBeVisible();
            const cells = ticket.locator(".dispatch-sla-cell");
            const dispatchedAt = await cells.nth(1).locator("time").getAttribute("datetime");
            const deadline = await cells.nth(2).locator("time").getAttribute("datetime");
            expect(Date.parse(deadline) - Date.parse(dispatchedAt)).toBe(24 * 60 * 60 * 1000);
        });

        test("Yeni vaka ve dolu HACT JSON önizlemesi", async ({ page }) => {
            const { reference, ticket } = await openSubmittedDashboard(page);
            await expect(ticket).toContainText(POSTCODE);
            await page.locator(".integration-preview summary").click();
            const payload = JSON.parse(await page.locator("#integrationPayloadPreview").innerText());
            expect(payload.demoOnly).toBe(true);
            expect(payload.caseReference).toBe(reference);
            expect(payload.property.postcode).toBe(POSTCODE);
        });

        test("Risk ve durum grafikleri yeni vakayla güncelleniyor", async ({ page }) => {
            await openTenant(page);
            await page.click("#dashboardTab");
            const risk = page.locator("#riskDistributionChart svg desc");
            const status = page.locator("#statusDistributionChart svg desc");
            const riskBefore = (await risk.textContent()).match(/High risk \(15\+\): (\d+)/);
            const statusBefore = (await status.textContent()).match(/Assigned: (\d+)/);
            expect(riskBefore).not.toBeNull();
            expect(statusBefore).not.toBeNull();
            await submitSampleReport(page);
            await page.click("#dashboardTab");
            await expect(risk).toContainText(`High risk (15+): ${Number(riskBefore[1]) + 1}`);
            await expect(status).toContainText(`Assigned: ${Number(statusBefore[1]) + 1}`);
        });

        test("Void Simulator yıllık kira hesabı", async ({ page }) => {
            await openTenant(page);
            await page.click("#dashboardTab");
            await page.fill("#annualVoids", "3");
            await expect(page.locator("#voidAnnualValue")).toHaveText("£502.80");
            await page.fill("#annualVoids", "-1");
            await expect(page.locator("#voidInputError")).toBeVisible();
        });

        test("Dashboard PDF düğmeleri yazdırılabilir çıktı üretiyor", async ({ page }) => {
            const { reference } = await openSubmittedDashboard(page);
            await checkPdfButton(page, "#exportCourtBundle", "Disrepair Court Bundle");
            await checkPdfButton(page, "#exportBoardSummary", "Weekly Board & TSM Summary");
            expect(reference).toMatch(/^CBH-/);
        });

        test("Denetim sertifikası PDF düğmeleri çalışıyor", async ({ page }) => {
            const { ticket, reference } = await openSubmittedDashboard(page);
            await ticket.locator(".audit-button").click();
            await expect(page.locator("#auditDocument")).toContainText(reference);
            await expect(page.locator("#auditDocument .statutory-timeline")).toBeVisible();
            await checkPdfButton(page, "#auditCourtBundle", "Disrepair Court Bundle");
            await checkPdfButton(page, "#auditBoardSummary", "Weekly Board & TSM Summary");
            const before = await page.evaluate(() => window.siteHealthPrintCalls);
            await page.click("#printAudit");
            await expect.poll(() => page.evaluate(() => window.siteHealthPrintCalls)).toBe(before + 1);
            const generatedAt = await page.locator("#auditDocument").evaluate(element =>
                new Date(Number(element.dataset.generatedAt)).toISOString()
            );
            await page.emulateMedia({ media: "print" });
            try {
                await expect(page.locator("#auditDocument")).toBeVisible();
                await checkPrintHeader(page, generatedAt);
                expect((await page.pdf()).subarray(0, 4).toString()).toBe("%PDF");
            } finally {
                await page.emulateMedia({ media: "screen" });
            }
            await page.click("#closeAudit");
        });

        test("Saha Big 6 uyarısı ve örnek kapanış tutanağı", async ({ page }) => {
            const reference = await submitSampleReport(page);
            await page.click("#fieldTab");
            const ticket = page.locator("#fieldTickets .ticket", { hasText: reference });
            await expect(ticket).toHaveCount(1);
            await expect(ticket.locator(".score-badge, .meta-chip.timer, .dispatch-sla-bar, .audit-button")).toHaveCount(0);
            await expect(ticket.locator(".safety-planning-alert")).toContainText("Big 6");
            await expect(ticket.locator("[data-closure-language]")).toHaveValue("tr-TR");
            await ticket.locator('[data-action="sample-closure"]').click();
            const preview = ticket.locator("[data-closure-preview]");
            await expect(preview).toBeVisible();
            await expect(preview.locator('[lang="en-GB"]').last()).toContainText("Visit outcome");
            await expect(preview.locator('[lang="tr-TR"]')).toContainText("Ziyaret sonucu");
        });

        test("Tüm sekmelerde yatay sayfa taşması yok", async ({ page }) => {
            await openTenant(page);
            for (const [tab, panel] of [
                ["#tenantTab", "#tenantView"],
                ["#dashboardTab", "#dashboardView"],
                ["#fieldTab", "#fieldView"],
                ["#corporateTab", "#corporateView"]
            ]) {
                await page.click(tab);
                await expect(page.locator(panel)).toBeVisible();
                await expectNoPageOverflow(page, panel);
            }
        });
    });
}
