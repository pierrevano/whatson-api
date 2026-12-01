const { config } = require("../config");
const {
  convertFrenchDateToISOString,
} = require("../utils/convertFrenchDateToISOString");
const { getAllocineCasting } = require("./getAllocineCasting");
const { getCheerioContent } = require("../utils/getCheerioContent");
const { getComposers } = require("./getComposers");
const { getContentUrl } = require("../utils/getContentUrl");
const { getDirectors } = require("./getDirectors");
const {
  getHomepageResponseWithRateLimitRetry,
} = require("../utils/getHomepageResponseWithRateLimitRetry");
const { logErrors } = require("../utils/logErrors");

/**
 * It takes an allocineHomepage as an argument, and returns various metadata about the movie or tvshow.
 *
 * @param {string} allocineHomepage - The URL of the AlloCiné page for the movie or tvshow
 * @param {boolean} compare - Whether to use compare mode.
 * @returns {Promise<{
 *   allocineTitle: string|null,
 *   image: string|null,
 *   allocineUsersRating: number|null,
 *   allocineUsersRatingCount: number|null,
 *   composers: string[]|null,
 *   directors: string[]|null,
 *   leClub: boolean,
 *   lesIndes: boolean,
 *   releaseDate: string|null,
 *   status: string|null
 * }|null>} AlloCiné metadata when available.
 * @throws {Error} For rejected provider responses.
 */
const getAllocineInfo = async (allocineHomepage, compare) => {
  let allocineFirstInfo = null;

  try {
    await getHomepageResponseWithRateLimitRetry(allocineHomepage, {
      serviceName: "AlloCiné",
      allowedStatuses: [200, 429],
      rateLimitHitMessage: "AlloCiné rate limit hit.",
      rateLimitStillActiveMessage:
        "AlloCiné rate limit still active after retry.",
    });

    const $ = await getCheerioContent(
      allocineHomepage,
      undefined,
      "getAllocineInfo",
    );

    if (typeof $ !== "function") {
      throw new Error(
        `Invalid HTML for the AlloCiné page: ${allocineHomepage}`,
      );
    }

    const title = $('meta[property="og:title"]').attr("content") || null;

    const image = $('meta[property="og:image"]').attr("content") || null;

    const isMovie = allocineHomepage.includes(config.baseURLTypeFilms);
    const metadata = getContentUrl($, false, allocineHomepage);
    let aggregateRating = metadata?.aggregateRating;
    const graph = metadata?.["@graph"];
    if (aggregateRating == null && Array.isArray(graph)) {
      const schemaType = isMovie ? "Movie" : "TVSeries";
      aggregateRating = graph.find(
        (item) => item?.["@type"] === schemaType,
      )?.aggregateRating;
    }
    const composers = getComposers(metadata) ?? (await getAllocineCasting($));
    const directors = await getDirectors(allocineHomepage, metadata);
    const leClub = $(".button-club-300").length > 0;
    const lesIndes = $(".button-les-indes").length > 0;
    const usersRating = parseFloat(aggregateRating?.ratingValue);
    const allocineUsersRating = isNaN(usersRating) ? null : usersRating;
    const usersRatingCount = parseInt(aggregateRating?.ratingCount, 10);
    const allocineUsersRatingCount = isNaN(usersRatingCount)
      ? null
      : usersRatingCount;

    const frenchDateStr = $(".meta-body-item.meta-body-info .date").text()
      ? $(".meta-body-item.meta-body-info .date").text()
      : $(".meta-body-item.meta-body-info").text();
    const releaseDate =
      !compare && isMovie
        ? convertFrenchDateToISOString(frenchDateStr)
        : convertFrenchDateToISOString(frenchDateStr, true);
    const status = compare
      ? null
      : $(".thumbnail .label-status").text() || null;

    allocineFirstInfo = {
      allocineTitle: title,
      image,
      allocineUsersRating,
      allocineUsersRatingCount,
      composers,
      directors,
      leClub,
      lesIndes,
      releaseDate,
      status,
    };
  } catch (error) {
    logErrors(error, allocineHomepage, "getAllocineInfo");
  }

  return allocineFirstInfo;
};

module.exports = { getAllocineInfo };
