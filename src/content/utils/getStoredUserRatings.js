const { b64Encode } = require("../../utils/b64EncodeAndDecode");
const { config } = require("../../config");
const { getWhatsonResponse } = require("../../utils/getWhatsonResponse");
const { homepageStatusErrorCode } = require("../../utils/getHomepageResponse");

/**
 * Retrieves stored user ratings when reuse is enabled.
 *
 * @param {string} allocineHomepage - The homepage of the movie or tv show on AlloCiné.
 * @param {number} tmdbId - The item's TMDB ID.
 * @param {string} sourceKey - The ratings source key.
 * @param {string|number} sourceId - The item's ID in the ratings source.
 * @returns {Promise<{ usersRating: number|null, usersRatingCount: number }|null>} The stored ratings, or null when reuse is disabled.
 * @throws {Error} If a stored ID does not match or the vote count is invalid.
 */
const getStoredUserRatings = async (
  allocineHomepage,
  tmdbId,
  sourceKey,
  sourceId,
) => {
  if (process.env.REUSE_WHATSON_RATINGS !== "true") return null;

  const itemType = allocineHomepage.includes(config.baseURLTypeSeries)
    ? "tvshow"
    : "movie";
  const { data } = await getWhatsonResponse(itemType, tmdbId);
  const sourceRatings = data?.[sourceKey];
  if (
    data?._id !== b64Encode(allocineHomepage) ||
    sourceRatings?.id !== sourceId
  ) {
    const error = new Error(
      `Matching stored ratings were not found for ${sourceKey}.`,
    );
    error.code = homepageStatusErrorCode;
    throw error;
  }

  const usersRating = sourceRatings.users_rating ?? null;
  const usersRatingCount = sourceRatings.users_rating_count;
  if (!Number.isInteger(usersRatingCount) || usersRatingCount < 1) {
    throw new Error(`Stored vote count is invalid for ${sourceKey}.`);
  }

  return { usersRating, usersRatingCount };
};

module.exports = { getStoredUserRatings };
