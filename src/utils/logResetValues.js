const { config } = require("../config");
const { logAndAppendTempErrorLog } = require("./logErrors");

const isObject = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Logs invalid metadata and values that would be cleared by an update.
 * Configured reset exclusions are skipped.
 * Value resets abort the script after logging when ABORT_ON_VALUE_RESET is enabled.
 *
 * @param {Object|Object[]} data - The refreshed payload.
 * @param {Object|Object[]|null} storedData - The payload currently stored.
 * @param {string} allocineURL - The AlloCiné URL
 * @param {string} [path] - The path of the key being walked.
 * @returns {boolean} Whether the update fails validation.
 */
const logResetValues = (data, storedData, allocineURL, path = "") => {
  if (
    data?.episodes_details?.some((episode) =>
      config.episodesAppendToResponseValues.some(
        (field) => !Object.hasOwn(episode, field),
      ),
    )
  ) {
    logAndAppendTempErrorLog(
      `${allocineURL} - Episode metadata fields are missing.`,
    );
    return true;
  }

  if (process.env.ALLOW_VALUE_RESET === "true") return false;
  let hasReset = false;

  if (path === "episodes_details" && Array.isArray(storedData)) {
    const episodesById = new Map();
    for (const episode of data) {
      const matches = episodesById.get(episode.id) ?? [];
      matches.push(episode);
      episodesById.set(episode.id, matches);
    }

    for (const storedEpisode of storedData) {
      const id = storedEpisode?.id;
      if (!id) continue;
      for (const episode of episodesById.get(id) ?? []) {
        const episodeHasReset = logResetValues(
          episode,
          storedEpisode,
          allocineURL,
          `${path}.${id}`,
        );
        if (episodeHasReset) hasReset = true;
      }
    }
    return hasReset;
  }

  if (!isObject(data) || !isObject(storedData)) return false;

  for (const [key, storedValue] of Object.entries(storedData)) {
    const keyPath = path ? `${path}.${key}` : key;
    if (
      config.keysToReset.includes(key) ||
      config.keysToReset.includes(keyPath) ||
      storedValue == null
    ) {
      continue;
    }

    if (data[key] == null) {
      logAndAppendTempErrorLog(
        `${allocineURL} - ${keyPath} would be reset (stored=${JSON.stringify(storedValue)}).`,
      );

      if (process.env.ABORT_ON_VALUE_RESET === "true") process.exit(1);

      hasReset = true;
      continue;
    }

    if (logResetValues(data[key], storedValue, allocineURL, keyPath)) {
      hasReset = true;
    }
  }

  return hasReset;
};

module.exports = { logResetValues };
