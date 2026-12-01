const { config } = require("../config");
const { getAllocineInfo } = require("../content/getAllocineInfo");
const { httpClient } = require("./httpClient");

const releaseDateFields = ["year", "month", "day"];

const shouldCreateFromImdbReleaseDate = async (imdbData, allocineHomepage) => {
  if (process.env.CHECK_MISSING_ALLOCINE_IDS !== "true") {
    return { shouldCreate: true, reason: null };
  }

  const mainColumnData = imdbData?.nextData?.props?.pageProps?.mainColumnData;
  const voteCount = Number.parseInt(
    mainColumnData?.ratingsSummary?.voteCount,
    10,
  );
  let releaseDate = mainColumnData?.releaseDate;
  let rejectedFestivalDate = false;

  try {
    const { data } = await httpClient.post(
      config.baseURLImdbGraphql,
      {
        query: `query ($id: ID!) {
          title(id: $id) {
            releaseDates(first: 5000000) {
              edges {
                node {
                  country { id }
                  ${releaseDateFields.join(" ")}
                  attributes { text }
                }
              }
            }
          }
        }`,
        variables: { id: mainColumnData?.id },
      },
      { headers: { "x-imdb-client-name": "imdb-web-next-localized" } },
    );
    const releaseDates =
      data.data?.title?.releaseDates?.edges.map(({ node }) => node) || [];
    const nonFestivalReleaseDates = releaseDates.filter(
      (date) =>
        !date.attributes.some(({ text }) =>
          /festival|fortnight|cannes/i.test(text),
        ),
    );
    const currentReleaseDates = releaseDates.filter(
      (date) =>
        date.country.id === releaseDate?.country?.id &&
        releaseDateFields.every(
          (field) => date[field] === releaseDate?.[field],
        ),
    );
    const isFrenchReleaseDate = (date) => date.country.id === "FR" && date.year;
    releaseDate =
      nonFestivalReleaseDates.find(isFrenchReleaseDate) ||
      currentReleaseDates.find((date) =>
        nonFestivalReleaseDates.includes(date),
      ) ||
      (currentReleaseDates.length ? null : releaseDate);
    rejectedFestivalDate =
      (!releaseDate && currentReleaseDates.length > 0) ||
      (!releaseDate?.year && releaseDates.some(isFrenchReleaseDate));
  } catch (error) {
    console.log(
      `IMDb release dates unavailable: ${error.message}. Using the current release date.`,
    );
  }

  let releaseDateParts = releaseDateFields.map((field) => releaseDate?.[field]);
  if (
    rejectedFestivalDate &&
    allocineHomepage.includes(config.baseURLTypeFilms)
  ) {
    const allocineDate = (await getAllocineInfo(allocineHomepage, false))
      ?.releaseDate;
    releaseDateParts = allocineDate ? allocineDate.slice(0, 10).split("-") : [];
  }
  const [year, month, day] = releaseDateParts;
  const releaseYear = Number.parseInt(year, 10);
  const releaseMonth = Number.parseInt(month ?? 1, 10);
  const releaseDay = Number.parseInt(day ?? 1, 10);
  const hasFullDate =
    Number.isInteger(releaseYear) &&
    Number.isInteger(releaseMonth) &&
    Number.isInteger(releaseDay);
  const currentYear = new Date().getFullYear();
  const isYearInFuture =
    Number.isInteger(releaseYear) && releaseYear > currentYear;

  const hasEnoughVotes = voteCount > config.minimumFutureReleaseVoteCount;

  let shouldCreate;
  let reason;
  if (hasFullDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const nearReleaseCutoff = new Date(today);
    nearReleaseCutoff.setDate(today.getDate() + config.maxDaysInFuture);
    const futureReleaseCutoff = new Date(today);
    futureReleaseCutoff.setMonth(
      today.getMonth() + config.maxFutureReleaseMonths,
    );
    const releaseDateObj = new Date(releaseYear, releaseMonth - 1, releaseDay);
    shouldCreate =
      releaseDateObj <= nearReleaseCutoff ||
      (hasEnoughVotes && releaseDateObj <= futureReleaseCutoff);
    reason =
      `releaseDate=${JSON.stringify(releaseDateObj)}, voteCount=${voteCount}; ` +
      `allowed through ${JSON.stringify(nearReleaseCutoff)}, or through ` +
      `${JSON.stringify(futureReleaseCutoff)} with more than ${config.minimumFutureReleaseVoteCount} votes`;
  } else {
    shouldCreate = !isYearInFuture && Number.isInteger(releaseYear);
    reason = `releaseYear=${releaseYear}, voteCount=${voteCount}; release year must be available and no later than ${currentYear}`;
  }

  return {
    shouldCreate,
    reason: shouldCreate ? null : reason,
  };
};

module.exports = { shouldCreateFromImdbReleaseDate };
