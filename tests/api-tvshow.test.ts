require("dotenv").config();

const axios = require("axios");

const { config } = require("../src/config");
const {
  expectIdRatingConsistency,
  expectImdbId,
  expectNumericIdOrNumericString,
  expectPositiveInteger,
  expectSlugLikeId,
} = require("./utils/idExpectations");
const { formatDate } = require("../src/utils/formatDate");
const { withErrorContext } = require("./utils/withErrorContext");

const isRemoteSource = process.env.SOURCE === "remote";
const baseURL = isRemoteSource ? config.baseURLRemote : config.baseURLLocal;
const maxLimit = config.maxLimit;
const maxLimitLargeDocuments = config.maxLimitLargeDocuments;
const removeLogs = process.env.REMOVE_LOGS === "true";

/**
 * Validates properties and metrics of a list of items against predefined expectations.
 * The function checks for the presence and validity of certain properties based on item status and type.
 *
 * @param {Array<Object>} items - An array of objects representing the items to be validated. Each object
 *     should contain properties like `is_active`, `item_type`, `title`, `release_date`, and various
 *     ratings from different platforms (e.g., IMDb, AlloCiné, etc.).
 * @returns {void}
 * @throws {Error} If an item fails validation.
 */
function checkItemProperties(items) {
  return items.forEach((item) => {
    /* Common */
    config.keysToCheck.forEach((key) => {
      expect(item).toHaveProperty(key);
      expect(typeof item[key]).not.toBe("undefined");
    });
    expect(item.id).toBeGreaterThan(0);
    expect(
      items.filter((item) => item.original_title).length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    if (item.is_active === true) {
      expect(
        items.filter((item) => item.certification_variants?.fr).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter((item) => item.image_variants?.fr).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter((item) => item.title_variants?.fr).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    }
    expect(item.image).not.toBeNull();
    expect(item.image).toMatch(
      /^https:\/\/.*\.(jpg|jpeg|png|gif|jfif)(\?[a-zA-Z0-9=&]*)?$/i,
    );
    expect(
      items.filter((item) => typeof item.release_date === "string").length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    expect(items.filter((item) => item.tagline).length).toBeGreaterThanOrEqual(
      config.minimumNumberOfItems.default,
    );
    expect(
      items.filter((item) => item.production_companies).length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    expect(
      items.filter((item) => typeof item.is_adult === "boolean").length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    expect(
      items.filter((item) => typeof item.runtime === "number").length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);

    if (item.item_type === "movie") {
      expect(
        items.filter(
          (item) => item.platforms_links && item.platforms_links.length > 0,
        ).length,
      ).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.platformsLinksMovies,
      );
    } else {
      if (item.is_active === true) {
        expect(
          items.filter((item) => item.next_episode).length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.nextEpisodes);
      }
      expect(
        items.filter((item) => item.networks).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    }

    if (item.is_active === true) {
      expect(Object.keys(item).length).toEqual(config.keysToCheck.length);
    }

    expect(items.filter((item) => item.is_active).length).toBeLessThanOrEqual(
      config.maximumIsActiveItems,
    );

    expect(item).not.toHaveProperty("_id");

    expect(item.id).not.toBeNull();
    expectPositiveInteger(item.id);

    expect(["movie", "tvshow"]).toContain(item.item_type);

    expect(typeof item.title).toBe("string");

    if (item.is_active === true) {
      expect(
        items.filter((item) => item.composers && item.composers.length > 0)
          .length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.softDefault);

      expect(
        items.filter((item) => item.directors && item.directors.length > 0)
          .length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    }

    expect(
      items.filter((item) => item.genres && item.genres.length > 0).length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);

    item.release_date !== null
      ? expect(!isNaN(new Date(item.release_date).getTime())).toBe(true)
      : null;

    expect(item.ratings_average).toBeGreaterThan(0);

    if (item.is_adult !== null) {
      expect(typeof item.is_adult).toBe("boolean");
    }
    if (item.runtime !== null) {
      expect(typeof item.runtime).toBe("number");
      expect(item.runtime).toBeGreaterThan(0);
    }

    if (item.item_type === "tvshow") {
      expect(
        items.filter(
          (item) => item.platforms_links && item.platforms_links.length > 0,
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter((item) => item.episodes_details).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        item.episodes_details === null ||
          (Array.isArray(item.episodes_details) &&
            item.episodes_details.every((ep) => ep !== null)),
      ).toBe(true);
      expect(
        items.filter((item) => item.last_episode).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter((item) => item.highest_episode).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter((item) => item.lowest_episode).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(config.allowedTvshowStatuses).toContain(item.status);
      if (item.platforms_links) {
        expect(
          item.platforms_links.filter((link) =>
            link.link_url.startsWith("https"),
          ).length,
        ).toBe(item.platforms_links.length);
        item.platforms_links.forEach((platform_link) => {
          expect(platform_link.name.includes("Regarder")).toBeFalsy();
        });
      }
    }

    if (item.item_type !== "tvshow") {
      expect(item.episodes_details).toBeNull();
      expect(item.highest_episode).toBeNull();
      expect(item.last_episode).toBeNull();
      expect(item.lowest_episode).toBeNull();
      expect(item.networks).toBeNull();
      expect(item.next_episode).toBeNull();
      expect(item.seasons_number).toBeNull();
      expect(item.status).toBeNull();
    } else if (item.is_active === true) {
      expect(item.seasons_number).not.toBeNull();
      expect(item.seasons_number).toBeGreaterThan(0);
      expect(config.allowedTvshowStatuses).toContain(item.status);
    }

    if (item.metacritic) {
      expect(typeof item.metacritic.must_see).toBe("boolean");
    }

    item.trailer
      ? expect(item.trailer).toMatch(
          /^(https:\/\/(fr\.vid\.web\.acsta\.net.*\.mp4|www\.youtube\.com\/embed.*|(?:www\.)?youtube\.com\/watch\?v=[A-Za-z0-9_-]+(?:&.*)?|www\.dailymotion\.com\/embed.*))$/,
        )
      : null;
    expect(items.filter((item) => item.trailer).length).toBeGreaterThanOrEqual(
      config.minimumNumberOfItems.trailer,
    );

    item.item_type === "tvshow" &&
    item.episodes_details &&
    item.episodes_details.length > 0 &&
    item.episodes_details[0]
      ? expect(
          items.filter(
            (item) =>
              item.episodes_details &&
              item.episodes_details.length > 0 &&
              item.episodes_details[0] &&
              typeof item.episodes_details[0].season === "number" &&
              typeof item.episodes_details[0].episode === "number" &&
              typeof item.episodes_details[0].title === "string" &&
              typeof item.episodes_details[0].id === "string" &&
              typeof item.episodes_details[0].url === "string" &&
              typeof item.episodes_details[0].users_rating === "number",
          ).length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default)
      : null;

    if (Array.isArray(item.episodes_details)) {
      item.episodes_details.forEach((episode) => {
        if (episode.id) {
          expectImdbId(episode.id);
        }
        expectIdRatingConsistency(episode, ["users_rating"]);
      });
    }

    const releaseDatePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    item.last_episode && item.last_episode.release_date
      ? expect(item.last_episode.release_date).toMatch(releaseDatePattern)
      : null;
    item.last_episode
      ? [
          "season",
          "episode",
          "episode_type",
          "title",
          "description",
          "id",
          "url",
          "release_date",
          "users_rating",
        ].forEach((key) => {
          expect(item.last_episode[key]).toBeDefined();
          expect(item.last_episode[key]).not.toBe("");

          if (["season", "episode", "title", "id", "url"].includes(key)) {
            expect(item.last_episode[key]).not.toBeNull();
          }
        })
      : null;
    if (item.last_episode?.id) {
      expectImdbId(item.last_episode.id);
    }
    expectIdRatingConsistency(item.last_episode, ["users_rating"]);

    item.next_episode
      ? [
          "season",
          "episode",
          "episode_type",
          "title",
          "description",
          "id",
          "url",
          "release_date",
          "users_rating",
        ].forEach((key) => {
          expect(item.next_episode[key]).toBeDefined();
          expect(item.next_episode[key]).not.toBe("");

          if (
            [
              "season",
              "episode",
              "title",
              "id",
              "url",
              "release_date",
            ].includes(key)
          ) {
            expect(item.next_episode[key]).not.toBeNull();
          }
        })
      : null;
    if (item.next_episode?.id) {
      expectImdbId(item.next_episode.id);
    }
    expectIdRatingConsistency(item.next_episode, ["users_rating"]);

    if (item.highest_episode?.id) {
      expectImdbId(item.highest_episode.id);
    }
    expectIdRatingConsistency(item.highest_episode, ["users_rating"]);

    if (item.lowest_episode?.id) {
      expectImdbId(item.lowest_episode.id);
    }
    expectIdRatingConsistency(item.lowest_episode, ["users_rating"]);

    /* Popularity */
    item.is_active === true
      ? expect(
          items.filter((item) => item.allocine?.popularity).length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.popularity)
      : null;
    item.is_active === true
      ? expect(
          items.filter((item) => item.imdb?.popularity).length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.popularity)
      : null;
    item.is_active === true
      ? expect(
          items.filter((item) => item.tmdb?.popularity).length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.popularity)
      : null;

    item.is_active === true
      ? expect(
          items.filter((item) => item.trakt?.popularity).length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.popularity)
      : null;

    /* AlloCiné */
    if (item.allocine) {
      expect(item.allocine).not.toBeNull();
      expect(item.allocine.id).not.toBeNull();
      expectPositiveInteger(item.allocine.id);
      expect(typeof item.allocine.url).toBe("string");
      expect(Object.keys(item.allocine).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.allocine,
      );
      if (item.allocine.users_rating) {
        expectIdRatingConsistency(item.allocine, ["users_rating"]);
      }
      if (item.allocine.critics_rating) {
        expectIdRatingConsistency(item.allocine, ["critics_rating"]);
      }
    }
    expect(
      items.filter((item) => typeof item.allocine?.users_rating === "number")
        .length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    expect(
      items.filter(
        (item) => typeof item.allocine?.users_rating_count === "number",
      ).length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    if (item.is_active === true) {
      expect(
        items.filter(
          (item) => typeof item.allocine?.critics_rating === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) => typeof item.allocine?.critics_rating_count === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter((item) => item.allocine?.critics_rating_details).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) =>
            item.allocine?.critics_rating_details &&
            typeof item.allocine?.critics_rating_details[0].critic_name ===
              "string" &&
            typeof item.allocine?.critics_rating_details[0].critic_rating ===
              "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    }

    item.allocine?.critics_rating_count && item.allocine?.critics_rating_details
      ? expect(item.allocine.critics_rating_count).toEqual(
          item.allocine.critics_rating_details.length,
        )
      : null;
    expect(
      items.filter(
        (item) =>
          item.allocine &&
          !item.allocine?.users_rating &&
          !item.allocine?.critics_rating &&
          typeof item.imdb?.users_rating !== "number",
      ).length,
    ).toBe(0);
    if (item.allocine?.users_rating) {
      expect(item.allocine.users_rating_count).toBeGreaterThan(0);
    }
    if (item.allocine?.critics_rating) {
      expect(item.allocine.critics_rating_count).toBeGreaterThan(0);
    }

    /* IMDb */
    if (typeof item.imdb?.top_ranking === "number") {
      expect(item.imdb.top_ranking).toBeGreaterThan(0);
    }
    if (item.imdb) {
      expect(item.imdb).not.toBeNull();
      expect(item.imdb.id).not.toBeNull();
      expectImdbId(item.imdb.id);
      expect(typeof item.imdb.url).toBe("string");
      expect(Object.keys(item.imdb).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.imdb,
      );
      expectIdRatingConsistency(item.imdb, ["users_rating"]);
    }
    expect(
      items.filter((item) => typeof item.imdb?.users_rating === "number")
        .length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    expect(
      items.filter((item) => typeof item.imdb?.users_rating_count === "number")
        .length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    expect(
      items.filter((item) => item.imdb && !item.imdb?.users_rating).length,
    ).toBe(0);
    if (item.imdb?.users_rating) {
      expect(item.imdb.users_rating_count).toBeGreaterThan(0);
    }

    if (item.is_active === true) {
      expect(items.filter((item) => item.awards).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.default,
      );

      expect(
        items.filter((item) => Array.isArray(item.countries_of_origin)).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    }

    if (item.awards) {
      try {
        expect(item.awards.total.wins).toBeGreaterThanOrEqual(0);
        expect(item.awards.total.nominations).toBeGreaterThan(0);

        if (item.awards.top) {
          expect(typeof item.awards.top.name).toBe("string");
          expect(item.awards.top.wins).toBeGreaterThanOrEqual(0);
          expect(item.awards.top.nominations).toBeGreaterThan(0);
        }
      } catch (error) {
        if (error instanceof Error) {
          error.message = `[IMDb id: ${item.imdb?.id ?? "unknown"}] ${error.message}`;
        }
        throw error;
      }
    }

    if (item.countries_of_origin) {
      expect(Array.isArray(item.countries_of_origin)).toBe(true);
      item.countries_of_origin.forEach((c) => expect(typeof c).toBe("string"));
    }

    expect(
      items.filter((item) => typeof item.certification === "string").length,
    ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);

    /* BetaSeries */
    if (item.betaseries) {
      expect(item.betaseries.id).not.toBeNull();
      expectSlugLikeId(item.betaseries.id);
      expect(typeof item.betaseries.url).toBe("string");
      expect(Object.keys(item.betaseries).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.betaseries,
      );
      expectIdRatingConsistency(item.betaseries, ["users_rating"]);
      expect(
        items.filter(
          (item) => typeof item.betaseries?.users_rating === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      if (item.is_active === true) {
        expect(
          items.filter(
            (item) => item.betaseries && !item.betaseries?.users_rating,
          ).length,
        ).toBe(0);
        if (item.betaseries.users_rating) {
          expect(item.betaseries.users_rating_count).toBeGreaterThan(0);
        }
      }
    }
    item.is_active === true
      ? expect(
          items.filter(
            (item) => typeof item.betaseries?.users_rating_count === "number",
          ).length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default)
      : null;

    /* Metacritic */
    if (item.metacritic) {
      expect(item.metacritic.id).not.toBeNull();
      expectSlugLikeId(item.metacritic.id);
      expect(typeof item.metacritic.url).toBe("string");
      expect(Object.keys(item.metacritic).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.metacritic,
      );
      expectIdRatingConsistency(item.metacritic, [
        "users_rating",
        "critics_rating",
      ]);
      expect(
        items.filter(
          (item) => typeof item.metacritic?.users_rating === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      if (item.is_active === true) {
        expect(
          items.filter(
            (item) =>
              item.metacritic &&
              !item.metacritic?.users_rating &&
              !item.metacritic?.critics_rating,
          ).length,
        ).toBe(0);
        if (item.metacritic.users_rating) {
          expect(item.metacritic.users_rating_count).toBeGreaterThan(0);
        }
        if (item.metacritic.critics_rating) {
          expect(item.metacritic.critics_rating_count).toBeGreaterThan(0);
        }
      }
    }
    if (item.metacritic?.must_see === true) {
      expect(item.metacritic.critics_rating).toBeGreaterThanOrEqual(80);
      expect(item.metacritic.critics_rating_count).toBeGreaterThanOrEqual(15);
    }
    if (item.is_active === true) {
      expect(
        items.filter(
          (item) => typeof item.metacritic?.users_rating_count === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) => typeof item.metacritic?.critics_rating === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) => typeof item.metacritic?.critics_rating_count === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter((item) => item.metacritic?.must_see === true).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.mustSee);
    }

    /* Rotten Tomatoes */
    if (item.rotten_tomatoes) {
      expect(item.rotten_tomatoes.id).not.toBeNull();
      expectSlugLikeId(item.rotten_tomatoes.id);
      expect(typeof item.rotten_tomatoes.url).toBe("string");
      expect(Object.keys(item.rotten_tomatoes).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.rottenTomatoes,
      );
      expectIdRatingConsistency(item.rotten_tomatoes, [
        "users_rating",
        "critics_rating",
      ]);
      expect(
        items.filter(
          (item) => typeof item.rotten_tomatoes?.users_rating === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) => typeof item.rotten_tomatoes?.critics_rating === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      if (item.is_active === true) {
        expect(
          items.filter(
            (item) =>
              item.rotten_tomatoes &&
              !item.rotten_tomatoes?.users_rating &&
              !item.rotten_tomatoes?.critics_rating,
          ).length,
        ).toBe(0);
        if (item.rotten_tomatoes.critics_rating) {
          expect(item.rotten_tomatoes.critics_rating_count).toBeGreaterThan(0);
        }
      }
    }
    if (item.is_active === true) {
      expect(
        items.filter(
          (item) =>
            typeof item.rotten_tomatoes?.critics_rating_count === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) =>
            typeof item.rotten_tomatoes?.critics_rating_liked_count ===
            "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) =>
            typeof item.rotten_tomatoes?.critics_rating_not_liked_count ===
            "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      if (item.rotten_tomatoes?.critics_rating_count) {
        expect(item.rotten_tomatoes.critics_rating_count).toBe(
          item.rotten_tomatoes.critics_rating_liked_count +
            item.rotten_tomatoes.critics_rating_not_liked_count,
        );
      }
      if (item.item_type === "movie") {
        expect(
          items.filter((item) => item.rotten_tomatoes?.users_certified === true)
            .length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.mustSee);
        expect(
          items.filter(
            (item) => item.rotten_tomatoes?.critics_certified === true,
          ).length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.mustSee);
      }
    }

    /* Letterboxd */
    if (item.letterboxd) {
      expect(item.letterboxd.id).not.toBeNull();
      expectSlugLikeId(item.letterboxd.id);
      expect(typeof item.letterboxd.url).toBe("string");
      expect(Object.keys(item.letterboxd).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.letterboxd,
      );
      expectIdRatingConsistency(item.letterboxd, ["users_rating"]);
      if (item.is_active === true) {
        expect(
          items.filter(
            (item) => item.letterboxd && !item.letterboxd?.users_rating,
          ).length,
        ).toBe(0);
        if (item.letterboxd.users_rating) {
          expect(item.letterboxd.users_rating_count).toBeGreaterThan(0);
        }
      }
    }
    if (item.is_active === true && item.item_type === "movie") {
      expect(
        items.filter(
          (item) => typeof item.letterboxd?.users_rating === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) => typeof item.letterboxd?.users_rating_count === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    }
    item.item_type === "tvshow" ? expect(item.letterboxd).toBeNull() : null; // No tvshows on Letterboxd (yet).

    /* SensCritique */
    if (item.senscritique) {
      expect(item.senscritique.id).not.toBeNull();
      expectNumericIdOrNumericString(item.senscritique.id);
      expect(typeof item.senscritique.url).toBe("string");
      expect(Object.keys(item.senscritique).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.senscritique,
      );
      expectIdRatingConsistency(item.senscritique, ["users_rating"]);
      if (item.is_active === true) {
        expect(
          items.filter(
            (item) => item.senscritique && !item.senscritique?.users_rating,
          ).length,
        ).toBe(0);
        if (item.senscritique.users_rating) {
          expect(item.senscritique.users_rating_count).toBeGreaterThan(0);
        }
      }
    }
    if (item.is_active === true) {
      expect(
        items.filter(
          (item) => typeof item.senscritique?.users_rating === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.senscritiqueItems);
      expect(
        items.filter(
          (item) => typeof item.senscritique?.users_rating_count === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.senscritiqueItems);
    }

    /* TMDB */
    if (item.tmdb) {
      expect(item.tmdb.id).not.toBeNull();
      expectPositiveInteger(item.tmdb.id);
      expect(typeof item.tmdb.url).toBe("string");
      expect(Object.keys(item.tmdb).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.tmdb,
      );
      expectIdRatingConsistency(item.tmdb, ["users_rating"]);
      if (item.is_active === true) {
        expect(
          items.filter((item) => item.tmdb && !item.tmdb?.users_rating).length,
        ).toBe(0);
        if (item.tmdb.users_rating) {
          expect(item.tmdb.users_rating_count).toBeGreaterThan(0);
        }
      }
    }
    if (item.is_active === true) {
      expect(
        items.filter((item) => typeof item.tmdb?.users_rating === "number")
          .length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        items.filter(
          (item) => typeof item.tmdb?.users_rating_count === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    }

    /* Trakt */
    if (item.trakt) {
      expect(item.trakt.id).not.toBeNull();
      expectSlugLikeId(item.trakt.id);
      expect(typeof item.trakt.url).toBe("string");
      expect(Object.keys(item.trakt).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.trakt,
      );
      expectIdRatingConsistency(item.trakt, ["users_rating"]);
      if (item.is_active === true) {
        expect(
          items.filter((item) => item.trakt && !item.trakt?.users_rating)
            .length,
        ).toBe(0);
        if (item.trakt.users_rating) {
          expect(item.trakt.users_rating_count).toBeGreaterThan(0);
        }
      }
    }
    if (item.is_active === true) {
      expect(
        items.filter((item) => typeof item.trakt?.users_rating === "number")
          .length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.traktItems);
      expect(
        items.filter(
          (item) => typeof item.trakt?.users_rating_count === "number",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.traktItems);
    }

    /* TV Time */
    expect(item).not.toHaveProperty("tv_time");

    /* TheTVDB */
    if (item.thetvdb) {
      expect(item.thetvdb.id).not.toBeNull();
      expectPositiveInteger(item.thetvdb.id);
      expect(typeof item.thetvdb.url).toBe("string");
      expect(Object.keys(item.thetvdb).length).toBeGreaterThanOrEqual(
        config.minimumNumberOfItems.thetvdb,
      );
      if (item.is_active === true) {
        expect(
          items.filter((item) => item.thetvdb && !item.thetvdb?.slug).length,
        ).toBe(0);
      }
    }
    item.is_active === true
      ? expect(
          items.filter((item) => typeof item.thetvdb?.slug === "string").length,
        ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default)
      : null;
    if (item.thetvdb?.slug) {
      expectSlugLikeId(item.thetvdb.slug);
    }

    /* Mojo */
    if (item.is_active === true && item.mojo) {
      expect(item.mojo).toEqual(
        expect.objectContaining({
          rank: expect.any(Number),
          url: expect.stringMatching(
            /^https:\/\/www\.boxofficemojo\.com\/title\/tt\d+\/?$/,
          ),
          lifetime_gross: expect.any(Number),
        }),
      );
      expect(Number.isInteger(item.mojo.rank)).toBe(true);
      expect(item.mojo.rank).toBeGreaterThan(0);
      expect(item.mojo.lifetime_gross).toBeGreaterThan(0);
    }
    if (item.is_active === true && item.item_type === "movie") {
      expect(
        items.filter((item) => typeof item.mojo?.lifetime_gross === "number")
          .length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.mojo);
      expect(
        items.filter((item) => item.mojo && Number.isInteger(item.mojo.rank))
          .length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.mojo);
      expect(
        items.filter(
          (entry) =>
            typeof entry.mojo?.rank === "number" && entry.mojo.rank >= 1200,
        ).length,
      ).toBeGreaterThanOrEqual(1);
    }
    item.item_type === "tvshow" ? expect(item.mojo).toBeNull() : null; // No mojo information for tvshow item type.
  });
}

/**
 * Validates that the ID of a single item in an array matches the expected value.
 *
 * @param {Array<Object>} items - An array of items, typically containing only one item, expected to be returned from the API.
 *                                The item is expected to have a `tmdb` object containing an `id` property.
 * @param {number} expectedId - The expected ID value that the single item's ID should match.
 * @returns {void}
 * @throws {Error} If the item count or ID does not match.
 */
function checkSingleItemId(items, expectedId) {
  expect(items.length).toBe(1);
  expect(items[0].tmdb.id).toBe(expectedId);
}

/**
 * An object containing various query parameters and their expected results.
 * @type {Record<string, { query: string, expectedResult: (items: any, response: any) => void | Promise<void> }>}
 */
const params = {
  page_2_with_20_items: {
    query: "?item_type=tvshow&seasons_number=1,2&page=2&limit=20",
    expectedResult: (items, response) => {
      expect(response.data).toHaveProperty("page");
      expect(response.data).toHaveProperty("total_pages");
      expect(response.data.page).toBe(2);
      expect(items).toHaveLength(20);
    },
  },

  only_tvshows: {
    query: "?item_type=tvshow",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("item_type");
        expect(item.item_type).toBe("tvshow");

        item.metacritic
          ? expect([true, false]).toContain(item.metacritic.must_see)
          : null;

        expect(item).toHaveProperty("is_adult");
        expect(item.is_adult).toBe(false);
      }),
  },

  only_adult_tvshows: {
    query: "?item_type=tvshow&is_adult=true",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.is_adult).toBe(true);
      });
    },
  },

  only_non_adult_tvshows: {
    query: "?item_type=tvshow&is_adult=false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.is_adult).toBe(false);
      });
    },
  },

  both_is_adult_values_tvshows: {
    query: "?item_type=tvshow&is_adult=true,false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect([true, false, null]).toContain(item.is_adult);
      });
    },
  },

  only_must_see_tvshows: {
    query: "?item_type=tvshow&must_see=true",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.metacritic.must_see).toBe(true);
      });
    },
  },

  only_non_must_see_tvshows: {
    query: "?item_type=tvshow&must_see=false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.metacritic.must_see).toBe(false);
      });
    },
  },

  both_must_see_values_tvshows: {
    query: "?item_type=tvshow&must_see=true,false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        if (item.metacritic === null) return;
        expect([true, false, null]).toContain(item.metacritic?.must_see);
      });
    },
  },

  only_non_users_certified_tvshows: {
    query: "?item_type=tvshow&users_certified=false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.rotten_tomatoes.users_certified).toBe(false);
      });
    },
  },

  both_users_certified_values_tvshows: {
    query: "?item_type=tvshow&users_certified=true,false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        if (item.rotten_tomatoes === null) return;
        expect([true, false, null]).toContain(
          item.rotten_tomatoes?.users_certified,
        );
      });
    },
  },

  only_non_critics_certified_tvshows: {
    query: "?item_type=tvshow&critics_certified=false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.rotten_tomatoes.critics_certified).toBe(false);
      });
    },
  },

  both_critics_certified_values_tvshows: {
    query: "?item_type=tvshow&critics_certified=true,false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        if (item.rotten_tomatoes === null) return;
        expect([true, false, null]).toContain(
          item.rotten_tomatoes?.critics_certified,
        );
      });
    },
  },

  listing_includes_unknown_critic_certification_when_both_values_requested: {
    query:
      "?item_type=tvshow&networks=The%20WB,The%20CW&seasons_number=9&release_date=from:2003-01-01,to:2003-12-31&critics_certified=true,false&limit=20",
    expectedResult: (items, response) => {
      expect(response.status).toBe(200);
      expect(items.find((item) => item.id === 269)).toHaveProperty(
        "rotten_tomatoes.critics_certified",
        null,
      );
    },
  },

  tvshows_with_le_club_label: {
    query: "?item_type=tvshow&le_club=true",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.allocine.le_club).toBe(true);
      });
    },
  },

  tvshows_without_le_club_label: {
    query: "?item_type=tvshow&le_club=false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.allocine.le_club).toBe(false);
      });
    },
  },

  both_le_club_values_tvshows: {
    query: "?item_type=tvshow&le_club=true,false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        if (item.allocine === null) return;
        expect([true, false, null]).toContain(item.allocine?.le_club);
      });
    },
  },

  tvshows_without_les_indes_label: {
    query: "?item_type=tvshow&les_indes=false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.allocine.les_indes).toBe(false);
      });
    },
  },

  both_les_indes_values_tvshows: {
    query: "?item_type=tvshow&les_indes=true,false",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        if (item.allocine === null) return;
        expect([true, false, null]).toContain(item.allocine?.les_indes);
      });
    },
  },

  tvshows_with_runtime_between_30_and_60_minutes: {
    query: "?item_type=tvshow&runtime=1800,3600",
    expectedResult: (items) => {
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      items.forEach((item) => {
        expect(item).toHaveProperty("item_type");
        expect(item.item_type).toBe("tvshow");
        expect(item).toHaveProperty("runtime");
        expect(typeof item.runtime).toBe("number");
        expect(item.runtime).toBeGreaterThanOrEqual(1800);
        expect(item.runtime).toBeLessThanOrEqual(3600);
      });
    },
  },

  only_tvshows_with_1_season: {
    query: "?item_type=tvshow&seasons_number=1",
    expectedResult: (items) => {
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      items.forEach((item) => {
        expect(item).toHaveProperty("item_type");
        expect(item.item_type).toBe("tvshow");
        expect(item).toHaveProperty("seasons_number");
        expect(item.seasons_number).toBe(1);
      });
    },
  },

  only_tvshows_with_1_and_2_seasons: {
    query: "?item_type=tvshow&seasons_number=1,2",
    expectedResult: (items) => {
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      items.forEach((item) => {
        expect(item).toHaveProperty("item_type");
        expect(item.item_type).toBe("tvshow");
        expect(item).toHaveProperty("seasons_number");
        expect(item.seasons_number).toBeLessThanOrEqual(2);
      });
    },
  },

  should_return_all_tvshows_since_max_season_number_is_included: {
    query: `?item_type=tvshow&seasons_number=1,2,3,4,5&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      const hasSeason1 = items.some((item) => item.seasons_number === 1);
      const hasManySeasons = items.some((item) => item.seasons_number > 5);

      expect(hasSeason1).toBe(true);
      expect(hasManySeasons).toBe(true);

      items.forEach((item) => {
        expect(item).toHaveProperty("item_type");
        expect(item.item_type).toBe("tvshow");
        expect(item).toHaveProperty("seasons_number");
        expect(typeof item.seasons_number).toBe("number");
      });
    },
  },

  tvshows_seasons_number_should_be_at_least_episode_season: {
    query: `?item_type=tvshow&append_to_response=last_episode,next_episode&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      items.forEach((item) => {
        if (item.seasons_number) {
          const checkSeasonNumber = (episode) => {
            expect(typeof episode.season).toBe("number");
            expect(item.seasons_number).toBeGreaterThanOrEqual(episode.season);
          };

          if (item.next_episode) {
            checkSeasonNumber(item.next_episode);
          }
          if (item.last_episode) {
            checkSeasonNumber(item.last_episode);
          }
        }
      });
    },
  },

  tvshow_last_episode_season_matches_seasons_number: {
    query: "/tvshow/1399?append_to_response=last_episode",
    expectedResult: (item) => {
      expect(item.id).toBe(1399);
      expect(item.seasons_number).toBe(8);
      expect(item.last_episode?.season).toBe(item.seasons_number);
    },
  },

  tvshow_last_episode_is_in_final_season_with_rated_episodes: {
    query: `?item_type=tvshow&is_active=true,false&append_to_response=episodes_details,last_episode&episodes_append_to_response=release_date&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const today = formatDate(new Date());
      const showsWithRatedFinalSeason = items.filter(
        (item) =>
          item.seasons_number > 0 &&
          item.episodes_details?.some(
            (episode) =>
              episode.season === item.seasons_number &&
              episode.release_date &&
              formatDate(episode.release_date) < today &&
              episode.users_rating &&
              episode.users_rating_count,
          ),
      );

      expect(showsWithRatedFinalSeason.length).toBeGreaterThan(0);
      showsWithRatedFinalSeason.forEach((item) => {
        withErrorContext(`TV show ${item.id}`, () => {
          expect(item.last_episode?.season).toBe(item.seasons_number);
        });
      });
    },
  },

  only_episodes_from_season_2: {
    query:
      "?item_type=tvshow&append_to_response=episodes_details&filtered_seasons=2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("episodes_details");
        if (Array.isArray(item.episodes_details)) {
          item.episodes_details.forEach((episode) => {
            expect(episode).toHaveProperty("season");
            expect(episode.season).toBe(2);
          });
        }
      }),
  },

  only_episodes_from_season_3_and_2: {
    query:
      "?item_type=tvshow&append_to_response=episodes_details&filtered_seasons=3,2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("episodes_details");
        if (Array.isArray(item.episodes_details)) {
          item.episodes_details.forEach((episode) => {
            expect(episode).toHaveProperty("season");
            expect([2, 3]).toContain(episode.season);
          });
        }
      }),
  },

  only_episodes_from_season_3_and_1_on_search: {
    query:
      "?imdbid=tt0903747&append_to_response=episodes_details&filtered_seasons=3,1",
    expectedResult: (items) => {
      checkSingleItemId(items, 1396);
      const item = items[0];
      expect(item).toHaveProperty("episodes_details");
      if (Array.isArray(item.episodes_details)) {
        item.episodes_details.forEach((episode) => {
          expect(episode).toHaveProperty("season");
          expect([1, 3]).toContain(episode.season);
        });
      }
    },
  },

  episodes_details_lookup_omits_optional_fields_by_default: {
    query:
      "?tmdbid=1399&item_type=tvshow&append_to_response=episodes_details&filtered_seasons=1",
    expectedResult: (items) => {
      expect(items).toHaveLength(1);
      expect(items[0].id).toBe(1399);
      expect(items[0].episodes_details.length).toBeGreaterThan(0);
      items[0].episodes_details.forEach((episode) => {
        expect(Object.keys(episode).sort()).toEqual([
          "episode",
          "id",
          "season",
          "users_rating",
          "users_rating_count",
        ]);
      });
    },
  },

  episodes_details_lookup_accepts_all_optional_fields: {
    query:
      "?tmdbid=1399&item_type=tvshow&append_to_response=episodes_details&episodes_append_to_response=title,description,url,release_date&filtered_seasons=1",
    expectedResult: (items) => {
      expect(items).toHaveLength(1);
      expect(items[0].episodes_details.length).toBeGreaterThan(0);
      items[0].episodes_details.forEach((episode) => {
        expect(episode.season).toBe(1);
        expect(Object.keys(episode).sort()).toEqual([
          "description",
          "episode",
          "id",
          "release_date",
          "season",
          "title",
          "url",
          "users_rating",
          "users_rating_count",
        ]);
      });
    },
  },

  episodes_details_path_includes_only_requested_optional_fields: {
    query:
      "/tvshow/249042?append_to_response=episodes_details&episodes_append_to_response=title",
    expectedResult: (item) => {
      expect(item.episodes_details.length).toBeGreaterThan(0);
      item.episodes_details.forEach((episode) => {
        expect(Object.keys(episode).sort()).toEqual([
          "episode",
          "id",
          "season",
          "title",
          "users_rating",
          "users_rating_count",
        ]);
      });
    },
  },

  filtered_seasons_without_append_to_response_does_not_return_episodes: {
    query: "?imdbid=tt0903747&filtered_seasons=1",
    expectedResult: (items) => {
      checkSingleItemId(items, 1396);
      expect(items[0]).not.toHaveProperty("episodes_details");
    },
  },

  only_ongoing_tvshows: {
    query: "?item_type=tvshow&status=ongoing",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("status");
        expect(item.status).toBe("Ongoing");
        expect(item.status).not.toBeNull();
      }),
  },

  ongoing_and_canceled_tvshows: {
    query: "?item_type=tvshow&is_active=true,false&status=canceled,ended",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("status");
        expect(["Canceled", "Ended"]).toContain(item.status);
      }),
  },

  status_values_accept_surrounding_whitespace: {
    query: `?item_type=tvshow&is_active=true,false&status=${encodeURIComponent(" ongoing , ended ")}`,
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(["Ongoing", "Ended"]).toContain(item.status);
      });
    },
  },

  ongoing_tvshows_with_1_and_2_seasons: {
    query: "?item_type=tvshow&status=ongoing&seasons_number=1,2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("status");
        expect(item.status).toBe("Ongoing");
        expect(item).toHaveProperty("seasons_number");
        expect(item.seasons_number).toBeLessThanOrEqual(2);
      }),
  },

  only_ongoing_tvshows_with_1_and_2_seasons_without_an_item_type: {
    query: "?status=ongoing&seasons_number=1,2",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      items.forEach((item) => {
        expect(item.item_type).toBe("tvshow");
        expect(item.status).toBe("Ongoing");
        expect(item.seasons_number).toBeLessThanOrEqual(2);
      });
    },
  },

  return_correct_tvshow_item_type_on_same_path_id: {
    query: "/tvshow/10003?",
    expectedResult: (item) => {
      expect(item.id).toBe(10003);
      expect(item.item_type).toBe("tvshow");
    },
  },

  correct_tmdb_id_returned_on_path: {
    query: "/tvshow/249042?",
    expectedResult: (item) => {
      expect(item.id).toBe(249042);
      expect(item.allocine).not.toHaveProperty("critics_rating_details");
      expect(item).not.toHaveProperty("awards");
      expect(item).not.toHaveProperty("episodes_details");
      expect(item).not.toHaveProperty("composers");
      expect(item).not.toHaveProperty("directors");
      expect(item).not.toHaveProperty("genres");
      expect(item).not.toHaveProperty("networks");
      expect(item).not.toHaveProperty("platforms_links");
      expect(item).not.toHaveProperty("production_companies");
    },
  },

  correct_tmdb_id_returned: {
    query:
      "/tvshow/249042?ratings_filters=all&append_to_response=critics_rating_details,episodes_details,highest_episode,last_episode,lowest_episode,next_episode,platforms_links,production_companies,certification_variants,image_variants,title_variants,parents_guide",
    expectedResult: (item) => {
      expect(typeof item).toBe("object");
      expect(item.id).toBe(249042);
      expect(item.ratings_average).toBeGreaterThan(0);

      expect(Array.isArray(item.allocine.critics_rating_details)).toBeTruthy();
      expect(Array.isArray(item.episodes_details)).toBeTruthy();
      expect(typeof item.last_episode).toBe("object");
      expect(typeof item.highest_episode).toBe("object");
      expect(typeof item.lowest_episode).toBe("object");
      expect(Array.isArray(item.production_companies)).toBeTruthy();
      expect(Array.isArray(item.platforms_links)).toBeTruthy();
      expect(typeof item.title).toBe("string");
      expect(typeof item.title_variants).toBe("object");
      expect(item.title_variants).toHaveProperty("fr");
      expect(typeof item.image_variants).toBe("object");
      expect(item.image_variants).toHaveProperty("fr");
      expect(typeof item.certification_variants).toBe("object");
      expect(item.certification_variants).toHaveProperty("fr");
      expect(typeof item.parents_guide).toBe("object");
      expect(typeof item.parents_guide.url).toBe("string");
      expect(Array.isArray(item.parents_guide.categories)).toBeTruthy();
    },
  },

  correct_tmdb_id_returned_without_critics_rating_details: {
    query:
      "/tvshow/249042?ratings_filters=all&append_to_response=episodes_details",
    expectedResult: (item) => {
      expect(typeof item).toBe("object");
      expect(item.id).toBe(249042);
      expect(item.ratings_average).toBeGreaterThan(0);

      expect(
        Array.isArray(item.allocine.critics_rating_details),
      ).not.toBeTruthy();
      expect(Array.isArray(item.episodes_details)).toBeTruthy();
    },
  },

  correct_tmdb_id_returned_without_episodes_details: {
    query:
      "/tvshow/249042?ratings_filters=all&append_to_response=critics_rating_details",
    expectedResult: (item) => {
      expect(typeof item).toBe("object");
      expect(item.id).toBe(249042);
      expect(item.ratings_average).toBeGreaterThan(0);

      expect(Array.isArray(item.allocine.critics_rating_details)).toBeTruthy();
      expect(Array.isArray(item.episodes_details)).not.toBeTruthy();
    },
  },

  correct_tmdb_id_returned_without_critics_rating_details_and_episodes_details:
    {
      query: "/tvshow/249042?ratings_filters=all",
      expectedResult: (item) => {
        expect(typeof item).toBe("object");
        expect(Object.keys(item).length).toEqual(
          config.keysToCheck.length - 20,
        );
        expect(item.id).toBe(249042);
        expect(item.ratings_average).toBeGreaterThan(0);

        expect(item.allocine).not.toHaveProperty("critics_rating_details");
        expect(item).not.toHaveProperty("episodes_details");
        expect(item).not.toHaveProperty("last_episode");
        expect(item).not.toHaveProperty("next_episode");
        expect(item).not.toHaveProperty("highest_episode");
        expect(item).not.toHaveProperty("lowest_episode");
        expect(item).not.toHaveProperty("composers");
        expect(item).not.toHaveProperty("directors");
        expect(item).not.toHaveProperty("genres");
        expect(item).not.toHaveProperty("networks");
        expect(item).not.toHaveProperty("platforms_links");
        expect(item).not.toHaveProperty("production_companies");
        expect(typeof item.title).toBe("string");
        expect(item).not.toHaveProperty("title_variants");
        expect(item).not.toHaveProperty("image_variants");
        expect(item).not.toHaveProperty("certification_variants");
        expect(item).not.toHaveProperty("parents_guide");
      },
    },

  correct_tmdb_id_returned_on_path_with_production_companies: {
    query: "/tvshow/249042?append_to_response=production_companies",
    expectedResult: (item) => {
      expect(item.id).toBe(249042);
      expect(item.allocine).not.toHaveProperty("critics_rating_details");
      expect(item).not.toHaveProperty("episodes_details");
      expect(item).not.toHaveProperty("composers");
      expect(item).not.toHaveProperty("directors");
      expect(item).not.toHaveProperty("genres");
      expect(item).not.toHaveProperty("networks");
      expect(item).not.toHaveProperty("platforms_links");
      expect(item).toHaveProperty("production_companies");
      expect(Array.isArray(item.production_companies)).toBe(true);
    },
  },

  correct_tmdb_id_returned_on_path_with_critics_rating_details: {
    query: "/tvshow/249042?append_to_response=critics_rating_details",
    expectedResult: (item) => {
      expect(item.id).toBe(249042);
      expect(item.allocine).toHaveProperty("critics_rating_details");
      expect(item).not.toHaveProperty("episodes_details");
      expect(item).not.toHaveProperty("composers");
      expect(item).not.toHaveProperty("directors");
      expect(item).not.toHaveProperty("genres");
      expect(item).not.toHaveProperty("networks");
      expect(item).not.toHaveProperty("platforms_links");
      expect(item).not.toHaveProperty("production_companies");
    },
  },

  correct_tmdb_id_returned_on_path_with_episodes_details: {
    query: "/tvshow/249042?append_to_response=episodes_details",
    expectedResult: (item) => {
      expect(item.id).toBe(249042);
      expect(item.allocine).not.toHaveProperty("critics_rating_details");
      expect(item).toHaveProperty("episodes_details");
      expect(item.episodes_details.length).toBeGreaterThan(0);
      item.episodes_details.forEach((episode) => {
        expect(Object.keys(episode).sort()).toEqual([
          "episode",
          "id",
          "season",
          "users_rating",
          "users_rating_count",
        ]);
      });
      expect(item).not.toHaveProperty("composers");
      expect(item).not.toHaveProperty("directors");
      expect(item).not.toHaveProperty("genres");
      expect(item).not.toHaveProperty("networks");
      expect(item).not.toHaveProperty("platforms_links");
      expect(item).not.toHaveProperty("production_companies");
    },
  },

  correct_tmdb_id_returned_on_path_with_awards: {
    query: "/tvshow/85552?append_to_response=awards",
    expectedResult: (item) => {
      expect(item.id).toBe(85552);

      expect(item.allocine).not.toHaveProperty("critics_rating_details");
      expect(item).not.toHaveProperty("episodes_details");
      expect(item).not.toHaveProperty("composers");
      expect(item).not.toHaveProperty("directors");
      expect(item).not.toHaveProperty("genres");
      expect(item).not.toHaveProperty("networks");
      expect(item).not.toHaveProperty("platforms_links");
      expect(item).not.toHaveProperty("production_companies");

      expect(item.awards.total.wins).toBeGreaterThan(0);
      expect(item.awards.total.nominations).toBeGreaterThan(0);
      expect(typeof item.awards.top.name).toBe("string");
      expect(item.awards.top.wins).toBeGreaterThan(0);
      expect(item.awards.top.nominations).toBeGreaterThan(0);
    },
  },

  tvshow_60715_should_have_many_episodes_details: {
    query:
      "/tvshow/60715?append_to_response=episodes_details,last_episode,next_episode,highest_episode,lowest_episode",
    expectedResult: (item) => {
      expect(item.id).toBe(60715);
      expect(Array.isArray(item.episodes_details)).toBe(true);
      expect(item.episodes_details.length).toBeGreaterThan(50);
    },
  },

  tvshow_episodes_have_unique_ids_titles_and_descriptions: {
    query:
      "/tvshow/39077?append_to_response=episodes_details&episodes_append_to_response=title,description",
    expectedResult: (item) => {
      expect(item.id).toBe(39077);
      const episodes = item.episodes_details;
      expect(Array.isArray(episodes)).toBe(true);
      const seasons = new Set(episodes.map(({ season }) => season));
      expect(seasons.size).toBeGreaterThan(1);

      for (const field of ["id", "title", "description"]) {
        withErrorContext(`Episode ${field}`, () => {
          const values = episodes.map((episode) => episode[field]);
          values.forEach((value) => expect(value).toMatch(/\S/));
          expect(new Set(values).size).toBe(episodes.length);
        });
      }
    },
  },

  tvshow_with_many_episodes_should_have_values_after_pagination: {
    query:
      "/tvshow/46260?append_to_response=episodes_details&episodes_append_to_response=title,description",
    expectedResult: (item) => {
      expect(item.id).toBe(46260);
      expect(Array.isArray(item.episodes_details)).toBe(true);

      const seenPerSeason = {};
      const paginatedEpisodes = item.episodes_details.filter((episode) => {
        seenPerSeason[episode.season] =
          (seenPerSeason[episode.season] || 0) + 1;
        return seenPerSeason[episode.season] > 50;
      });

      expect(paginatedEpisodes.length).toBeGreaterThan(50);
      expect(
        paginatedEpisodes.filter((episode) => typeof episode.title === "string")
          .length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
      expect(
        paginatedEpisodes.filter(
          (episode) => typeof episode.description === "string",
        ).length,
      ).toBeGreaterThanOrEqual(config.minimumNumberOfItems.default);
    },
  },

  correct_tmdb_id_returned_on_search: {
    query: "?tmdbid=249042",
    expectedResult: (items) => {
      expect(items.length).toBe(1);
      expect(items[0].id).toBe(249042);
      expect(items[0].allocine).not.toHaveProperty("critics_rating_details");
      expect(items[0]).not.toHaveProperty("episodes_details");
      expect(items[0]).not.toHaveProperty("composers");
      expect(items[0]).not.toHaveProperty("directors");
      expect(items[0]).not.toHaveProperty("genres");
      expect(items[0]).not.toHaveProperty("networks");
      expect(items[0]).not.toHaveProperty("platforms_links");
      expect(items[0]).not.toHaveProperty("production_companies");
    },
  },

  correct_tmdb_id_returned_on_search_with_append_to_response: {
    query:
      "?tmdbid=249042&append_to_response=critics_rating_details,episodes_details,production_companies,composers,directors,genres,networks,platforms_links,certification_variants,image_variants,title_variants,parents_guide",
    expectedResult: (items) => {
      expect(items.length).toBe(1);
      expect(items[0].id).toBe(249042);
      expect(items[0].allocine).toHaveProperty("critics_rating_details");
      expect(items[0]).toHaveProperty("episodes_details");
      expect(items[0]).toHaveProperty("composers");
      expect(items[0]).toHaveProperty("directors");
      expect(items[0]).toHaveProperty("genres");
      expect(items[0]).toHaveProperty("networks");
      expect(items[0]).toHaveProperty("production_companies");
      expect(Array.isArray(items[0].production_companies)).toBe(true);
      expect(items[0]).toHaveProperty("platforms_links");
      expect(Array.isArray(items[0].platforms_links)).toBe(true);
      expect(items[0]).toHaveProperty("title_variants");
      expect(items[0].title_variants).toHaveProperty("fr");
      expect(items[0]).toHaveProperty("image_variants");
      expect(items[0].image_variants).toHaveProperty("fr");
      expect(items[0]).toHaveProperty("certification_variants");
      expect(items[0].certification_variants).toHaveProperty("fr");
      expect(items[0]).toHaveProperty("parents_guide");
      expect(typeof items[0].parents_guide).toBe("object");
      expect(typeof items[0].parents_guide.url).toBe("string");
      expect(Array.isArray(items[0].parents_guide.categories)).toBeTruthy();
    },
  },

  correct_tmdb_id_returned_on_search_with_append_to_response_but_without_critics_rating_details:
    {
      query: "?tmdbid=249042&append_to_response=episodes_details",
      expectedResult: (items) => {
        expect(items.length).toBe(1);
        expect(items[0].id).toBe(249042);
        expect(items[0].allocine).not.toHaveProperty("critics_rating_details");
        expect(items[0]).toHaveProperty("episodes_details");
        expect(items[0].episodes_details.length).toBeGreaterThan(0);
        items[0].episodes_details.forEach((episode) => {
          expect(Object.keys(episode).sort()).toEqual([
            "episode",
            "id",
            "season",
            "users_rating",
            "users_rating_count",
          ]);
        });
        expect(items[0]).not.toHaveProperty("composers");
        expect(items[0]).not.toHaveProperty("directors");
        expect(items[0]).not.toHaveProperty("genres");
        expect(items[0]).not.toHaveProperty("networks");
        expect(items[0]).not.toHaveProperty("platforms_links");
        expect(items[0]).not.toHaveProperty("production_companies");
      },
    },

  titles_containing_breaking_bad_on_search: {
    query: "?title=breaking bad",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item.title.toLowerCase()).toContain("breaking bad");
      }),
  },

  ascending_popularity_average: {
    query: "?item_type=tvshow",
    expectedResult: (items) => {
      for (let i = 1; i < items.length; i++) {
        expect(items[i].popularity_average).toBeGreaterThanOrEqual(
          items[i - 1].popularity_average,
        );
      }
    },
  },

  top_popularity_items_tvshow: {
    query: "?item_type=tvshow&limit=200",
    expectedResult: (items) => {
      expect(
        items.filter(
          (item) =>
            item.allocine?.popularity >= 1 && item.allocine?.popularity <= 5,
        ).length,
      ).toBeGreaterThan(0);
      expect(
        items.filter(
          (item) => item.imdb?.popularity >= 1 && item.imdb?.popularity <= 5,
        ).length,
      ).toBeGreaterThan(0);
      expect(
        items.filter((item) => typeof item.tmdb?.popularity === "number")
          .length,
      ).toBeGreaterThan(0);
    },
  },

  correct_allocine_popularity_order: {
    query: "?item_type=tvshow&popularity_filters=allocine_popularity",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);

      for (let i = 1; i < items.length; i++) {
        expect(items[i].allocine.popularity).toBeGreaterThanOrEqual(
          items[i - 1].allocine.popularity,
        );
      }
    },
  },

  correct_imdb_popularity_order: {
    query: "?item_type=tvshow&popularity_filters=imdb_popularity",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);

      for (let i = 1; i < items.length; i++) {
        expect(items[i].imdb.popularity).toBeGreaterThanOrEqual(
          items[i - 1].imdb.popularity,
        );
      }
    },
  },

  correct_tmdb_popularity_order: {
    query: `?item_type=tvshow&popularity_filters=tmdb_popularity&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const itemsWithPopularity = items.filter(
        (item) => typeof item.tmdb?.popularity === "number",
      );
      expect(itemsWithPopularity.length).toBeGreaterThan(0);

      itemsWithPopularity.forEach((item) =>
        expect(Number.isInteger(item.tmdb.popularity)).toBe(true),
      );

      for (let i = 1; i < itemsWithPopularity.length; i++) {
        expect(itemsWithPopularity[i].tmdb.popularity).toBeGreaterThanOrEqual(
          itemsWithPopularity[i - 1].tmdb.popularity,
        );
      }
    },
  },

  correct_trakt_popularity_order: {
    query: `?item_type=tvshow&popularity_filters=trakt_popularity&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const itemsWithPopularity = items.filter(
        (item) => typeof item.trakt?.popularity === "number",
      );
      expect(itemsWithPopularity.length).toBeGreaterThan(0);

      itemsWithPopularity.forEach((item) =>
        expect(Number.isInteger(item.trakt.popularity)).toBe(true),
      );

      for (let i = 1; i < itemsWithPopularity.length; i++) {
        expect(itemsWithPopularity[i].trakt.popularity).toBeGreaterThanOrEqual(
          itemsWithPopularity[i - 1].trakt.popularity,
        );
      }
    },
  },

  correct_all_popularity_order: {
    query: `?item_type=tvshow&popularity_filters=all&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const itemsWithPopularity = items.filter(
        (item) =>
          typeof item.popularity_average === "number" &&
          Number.isFinite(item.popularity_average),
      );
      expect(itemsWithPopularity.length).toBeGreaterThan(0);

      let previousPopularity = -Infinity;

      items.forEach((item) => {
        const popularity =
          typeof item.popularity_average === "number"
            ? item.popularity_average
            : Number.POSITIVE_INFINITY;

        expect(popularity).toBeGreaterThanOrEqual(previousPopularity);
        previousPopularity = popularity;
      });
    },
  },

  correct_none_popularity_order: {
    query: "?item_type=tvshow&popularity_filters=none,imdb_popularity",
    expectedResult: (items) => {
      for (let i = 1; i < items.length; i++) {
        expect(items[i].ratings_average).toBeLessThanOrEqual(
          items[i - 1].ratings_average,
        );
      }
    },
  },

  compare_two_minimum_ratings: {
    query: "?item_type=tvshow&popularity_filters=none&minimum_ratings=3.5",
    expectedResult: async (items) => {
      const response = await axios.get(
        `${baseURL}?item_type=tvshow&popularity_filters=none&minimum_ratings=3.5,1&api_key=${config.internalApiKey}`,
      );
      const data = response.data;
      const itemsFromExtraCall = data.results;

      expect(items.length).toEqual(itemsFromExtraCall.length);

      items.forEach((item, index) => {
        expect(item).toEqual(itemsFromExtraCall[index]);
      });
    },
  },

  items_with_all_required_keys_active_tvshow: {
    query: `?item_type=tvshow&is_active=true&append_to_response=${config.appendToResponse}&limit=${maxLimitLargeDocuments}&episodes_append_to_response=title,description,url,release_date`,
    expectedResult: checkItemProperties,
  },

  items_with_all_required_keys_inactive_tvshow: {
    query: `?item_type=tvshow&is_active=false&append_to_response=${config.appendToResponse}&limit=${maxLimitLargeDocuments}&episodes_append_to_response=title,description,url,release_date`,
    expectedResult: checkItemProperties,
  },

  unique_allocine_ids_tvshow: {
    query: `?item_type=tvshow&is_active=true,false&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const ids = items
        .filter((item) => item.allocine?.id != null)
        .map((item) => item.allocine.id);
      const uniqueIds = [...new Set(ids)];
      const duplicatedIds = ids.filter(
        (id, index) => ids.indexOf(id) !== index,
      );

      withErrorContext(`duplicated AlloCiné ids: ${duplicatedIds}`, () => {
        expect(uniqueIds.length).toEqual(ids.length);
      });
    },
  },

  unique_tmdb_ids_tvshow: {
    query: `?item_type=tvshow&is_active=true,false&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const occurrences = items.reduce((acc, item) => {
        if (item.id !== 146176) {
          acc[item.id] = (acc[item.id] || 0) + 1;
        }
        return acc;
      }, {});

      const duplicates = Object.entries(occurrences)
        .filter(([, count]) => count > 1)
        .map(([id]) => Number(id));

      expect(duplicates).toEqual([]);
    },
  },

  should_return_all_platforms: {
    query: `?item_type=tvshow&is_active=true,false&platforms=${encodeURIComponent("all,Disney+")}&append_to_response=platforms_links&limit=250`,
    expectedResult: (items) => {
      expect(items.length).toBe(250);
    },
  },

  only_platforms_disney_plus: {
    query: `?item_type=tvshow&platforms=${encodeURIComponent("allWrong,Disney+")}&append_to_response=platforms_links&limit=250`,
    expectedResult: (items) => {
      expect(items.length).toBe(250);

      items.forEach((item) => {
        expect(item).toHaveProperty("platforms_links");
        expect(item.platforms_links).not.toBeNull();
        expect(
          item.platforms_links.some((platform) => platform.name === "Disney+"),
        ).toBeTruthy();
      });
    },
  },

  should_return_all_directors: {
    query:
      "?item_type=tvshow&is_active=true,false&directors=all,wrong_value&limit=250",
    expectedResult: (items) => {
      expect(items.length).toBe(250);
    },
  },

  should_return_all_genres: {
    query:
      "?item_type=tvshow&is_active=true,false&genres=all,wrong_value&limit=250",
    expectedResult: (items) => {
      expect(items.length).toBe(250);
    },
  },

  should_return_all_networks: {
    query:
      "?item_type=tvshow&is_active=true,false&networks=all,wrong_value&limit=250",
    expectedResult: (items) => {
      expect(items.length).toBe(250);
    },
  },

  should_have_limited_french_fallback_images_tvshow: {
    query: `?item_type=tvshow&is_active=true,false&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const frenchFallbackImages = items.filter((item) =>
        item.image?.startsWith("https://fr.web.img"),
      );

      expect(frenchFallbackImages.length).toBeLessThanOrEqual(3);
    },
  },

  only_genres_drama: {
    query: `?item_type=tvshow&genres=${encodeURIComponent("wrong_value,Drama")}&append_to_response=genres&limit=250`,
    expectedResult: (items) => {
      items.forEach((item) => {
        expect(item).toHaveProperty("genres");
        expect(item.genres).not.toBeNull();
        expect(item.genres.some((genre) => genre === "Drama")).toBeTruthy();
      });
    },
  },

  only_genres_by_partial_name: {
    query: "?item_type=tvshow&genres=drama&append_to_response=genres",
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(0);
      items.forEach((item) => {
        expect(
          item.genres.some((name) => name.toLowerCase().includes("drama")),
        ).toBe(true);
      });
    },
  },

  only_genres_drama_and_platforms_netflix: {
    query: `?item_type=tvshow&genres=${encodeURIComponent("Drama")}&platforms=${encodeURIComponent("Netflix")}&append_to_response=genres,platforms_links`,
    expectedResult: (items) => {
      items.forEach((item) => {
        expect(item).toHaveProperty("genres");
        expect(item).toHaveProperty("platforms_links");

        expect(item.genres).not.toBeNull();
        expect(item.platforms_links).not.toBeNull();

        expect(item.genres.some((genre) => genre === "Drama")).toBeTruthy();
        expect(
          item.platforms_links.some((platform) => platform.name === "Netflix"),
        ).toBeTruthy();
      });
    },
  },

  only_networks_hbo: {
    query: `?item_type=tvshow&networks=${encodeURIComponent("^hbo$")}&is_active=true,false&append_to_response=networks&limit=${maxLimit}`, // Added ‘HBO’ in lowercase and as a regex on purpose to ensure it works.
    expectedResult: (items) => {
      expect(items.length).not.toBe(900);

      items.forEach((item) => {
        expect(item).toHaveProperty("networks");
        expect(item.networks).not.toBeNull();
        expect(item.networks.some((network) => network === "HBO")).toBeTruthy();
      });
    },
  },

  only_production_companies_paramount_pictures: {
    query: `?item_type=tvshow&production_companies=${encodeURIComponent("^paramount pictures$")}&is_active=true,false&append_to_response=production_companies,networks&limit=${maxLimit}`, // Added ‘Paramount Pictures’ in lowercase and as a regex on purpose to ensure it works.
    expectedResult: (items) => {
      expect(items.length).not.toBe(900);

      items.forEach((item) => {
        expect(item).toHaveProperty("production_companies");
        expect(item.production_companies).not.toBeNull();
        expect(
          item.production_companies.some(
            (company) => company === "Paramount Pictures",
          ),
        ).toBeTruthy();
      });
    },
  },

  only_networks_and_production_companies_hbo: {
    query: `?item_type=tvshow&networks=${encodeURIComponent("^hbo$")}&production_companies=${encodeURIComponent("^hbo$")}&is_active=true,false&append_to_response=production_companies,networks&limit=${maxLimit}`,
    expectedResult: (items) => {
      expect(items.length).not.toBe(900);

      items.forEach((item) => {
        expect(item).toHaveProperty("networks");
        expect(item.networks).not.toBeNull();
        expect(item.networks.some((network) => network === "HBO")).toBeTruthy();

        expect(item).toHaveProperty("production_companies");
        expect(item.production_companies).not.toBeNull();
        expect(
          item.production_companies.some((company) => company === "HBO"),
        ).toBeTruthy();
      });
    },
  },

  multiple_networks_and_companies: {
    query: `?item_type=tvshow&networks=${encodeURIComponent("hbo,netflix")}&production_companies=${encodeURIComponent("universal,warner")}&is_active=true,false&append_to_response=production_companies,networks&limit=${maxLimit}`,
    expectedResult: (items) => {
      expect(items.length).not.toBe(900);

      items.forEach((item) => {
        expect(item).toHaveProperty("networks");
        expect(item.networks).not.toBeNull();

        const matchesNetwork = item.networks.some((network) => {
          const name = network.toLowerCase();
          return name.includes("hbo") || name.includes("netflix");
        });
        expect(matchesNetwork).toBeTruthy();

        expect(item).toHaveProperty("production_companies");
        expect(item.production_companies).not.toBeNull();

        const matchesCompany = item.production_companies.some((company) => {
          const name = company.toLowerCase();
          return name.includes("universal") || name.includes("warner");
        });
        expect(matchesCompany).toBeTruthy();
      });
    },
  },

  should_return_new_items_tvshow_when_filtered_by_release_date: {
    query: `?item_type=tvshow&is_active=true&release_date=everything,new&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      items.forEach((item) => {
        expect(item).toHaveProperty("release_date");

        const releaseDate = new Date(item.release_date);
        const eighteenMonthsAgo = new Date();
        eighteenMonthsAgo.setMonth(eighteenMonthsAgo.getMonth() - 18);
        expect(releaseDate).toBeInstanceOf(Date);
        expect(releaseDate).not.toBeNaN();
        expect(releaseDate.getTime()).toBeGreaterThanOrEqual(
          eighteenMonthsAgo.getTime(),
        );
      });
    },
  },

  should_filter_tvshows_within_release_date_range: {
    query: `?item_type=tvshow&is_active=true&release_date=from:2005-01-01,to:2020-12-31&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      expect(items.length).toBeGreaterThan(
        config.minimumNumberOfItems.softDefault,
      );

      const from = new Date("2005-01-01");
      const to = new Date("2020-12-31");

      items.forEach((item) => {
        expect(item).toHaveProperty("release_date");

        const releaseDate = new Date(item.release_date);

        expect(releaseDate).toBeInstanceOf(Date);
        expect(releaseDate).not.toBeNaN();
        expect(releaseDate.getTime()).toBeGreaterThanOrEqual(from.getTime());
        expect(releaseDate.getTime()).toBeLessThanOrEqual(to.getTime());
      });
    },
  },

  should_match_last_episode_details: {
    query: `?item_type=tvshow&is_active=true&append_to_response=episodes_details,last_episode&limit=${maxLimitLargeDocuments}&episodes_append_to_response=title,url,release_date`,
    expectedResult: (items) => {
      items.forEach((item) => {
        if (item.episodes_details && item.last_episode) {
          const pastEpisodes = item.episodes_details.filter(
            (ep) =>
              ep.release_date &&
              formatDate(ep.release_date) < formatDate(new Date()) &&
              ep.users_rating &&
              ep.users_rating_count,
          );

          const lastAired = pastEpisodes[pastEpisodes.length - 1];

          if (lastAired) {
            expect(lastAired.title).toBe(item.last_episode.title);
            expect(lastAired.episode).toBe(item.last_episode.episode);
            expect(lastAired.season).toBe(item.last_episode.season);
            expect(lastAired.id).toBe(item.last_episode.id);
            expect(lastAired.url).toBe(item.last_episode.url);
            expect(lastAired.users_rating).toBeGreaterThan(0);
            expect(item.last_episode.users_rating).toBeGreaterThan(0);
            expect(lastAired.users_rating_count).toBeGreaterThan(0);
            expect(item.last_episode.users_rating_count).toBeGreaterThan(0);
          }
        }
      });
    },
  },

  should_have_next_episode_greater_than_last_episode: {
    query: `?item_type=tvshow&is_active=true&append_to_response=last_episode,next_episode,episodes_details&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const today = formatDate(new Date());

      items.forEach((item) => {
        if (item.last_episode && item.next_episode) {
          if (config.imdbIdsToExclude.includes(item.imdb?.id)) {
            return;
          }

          withErrorContext(`IMDb id: ${item.imdb?.id ?? "unknown"}`, () => {
            const lastSeason = item.last_episode.season;
            const lastEpisode = item.last_episode.episode;
            const nextSeason = item.next_episode.season;
            const nextEpisode = item.next_episode.episode;

            const isSequential =
              (nextSeason === lastSeason && nextEpisode === lastEpisode + 1) ||
              (nextSeason === lastSeason + 1 &&
                (nextEpisode === 0 || nextEpisode === 1));

            expect(isSequential).toBe(true);

            const lastEpisodeIndex = item.episodes_details.findIndex(
              (episode) => episode.id === item.last_episode.id,
            );
            expect(lastEpisodeIndex).toBeGreaterThanOrEqual(0);

            const expectedNextEpisode =
              item.episodes_details[lastEpisodeIndex + 1] ?? null;

            expect(expectedNextEpisode).not.toBeNull();
            expect(expectedNextEpisode.id).toBe(item.next_episode.id);

            const lastReleaseDate = formatDate(item.last_episode.release_date);
            const nextReleaseDate = formatDate(item.next_episode.release_date);

            expect(lastReleaseDate < today).toBe(true);
            expect(nextReleaseDate >= today).toBe(true);
          });
        }
      });
    },
  },

  should_have_increasing_episode_order_if_release_dates_differ: {
    query: `?item_type=tvshow&is_active=true&append_to_response=episodes_details&limit=${maxLimitLargeDocuments}&episodes_append_to_response=release_date`,
    expectedResult: (items) => {
      items.forEach((item) => {
        if (Array.isArray(item.episodes_details)) {
          for (let i = 0; i < item.episodes_details.length - 1; i++) {
            const current = item.episodes_details[i];
            const next = item.episodes_details[i + 1];

            if (
              current.release_date &&
              next.release_date &&
              current.release_date !== next.release_date
            ) {
              if (
                current.season != null &&
                current.episode != null &&
                next.season != null &&
                next.episode != null
              ) {
                const currentSeason = Number(current.season);
                const currentEpisode = Number(current.episode);
                const nextSeason = Number(next.season);
                const nextEpisode = Number(next.episode);

                expect(
                  nextSeason > currentSeason ||
                    (nextSeason === currentSeason &&
                      nextEpisode > currentEpisode),
                ).toBe(true);
              }
            }
          }
        }
      });
    },
  },

  next_episode_release_date_should_not_be_older_than_48_hours: {
    query: `?item_type=tvshow&is_active=true&append_to_response=last_episode,next_episode&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const currentDate = new Date().getTime();
      const thresholdDate = currentDate - 48 * 60 * 60 * 1000;

      items.forEach((item) => {
        if (item.next_episode) {
          expect(item.next_episode.users_rating).toBeNull();

          if (
            item.next_episode.season !== 1 ||
            item.next_episode.episode !== 1
          ) {
            expect(item.last_episode).toBeDefined();
            expect(item.last_episode).not.toBeNull();
          }

          const releaseDate = new Date(
            item.next_episode.release_date,
          ).getTime();
          expect(!isNaN(releaseDate)).toBe(true);
          expect(releaseDate).toBeGreaterThan(thresholdDate);
        }
      });
    },
  },

  should_not_have_next_episode_when_tvshow_is_ended: {
    query: `?item_type=tvshow&status=ended&is_active=true,false&append_to_response=episodes_details,next_episode&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      items.forEach((item) => {
        expect(item).toHaveProperty("status");
        expect(item.status).toBe("Ended");
        expect(item.next_episode).toBeNull();
      });
    },
  },

  should_only_have_valid_imdb_episode_urls: {
    query: `?item_type=tvshow&is_active=true,false&append_to_response=episodes_details&limit=${maxLimitLargeDocuments}&episodes_append_to_response=url`,
    expectedResult: (items) => {
      items.forEach((item) => {
        if (Array.isArray(item.episodes_details)) {
          item.episodes_details.forEach((episode) => {
            if (episode.url) {
              expect(typeof episode.url).toBe("string");
              expect(
                /^https:\/\/www\.imdb\.com\/title\/tt\d+\/$/.test(episode.url),
              ).toBe(true);
            }
          });
        }
      });
    },
  },

  should_not_have_season_and_episode_to_null: {
    query: `?item_type=tvshow&is_active=true,false&append_to_response=episodes_details&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      expect(
        items.some(
          (item) =>
            Array.isArray(item.episodes_details) &&
            item.episodes_details.length > 0,
        ),
      ).toBe(true);
      items.forEach((item) => {
        if (Array.isArray(item.episodes_details)) {
          item.episodes_details.forEach((episode) => {
            expect(typeof episode.season).toBe("number");
            expect(typeof episode.episode).toBe("number");
          });
        }
      });
    },
  },

  should_have_highest_rated_episode_above_second_best: {
    query: `?item_type=tvshow&is_active=true,false&append_to_response=episodes_details,highest_episode&limit=${maxLimitLargeDocuments}&episodes_append_to_response=release_date`,
    expectedResult: (items) => {
      items.forEach((item) => {
        const all = item.episodes_details;
        const best = item.highest_episode;

        if (Array.isArray(all) && all.length > 1 && best) {
          const sorted = all
            .filter(
              (ep) =>
                ep.users_rating != null &&
                ep.users_rating_count != null &&
                ep.release_date,
            )
            .sort((a, b) => {
              if (b.users_rating !== a.users_rating) {
                return b.users_rating - a.users_rating;
              }
              if (b.users_rating_count !== a.users_rating_count) {
                return b.users_rating_count - a.users_rating_count;
              }
              return new Date(b.release_date) - new Date(a.release_date);
            });

          const secondBest = sorted[1];
          if (secondBest) {
            expect(best.users_rating).toBeGreaterThanOrEqual(
              secondBest.users_rating,
            );
            if (best.users_rating === secondBest.users_rating) {
              expect(best.users_rating_count).toBeGreaterThanOrEqual(
                secondBest.users_rating_count,
              );
            }
          }
        }
      });
    },
  },

  should_have_lowest_rated_episode_below_second_worst: {
    query: `?item_type=tvshow&is_active=true,false&append_to_response=episodes_details,last_episode,next_episode,highest_episode,lowest_episode&limit=${maxLimitLargeDocuments}&episodes_append_to_response=release_date`,
    expectedResult: (items) => {
      items.forEach((item) => {
        const all = item.episodes_details;
        const worst = item.lowest_episode;

        if (Array.isArray(all) && all.length > 1 && worst) {
          const sorted = all
            .filter(
              (ep) =>
                ep.users_rating != null &&
                ep.users_rating_count != null &&
                ep.release_date,
            )
            .sort((a, b) => {
              if (a.users_rating !== b.users_rating) {
                return a.users_rating - b.users_rating;
              }
              if (a.users_rating_count !== b.users_rating_count) {
                return b.users_rating_count - a.users_rating_count;
              }
              return new Date(a.release_date) - new Date(b.release_date);
            });

          const secondWorst = sorted[1];
          if (secondWorst) {
            expect(worst.users_rating).toBeLessThanOrEqual(
              secondWorst.users_rating,
            );
            if (worst.users_rating === secondWorst.users_rating) {
              expect(worst.users_rating_count).toBeGreaterThanOrEqual(
                secondWorst.users_rating_count,
              );
            }
          }
        }
      });
    },
  },

  should_have_limited_null_release_dates: {
    query: `?item_type=tvshow&is_active=true&append_to_response=episodes_details&limit=${maxLimitLargeDocuments}&episodes_append_to_response=release_date`,
    expectedResult: (items) => {
      let nullReleaseDateCount = 0;

      items.forEach((item) => {
        if (Array.isArray(item.episodes_details)) {
          item.episodes_details.forEach((episode) => {
            if (episode.release_date == null) {
              nullReleaseDateCount++;
            }
          });
        }
      });

      expect(nullReleaseDateCount).toBeLessThanOrEqual(
        config.maxNullReleaseDates,
      );
    },
  },

  only_last_and_next_episode: {
    query:
      "?item_type=tvshow&append_to_response=last_episode,next_episode&filtered_seasons=2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("last_episode");
        expect(item).toHaveProperty("next_episode");
        expect(item.allocine).not.toHaveProperty("critics_rating_details");
        expect(item).not.toHaveProperty("episodes_details");
        expect(item).not.toHaveProperty("highest_episode");
        expect(item).not.toHaveProperty("lowest_episode");
      }),
  },

  only_highest_and_lowest_episode: {
    query:
      "?item_type=tvshow&append_to_response=highest_episode,lowest_episode&filtered_seasons=2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("highest_episode");
        expect(item).toHaveProperty("lowest_episode");
        expect(item.allocine).not.toHaveProperty("critics_rating_details");
        expect(item).not.toHaveProperty("episodes_details");
        expect(item).not.toHaveProperty("next_episode");
        expect(item).not.toHaveProperty("last_episode");
      }),
  },

  only_last_episode: {
    query:
      "?item_type=tvshow&append_to_response=last_episode&filtered_seasons=2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("last_episode");
        expect(item.allocine).not.toHaveProperty("critics_rating_details");
        expect(item).not.toHaveProperty("episodes_details");
        expect(item).not.toHaveProperty("next_episode");
        expect(item).not.toHaveProperty("highest_episode");
        expect(item).not.toHaveProperty("lowest_episode");
      }),
  },

  only_next_episode: {
    query:
      "?item_type=tvshow&append_to_response=next_episode&filtered_seasons=2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("next_episode");
        expect(item.allocine).not.toHaveProperty("critics_rating_details");
        expect(item).not.toHaveProperty("episodes_details");
        expect(item).not.toHaveProperty("last_episode");
        expect(item).not.toHaveProperty("highest_episode");
        expect(item).not.toHaveProperty("lowest_episode");
      }),
  },

  only_highest_episode: {
    query:
      "?item_type=tvshow&append_to_response=highest_episode&filtered_seasons=2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("highest_episode");
        expect(item.allocine).not.toHaveProperty("critics_rating_details");
        expect(item).not.toHaveProperty("episodes_details");
        expect(item).not.toHaveProperty("next_episode");
        expect(item).not.toHaveProperty("last_episode");
        expect(item).not.toHaveProperty("lowest_episode");
      }),
  },

  only_lowest_episode: {
    query:
      "?item_type=tvshow&append_to_response=lowest_episode&filtered_seasons=2",
    expectedResult: (items) =>
      items.forEach((item) => {
        expect(item).toHaveProperty("lowest_episode");
        expect(item.allocine).not.toHaveProperty("critics_rating_details");
        expect(item).not.toHaveProperty("episodes_details");
        expect(item).not.toHaveProperty("next_episode");
        expect(item).not.toHaveProperty("last_episode");
        expect(item).not.toHaveProperty("highest_episode");
      }),
  },

  no_items_should_have_release_date_more_than_max_days_in_future: {
    query: `?item_type=tvshow&is_active=true,false&limit=${maxLimit}`,
    expectedResult: (items) => {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() + config.maxDaysInFuture);
      cutoff.setHours(23, 59, 59, 999);

      items.forEach((item) => {
        if (item.release_date !== null) {
          const releaseDate = new Date(item.release_date);
          withErrorContext(
            `item_type: ${item.item_type}, IMDb id: ${item.imdb?.id ?? "unknown"}, release_date: ${item.release_date}`,
            () => {
              expect(releaseDate.getTime()).toBeLessThanOrEqual(
                cutoff.getTime(),
              );
            },
          );
        }
      });
    },
  },

  should_have_all_items_updated_within_max_age: {
    query: `?item_type=tvshow&is_active=true&limit=${maxLimitLargeDocuments}`,
    expectedResult: (items) => {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - config.maxAgeInDays);
      items.forEach((item) => {
        withErrorContext(`IMDb id: ${item.imdb?.id ?? "unknown"}`, () => {
          expect(item).toHaveProperty("updated_at");
          const updatedAt = new Date(item.updated_at);
          expect(updatedAt.getTime()).toBeGreaterThanOrEqual(
            cutoffDate.getTime(),
          );
        });
      });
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

  Object.entries(params).forEach(([name, { query, expectedResult }]) => {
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

    test(
      name,
      async () => {
        await fetchItemsData();
      },
      config.timeout,
    );
  });
});
