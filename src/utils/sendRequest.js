const { MongoServerError } = require("mongodb");

const {
  areQuerySearchKeysMissing,
} = require("../routes/utils/itemTypeValidation");
const { config } = require("../config");
const { isMongoMemoryLimitError } = require("./mongoMemoryLimitError");
const { recordRequests } = require("./recordRequests");
const { reportError } = require("./sendToNewRelic");

/**
 * Normalises Express responses by attaching a status code and payload, while reporting
 * errors to New Relic for observability.
 *
 * @param {import("express").Response} res - Express response instance.
 * @param {number} statusCode - HTTP status code to return.
 * @param {object} data - Payload (already shaped) to serialise in the response body.
 * @param {Error} [error] - Exception to report for an error response.
 * @returns {import("express").Response} The Express response after being written.
 */
const sendResponse = (res, statusCode, data, error) => {
  if (statusCode === 200) {
    if (
      res.req.method === "GET" &&
      /^\/(?:$|movie\/|tvshow\/|episodes\/rated$)/.test(res.req.path)
    ) {
      res.set(
        "Cache-Control",
        `private, max-age=${config.responseCacheControlMaxAgeSeconds}`,
      );
    }
    recordRequests(res.req, data);
    return res.status(statusCode).json(data);
  } else {
    const responseWithCode = {
      ...data,
      code: statusCode,
    };

    reportError(data, responseWithCode, statusCode, error, res);

    return res.status(statusCode).json(responseWithCode);
  }
};

/**
 * Sends the response with standard error handling.
 *
 * @param {import("express").Request} req - Express request containing the original user query.
 * @param {import("express").Response} res - Express response used to send the outcome.
 * @param {object|null|undefined} json - Aggregated payload returned by the Mongo pipeline.
 * @param {typeof import("../config").config} config - Shared configuration values.
 * @param {{ is_active?: boolean }} [is_active_item] - Activity metadata returned by the aggregation pipeline.
 * @returns {import("express").Response} The Express response after being sent.
 */
const sendRequest = (req, res, json, config, is_active_item) => {
  const { keysToCheckForSearch } = config;
  const areNoResults = json && json.results && json.results.length === 0;
  const isQuerySearchKeyMissing = areQuerySearchKeysMissing(
    req.query,
    keysToCheckForSearch,
  );
  const resolveIsActiveValue = () =>
    is_active_item?.is_active ?? req.query.is_active ?? "true,false";

  if (!json || areNoResults) {
    const isActiveUndefinedOrMissing = !req.query.is_active;
    const isRootPath = req.path === "/";
    const errorMessage = `${config.noMatchingItemsFoundMessage}${
      isActiveUndefinedOrMissing && isQuerySearchKeyMissing && isRootPath
        ? ` Ensure 'is_active' is correctly set (currently ${resolveIsActiveValue()}).`
        : ""
    }`;

    return sendResponse(res, 404, { message: errorMessage });
  }

  return sendResponse(res, 200, json);
};

/**
 * Retrieves or upserts preferences.
 *
 * @param {import("express").Response} res - Express response used to return the outcome.
 * @param {string} calculatedDigest - Expected digest computed from the email and secret.
 * @param {string|undefined} digest - Digest provided by the caller for verification.
 * @param {import("mongodb").Collection} collectionNamePreferences - Mongo collection storing preferences.
 * @param {string} email - Target email address.
 * @param {object} [preferences] - Preferences payload when performing an update.
 * @param {boolean} [post] - When true, upserts; otherwise retrieves the stored preferences.
 * @returns {Promise<import("express").Response>} The resulting Express response.
 */
const sendPreferencesRequest = async (
  res,
  calculatedDigest,
  digest,
  collectionNamePreferences,
  email,
  preferences,
  post,
) => {
  if (calculatedDigest !== digest) {
    return sendResponse(res, 401, {
      message: "Unauthorized access: The provided digest is invalid.",
    });
  }

  if (post) {
    const filter = { email };
    const { add_favorites, remove_favorite, ...updates } = preferences;
    const protectedFields = [
      "email",
      "favorite_changes",
      "favorites",
      "removed_favorites",
    ];
    for (const key of Object.keys(updates)) {
      const [field] = key.split(".");
      if (protectedFields.includes(field)) delete updates[key];
    }

    const additions = Array.isArray(add_favorites)
      ? add_favorites.filter(
          (id) => typeof id === "string" && id && id !== remove_favorite,
        )
      : [];
    const removal = typeof remove_favorite === "string" ? remove_favorite : "";
    if (additions.length && removal) {
      return sendResponse(res, 400, {
        message: "Send favorite additions and removals in separate requests.",
      });
    }

    const updateDoc = { $set: updates };
    if (additions.length) {
      updateDoc.$addToSet = { favorites: { $each: additions } };
      updateDoc.$pull = { removed_favorites: { $in: additions } };
    } else if (removal) {
      updateDoc.$addToSet = { removed_favorites: removal };
      updateDoc.$pull = { favorites: removal };
    }
    const options = { upsert: true };

    try {
      await collectionNamePreferences.updateOne(filter, updateDoc, options);

      return sendResponse(res, 200, {
        message: "Preferences have been successfully updated.",
      });
    } catch (error) {
      return sendInternalError(res, error);
    }
  } else {
    try {
      const preferences = await collectionNamePreferences.findOne(
        { email },
        { projection: { _id: 0, favorite_changes: 0 } },
      );

      if (!preferences) {
        return sendResponse(res, 404, {
          message: "Preferences not found for the given email.",
        });
      }

      if (Array.isArray(preferences.favorites)) {
        preferences.favorites = JSON.stringify(preferences.favorites);
      }
      return sendResponse(res, 200, preferences);
    } catch (error) {
      return sendInternalError(res, error);
    }
  }
};

/**
 * Reports request errors and sends the corresponding error response.
 *
 * @param {import("express").Response} res - Express response instance.
 * @param {Error} error - Captured error to forward to observability tooling.
 * @returns {Promise<import("express").Response>} The generated error response.
 */
const sendInternalError = async (res, error) => {
  console.error("Internal server error:", error);

  const apiKeyLookupFailed = error.code === "API_KEY_LOOKUP_FAILED";
  const isQueryTimeout = error instanceof MongoServerError && error.code === 50;
  if (apiKeyLookupFailed || isQueryTimeout) {
    const message = apiKeyLookupFailed
      ? config.apiKeyLookupFailedMessage
      : config.queryTimeoutMessage;
    return sendResponse(res, 503, { message }, error);
  }

  const message = isMongoMemoryLimitError(error)
    ? config.queryMemoryLimitMessage
    : "Something went wrong.";

  return sendResponse(res, 500, { message }, error);
};

const handleRequestError = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  const status = error.status;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return sendResponse(res, status, {
      message: config.invalidRequestMessage,
    });
  }

  return sendInternalError(res, error);
};

module.exports = {
  handleRequestError,
  sendInternalError,
  sendPreferencesRequest,
  sendRequest,
  sendResponse,
};
