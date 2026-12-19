const { buildItemSort } = require("./utils/buildItemSort");
const { buildProjection } = require("./buildProjection");
const { collectionData } = require("../utils/mongoClient");
const { config } = require("../config");
const { filterEpisodesBySeason } = require("./filterEpisodesBySeason");
const { resolveLimit } = require("./utils/resolveLimit");
const { sendToNewRelic } = require("../utils/sendToNewRelic");

const lookupCache = new Map();

const getCachedLookup = (key) => {
  const cached = lookupCache.get(key);
  if (!cached) return;
  const remainingMs = cached.expiresAt - Date.now();
  if (remainingMs > 0) {
    const status = cached.result.results?.length
      ? "cached_match"
      : "cached_no_results";
    sendToNewRelic(null, null, null, {
      lookup_cache_age_ms: config.responseCacheIdLookupTtlMs - remainingMs,
      lookup_cache_status: status,
    });
    return cached.result;
  }
  lookupCache.delete(key);
};

const cacheLookup = (key, result) => {
  if (!key || lookupCache.has(key)) return result;
  if (lookupCache.size >= config.responseCacheIdLookupMaxEntries) {
    lookupCache.delete(lookupCache.keys().next().value);
  }
  const expiresAt = Date.now() + config.responseCacheIdLookupTtlMs;
  lookupCache.set(key, { result, expiresAt });
  return result;
};

// Utility to normalize strings for fuzzy title matching
const normalizeString = (str) =>
  str
    .toLowerCase() // make all characters lowercase
    .replace(/,/g, "") // remove commas
    .replace(/\s+/g, " ") // collapse multiple spaces into one
    .trim(); // remove leading/trailing whitespace

/**
 * Queries the database for media items matching the given identifier or title.
 * Supports optional projection, episode filtering by seasons, and item type filtering.
 *
 * @param {Object} json - Input object with a supported key (e.g. `imdbid`, `tmdbid`, `title`, etc.).
 * @param {string} [append_to_response] - Additional fields to include in the projection.
 * @param {string} [filtered_seasons] - Seasons numbers to filter episodes by (if applicable).
 * @returns {Promise<{ limit: number, page: number, results: Object[], total_results: number } | { error: string }>} Results and pagination details, or a validation error.
 * @throws {Error} If the lookup input is invalid or the database query fails.
 */
const findId = async (json, append_to_response, filtered_seasons) => {
  if (!json || typeof json !== "object" || Object.keys(json).length === 0) {
    throw new Error("Invalid or empty input object in finding a unique ID.");
  }

  const limit = resolveLimit(json.limit);
  const page = Number(json.page) || config.page;
  const emptyResult = { limit, page, results: [], total_results: 0 };

  const keysMapping = {
    allocineid: "allocine.id",
    betaseriesid: "betaseries.id",
    imdbid: "imdb.id",
    letterboxdid: "letterboxd.id",
    metacriticid: "metacritic.id",
    rottentomatoesid: "rotten_tomatoes.id",
    senscritiqueid: "senscritique.id",
    title: null,
    tmdbid: "id",
    traktid: "trakt.id",
    thetvdbid: "thetvdb.id",
  };

  // Step 1: Build the query object
  let lookupType;
  let query = {};

  for (const [key, mappedKeyRaw] of Object.entries(keysMapping)) {
    if (!(key in json)) continue;

    lookupType = key;
    const value = json[key];
    const mappedKey = mappedKeyRaw ?? key;

    const isTitleKey = key === "title";
    const isTraktIdKey = key === "traktid";
    const isNumericIdKey = config.numericIdKeys.includes(key);

    if (isTitleKey) {
      const normalizedTitle = normalizeString(value);

      // Return no results for a blank title.
      if (!normalizedTitle) return emptyResult;

      // Build the title search pattern.
      const normalizedInput = normalizedTitle
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/ /g, "\\s+");

      // Match title, original_title, and every stored localized title variant.
      query = {
        $expr: {
          $or: [
            {
              $regexMatch: {
                input: {
                  $replaceAll: {
                    input: { $toLower: "$title" },
                    find: ",",
                    replacement: "",
                  },
                },
                regex: normalizedInput,
              },
            },
            {
              $regexMatch: {
                input: {
                  $replaceAll: {
                    input: { $toLower: "$original_title" },
                    find: ",",
                    replacement: "",
                  },
                },
                regex: normalizedInput,
              },
            },
            {
              $anyElementTrue: {
                $map: {
                  input: {
                    $objectToArray: { $ifNull: ["$title_variants", {}] },
                  },
                  as: "variant",
                  in: {
                    $regexMatch: {
                      input: {
                        $replaceAll: {
                          input: {
                            $toLower: {
                              $ifNull: ["$$variant.v", ""],
                            },
                          },
                          find: ",",
                          replacement: "",
                        },
                      },
                      regex: normalizedInput,
                    },
                  },
                },
              },
            },
          ],
        },
      };
    } else if (isTraktIdKey) {
      const stringValue = typeof value === "string" ? value : String(value);
      const numericValue =
        typeof value === "number"
          ? value
          : /^[0-9]+$/.test(stringValue)
            ? parseInt(stringValue, 10)
            : null;

      query[mappedKey] =
        typeof numericValue === "number" && !Number.isNaN(numericValue)
          ? { $in: [stringValue, numericValue] }
          : stringValue;
    } else {
      query[mappedKey] = isNumericIdKey ? parseInt(value, 10) : value;
    }

    break; // exit after first match
  }

  // Apply the adult-content filter.
  const adultStates = new Set((json.is_adult || "false").split(","));
  if (!(adultStates.has("true") && adultStates.has("false"))) {
    query.is_adult = adultStates.has("true");
  }

  // Apply the item type filter when a single type is requested.
  const itemTypes = new Set(json.item_type?.split(",").filter(Boolean));
  if (itemTypes.size === 1) {
    const [itemType] = itemTypes;
    query.item_type = itemType;
  }

  const requiresItemTypeCheck =
    lookupType !== "title" && json.item_type === undefined;
  const missKey =
    lookupType !== "title"
      ? JSON.stringify([query, requiresItemTypeCheck])
      : null;
  let resultKey;
  if (missKey) {
    const miss = getCachedLookup(missKey);
    if (miss) return miss.error ? miss : emptyResult;

    resultKey = JSON.stringify([
      missKey,
      append_to_response,
      json.episodes_append_to_response,
      filtered_seasons,
      page,
      limit,
    ]);
    const cached = getCachedLookup(resultKey);
    if (cached) return cached;
    sendToNewRelic(null, null, null, { lookup_cache_status: "cache_miss" });
  }

  // Step 2: Build the projection object
  const projection = buildProjection(
    append_to_response,
    json.episodes_append_to_response,
  );

  const executeQuery = async (operation, callback) => {
    const startedAt = performance.now();
    try {
      return await callback();
    } catch (error) {
      error.newRelicAttributes = {
        db_operation: operation,
        db_duration_ms: Math.round(performance.now() - startedAt),
        db_error_code: error.code,
        lookup_type: lookupType,
      };
      throw error;
    }
  };

  if (requiresItemTypeCheck) {
    const matchingTypes = await executeQuery("distinct", () =>
      collectionData.distinct("item_type", query, {
        maxTimeMS: config.queryMaxTimeMS,
      }),
    );
    if (matchingTypes.length === 0) {
      return cacheLookup(missKey, emptyResult);
    }
    if (matchingTypes.length > 1) {
      return cacheLookup(missKey, { error: config.requiredItemTypeMessage });
    }
  }

  // Step 3: Execute query with projection
  const skip = (page - 1) * limit;
  let results;
  if (lookupType === "title" && json.sort_by) {
    const { rankFilter, sort, sortFields } = await buildItemSort({
      order: json.order,
      sortBy: json.sort_by,
    });
    Object.assign(query, rankFilter);

    const sortKeys = Object.fromEntries(
      Object.entries(sort).map(([field, direction]) => [
        Object.hasOwn(sortFields, field) ? `_id.${field}` : field,
        direction,
      ]),
    );
    const pipeline = [
      { $match: query },
      { $set: { _id: { ...sortFields, originalId: "$_id" } } },
      { $sort: { ...sortKeys, "_id.originalId": 1 } },
      { $skip: skip },
      { $limit: limit },
      { $project: projection },
    ];
    results = await executeQuery("aggregate", () =>
      collectionData
        .aggregate(pipeline, { maxTimeMS: config.queryMaxTimeMS })
        .toArray(),
    );
  } else {
    results = await executeQuery("find", () =>
      collectionData
        .find(query, { projection, maxTimeMS: config.queryMaxTimeMS })
        .sort({ _id: 1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
    );
  }
  let total_results = results.length;
  if (page > 1 || results.length === limit) {
    total_results = await executeQuery("countDocuments", () =>
      collectionData.countDocuments(query, {
        maxTimeMS: config.queryMaxTimeMS,
      }),
    );
  }

  // Step 4: Filter by seasons if needed
  if (filtered_seasons) {
    results = await filterEpisodesBySeason(results, filtered_seasons);
  }

  const result = { limit, page, results, total_results };
  if (results.length) return cacheLookup(resultKey, result);
  if (!total_results) return cacheLookup(missKey, emptyResult);
  return result;
};

module.exports = findId;
