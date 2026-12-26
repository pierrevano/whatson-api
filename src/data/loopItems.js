const { areAllNullOrUndefined } = require("../utils/areAllNullOrUndefined");
const { checkRatingsStatus } = require("../utils/checkRatingsStatus");
const { getImdbData } = require("../utils/getImdbData");
const { getNodeVarsValues } = require("../utils/getNodeVarsValues");
const { homepageStatusErrorCode } = require("../utils/getHomepageResponse");
const { isImdbEpisode } = require("../content/getImdbRating");
const {
  logAndAppendTempErrorLog,
  logErrors,
  setCurrentItemUrl,
} = require("../utils/logErrors");
const {
  shouldCreateFromImdbReleaseDate,
} = require("../utils/shouldCreateFromImdbReleaseDate");
const { upsertToDatabase } = require("./upsertToDatabase");
const compareUsersRating = require("./compareUsersRating");
const createJSON = require("./createJSON");
const generateURLs = require("./generateURLs");

/**
 * Loop through items in a collection, perform various operations on each item, and return an object containing the number of new or updated items.
 *
 * An item is skipped without being upserted in the following cases:
 * 1. A homepage check fails for Metacritic (CircleCI only).
 * 2. Existing data was expected to be reused but the payload is missing (defensive).
 * 3. The release date or vote count check fails.
 * 4. All ratings on the built payload are null or undefined.
 * 5. A homepage status error is thrown and SKIP_ITEM_ON_HOMEPAGE_STATUS_ERROR is enabled.
 * 6. The refreshed payload fails the validation checks.
 * 7. The IMDb ID points to a TV episode.
 *
 * @param {Object} collectionData - The collection data object.
 * @param {Object} config - The configuration object.
 * @param {boolean} force - Flag indicating whether to force the operations.
 * @param {number} index_to_start - The index to start looping from.
 * @param {string} item_type - The type of item being looped.
 * @param {Array} jsonArray - The array of JSON objects to loop through.
 * @param {Array} mojoBoxOfficeArray - The array of Mojo Box Office data to be included in the operations.
 * @param {number|null} max_index - Optional index (1-based) at which to stop processing.
 * @returns {Promise<{ newOrUpdatedItems: number }>} Number of rebuilt items that were upserted.
 */
const loopItems = async (
  collectionData,
  config,
  force,
  index_to_start,
  item_type,
  jsonArray,
  mojoBoxOfficeArray,
  max_index,
) => {
  let createJsonCounter = 0;
  let itemCounter = 0;
  const ratingsKeysExceptImdb = config.ratingsKeys.filter(
    (key) => key !== "imdb",
  );

  // Loop through jsonArray with the given start index
  for (let index = index_to_start; index < jsonArray.length; index++) {
    try {
      const { heapUsed, rss } = process.memoryUsage();
      const heapUsedInMB = heapUsed / 1024 / 1024;
      console.log(
        `Memory - heapUsed: ${heapUsedInMB.toFixed(2)} MB, rss: ${(rss / 1024 / 1024).toFixed(2)} MB`,
      );

      const maxHeapUsed =
        process.env.ENABLE_MAX_HEAP === "true"
          ? heapUsedInMB
          : config.heapLimit;
      if (max_index && index >= max_index && maxHeapUsed >= config.heapLimit) {
        console.log(`Maximum index ${max_index} processed, aborting.`);
        process.exit(0);
      }

      const json = jsonArray[index];
      setCurrentItemUrl(json.URL);

      // Log the progress in terms of percentage
      console.timeLog(
        "Duration",
        `- ${parseInt(index) + 1} / ${jsonArray.length} (${(((parseInt(index) + 1) * 100) / jsonArray.length).toFixed(2)}%)`,
      );

      // Generate URLs based on the current JSON item
      const urls = generateURLs(item_type, config, json);

      const {
        allocine: {
          id: allocineId,
          lastPartUrl: allocineURL,
          homepage: allocineHomepage,
          criticsDetails: allocineCriticsDetails,
        },
        betaseries: { id: betaseriesId, homepage: betaseriesHomepage },
        imdb: { id: imdbId, homepage: imdbHomepage },
        is_active: isActive,
        letterboxd: { id: letterboxdId, homepage: letterboxdHomepage },
        metacritic: { id: metacriticId, homepage: metacriticHomepage },
        rotten_tomatoes: {
          id: rottenTomatoesId,
          homepage: rottenTomatoesHomepage,
        },
        senscritique: { id: sensCritiqueId, homepage: sensCritiqueHomepage },
        thetvdb: { id: theTvdbId, homepage: theTvdbHomepage },
        tmdb: { id: tmdbId, homepage: tmdbHomepage },
        trakt: { id: traktId, homepage: traktHomepage },
      } = urls;

      const { errorMetacritic } = await checkRatingsStatus({
        metacriticHomepage,
        metacriticId,
      });

      if (errorMetacritic) {
        console.log(
          `Skipping item at index ${index} because a homepage check failed.`,
        );
        continue;
      }

      const imdbData = await getImdbData(imdbHomepage);
      if (isImdbEpisode(imdbData)) {
        logAndAppendTempErrorLog(
          `${allocineURL} - ${imdbHomepage} - IMDb ID points to a TV episode. Skipping item.`,
        );
        continue;
      }

      const getIsEqualValue = !force
        ? await compareUsersRating(
            allocineHomepage,
            allocineURL,
            imdbHomepage,
            imdbId,
            isActive,
            item_type,
            mojoBoxOfficeArray,
            tmdbId,
            traktHomepage,
            traktId,
            imdbData,
          )
        : { isEqual: false };

      const isEqual = getIsEqualValue.isEqual;

      let useExistingData = !force && isEqual;
      let data = useExistingData ? getIsEqualValue.data : null;

      if (useExistingData && !data) {
        continue;
      }

      if (!data) {
        useExistingData = false;

        const { shouldCreate, reason } = await shouldCreateFromImdbReleaseDate(
          imdbData,
          allocineHomepage,
        );

        if (!shouldCreate) {
          console.log(
            `Skipping item at index ${index} (${allocineURL}) because the release date or vote count check failed: ${reason}.`,
          );
          continue;
        }

        data = await createJSON(
          allocineCriticsDetails,
          allocineURL,
          allocineHomepage,
          allocineId,
          betaseriesHomepage,
          betaseriesId,
          imdbHomepage,
          imdbId,
          isActive,
          item_type,
          metacriticHomepage,
          metacriticId,
          rottenTomatoesHomepage,
          rottenTomatoesId,
          letterboxdHomepage,
          letterboxdId,
          sensCritiqueHomepage,
          sensCritiqueId,
          traktHomepage,
          traktId,
          mojoBoxOfficeArray,
          tmdbId,
          tmdbHomepage,
          imdbData,
          theTvdbHomepage,
          theTvdbId,
        );
      }

      if (!useExistingData) {
        data.updated_at = new Date().toISOString();
      } else {
        console.log(
          `The 'updated_at' date was not modified because existing data was reused.`,
        );
      }

      if (
        data.imdb?.users_rating == null &&
        areAllNullOrUndefined(data, ratingsKeysExceptImdb)
      ) {
        logAndAppendTempErrorLog(
          `All ratings are null for the item at index ${index} - ${JSON.stringify(data)}`,
        );
        continue;
      }

      const wasUpserted = await upsertToDatabase(
        allocineHomepage,
        collectionData,
        data,
        isEqual,
        allocineURL,
      );
      if (!wasUpserted) continue;

      if (!useExistingData) createJsonCounter++;
      itemCounter++;

      if (
        itemCounter === config.circleLimitPerInstance &&
        getNodeVarsValues.environment === "circleci" &&
        !max_index
      ) {
        console.log("CircleCI limit per instance has been reached, aborting.");
        process.exit(0);
      }
    } catch (error) {
      if (
        error?.code === homepageStatusErrorCode &&
        process.env.SKIP_ITEM_ON_HOMEPAGE_STATUS_ERROR !== "false"
      ) {
        console.log(
          `Skipping item at index ${index} because of homepage status error: ${error.message}`,
        );
        continue;
      }

      logErrors(error, index, "loopItems");
    }
  }

  return {
    newOrUpdatedItems: createJsonCounter,
  };
};

module.exports = loopItems;
