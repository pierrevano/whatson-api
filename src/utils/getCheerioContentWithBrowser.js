const cheerio = require("cheerio");
const { existsSync, writeFileSync } = require("fs");

const {
  BROWSER_STATE_PATH,
  buildBrowserUserAgent,
  HEADLESS_LAUNCH_OPTIONS,
  US_CONTEXT_OPTIONS,
} = require("./browserConfig");
const { config } = require("../config");
const {
  createBrowserRequest,
  getPlaywrightChromium,
  navigateWithRetries,
} = require("./getCheerioContentWithBrowserShared");
const { handleConsentBanner } = require("./handleConsentBanner");
const { logExecutionTime } = require("./logExecutionTime");

/**
 * Creates a browser context using the shared settings.
 *
 * @param {import("playwright").Browser} browser
 * @returns {Promise<import("playwright").BrowserContext>}
 */
const createBrowserContext = async (browser) => {
  const context = await browser.newContext({
    ...US_CONTEXT_OPTIONS,
    userAgent: buildBrowserUserAgent(browser),
    storageState: existsSync(BROWSER_STATE_PATH)
      ? BROWSER_STATE_PATH
      : undefined,
  });

  // Abort heavy media and third-party ads/analytics so pages reach network idle quickly.
  await context.route("**/*", (route) => {
    const request = route.request();
    const blocked =
      ["image", "media", "font"].includes(request.resourceType()) ||
      /doubleclick|googlesyndication|google(?:tagmanager|-analytics)|amazon-adsystem|scorecardresearch|quantserve|facebook\.net|fls-na\.amazon/i.test(
        request.url(),
      );
    return blocked ? route.abort() : route.continue();
  });

  return context;
};

let sharedConsentHandled = false;
let sharedNavigationTask = Promise.resolve();
let sharedSessionPromise = null;

/**
 * Reads page content into Cheerio and saves browser state when applicable.
 *
 * @param {import("playwright").Page} page
 * @param {{
 *   handleConsent?: boolean,
 * }} [options]
 * @returns {Promise<import("cheerio").CheerioAPI>}
 */
const readCheerioFromPage = async (page, options = {}) => {
  if (options.handleConsent) {
    await handleConsentBanner(page);
  }

  const $ = cheerio.load(await page.content());
  const jsonText = $("#__NEXT_DATA__").html();
  if (
    new URL(page.url()).hostname === new URL(config.baseURLIMDB).hostname &&
    jsonText
  ) {
    JSON.parse(jsonText);
    writeFileSync(
      BROWSER_STATE_PATH,
      JSON.stringify(await page.context().storageState()),
      { mode: 0o600 },
    );
  }
  return $;
};

/**
 * Creates the long-lived browser session reused by selected requests.
 *
 * @param {typeof import("playwright").chromium} chromium
 * @returns {Promise<{ browser: import("playwright").Browser, context: import("playwright").BrowserContext, page: import("playwright").Page|null }>}
 */
const createSharedSession = async (chromium) => {
  const browser = await chromium.launch(HEADLESS_LAUNCH_OPTIONS);
  const context = await createBrowserContext(browser);
  sharedConsentHandled = false;
  return { browser, context, page: null };
};

/**
 * Returns the current shared page, recreating it if it crashed or was closed.
 *
 * @param {typeof import("playwright").chromium} chromium
 * @returns {Promise<import("playwright").Page>}
 */
const getSharedPage = async (chromium) => {
  if (!sharedSessionPromise) {
    sharedSessionPromise = createSharedSession(chromium).catch((error) => {
      sharedSessionPromise = null;
      throw error;
    });
  }

  const session = await sharedSessionPromise;

  if (!session.browser.isConnected()) {
    try {
      await session.context.close();
    } catch (_) {}

    sharedSessionPromise = null;
    return getSharedPage(chromium);
  }

  if (!session.page || session.page.isClosed()) {
    session.page = await session.context.newPage();
    session.page.once("crash", (crashedPage) => {
      session.page = null;
      crashedPage.close().catch(() => {});
    });
  }
  return session.page;
};

/**
 * Serializes access to the shared page so concurrent requests do not collide.
 *
 * @template T
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
const runSharedNavigationTask = async (task) => {
  const previousTask = sharedNavigationTask;
  let releaseTask;
  sharedNavigationTask = new Promise((resolve) => {
    releaseTask = resolve;
  });

  await previousTask;

  try {
    return await task();
  } finally {
    releaseTask();
  }
};

/**
 * Closes the long-lived shared browser session so short-lived scripts can exit.
 *
 * @returns {Promise<void>}
 */
const closeSharedBrowserSession = async () => {
  await sharedNavigationTask;

  if (!sharedSessionPromise) return;

  const sessionPromise = sharedSessionPromise;
  sharedSessionPromise = null;

  try {
    const session = await sessionPromise;
    await session.context.close();

    if (session.browser.isConnected()) {
      await session.browser.close();
    }
  } catch (_) {}
};

/**
 * Loads a page in a temporary browser.
 *
 * @param {typeof import("playwright").chromium} chromium
 * @param {{
 *   url: string,
 *   origin: string,
 *   handleConsent: boolean,
 *   waitUntil: "domcontentloaded"|"networkidle",
 * }} request
 * @returns {Promise<import("cheerio").CheerioAPI|null>}
 */
const loadCheerioWithDedicatedBrowser = async (chromium, request) => {
  let browser;

  try {
    const startTime = Date.now();
    browser = await chromium.launch(HEADLESS_LAUNCH_OPTIONS);
    const context = await createBrowserContext(browser);
    const page = await context.newPage();

    const navigation = await navigateWithRetries(() => page, request);
    if (!navigation) return null;

    const $ = await readCheerioFromPage(page, {
      handleConsent: request.handleConsent,
    });
    logExecutionTime(request.origin, request.url, navigation.status, startTime);
    return $;
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (_) {}
    }
  }
};

/**
 * Loads the URL in the shared browser page.
 *
 * @param {typeof import("playwright").chromium} chromium
 * @param {{
 *   url: string,
 *   origin: string,
 *   handleConsent: boolean,
 *   waitUntil: "domcontentloaded"|"networkidle",
 * }} request
 * @returns {Promise<import("cheerio").CheerioAPI|null>}
 */
const loadCheerioWithSharedPage = async (chromium, request) =>
  runSharedNavigationTask(async () => {
    const startTime = Date.now();
    const navigation = await navigateWithRetries(
      () => getSharedPage(chromium),
      request,
    );
    if (!navigation) return null;
    const { page, status } = navigation;

    // Handle consent only once per shared session.
    const handleConsent = request.handleConsent && !sharedConsentHandled;
    if (handleConsent) sharedConsentHandled = true;

    const $ = await readCheerioFromPage(page, { handleConsent });
    logExecutionTime(request.origin, request.url, status, startTime);
    return $;
  });

/**
 * Fetches HTML through Playwright.
 *
 * @param {string} url
 * @param {string} origin
 * @param {{
 *   handleConsent?: boolean,
 *   reuseSharedPage?: boolean,
 * }} [browserOptions]
 * @returns {Promise<import("cheerio").CheerioAPI|null>}
 */
const getCheerioContentWithBrowser = async (
  url,
  origin,
  browserOptions = {},
) => {
  const chromium = getPlaywrightChromium(url);
  const request = createBrowserRequest(url, origin, browserOptions);

  if (request.reuseSharedPage) {
    return loadCheerioWithSharedPage(chromium, request);
  }

  return loadCheerioWithDedicatedBrowser(chromium, request);
};

module.exports = {
  closeSharedBrowserSession,
  getCheerioContentWithBrowser,
};
