require("dotenv").config();

const axios = require("axios");
const { createGunzip } = require("node:zlib");
const { createInterface } = require("node:readline");
const { createReadStream, statSync } = require("node:fs");
const { join } = require("node:path");
const { pipeline } = require("node:stream/promises");

const { config } = require("../src/config");
const { withErrorContext } = require("./utils/withErrorContext");

const isRemoteSource = process.env.SOURCE === "remote";
const baseURL = isRemoteSource ? config.baseURLRemote : config.baseURLLocal;
const pageSize = config.maxLimitLargeDocuments;

const datasetsDir = process.env.IMDB_DATASETS_DIR;
const datasetFile = datasetsDir
  ? join(datasetsDir, "title.episode.tsv.gz")
  : null;

/**
 * Loads IMDb reference data for the requested episodes and series.
 * @param {Set<string>} episodeIds - IMDb episode IDs to look up.
 * @param {string[]} seriesIds - IMDb series IDs to look up.
 * @returns {Promise<object>} Episode records and numbered episode IDs by series.
 */
async function loadImdbEpisodes(episodeIds, seriesIds) {
  const referenceEpisodes = new Map();
  const numberedIdsBySeries = new Map(seriesIds.map((id) => [id, []]));

  const input = createReadStream(datasetFile);
  await pipeline(input, createGunzip(), async (stream) => {
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of lines) {
      const [id, seriesTitleId, season, episode] = line.split("\t");
      const numberedIds = numberedIdsBySeries.get(seriesTitleId);
      if (numberedIds && Number(season) > 0 && Number(episode) >= 0) {
        numberedIds.push(id);
      }
      if (!episodeIds.has(id)) continue;

      referenceEpisodes.set(id, {
        seriesTitleId,
        seasonNumber: season === "\\N" ? null : Number(season),
        episodeNumber: episode === "\\N" ? null : Number(episode),
      });
    }
  });

  return { referenceEpisodes, numberedIdsBySeries };
}

/**
 * Compares an API episode with the IMDb reference data.
 * @param {object} show - TV show returned by the API.
 * @param {object} episode - Episode returned by the API.
 * @param {object|undefined} reference - IMDb record for the episode.
 */
function compareEpisode(show, episode, reference) {
  expect(episode.url).toBe(`${config.baseURLIMDB}${episode.id}/`);
  if (!reference) return;

  const { seriesTitleId, seasonNumber, episodeNumber } = reference;
  if (show.imdb !== null) expect(show.imdb?.id).toBe(seriesTitleId);
  if (seasonNumber != null) expect(episode.season).toBe(seasonNumber);
  if (episodeNumber != null) expect(episode.episode).toBe(episodeNumber);
}

/**
 * Request cases and their expected results.
 * @type {Record<string, { query: string, expectedResult: (items: any, response: any) => void | Promise<void> }>}
 */
const params = {
  tvshows_include_numbered_imdb_episodes_and_match_available_numbering: {
    query: `?item_type=tvshow&is_active=true,false&is_adult=true,false&append_to_response=episodes_details&episodes_append_to_response=url&limit=${pageSize}`,
    expectedResult: async (items, response) => {
      const { total_pages, total_results } = response.data;
      const maxPages = Math.floor(config.maxLimit / pageSize);
      const pagesToCheck = Math.min(total_pages, maxPages);
      const shows = [...items];

      for (let page = 2; page <= pagesToCheck; page += 1) {
        const { data } = await axios.get(response.config.url, {
          params: { ...response.config.params, page },
        });
        withErrorContext(`IMDb catalogue page ${page}`, () => {
          expect(data.page).toBe(page);
        });
        shows.push(...data.results);
      }

      expect(shows).toHaveLength(Math.min(total_results, maxPages * pageSize));
      const episodeIds = new Set();
      for (const show of shows) {
        withErrorContext(`TV show ${show.id}`, () => {
          expect(show).toHaveProperty("episodes_details");
        });
        for (const { id } of show.episodes_details ?? []) {
          if (id) episodeIds.add(id);
        }
      }
      const seriesIds = shows.map((show) => show.imdb?.id).filter(Boolean);
      const { referenceEpisodes, numberedIdsBySeries } = await loadImdbEpisodes(
        episodeIds,
        seriesIds,
      );
      expect(referenceEpisodes.size).toBeGreaterThan(0);

      for (const show of shows) {
        const seenIds = new Set();
        for (const episode of show.episodes_details ?? []) {
          if (!episode.id) continue;
          withErrorContext(
            `TV show ${show.id}, IMDb episode ${episode.id}`,
            () => {
              expect(seenIds.has(episode.id)).toBe(false);
              compareEpisode(show, episode, referenceEpisodes.get(episode.id));
            },
          );
          seenIds.add(episode.id);
        }
        const numberedIds = numberedIdsBySeries.get(show.imdb?.id) ?? [];
        withErrorContext(`TV show ${show.id}, missing IMDb episodes`, () => {
          expect(numberedIds.filter((id) => !seenIds.has(id))).toEqual([]);
        });
      }
    },
  },
};

describe("What's on? API IMDb catalogue tests", () => {
  if (!isRemoteSource) {
    test("imdb_episode_dataset_file_exists_locally", () => {
      expect(datasetsDir).toBeTruthy();
      expect(statSync(datasetFile).isFile()).toBe(true);
    });
  }

  Object.entries(params).forEach(([name, { query, expectedResult }]) => {
    (datasetFile ? test : test.skip)(
      name,
      async () => {
        const response = await axios.get(`${baseURL}${query}`, {
          params: { api_key: config.internalApiKey },
        });
        await expectedResult(response.data.results, response);
      },
      config.timeout,
    );
  });
});
