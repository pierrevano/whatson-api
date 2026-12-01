const { getAwards } = require("./getAwards");
const { getCountriesOfOrigin } = require("./getCountriesOfOrigin");
const { getImdbData } = require("../utils/getImdbData");
const { getImdbSeasons } = require("./getSeasonsNumber");
const { homepageStatusErrorCode } = require("../utils/getHomepageResponse");
const { logErrors } = require("../utils/logErrors");

const isImdbEpisode = ({ nextData }) =>
  nextData.props?.pageProps?.aboveTheFoldData?.titleType?.id === "tvEpisode";

/**
 * It takes an imdbHomepage as an argument, and returns the usersRating, usersRatingCount,
 * isAdult flag, runtime (in seconds), topRanking position, award summary, and countries of origin
 * of the item. The data is extracted from the embedded JSON structure found in the IMDb page content.
 *
 * @param {string} imdbHomepage - The IMDb homepage URL of the item
 * @param {object|null} [imdbData] - IMDb data.
 * @returns {Promise<{
 *   usersRating: number|null,
 *   usersRatingCount: number|null,
 *   isAdult: boolean|null,
 *   runtime: number|null,
 *   topRanking: number|null,
 *   seasonsNumber: number|null,
 *   releaseDate: object|null,
 *   awards: object|null,
 *   countriesOfOrigin: string[]|null
 * }>} Resolves with the IMDb users rating, vote count, adult flag, runtime in seconds,
 *     top ranking position, number of seasons, award summary, and countries of origin.
 */
const getImdbRating = async (imdbHomepage, imdbData) => {
  let usersRating = null;
  let usersRatingCount = null;
  let isAdult = null;
  let runtime = null;
  let topRanking = null;
  let seasonsNumber = null;
  let releaseDate = null;
  let awards = null;
  let countriesOfOrigin = null;

  try {
    let nextData = imdbData?.nextData;

    if (!nextData) {
      ({ nextData } = await getImdbData(imdbHomepage));
    }

    const mainColumnData = nextData?.props?.pageProps?.mainColumnData;
    const aboveTheFoldData = nextData?.props?.pageProps?.aboveTheFoldData;

    if (!mainColumnData || !aboveTheFoldData) {
      const error = new Error(
        "IMDb NEXT_DATA payload is missing required fields.",
      );
      error.code = homepageStatusErrorCode;
      throw error;
    }

    const ratingsSummary = mainColumnData?.ratingsSummary;
    const runtimeSeconds = mainColumnData?.runtime?.seconds;
    releaseDate = mainColumnData?.releaseDate ?? null;

    const parsedRating = parseFloat(ratingsSummary?.aggregateRating);
    const parsedCount = parseInt(ratingsSummary?.voteCount, 10);
    const parsedTopRanking = parseInt(ratingsSummary?.topRanking?.rank, 10);

    usersRating = isNaN(parsedRating) ? null : parsedRating;
    usersRatingCount = isNaN(parsedCount) ? null : parsedCount;
    isAdult =
      typeof mainColumnData?.isAdult === "boolean"
        ? mainColumnData.isAdult
        : null;
    runtime = Number.isInteger(runtimeSeconds)
      ? runtimeSeconds
      : parseInt(runtimeSeconds, 10);
    runtime = Number.isNaN(runtime) ? null : runtime;
    topRanking = isNaN(parsedTopRanking) ? null : parsedTopRanking;

    seasonsNumber = getImdbSeasons(nextData).at(-1) ?? null;

    awards = getAwards(mainColumnData);
    countriesOfOrigin = getCountriesOfOrigin(mainColumnData);
  } catch (error) {
    logErrors(error, imdbHomepage, "getImdbRating");
  }

  return {
    usersRating,
    usersRatingCount,
    isAdult,
    runtime,
    topRanking,
    seasonsNumber,
    releaseDate,
    awards,
    countriesOfOrigin,
  };
};

module.exports = { getImdbRating, isImdbEpisode };
