require("dotenv").config();

const axios = require("axios");

const { checkRatings } = require("./utils/checkRatings");
const { checkTypes } = require("./utils/checkTypes");
const { config } = require("../src/config");
const { countLines } = require("./utils/countLines");
const { countNullValues } = require("./utils/countNullValues");
const { expectRatingKeys } = require("./utils/expectRatingKeys");
const { formatDate } = require("../src/utils/formatDate");
const { generateRandomIp } = require("./utils/generateRandomIp");
const { itemSchema } = require("../src/schema");

const isRemoteSource = process.env.SOURCE === "remote";
const baseURL = isRemoteSource ? config.baseURLRemote : config.baseURLLocal;
const maxLimitLargeDocuments = config.maxLimitLargeDocuments;
const removeLogs = process.env.REMOVE_LOGS === "true";
const localHeaders = isRemoteSource
  ? undefined
  : { "CF-Connecting-IP": generateRandomIp() };

/**
 * Request cases and their expected results.
 * @type {Record<string, { query: string, skipRemote?: boolean, expectedResult: (items: any, response: any) => void | Promise<void> }>}
 */
const params = {
  health_check_returns_expected_response: {
    query: "/health?",
    expectedResult: (data, response) => {
      expect(response.status).toBe(200);
      expect(data).toEqual({ status: "ok" });
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["access-control-allow-origin"]).toBe("*");
      expect(response.headers).not.toHaveProperty("x-ratelimit-limit");
      expect(response.headers).not.toHaveProperty("x-ratelimit-remaining");
      expect(response.headers).not.toHaveProperty("x-ratelimit-reset");
    },
  },

  title_search_returns_null_critic_certification: {
    query:
      "?title=One%20Tree%20Hill&item_type=tvshow&critics_certified=false,true&limit=1",
    expectedResult: (items, response) => {
      expect(response.status).toBe(200);
      expect(items).toHaveLength(1);
      expect(items[0].id).toBe(269);
      expect(items[0].rotten_tomatoes.critics_certified).toBeNull();
    },
  },

  internal_id_is_hidden_on_listing: {
    query: "?limit=1",
    expectedResult: async (items) => {
      expect(items).toHaveLength(1);
      expect(items[0]).not.toHaveProperty("_id");
      expect(config.testApiKey).toBeTruthy();
      for (const api_key of [undefined, config.testApiKey]) {
        const { data } = await axios.get(baseURL, {
          headers: localHeaders,
          params: { api_key, limit: 1 },
        });
        expect(data.results).toHaveLength(1);
        expect(data.results[0]).not.toHaveProperty("_id");
      }
    },
  },

  movie_internal_id_requires_internal_api_key: {
    query: "/movie/550?",
    expectedResult: async (item) => {
      expect(item).toHaveProperty("_id", expect.any(String));
      expect(config.testApiKey).toBeTruthy();
      for (const api_key of [undefined, config.testApiKey]) {
        const { data } = await axios.get(`${baseURL}/movie/550`, {
          headers: localHeaders,
          params: { api_key },
        });
        expect(data.id).toBe(item.id);
        expect(data).not.toHaveProperty("_id");
      }
    },
  },

  tvshow_internal_id_requires_internal_api_key: {
    query: "/tvshow/249042?",
    expectedResult: async (item) => {
      expect(item).toHaveProperty("_id", expect.any(String));
      expect(config.testApiKey).toBeTruthy();
      for (const api_key of [undefined, config.testApiKey]) {
        const { data } = await axios.get(`${baseURL}/tvshow/249042`, {
          headers: localHeaders,
          params: { api_key },
        });
        expect(data.id).toBe(item.id);
        expect(data).not.toHaveProperty("_id");
      }
    },
  },

  higher_total_results_than_results: {
    query: `?item_type=movie,tvshow&is_active=true,false&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items, response) => {
      expect(response.data).toHaveProperty("page");
      expect(response.data.page).toBe(1);
      expect(response.data.total_results).toBeGreaterThan(items.length);
    },
  },

  same_files_line_number_as_remote: {
    query: "?item_type=movie,tvshow&is_active=true,false",
    skipRemote: true,
    expectedResult: (_items, response) => {
      if (config.checkItemsNumber) {
        const filmsLines = countLines(config.filmsIdsFilePath);
        const seriesLines = countLines(config.seriesIdsFilePath);

        expect(filmsLines + seriesLines + config.margin).toBeGreaterThanOrEqual(
          response.data.total_results,
        );
      }
    },
  },

  query_parameter_names_accept_mixed_casing: {
    query: "?PAGE=2&Limit=1&ITEM_TYPE=movie",
    expectedResult: (items, response) => {
      expect(response.status).toBe(200);
      expect(response.data.page).toBe(2);
      expect(items).toHaveLength(1);
      expect(items[0].item_type).toBe("movie");
    },
  },

  lookup_parameter_name_accepts_mixed_casing: {
    query: "?tmdbId=550&item_type=movie",
    expectedResult: (items) => {
      expect(items).toHaveLength(1);
      expect(items[0].id).toBe(550);
      expect(items[0].item_type).toBe("movie");
    },
  },

  id_lookup_with_episodes_accepts_explicit_tvshow_type: {
    query: "?tmdbid=95&item_type=tvshow&append_to_response=episodes_details",
    expectedResult: (items, response) => {
      expect(response.status).toBe(200);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ id: 95, item_type: "tvshow" });
      expect(items[0].episodes_details.length).toBeGreaterThan(0);
    },
  },

  id_lookup_with_episodes_accepts_both_types_explicitly: {
    query:
      "?tmdbid=95&item_type=movie,tvshow&append_to_response=episodes_details",
    expectedResult: (items, response) => {
      expect(response.status).toBe(200);
      expect(response.data.total_results).toBe(2);
      expect(items.map((item) => item.item_type).sort()).toEqual([
        "movie",
        "tvshow",
      ]);
      items.forEach((item) => expect(item.id).toBe(95));
      const tvshow = items.find((item) => item.item_type === "tvshow");
      expect(tvshow.episodes_details.length).toBeGreaterThan(0);
    },
  },

  title_parameter_name_accepts_mixed_casing: {
    query:
      "?TITLE=wolf&item_type=movie&append_to_response=original_title,title_variants",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("movie");
        const titles = [
          item.title,
          item.original_title,
          ...Object.values(item.title_variants || {}),
        ];
        expect(
          titles.some((title) => title?.toLowerCase().includes("wolf")),
        ).toBe(true);
      });
    },
  },

  title_search_respects_default_limit_and_pagination: {
    query: "?title=a",
    expectedResult: async (items, response) => {
      expect(items).toHaveLength(config.limit);
      expect(response.data.total_results).toBeGreaterThan(config.limit);
      expect(response.data.page).toBe(1);
      expect(response.data.total_pages).toBe(
        Math.ceil(response.data.total_results / config.limit),
      );

      const nextPage = await axios.get(response.config.url, {
        params: { page: 2 },
      });
      expect(nextPage.data.page).toBe(2);
      expect(nextPage.data.total_pages).toBe(response.data.total_pages);
      expect(nextPage.data.total_results).toBe(response.data.total_results);
      expect(nextPage.data.results).toHaveLength(
        Math.min(config.limit, response.data.total_results - config.limit),
      );
      const firstPageIds = items.map((item) => `${item.item_type}:${item.id}`);
      nextPage.data.results.forEach((item) => {
        expect(firstPageIds).not.toContain(`${item.item_type}:${item.id}`);
      });
    },
  },

  title_search_respects_explicit_limit_without_truncating_total: {
    query: "?title=wolf&limit=1",
    expectedResult: (items, response) => {
      expect(items).toHaveLength(1);
      expect(response.data.total_results).toBeGreaterThan(items.length);
    },
  },

  title_search_sorts_by_popularity_rank_descending: {
    query: `?title=the&sort_by=popularity&order=desc&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const averageRanks = items.map(({ allocine, imdb, tmdb, trakt }) => {
        const ranks = [allocine, imdb, tmdb, trakt]
          .map((provider) => provider?.popularity)
          .filter(Number.isFinite);
        return ranks.length
          ? ranks.reduce((total, rank) => total + rank, 0) / ranks.length
          : -Infinity;
      });

      const distinctRanks = new Set(averageRanks.filter(Number.isFinite));
      expect(distinctRanks.size).toBeGreaterThan(1);
      expect(averageRanks).toEqual([...averageRanks].sort((a, b) => b - a));
    },
  },

  title_search_sorts_by_top_ranking_ascending_without_order: {
    query: `?title=the&sort_by=top_ranking&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const ranks = items.map((item) => item.imdb?.top_ranking);
      ranks.forEach((rank) => expect(rank).toBeGreaterThan(0));
      expect(new Set(ranks).size).toBeGreaterThan(1);
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    },
  },

  title_search_preserves_total_on_partial_last_page_with_default_limit: {
    query: "?title=wolf",
    expectedResult: async (items, response) => {
      const { total_results, total_pages } = response.data;
      const remainingItems = total_results % items.length;
      expect(total_pages).toBeGreaterThan(1);
      expect(remainingItems).toBeGreaterThan(0);

      const lastPage = await axios.get(response.config.url, {
        params: { page: total_pages },
      });
      expect(lastPage.data.page).toBe(total_pages);
      expect(lastPage.data.results).toHaveLength(remainingItems);
      expect(lastPage.data.total_results).toBe(total_results);
    },
  },

  title_search_should_only_return_movie_items: {
    query: "?item_type=movie&title=wolf",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("movie");
      });
    },
  },

  title_search_should_only_return_tvshow_items: {
    query: "?item_type=tvshow&title=wolf",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
      });
    },
  },

  title_search_should_return_both_item_types: {
    query: `?item_type=movie,tvshow&title=wolf&limit=${config.maxLimit}`,
    expectedResult: (items) => {
      const itemTypes = items.map((item) => item.item_type);
      expect(itemTypes).toContain("movie");
      expect(itemTypes).toContain("tvshow");
    },
  },

  only_adult_items: {
    query: "?item_type=movie,tvshow&is_active=true,false&is_adult=true",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("is_adult");
        expect(item.is_adult).toBe(true);
      }),
  },

  only_non_adult_items: {
    query: "?item_type=movie,tvshow&is_active=true,false&is_adult=false",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("is_adult");
        expect(item.is_adult).toBe(false);
      }),
  },

  both_movies_and_tvshows: {
    query: "?item_type=movie,tvshow",
    expectedResult: (items) => {
      const movieItems = items.filter((item) => item.item_type === "movie");
      const tvshowItems = items.filter((item) => item.item_type === "tvshow");

      expect(movieItems.length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.softDefault,
      );
      expect(tvshowItems.length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.softDefault,
      );
    },
  },

  valid_users_ratings: {
    query: `?item_type=movie,tvshow&is_active=true&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) =>
      items.forEach((item) => {
        const ratingItems = [
          {
            source: item.allocine,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.allocine,
            max: config.ratingsValues.maximum.allocine,
            isStrict: true,
          },
          {
            source: item.allocine,
            ratingType: "critics_rating",
            min: config.ratingsValues.minimum.allocine,
            max: config.ratingsValues.maximum.allocine,
            isStrict: true,
          },
          {
            source: item.betaseries,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.betaseries,
            max: config.ratingsValues.maximum.betaseries,
          },
          {
            source: item.imdb,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.imdb,
            max: config.ratingsValues.maximum.imdb,
            isStrict: true,
          },
          {
            source: item.metacritic,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.metacriticUsers,
            max: config.ratingsValues.maximum.metacriticUsers,
          },
          {
            source: item.metacritic,
            ratingType: "critics_rating",
            min: config.ratingsValues.minimum.metacriticCritics,
            max: config.ratingsValues.maximum.metacriticCritics,
          },
          {
            source: item.rotten_tomatoes,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.rottenTomatoes,
            max: config.ratingsValues.maximum.rottenTomatoes,
          },
          {
            source: item.rotten_tomatoes,
            ratingType: "critics_rating",
            min: config.ratingsValues.minimum.rottenTomatoes,
            max: config.ratingsValues.maximum.rottenTomatoes,
          },
          {
            source: item.letterboxd,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.letterboxd,
            max: config.ratingsValues.maximum.letterboxd,
          },
          {
            source: item.senscritique,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.senscritique,
            max: config.ratingsValues.maximum.senscritique,
          },
          {
            source: item.tmdb,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.tmdb,
            max: config.ratingsValues.maximum.tmdb,
            isStrict: true,
          },
          {
            source: item.trakt,
            ratingType: "users_rating",
            min: config.ratingsValues.minimum.trakt,
            max: config.ratingsValues.maximum.trakt,
            isStrict: true,
          },
        ];

        for (let ratingItem of ratingItems) {
          checkRatings(
            ratingItem.source,
            ratingItem.ratingType,
            ratingItem.min,
            ratingItem.max,
            ratingItem.isStrict,
          );
        }
      }),
  },

  all_keys_type_check: {
    query: `?item_type=movie,tvshow&is_active=true&append_to_response=${config.appendToResponse}&limit=${maxLimitLargeDocuments}&episodes_append_to_response=title,description,url,release_date`,
    expectedResult: (items) =>
      items.forEach((item) => checkTypes(item, itemSchema)),
  },

  title_search_all_keys_type_check: {
    query: `?title=the&append_to_response=${config.appendToResponse}&episodes_append_to_response=${config.episodesAppendToResponseValues.join(",")}`,
    expectedResult: (items) => {
      const searchItemSchema = { ...itemSchema };
      delete searchItemSchema.popularity_average;
      delete searchItemSchema.ratings_average;

      expect(items.length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.softDefault,
      );
      items.forEach((item) => checkTypes(item, searchItemSchema));
    },
  },

  sorted_title_search_all_keys_type_check: {
    query: `?title=the&append_to_response=${config.appendToResponse}&episodes_append_to_response=${config.episodesAppendToResponseValues.join(",")}&sort_by=popularity`,
    expectedResult: (items) => {
      const searchItemSchema = { ...itemSchema };
      delete searchItemSchema.popularity_average;
      delete searchItemSchema.ratings_average;

      expect(items.length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.softDefault,
      );
      items.forEach((item) => checkTypes(item, searchItemSchema));
    },
  },

  name_lists_are_arrays_of_strings: {
    query: `?item_type=movie,tvshow&is_active=true&append_to_response=composers,countries_of_origin,directors,genres,networks,production_companies&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        for (const field of config.arrayOfStringKeys) {
          expect(item).toHaveProperty(field);
          if (item[field] !== null) {
            expect(Array.isArray(item[field])).toBe(true);
            item[field].forEach((name) => expect(typeof name).toBe("string"));
          }
        }
      });
    },
  },

  ratings_filters_should_keep_every_requested_source: {
    query: `?item_type=movie,tvshow&ratings_filters=imdb_users,trakt_users&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const requestedRatingKeys = {
        imdb: ["users_rating", "users_rating_count"],
        trakt: ["users_rating", "users_rating_count"],
      };
      Object.keys(requestedRatingKeys).forEach((source) => {
        const itemsWithRating = items.filter(
          (item) => item[source]?.users_rating != null,
        );

        expect(itemsWithRating.length).toBeGreaterThan(0);

        itemsWithRating.forEach((item) => {
          expect(typeof item[source].users_rating).toBe("number");
          expect(typeof item[source].users_rating_count).toBe("number");
          expect(item[source]).toHaveProperty("popularity");
        });
      });

      items.forEach((item) => {
        expect(typeof item.ratings_average).toBe("number");

        expectRatingKeys(item, requestedRatingKeys);
      });
    },
  },

  title_variants_should_include_at_least_one_french_character: {
    query: `?item_type=movie,tvshow&is_active=true,false&append_to_response=title_variants&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const potentialFrenchPattern = /[àâæçéèêëîïôœùûüÿ]/i;
      const matchingTitleVariantsCount = items
        .map((item) => item.title_variants?.fr)
        .filter(
          (titleVariant) =>
            titleVariant && potentialFrenchPattern.test(titleVariant),
        ).length;

      expect(matchingTitleVariantsCount).toBeGreaterThan(0);
    },
  },

  certification_should_not_include_tous_public_by_default: {
    query: `?item_type=movie,tvshow&is_active=true,false&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const matchingCertificationsCount = items.filter(
        (item) => item.certification?.trim() === "Tous publics",
      ).length;

      expect(matchingCertificationsCount).toBe(0);
    },
  },

  certification_variants_should_include_tous_public: {
    query: `?item_type=movie,tvshow&is_active=true,false&append_to_response=certification_variants&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const matchingCertificationVariantsCount = items
        .map((item) => item.certification_variants?.fr)
        .filter(
          (certificationVariant) =>
            certificationVariant?.trim() === "Tous publics",
        ).length;

      expect(matchingCertificationVariantsCount).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );
    },
  },

  parents_guide_should_return_categories_array: {
    query: `?item_type=movie,tvshow&is_active=true,false&append_to_response=parents_guide&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const itemsWithParentsGuide = items.filter(
        (item) =>
          typeof item.parents_guide === "object" &&
          typeof item.parents_guide?.url === "string" &&
          Array.isArray(item.parents_guide?.categories) &&
          item.parents_guide.categories.length > 0,
      );

      expect(itemsWithParentsGuide.length).toBeGreaterThan(
        config.minimumNumberOfItems.default,
      );
    },
  },

  should_limit_null_values_for_specific_keys_in_active_movies_and_tvshows: {
    query: `?item_type=movie,tvshow&is_active=true&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const result = countNullValues(items);

      expect(result.totalMovieNullCount).toBeLessThanOrEqual(
        config.maxNullValues,
      );
      expect(result.totalTVShowNullCount).toBeLessThanOrEqual(
        config.maxNullValues,
      );
    },
  },

  popularity_average_not_below_one: {
    query: `?item_type=movie,tvshow&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      items.forEach((item) => {
        expect(item.popularity_average).toBeGreaterThanOrEqual(1);
      });

      for (let i = 1; i < items.length; i++) {
        expect(items[i].popularity_average).toBeGreaterThanOrEqual(
          items[i - 1].popularity_average,
        );
      }
    },
  },

  items_with_no_minimum_ratings: {
    query: `?item_type=movie,tvshow&is_active=true,false&minimum_ratings=0&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item.ratings_average).toBeGreaterThanOrEqual(0);
        expect(items.length).toEqual(maxLimitLargeDocuments);
      }),
  },

  all_keys_are_lowercase: {
    query: `?item_type=movie,tvshow&is_active=true&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) =>
      items.forEach((item) => {
        for (let key in item) {
          expect(key).toEqual(key.toLowerCase());
        }
      }),
  },

  unique_trakt_ids_movie_and_tvshow: {
    query: `?item_type=movie,tvshow&is_active=true,false&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const occurrences = items.reduce((acc, item) => {
        if (item.trakt?.id && item.trakt.id !== "berlin-2023") {
          acc[item.trakt.id] = (acc[item.trakt.id] || 0) + 1;
        }
        return acc;
      }, {});

      const duplicates = Object.entries(occurrences)
        .filter(([, count]) => count > 1)
        .map(([id]) => id);

      expect(duplicates).toEqual([]);
    },
  },

  items_updated_within_last_month: {
    query: `?item_type=movie,tvshow&is_active=true&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const today = new Date();
      const dateInThePast = new Date(
        today.getTime() - 30 * 24 * 60 * 60 * 1000,
      );

      items.forEach((item) => {
        expect(item).toHaveProperty("updated_at");
        let itemDate = new Date(item.updated_at);
        expect(itemDate.getTime()).toBeGreaterThanOrEqual(
          dateInThePast.getTime(),
        );
      });
    },
  },

  should_return_correct_episodes_details_values: {
    query: `?item_type=movie,tvshow&append_to_response=episodes_details&limit=${maxLimitLargeDocuments}&episodes_append_to_response=release_date`,
    expectedResult: (items) => {
      items.forEach((item) => {
        if (item.episodes_details) {
          if (item.item_type === "movie") {
            expect(item.episodes_details).toBeNull();
          } else {
            let lastSeasonNumber = null;
            let lastEpisodeNumber = null;
            item.episodes_details.forEach((episode) => {
              if (episode.season && episode.episode) {
                const currentSeasonNumber = Number(episode.season);
                const currentEpisodeNumber = Number(episode.episode);

                if (lastSeasonNumber !== null && lastEpisodeNumber !== null) {
                  expect(
                    currentSeasonNumber > lastSeasonNumber ||
                      (currentSeasonNumber === lastSeasonNumber &&
                        currentEpisodeNumber > lastEpisodeNumber),
                  ).toBe(true);
                }

                lastSeasonNumber = currentSeasonNumber;
                lastEpisodeNumber = currentEpisodeNumber;

                if (
                  episode.release_date &&
                  formatDate(episode.release_date) >= formatDate(new Date())
                ) {
                  expect(episode.users_rating).toBeNull();
                }
              }
            });
          }
        }
      });
    },
  },

  should_sort_by_imdb_top_ranking_ascending: {
    query: `?item_type=movie,tvshow&is_active=true,false&popularity_filters=allocine_popularity,imdb_popularity,tmdb_popularity,trakt_popularity&sort_by=top_ranking&order=asc&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      let previousRanking = null;
      let smallestRanking = Infinity;

      items.forEach((item) => {
        expect(item.imdb).toBeDefined();
        expect(typeof item.imdb.top_ranking).toBe("number");
        expect(item.imdb.top_ranking).toBeGreaterThan(0);

        smallestRanking = Math.min(smallestRanking, item.imdb.top_ranking);

        if (previousRanking) {
          expect(item.imdb.top_ranking).toBeGreaterThanOrEqual(previousRanking);
        }

        previousRanking = item.imdb.top_ranking;
      });

      expect(items[0].imdb.top_ranking).toBe(smallestRanking);
    },
  },

  should_sort_by_imdb_top_ranking_descending: {
    query: `?item_type=movie,tvshow&is_active=true,false&popularity_filters=allocine_popularity,imdb_popularity,tmdb_popularity,trakt_popularity&sort_by=top_ranking&order=desc&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      let previousRanking = null;
      let largestRanking = -Infinity;

      items.forEach((item) => {
        expect(item.imdb).toBeDefined();
        expect(typeof item.imdb.top_ranking).toBe("number");
        expect(item.imdb.top_ranking).toBeGreaterThan(0);

        largestRanking = Math.max(largestRanking, item.imdb.top_ranking);

        if (previousRanking) {
          expect(item.imdb.top_ranking).toBeLessThanOrEqual(previousRanking);
        }

        previousRanking = item.imdb.top_ranking;
      });

      expect(items[0].imdb.top_ranking).toBe(largestRanking);
    },
  },

  should_keep_popularity_order_when_top_ranking_ties: {
    query: `?item_type=movie,tvshow&is_active=true,false&popularity_filters=allocine_popularity,imdb_popularity,tmdb_popularity,trakt_popularity&sort_by=top_ranking&order=asc&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      let previousPopularity = null;
      let previousTopRanking = null;

      items.forEach((item) => {
        expect(item.imdb).toBeDefined();
        expect(typeof item.imdb.top_ranking).toBe("number");
        expect(item.imdb.top_ranking).toBeGreaterThan(0);

        const popularity = item.popularity_average;

        if (
          previousTopRanking &&
          item.imdb.top_ranking === previousTopRanking &&
          popularity &&
          previousPopularity
        ) {
          expect(popularity).toBeGreaterThanOrEqual(previousPopularity);
        }

        previousPopularity = popularity;
        previousTopRanking = item.imdb.top_ranking;
      });
    },
  },

  should_sort_by_average_rating_with_order_only: {
    query: "?item_type=movie,tvshow&order=asc&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      for (let index = 1; index < items.length; index++) {
        expect(items[index].ratings_average).toBeGreaterThanOrEqual(
          items[index - 1].ratings_average,
        );
      }
    },
  },

  should_sort_by_average_popularity_with_order_only: {
    query: "?item_type=movie,tvshow&popularity_filters=all&order=desc&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      for (let index = 1; index < items.length; index++) {
        expect(items[index].popularity_average).toBeLessThanOrEqual(
          items[index - 1].popularity_average,
        );
      }
    },
  },

  should_sort_by_average_rating_ascending: {
    query: "?item_type=movie,tvshow&sort_by=ratings&order=asc&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      for (let index = 1; index < items.length; index++) {
        expect(items[index].ratings_average).toBeGreaterThanOrEqual(
          items[index - 1].ratings_average,
        );
      }
    },
  },

  should_sort_by_average_rating_descending: {
    query: "?item_type=movie,tvshow&sort_by=ratings&order=desc&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      for (let index = 1; index < items.length; index++) {
        expect(items[index].ratings_average).toBeLessThanOrEqual(
          items[index - 1].ratings_average,
        );
      }
    },
  },

  should_sort_by_average_popularity_ascending: {
    query:
      "?item_type=movie,tvshow&popularity_filters=all&sort_by=popularity&order=asc&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      expect(typeof items[0].popularity_average).toBe("number");
      for (let index = 1; index < items.length; index++) {
        expect(items[index].popularity_average).toBeGreaterThanOrEqual(
          items[index - 1].popularity_average,
        );
      }
    },
  },

  should_sort_by_average_popularity_descending: {
    query:
      "?item_type=movie,tvshow&popularity_filters=all&sort_by=popularity&order=desc&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      expect(typeof items[0].popularity_average).toBe("number");
      for (let index = 1; index < items.length; index++) {
        expect(items[index].popularity_average).toBeLessThanOrEqual(
          items[index - 1].popularity_average,
        );
      }
    },
  },

  should_default_to_descending_average_rating: {
    query: "?item_type=movie,tvshow&sort_by=ratings&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      for (let index = 1; index < items.length; index++) {
        expect(items[index].ratings_average).toBeLessThanOrEqual(
          items[index - 1].ratings_average,
        );
      }
    },
  },

  should_default_to_ascending_average_popularity: {
    query: "?item_type=movie,tvshow&sort_by=popularity&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      for (let index = 1; index < items.length; index++) {
        expect(items[index].popularity_average).toBeGreaterThanOrEqual(
          items[index - 1].popularity_average,
        );
      }
    },
  },

  should_default_to_ascending_top_ranking: {
    query: "?item_type=movie,tvshow&sort_by=top_ranking&limit=20",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(1);
      for (let index = 1; index < items.length; index++) {
        expect(items[index].imdb.top_ranking).toBeGreaterThanOrEqual(
          items[index - 1].imdb.top_ranking,
        );
      }
    },
  },

  minimum_users_rating_count_should_not_influence_movie_tvshow_results: {
    query:
      "?item_type=movie,tvshow&is_active=true,false&append_to_response=episodes_details&limit=20&minimum_users_rating_count=5000",
    expectedResult: (items) => {
      const tvshowItems = items.filter((item) => item.item_type === "tvshow");
      const episodeUsersRatingCounts = tvshowItems.flatMap((item) =>
        Array.isArray(item.episodes_details)
          ? item.episodes_details
              .map((episode) => episode.users_rating_count)
              .filter((count) => typeof count === "number")
          : [],
      );

      expect(tvshowItems.length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.softDefault,
      );
      expect(episodeUsersRatingCounts.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );
      expect(
        episodeUsersRatingCounts.some((count) => count < 5000),
      ).toBeTruthy();
    },
  },
};

/**
 * Tests the What's on? API by iterating through the params object and running each test case.
 * @returns None
 */
describe("What's on? API tests", () => {
  if (!removeLogs) {
    console.log(`Testing on ${baseURL}`);
  }

  Object.entries(params).forEach(
    ([name, { query, expectedResult, skipRemote }]) => {
      async function fetchItemsData() {
        const apiCall = `${baseURL}${query}${query ? "&" : "?"}api_key=${config.internalApiKey}`;

        if (!removeLogs) {
          console.log("Test name:", name);
          console.log(`Calling: ${apiCall}`);

          console.time("axiosCallInTest");
        }

        const response = await axios.get(apiCall, {
          validateStatus: (status) => status < 500,
        });
        console.timeEnd("axiosCallInTest");

        const data = response.data;
        const items = query.startsWith("/") ? data : data.results;

        await expectedResult(items, response);
      }

      (isRemoteSource && skipRemote ? test.skip : test)(
        name,
        async () => {
          await fetchItemsData();
        },
        config.timeout,
      );
    },
  );

  test(
    "api_response_time_should_be_within_an_acceptable_range_on_important_limit",
    async () => {
      const start = new Date().valueOf();
      const apiCall = `${baseURL}?item_type=movie,tvshow&limit=${maxLimitLargeDocuments}&api_key=${config.internalApiKey}`;

      if (!removeLogs) {
        console.log(`Calling: ${apiCall}`);
      }

      await axios.get(apiCall);
      const end = new Date().valueOf();
      expect(end - start).toBeLessThan(config.maxResponseTime);
    },
    config.timeout,
  );
});
