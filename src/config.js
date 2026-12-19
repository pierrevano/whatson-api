require("dotenv").config({ quiet: true });

const getEnvInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) || parsed <= 0 ? fallback : parsed;
};

const baseURL = {
  allocine: "https://www.allocine.fr",
  assets: "https://whatson-assets.vercel.app",
  betaseries: "https://www.betaseries.com",
  betaseriesAPI: "https://api.betaseries.com",
  dailymotion: "https://www.dailymotion.com/embed/video/",
  imdb: "https://www.imdb.com",
  imdbGraphql: "https://graphql.imdb.com/",
  letterboxd: "https://letterboxd.com",
  metacritic: "https://www.metacritic.com",
  mojo: "https://www.boxofficemojo.com",
  render: "https://status.render.com",
  rottenTomatoes: "https://www.rottentomatoes.com",
  senscritique: "https://www.senscritique.com",
  theTvdb: "https://www.thetvdb.com",
  theTvdbAPI: "https://api4.thetvdb.com/v4",
  tmdb: "https://www.themoviedb.org",
  tmdbAPI: "https://api.themoviedb.org/3",
  trakt: "https://trakt.tv",
  traktAPI: "https://api.trakt.tv",
  vercel: "https://www.vercel-status.com",
  whatsonAPI: "https://whatson-api.onrender.com",
  whatsonAPICircleCI: "https://whatson-api-circleci.onrender.com",
};

const contactURL = "https://pierrevano.github.io";
const localPort = getEnvInt(process.env.PORT, 8081);
const requiredSponsorApiKeyMessage = `A sponsor API key is required. Please use a sponsor API key or become a $1/month sponsor for access: ${contactURL}`;

const config = {
  /* Credentials */
  betaseriesApiKey: process.env.BETASERIES_API_KEY,
  digestSecretValue: process.env.DIGEST_SECRET_VALUE,
  internalApiKey: process.env.INTERNAL_API_KEY,
  mongoDbCredentials: process.env.CREDENTIALS,
  testApiKey: process.env.TEST_API_KEY,
  theTvdbApiKey: process.env.THETVDB_API_KEY,
  tmdbApiKey: process.env.THEMOVIEDB_API_KEY,
  traktApiKey: process.env.TRAKT_API_KEY,

  /* Database settings */
  mongoDbCredentialsLastPart:
    "@cluster0.yxe57eq.mongodb.net/?retryWrites=true&w=majority",
  dbName: "whatson",
  collectionName: "data",
  collectionNameApiKey: "apikey",
  collectionNamePreferences: "preferences",
  collectionNameRateLimit: "ratelimit",
  collectionNameRequests: "requests",

  /* Rate limit settings */
  pointsAnonymous: 200,
  pointsAnonymousPerHour: 40,
  pointsFree: 1000,
  pointsFreePerHour: 200,
  pointsPerMinute: 200,
  pointsSponsor: 10000,
  contactURL,
  duration: 60, // 1 minute in seconds
  dailyDuration: 24 * 60 * 60, // 1 day in seconds
  hourlyDuration: 60 * 60, // 1 hour in seconds

  /* Global settings */
  countryIs: "https://api.country.is/",
  webhooksURL: process.env.WEBHOOKS_URL,
  appendToResponse:
    "awards,certification_variants,composers,countries_of_origin,critics_rating_details,directors,episodes_details,genres,highest_episode,image_variants,last_episode,lowest_episode,mojo,networks,next_episode,original_title,parents_guide,platforms_links,production_companies,tagline,title_variants,trailer",
  episodesAppendToResponseValues: [
    "title",
    "description",
    "url",
    "release_date",
  ],
  booleanQueryFields: [
    "rotten_tomatoes.critics_certified",
    "is_active",
    "is_adult",
    "allocine.le_club",
    "allocine.les_indes",
    "metacritic.must_see",
    "rotten_tomatoes.users_certified",
  ],
  booleanQueryValues: ["false", "true"],
  itemTypes: ["movie", "tvshow"],
  apiKeyLookupFailedMessage:
    "Unable to validate the API key. Please try again later.",
  invalidApiKeyMessage: "Invalid api_key provided. Whitespace is not allowed.",
  invalidAppendToResponseMessage:
    "Invalid append_to_response provided. Please specify one or more of 'awards', 'certification_variants', 'composers', 'countries_of_origin', 'critics_rating_details', 'directors', 'episodes_details', 'genres', 'highest_episode', 'image_variants', 'last_episode', 'lowest_episode', 'mojo', 'networks', 'next_episode', 'original_title', 'parents_guide', 'platforms_links', 'production_companies', 'tagline', 'title_variants', 'trailer'.",
  invalidBooleanMessage:
    "Invalid boolean value provided. Please specify 'true', 'false', or a combination like 'true,false' or 'false,true'.",
  invalidEndpointMessage:
    "Invalid endpoint provided. Please specify one of the allowed endpoints.",
  invalidEpisodesAppendToResponseMessage:
    "Invalid episodes_append_to_response provided. Please specify one or more of 'title', 'description', 'url', 'release_date'.",
  invalidIntegerListMinimumMessage:
    "Invalid {name} provided. Please specify only integers greater than or equal to {minimum}.",
  invalidIntegerMinimumMessage:
    "Invalid {name} provided. Please specify an integer greater than or equal to {minimum}.",
  invalidIntegerRangeMessage:
    "Invalid {name} provided. Please specify an integer between {minimum} and {maximum}.",
  invalidItemTypeMessage:
    "Invalid item type provided. Please specify 'movie', 'tvshow', or a combination like 'movie,tvshow'.",
  invalidMethodMessage:
    "Invalid method provided. Please specify one of the allowed methods.",
  invalidMinimumRatingsMessage:
    "Invalid minimum_ratings provided. Please specify only numbers.",
  invalidMinimumRatingsRangeMessage:
    "Invalid minimum_ratings provided. Please specify numbers between 0 and {maximum}.",
  invalidPageMessage:
    "Invalid page provided. Please specify an integer greater than 0.",
  invalidPopularityFiltersMessage:
    "Invalid popularity_filters provided. Please specify one or more of 'allocine_popularity', 'imdb_popularity', 'tmdb_popularity', 'trakt_popularity', 'all', 'none'.",
  invalidQueryParamsMessage:
    "Invalid query parameters provided. Please specify supported parameter names.",
  invalidQueryValuesMessage:
    "Invalid query parameters provided. Please specify single string values.",
  invalidRatingsFiltersMessage:
    "Invalid ratings_filters provided. Please specify one or more of 'allocine_critics', 'allocine_users', 'betaseries_users', 'imdb_users', 'metacritic_critics', 'metacritic_users', 'rottentomatoes_critics', 'rottentomatoes_users', 'letterboxd_users', 'senscritique_users', 'tmdb_users', 'trakt_users', 'all'.",
  invalidReleaseDateMessage:
    "Invalid release_date provided. Please specify valid from:YYYY-MM-DD or to:YYYY-MM-DD values.",
  invalidRequestMessage:
    "Invalid request provided. Please specify a valid request.",
  invalidSeasonAppendToResponseMessage:
    "Invalid append_to_response provided. Please specify one or more of 'highest_episode', 'last_episode', 'lowest_episode', 'next_episode', 'rating_distribution', 'rating_distribution_episodes'.",
  invalidSinceMessage:
    "Invalid since provided. Please specify a valid ISO 8601 date string such as '2026-01-01T00:00:00.000Z'.",
  invalidSortByMessage:
    "Invalid sort_by provided. Please specify one of 'ratings', 'popularity', 'top_ranking', 'mojo_rank'.",
  invalidSortOrderMessage:
    "Invalid {name} provided. Please specify one of 'asc', 'desc'.",
  invalidStatusMessage:
    "Invalid status provided. Please specify one or more of 'canceled', 'ended', 'ongoing', 'pilot', 'unknown'.",
  noMatchingItemsFoundMessage: "No matching items found.",
  popularityFilters: [
    "allocine_popularity",
    "imdb_popularity",
    "tmdb_popularity",
    "trakt_popularity",
  ],
  queryMemoryLimitMessage:
    "Something went wrong. Please reduce the number of pages requested or lower the limit and try again.",
  queryTimeoutMessage:
    "The request exceeded the processing time limit. Please narrow your filters or try again later.",
  requiredEpisodesDetailsMessage:
    "The episodes_details value is required in append_to_response when episodes_append_to_response is provided. Please add episodes_details to append_to_response.",
  requiredItemTypeMessage:
    "The item_type parameter is required when the ID matches multiple item types. Please specify item_type=movie, item_type=tvshow, or item_type=movie,tvshow.",
  requiredSponsorApiKeyForLimitMessage: `Larger pages increase bandwidth and processing costs. Please set limit={limit} or lower. ${requiredSponsorApiKeyMessage}`,
  requiredSponsorApiKeyMessage,
  seasonAppendToResponseValues: [
    "highest_episode",
    "last_episode",
    "lowest_episode",
    "next_episode",
    "rating_distribution",
    "rating_distribution_episodes",
  ],
  sortOrders: ["asc", "desc"],
  sortByValues: ["ratings", "popularity", "top_ranking", "mojo_rank"],

  imdbEpisodesPaginationOperation: "TitleEpisodesSubPagePagination",

  limit: 20,
  maximumThreshold: {
    default: 30,
    metacritic_or_rotten_tomatoes: 95,
    allocine_critics: 80,
  },
  maxParallelSeasonRequests: 5,
  maxSeasonsNumber: 5,
  minimumActiveItems: 150,
  minimumEpisodeUsersRatingCount: 100,
  page: 1,
  retries: 10,
  retryDelay: 5000,
  userAgentChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/117.0.5449.179 Safari/537.36",
  userAgentChromeAlt:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 11_5_2) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/117.0.5449.179 Safari/537.36",
  userAgentFirefox:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:117.0) Gecko/20100101 Firefox/117.0",
  userAgentFirefoxAlt:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 11.5; rv:117.0) Gecko/20100101 Firefox/117.0",
  userAgentSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 11_5_2) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Safari/606.1.15",
  userAgentSafariAlt:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/117.0.5449.179 Safari/538.36",
  cacheTtlMs: 15 * 1000,
  apiKeyCacheMaxEntries: 5000,
  heapLimit: 1500,
  imdbRatingCountTolerancePct: 0.5,
  keysToReset: [
    "highest_episode.description",
    "last_episode.description",
    "last_episode.episode_type",
    "lowest_episode.description",
    "mojo",
    "next_episode",
    "platforms_links",
    "popularity",
    "trailer",
  ],
  maxAgeInDays: 3,
  maxDaysInFuture: 45,
  maxErrorLogLines: getEnvInt(process.env.MAX_ERROR_LOG_LINES, 100),
  maxFutureReleaseMonths: 3,
  minimumFutureReleaseVoteCount: 600,
  ratingsDelayMs: 500,
  recentUpdateHours: 18,
  responseBrotliQuality: 5,
  responseCacheControlMaxAgeSeconds: 2 * 60 * 60,
  responseCacheIdLookupMaxEntries: 5000,
  responseCacheIdLookupTtlMs: 60 * 60 * 1000,
  thirdPartyStatusTimeoutMs: 480000,

  /* CircleCI settings */
  circleLimitPerDay: 1500,
  circleLimitPerInstance: 50,

  /* Tests settings */
  localPort,
  baseURLLocal: `http://localhost:${localPort}`,
  baseURLRemote: process.env.WHATSON_API_URL,
  maxLimit: 900,
  maxLimitLargeDocuments: 100,
  queryMaxTimeMS: 10000,
  checkItemsNumber: true,
  arrayOfStringKeys: [
    "composers",
    "countries_of_origin",
    "directors",
    "genres",
    "networks",
    "production_companies",
  ],
  keysToCheck: [
    "allocine",
    "awards",
    "betaseries",
    "certification",
    "certification_variants",
    "composers",
    "countries_of_origin",
    "parents_guide",
    "directors",
    "episodes_details",
    "genres",
    "highest_episode",
    "id",
    "image_variants",
    "image",
    "imdb",
    "is_active",
    "is_adult",
    "item_type",
    "last_episode",
    "letterboxd",
    "lowest_episode",
    "metacritic",
    "mojo",
    "networks",
    "next_episode",
    "original_title",
    "platforms_links",
    "popularity_average",
    "production_companies",
    "ratings_average",
    "release_date",
    "rotten_tomatoes",
    "runtime",
    "seasons_number",
    "senscritique",
    "status",
    "tagline",
    "thetvdb",
    "title_variants",
    "title",
    "tmdb",
    "trailer",
    "trakt",
    "updated_at",
  ],
  ratingsKeys: [
    "allocine",
    "betaseries",
    "imdb",
    "letterboxd",
    "metacritic",
    "rotten_tomatoes",
    "senscritique",
    "tmdb",
    "trakt",
  ],
  commonQueryParams: [
    "api_key",
    "append_to_response",
    "composers",
    "directors",
    "filtered_seasons",
    "genres",
    "item_type",
    "limit",
    "minimum_ratings",
    "minimum_users_rating_count",
    "networks",
    "order",
    "page",
    "platforms",
    "popularity_filters",
    "production_companies",
    "ratings_filters",
    "release_date",
    "runtime",
    "seasons_number",
    "status",
    "title",
  ],
  allowedTvshowStatuses: ["Canceled", "Ended", "Ongoing", "Pilot", "Unknown"],
  imdbIdsToExclude: ["tt0203259"],
  itemCountTolerancePct: 6,
  margin: 10,
  maxResponseTime: 6000,
  maxNullValues: 650,
  maxNullReleaseDates: 320,
  minimumNumberOfItems: {
    default: 25,
    softDefault: 5,
    mojo: 15,
    mustSee: 3,
    directors: 5,
    nextEpisodes: 10,
    platformsLinksMovies: 5,
    popularity: 10,
    senscritiqueItems: 3,
    trailer: 20,
    traktItems: 3,

    allocine: 7,
    imdb: 4,
    betaseries: 3,
    metacritic: 4,
    rottenTomatoes: 4,
    letterboxd: 3,
    senscritique: 3,
    tmdb: 3,
    trakt: 3,
    thetvdb: 3,
  },
  minimumNumberOfMojoItems: 50,
  maximumIsActiveItems: 400,
  maxPopularityDiff: 20,
  ratings_filters:
    "allocine_critics,allocine_users,betaseries_users,imdb_users,metacritic_critics,metacritic_users,rottentomatoes_critics,rottentomatoes_users,letterboxd_users,senscritique_users,tmdb_users,trakt_users",
  timeout: 500000,

  /* Services settings */
  services: [
    {
      name: "What's on? API",
      url: `${baseURL.whatsonAPI}?api_key=${process.env.INTERNAL_API_KEY}`,
    },
    {
      name: "What's on? API CircleCI",
      url: `${baseURL.whatsonAPICircleCI}?api_key=${process.env.INTERNAL_API_KEY}`,
    },
    { name: "Render", url: baseURL.render },
    { name: "Vercel", url: baseURL.vercel },

    { name: "AlloCiné", url: baseURL.allocine },
    { name: "BetaSeries", url: baseURL.betaseries },
    { name: "IMDb", url: baseURL.imdb },
    {
      name: "TMDB",
      url: `${baseURL.tmdbAPI}/configuration?api_key=${process.env.THEMOVIEDB_API_KEY}`,
    },
    { name: "Metacritic", url: baseURL.metacritic },
    { name: "Rotten Tomatoes", url: baseURL.rottenTomatoes },
    { name: "Letterboxd", url: baseURL.letterboxd },
    { name: "SensCritique", url: baseURL.senscritique },
    { name: "Trakt", url: `${baseURL.traktAPI}/movies/trending?limit=1` },
    { name: "TheTVDB", url: baseURL.theTvdb },
    { name: "Mojo", url: baseURL.mojo },
  ],

  /* URLs and paths settings */
  baseURLAllocine: baseURL.allocine,
  baseURLAllocineFilms: `${baseURL.allocine}/film/aucinema/`,
  baseURLAllocineSeries: `${baseURL.allocine}/series/top/`,
  baseURLAssets: baseURL.assets,
  baseURLBetaseriesAPIFilms: `${baseURL.betaseriesAPI}/movies/movie`,
  baseURLBetaseriesAPISeries: `${baseURL.betaseriesAPI}/shows/display`,
  baseURLBetaseriesFilm: `${baseURL.betaseries}/film/`,
  baseURLBetaseriesSerie: `${baseURL.betaseries}/serie/`,
  baseURLCriticDetailsFilms: "/film/fichefilm-",
  baseURLCriticDetailsSeries: "/series/ficheserie-",
  baseURLDailymotion: baseURL.dailymotion,
  baseURLImdbGraphql: baseURL.imdbGraphql,
  baseURLIMDB: `${baseURL.imdb}/title/`,
  baseURLLetterboxdFilm: `${baseURL.letterboxd}/film/`,
  baseURLMetacriticFilm: `${baseURL.metacritic}/movie/`,
  baseURLMetacriticSerie: `${baseURL.metacritic}/tv/`,
  baseURLMetacriticBackend: "https://backend.metacritic.com/reviews/metacritic",
  baseURLRottenTomatoesFilm: `${baseURL.rottenTomatoes}/m/`,
  baseURLRottenTomatoesSerie: `${baseURL.rottenTomatoes}/tv/`,
  baseURLSensCritiqueFilm: `${baseURL.senscritique}/film/-/`,
  baseURLSensCritiqueSerie: `${baseURL.senscritique}/serie/-/`,
  baseURLTheaters: `${baseURL.allocine}/_/showtimes/theater-`,
  baseURLTheTVDBAPI: baseURL.theTvdbAPI,
  baseURLTheTVDBFilm: `${baseURL.theTvdb}/movies/`,
  baseURLTheTVDBSerie: `${baseURL.theTvdb}/series/`,
  baseURLTMDBAPI: baseURL.tmdbAPI,
  baseURLTMDBFilm: `${baseURL.tmdb}/movie/`,
  baseURLTMDBSerie: `${baseURL.tmdb}/tv/`,
  baseURLTraktAPI: baseURL.traktAPI,
  baseURLTraktFilm: `${baseURL.trakt}/movies/`,
  baseURLTraktSerie: `${baseURL.trakt}/shows/`,
  baseURLTypeFilms: "/film/fichefilm_gen_cfilm=",
  baseURLTypeSeries: "/series/ficheserie_gen_cserie=",
  endURLCriticDetails: "/critiques/presse/",
  imdbParentalGuidePath: "parentalguide/",

  filmsIdsFilePath: "./src/assets/films_ids.txt",
  filmsPopularityPath: "popularity_ids_films.txt",
  getIdsFilePath: "./src/data/getIds.sh",
  seriesIdsFilePath: "./src/assets/series_ids.txt",
  seriesPopularityPath: "popularity_ids_series.txt",

  /* Mojo specific settings */
  mojo: {
    baseURL: baseURL.mojo,
    urlToFetch: "/chart/ww_top_lifetime_gross",
    tableRowsClasses: ".a-bordered.a-horizontal-stripes.a-size-base",

    maxIterations: getEnvInt(process.env.MOJO_MAX_ITERATIONS, 30),
    offset: 200,
  },

  /* Ratings settings */
  ratingsValues: {
    minimum: {
      allocine: 0,
      betaseries: 0,
      imdb: 0,
      metacriticUsers: 0,
      metacriticCritics: 10,
      rottenTomatoes: 0,
      letterboxd: 0,
      senscritique: 0,
      tmdb: 0,
      trakt: 0,
    },

    maximum: {
      allocine: 5,
      betaseries: 5,
      imdb: 10,
      metacriticUsers: 10,
      metacriticCritics: 100,
      rottenTomatoes: 100,
      letterboxd: 5,
      senscritique: 10,
      tmdb: 10,
      trakt: 100,
    },
  },

  /* Search settings */
  keysToCheckForSearch: [
    "allocineid",
    "betaseriesid",
    "imdbid",
    "letterboxdid",
    "metacriticid",
    "rottentomatoesid",
    "senscritiqueid",
    "thetvdbid",
    "title",
    "tmdbid",
    "traktid",
  ],
  numericIdKeys: ["allocineid", "senscritiqueid", "thetvdbid", "tmdbid"],
  releaseDateShortcuts: ["new", "everything"],
};

module.exports = { config };
