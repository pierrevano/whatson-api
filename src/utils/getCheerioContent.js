const cheerio = require("cheerio");

const { config } = require("../config");
const { generateUserAgent } = require("./generateUserAgent");
const {
  getCheerioContentWithBrowser,
} = require("./getCheerioContentWithBrowser");
const { getRateLimitWaitMs } = require("./getRateLimitWaitMs");
const { httpClient } = require("./httpClient");
const { logErrors } = require("./logErrors");
const { logExecutionTime } = require("./logExecutionTime");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const buildConfig = (configOverrides) => {
  if (typeof configOverrides !== "undefined") {
    const { headers: customHeaders, ...requestOptions } = configOverrides;

    return {
      ...requestOptions,
      headers: {
        ...(customHeaders || {}),
        "User-Agent": generateUserAgent(),
      },
    };
  }

  return {
    headers: {
      "User-Agent": generateUserAgent(),
    },
  };
};

/**
 * Fetches HTML for parsing with Cheerio.
 *
 * @param {string} url - The URL of the page to fetch.
 * @param {object|undefined} options - Axios request options.
 * @param {string} origin - Caller name used for logging and retries.
 * @param {{
 *   handleConsent?: boolean,
 *   optional?: boolean,
 *   reuseSharedPage?: boolean,
 * }} [fallbackOptions] - Set `optional` to skip browser fallback and return null on failure.
 * @returns {Promise<import("cheerio").CheerioAPI|null>} The Cheerio instance, or null if the page is skipped.
 */
const getCheerioContent = async (url, options, origin, fallbackOptions) => {
  const maxAttempts = origin === "getMetacriticRating" ? 2 : config.retries;
  const isLetterboxd = origin === "getLetterboxdRating";

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let waitMs;
    try {
      const startTime = Date.now();

      const requestOptions = {
        validateStatus: (status) =>
          status === 429 ||
          isLetterboxd ||
          httpClient.defaults.validateStatus(status),
        ...buildConfig(options),
        metadata: {
          origin: origin || "No Origin specified",
        },
      };

      const response = await httpClient.get(url, requestOptions);

      if (response.status !== 200) {
        if (response.status === 429 || response.status >= 500) {
          waitMs = getRateLimitWaitMs(response.headers);
        }
        const statusError = new Error(
          `Request failed with status code ${response.status}`,
        );
        statusError.response = response;
        statusError.config = response.config;
        throw statusError;
      }

      const $ = cheerio.load(response.data);
      logExecutionTime(origin, url, response.status, startTime);
      return $;
    } catch (error) {
      const statusCode = error?.response?.status;
      const containsNullValue = url.split(/[/?&=.#]/).includes("null");
      const canRetry = attempt < maxAttempts && !containsNullValue;
      if (fallbackOptions?.optional && (statusCode !== 429 || !canRetry)) {
        return null;
      }

      const isBlocked = statusCode === 403 || statusCode === 202;
      if (isBlocked) {
        try {
          const $ = await getCheerioContentWithBrowser(
            url,
            origin,
            fallbackOptions,
          );
          return $;
        } catch (browserError) {
          browserError.cause = error;
          logErrors(browserError, url, `${origin} (browser)`);
        }
      }

      if (canRetry) {
        const attemptLog = `${
          origin || "No Origin specified"
        } - ${url}: Request failed (attempt ${attempt}). Retrying...`;
        console.log(attemptLog);
        await delay(waitMs || config.retryDelay);
      } else {
        logErrors(error, url, origin);
      }
    }
  }
};

module.exports = { getCheerioContent };
