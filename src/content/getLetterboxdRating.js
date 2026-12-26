const { config } = require("../config");
const { getCheerioContent } = require("../utils/getCheerioContent");
const {
  getHomepageResponse,
  homepageStatusErrorCode,
} = require("../utils/getHomepageResponse");
const { getStoredUserRatings } = require("./utils/getStoredUserRatings");
const { isNotNull } = require("../utils/isNotNull");
const { logErrors } = require("../utils/logErrors");

/**
 * Returns the item's Letterboxd rating and vote count.
 *
 * @param {string} allocineHomepage - The homepage of the movie or tv show on AlloCiné.
 * @param {string|null} letterboxdHomepage - The URL of the item's page on letterboxd.com
 * @param {string|null} letterboxdId - Optional item identifier
 * @param {number} tmdbId - The TMDB ID of the item.
 * @returns {Promise<{ usersRating: number|null, usersRatingCount: number|null }|null>} Rating details, or null if the ID is missing or the page is skipped.
 */
const getLetterboxdRating = async (
  allocineHomepage,
  letterboxdHomepage,
  letterboxdId,
  tmdbId,
) => {
  const maxAttempts = config.retries;
  let usersRating = null;
  let usersRatingCount = null;

  try {
    if (isNotNull(letterboxdId)) {
      const storedRatings = await getStoredUserRatings(
        allocineHomepage,
        tmdbId,
        "letterboxd",
        letterboxdId,
      );
      if (storedRatings) return storedRatings;

      const url = `${letterboxdHomepage}/`;
      await getHomepageResponse(url, {
        serviceName: "Letterboxd",
        id: letterboxdId,
        allowedStatuses: [200, 403],
      });

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const $ = await getCheerioContent(
          url,
          undefined,
          "getLetterboxdRating",
          { handleConsent: true },
        );
        if (!$) return null;
        const ldJsonTag = $('script[type="application/ld+json"]').html();

        if (!ldJsonTag) {
          const error = new Error("Failed to fetch the Letterboxd JSON data.");
          error.code = homepageStatusErrorCode;
          throw error;
        }

        if (!ldJsonTag.includes("CDATA")) {
          if (attempt < maxAttempts) {
            console.log(
              `getLetterboxdRating - ${letterboxdHomepage}: JSON-LD missing or invalid (attempt ${attempt}). Retrying...`,
            );
            await new Promise((resolve) =>
              setTimeout(resolve, config.retryDelay),
            );
            continue;
          }
          throw new Error("Failed to fetch the Letterboxd JSON data.");
        }

        try {
          const cleanJsonText = ldJsonTag.replace(/\/\*.*?\*\//gs, "").trim();
          const movieMetadata = JSON.parse(cleanJsonText);

          usersRating = parseFloat(movieMetadata?.aggregateRating?.ratingValue);
          if (isNaN(usersRating)) usersRating = null;

          if (usersRating) {
            usersRatingCount = parseInt(
              movieMetadata?.aggregateRating?.ratingCount,
              10,
            );
            if (isNaN(usersRatingCount)) usersRatingCount = null;
          }
        } catch (parseErr) {
          if (attempt < maxAttempts) {
            console.log(
              `getLetterboxdRating - ${letterboxdHomepage}: JSON-LD missing or invalid (attempt ${attempt}). Retrying...`,
            );
            await new Promise((resolve) =>
              setTimeout(resolve, config.retryDelay),
            );
            continue;
          }
          throw new Error(
            `Invalid or malformed JSON-LD in Letterboxd page: ${parseErr}`,
          );
        }

        return { usersRating, usersRatingCount };
      }
    }
  } catch (error) {
    logErrors(error, letterboxdHomepage, "getLetterboxdRating");
  }

  return null;
};

module.exports = { getLetterboxdRating };
