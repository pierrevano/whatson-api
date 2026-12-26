const { buildEpisodeSummary } = require("../utils/buildEpisodeSummary");
const { config } = require("../config");
const { formatDate } = require("../utils/formatDate");
const { getStatus } = require("./getStatus");
const { logErrors } = require("../utils/logErrors");
const { updateToReadableString } = require("../utils/updateToReadableString");

/**
 * Returns the episode that follows the provided last episode in the episodes list.
 * @param {Object|null} lastEpisode - Last aired episode returned for a tvshow.
 * @param {Array<Object>} normalizedEpisodes - Full episodes list in airing order.
 * @returns {Object|null} The sequential episode, or null when not found.
 */
const getSequentialEpisode = (lastEpisode, normalizedEpisodes) => {
  if (!lastEpisode?.id) return null;
  const currentIndex = normalizedEpisodes.findIndex(
    (episode) => episode.id === lastEpisode.id,
  );
  if (currentIndex < 0) return null;
  return normalizedEpisodes[currentIndex + 1] ?? null;
};

/**
 * Retrieves details of the next episode to air for a given tvshow, excluding ended shows and past episodes.
 * @param {string} allocineHomepage - The homepage of the movie or tv show on AlloCiné.
 * @param {Array<Object>|null} episodesDetails - Array of episode objects for the tvshow.
 * @param {Object|null} lastEpisode - The last aired episode with season and episode numbers.
 * @param {Object|null} [data] - The TMDB API response data for the tvshow.
 * @param {{ status: string|null }|null} [allocineInfo] - The item's AlloCiné metadata.
 * @returns {Promise<Object|null>} A promise resolving to the next episode's details, or null if not applicable.
 */
const getNextEpisode = async (
  allocineHomepage,
  episodesDetails,
  lastEpisode,
  data,
  allocineInfo,
) => {
  if (allocineHomepage.includes(config.baseURLTypeFilms)) return null;

  let nextEpisodeDetails = null;

  try {
    const normalizedEpisodes = Array.isArray(episodesDetails)
      ? episodesDetails
      : [];

    const isFutureEpisode = (episode) =>
      episode?.release_date &&
      formatDate(episode.release_date) >= formatDate(new Date());

    const nextEpisode = getSequentialEpisode(lastEpisode, normalizedEpisodes);
    if (!nextEpisode) return null;
    if (!isFutureEpisode(nextEpisode)) return null;

    // Ensure the next episode is always after the last episode
    const isAfter = (nEpisode, lEpisode) => {
      if (!nEpisode || !lEpisode) return true;
      if (nEpisode.season > lEpisode.season) return true;
      if (
        nEpisode.season === lEpisode.season &&
        nEpisode.episode > lEpisode.episode
      )
        return true;
      return false;
    };

    if (!isAfter(nextEpisode, lastEpisode)) return null;

    let episode_type = null;
    if (data?.next_episode_to_air) {
      const {
        season_number,
        episode_number,
        episode_type: type,
      } = data.next_episode_to_air;

      if (
        season_number === nextEpisode.season &&
        episode_number === nextEpisode.episode
      ) {
        episode_type = type;
      }
    }

    if (
      (await getStatus(allocineHomepage, data?.status, allocineInfo)) !==
      "Ended"
    ) {
      nextEpisodeDetails = {
        ...buildEpisodeSummary(nextEpisode),
        episode_type: updateToReadableString(episode_type),
      };
    }
  } catch (error) {
    logErrors(error, allocineHomepage, "getNextEpisode");
  }

  return nextEpisodeDetails;
};

module.exports = { getNextEpisode };
