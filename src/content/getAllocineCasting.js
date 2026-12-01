const { config } = require("../config");
const { getCheerioContent } = require("../utils/getCheerioContent");
const { getComposers } = require("./getComposers");

/**
 * Retrieves credits from the AlloCiné casting page.
 * @param {import("cheerio").CheerioAPI} $ - The AlloCiné item page.
 * @returns {Promise<string[]|null>} Names from the casting page when available.
 */
const getAllocineCasting = async ($) => {
  const castingPath = $(
    'a.end-section-link[href^="/"][href$="/casting/"]',
  ).attr("href");
  if (!castingPath) return null;

  const $casting = await getCheerioContent(
    `${config.baseURLAllocine}${castingPath}`,
    undefined,
    "getAllocineCasting",
    { optional: true },
  );
  if (!$casting) return null;

  const namesForRole = (credit) =>
    $casting(".casting-list-gql .md-table-row .item.light")
      .filter((_, role) => $casting(role).text().trim() === credit)
      .map((_, role) => $casting(role).prev(".item").text().trim())
      .get()
      .filter(Boolean);
  const names = namesForRole("Compositeur");
  return getComposers({
    composers: names.length ? names : namesForRole("Superviseur musical"),
  });
};

module.exports = { getAllocineCasting };
