const { collectionApiKey: collection } = require("../../utils/mongoClient");
const { config } = require("../../config");

const cache = new Map();

/**
 * Returns the API key document for the given value, using a short-lived in-memory cache.
 * Inactive API keys are treated as not found.
 *
 * @param {string|undefined} value - The api_key query parameter value.
 * @returns {Promise<object|null>}
 */
const getApiKey = async (value) => {
  if (typeof value !== "string" || value === "") return null;

  const cached = cache.get(value);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.doc;
  }

  try {
    const doc = await collection.findOne({ value, is_active: true });
    if (cache.size >= config.apiKeyCacheMaxEntries) {
      cache.delete(cache.keys().next().value);
    }
    cache.set(value, { doc, expiresAt: Date.now() + config.cacheTtlMs });
    return doc;
  } catch (cause) {
    const error = new Error(config.apiKeyLookupFailedMessage, { cause });
    error.code = "API_KEY_LOOKUP_FAILED";
    throw error;
  }
};

module.exports = { getApiKey };
