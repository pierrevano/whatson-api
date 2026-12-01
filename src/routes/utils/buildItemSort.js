const { getPopularityFilters } = require("../getPopularityFilters");
const { getRatingsFilters } = require("../getRatingsFilters");

/**
 * Builds the sort configuration for items.
 * @param {object} options - Sort options.
 * @param {string} [options.order] - Sort direction.
 * @param {string} [options.popularitySources] - Comma-separated popularity sources.
 * @param {string} [options.ratingsSources] - Comma-separated rating sources.
 * @param {string} [options.sortBy] - Sort criterion.
 * @returns {Promise<{rankFilter: object|null, sort: object, sortFields: object}>} The sort configuration.
 */
async function buildItemSort({
  order,
  popularitySources,
  ratingsSources,
  sortBy,
}) {
  const popularityFilters = await getPopularityFilters(
    popularitySources ? String(popularitySources) : "all",
  );
  const ratingsFilters = await getRatingsFilters(
    ratingsSources ? String(ratingsSources) : "all",
  );
  const sortByPopularity =
    sortBy === "popularity" ||
    (!sortBy &&
      popularitySources &&
      !ratingsSources &&
      popularityFilters.length > 0);
  const popularityDescending = sortByPopularity && order === "desc";

  const popularityAverage = { $avg: popularityFilters };
  const sortFields = {
    popularity_average: { $round: [popularityAverage, 2] },
    ratings_average: { $round: [{ $avg: ratingsFilters }, 1] },
    sortAvgField: {
      $cond: [
        { $eq: [popularityAverage, null] },
        popularityDescending ? -Infinity : Infinity,
        popularityAverage,
      ],
    },
  };

  const rankField = {
    top_ranking: "imdb.top_ranking",
    mojo_rank: "mojo.rank",
  }[sortBy];
  const rankFilter = rankField
    ? { [rankField]: { $type: "number", $gt: 0 } }
    : null;
  let sort = {
    ...(rankField ? { [rankField]: order === "desc" ? -1 : 1 } : {}),
    sortAvgField: popularityDescending ? -1 : 1,
    popularity_average: 1,
    ratings_average: -1,
    title: 1,
  };

  if (sortBy === "ratings" || (!sortBy && order && !sortByPopularity)) {
    sort = {
      ratings_average: order === "asc" ? 1 : -1,
      sortAvgField: 1,
      popularity_average: 1,
      title: 1,
    };
  }

  return { rankFilter, sort, sortFields };
}

module.exports = { buildItemSort };
