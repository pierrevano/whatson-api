require("dotenv").config();

const mockIndexCreations = [];

jest.mock("rate-limiter-flexible", () => {
  const actual = jest.requireActual("rate-limiter-flexible");
  return {
    ...actual,
    RateLimiterMongo: class extends actual.RateLimiterMongo {
      createIndexes() {
        const pending = super.createIndexes();
        mockIndexCreations.push(pending);
        return pending;
      }
    },
  };
});

const axios = require("axios");
const {
  RateLimiterMemory,
  RateLimiterMongo,
} = require("rate-limiter-flexible");

const { client, collectionApiKey } = require("../src/utils/mongoClient");
const { config } = require("../src/config");
const { generateRandomIp } = require("./utils/generateRandomIp");
const { getRateLimiterKey } = require("../src/routes/utils/getRateLimiterKey");
const { handleRequestError } = require("../src/utils/sendRequest");
const { limiter } = require("../src/routes/utils/rateLimiter");
const { resolveLimit } = require("../src/routes/utils/resolveLimit");

const isRemoteSource = process.env.SOURCE === "remote";
const baseURL = isRemoteSource ? config.baseURLRemote : config.baseURLLocal;
const removeLogs = process.env.REMOVE_LOGS === "true";

const rateLimitTest = isRemoteSource ? test.skip : test;

const requestLimit = async (ip, apiKey) => {
  const response = { status: 200, headers: {}, data: null, next: jest.fn() };
  await limiter(
    {
      headers: { "cf-connecting-ip": ip },
      query: { api_key: apiKey },
      socket: { remoteAddress: ip },
    },
    {
      locals: {},
      set(headers) {
        for (const [key, value] of Object.entries(headers)) {
          response.headers[key.toLowerCase()] = value;
        }
      },
      status(code) {
        response.status = code;
        return this;
      },
      json(data) {
        response.data = data;
      },
    },
    response.next,
  );
  return response;
};

describe("What's on? API rate limiting tests", () => {
  if (!removeLogs) {
    console.log(`Testing on ${baseURL}`);
  }

  rateLimitTest(
    "Rate Limiting should apply headers on successful requests",
    async () => {
      // Send 1 request without API key
      const responses = await Promise.all(
        Array.from({ length: 1 }).map(() =>
          axios.get(baseURL, {
            headers: {
              "CF-Connecting-IP": generateRandomIp(),
              "X-Forwarded-For": generateRandomIp(),
            },
            validateStatus: (status) => status < 500,
          }),
        ),
      );

      const successfulResponse = responses.find(
        (response) => response.status === 200,
      );

      expect(successfulResponse).toBeDefined();
      expect(successfulResponse.headers).toHaveProperty("x-ratelimit-limit");
      expect(successfulResponse.headers).toHaveProperty(
        "x-ratelimit-remaining",
      );
      expect(successfulResponse.headers).not.toHaveProperty("retry-after");
    },
  );

  rateLimitTest(
    "Public edge rejects caller-supplied CF-Connecting-IP values",
    async () => {
      for (const ip of ["8.8.8.8", "8.8.4.4"]) {
        const response = await axios.get(`${config.baseURLRemote}/movie/550`, {
          headers: { "CF-Connecting-IP": ip },
          validateStatus: () => true,
        });

        expect(response.status).toBe(403);
        expect(response.headers).not.toHaveProperty("x-ratelimit-limit");
      }
    },
    config.timeout,
  );

  rateLimitTest.each([
    [
      "anonymous hourly",
      undefined,
      config.pointsAnonymousPerHour,
      `Too many requests (${config.pointsAnonymousPerHour} req/hour limit). Request a free API key for a higher limit: ${config.contactURL}`,
    ],
    [
      "sponsor minute",
      config.pointsSponsor,
      config.pointsPerMinute,
      `Too many requests (${config.pointsPerMinute} req/min limit).`,
    ],
  ])(
    "Rate Limiting should include Retry-After once the %s limit is exceeded",
    async (_tier, points, limit, message) => {
      const apiCall = `${baseURL}/movie/121`;
      const apiKey = points ? `rate-limit-${generateRandomIp()}` : undefined;
      const forwardedFor = generateRandomIp();
      const rateLimitCollection = client
        .db(config.dbName)
        .collection(config.collectionNameRateLimit);
      const batchSize = 100;
      let rateLimitedResponse = null;

      try {
        if (apiKey) {
          await collectionApiKey.insertOne({
            value: apiKey,
            name: null,
            description: null,
            is_active: true,
            is_internal: false,
            rate_limit_points: points,
          });
        }

        for (
          let requestCount = 0;
          requestCount < limit + 1 && !rateLimitedResponse;
          requestCount += batchSize
        ) {
          const currentBatchSize = Math.min(
            batchSize,
            limit + 1 - requestCount,
          );
          const responses = await Promise.all(
            Array.from({ length: currentBatchSize }).map(() =>
              axios.get(apiCall, {
                params: { api_key: apiKey },
                headers: {
                  "CF-Connecting-IP": forwardedFor,
                  "X-Forwarded-For": forwardedFor,
                },
                validateStatus: (status) => status <= 500,
              }),
            ),
          );

          rateLimitedResponse =
            responses.find((response) => response.status === 429) || null;
        }

        expect(rateLimitedResponse).toBeDefined();
        expect(rateLimitedResponse.status).toBe(429);
        expect(rateLimitedResponse.data).toEqual({ code: 429, message });
        expect(rateLimitedResponse.headers).toHaveProperty("retry-after");
        expect(
          Number(rateLimitedResponse.headers["retry-after"]),
        ).toBeGreaterThan(0);
      } finally {
        await rateLimitCollection.deleteOne({
          key: `rlflx:${apiKey || forwardedFor}`,
        });
        if (apiKey) await collectionApiKey.deleteOne({ value: apiKey });
      }
    },
    120000,
  );

  rateLimitTest(
    "Rate Limiting should reject requests once the daily limit is exceeded",
    async () => {
      const ip = generateRandomIp();
      const counterKey = `rlflx:${ip}`;
      const rateLimitCollection = client
        .db(config.dbName)
        .collection(config.collectionNameRateLimit);

      // Seed the daily counter at its limit so a single request exceeds it.
      await rateLimitCollection.updateOne(
        { key: counterKey },
        {
          $set: {
            key: counterKey,
            points: config.pointsAnonymous,
            expire: new Date(Date.now() + config.dailyDuration * 1000),
          },
        },
        { upsert: true },
      );

      try {
        const response = await requestLimit(ip);

        expect(response.status).toBe(429);
        expect(response.data).toEqual({
          code: 429,
          message: `Too many requests (${config.pointsAnonymous} req/day limit). Request a free API key for a higher limit: ${config.contactURL}`,
        });
        expect(Number(response.headers["retry-after"])).toBeGreaterThan(
          config.duration,
        );
      } finally {
        await rateLimitCollection.deleteOne({ key: counterKey });
      }
    },
    120000,
  );

  rateLimitTest(
    "Rate Limiting should include the sponsor upgrade message for a free API key",
    async () => {
      const apiCall = `${baseURL}/movie/121`;
      const apiKey = `rate-limit-free-${generateRandomIp()}`;
      const counterKey = `rlflx:${apiKey}`;
      const rateLimitCollection = client
        .db(config.dbName)
        .collection(config.collectionNameRateLimit);

      try {
        await collectionApiKey.insertOne({
          value: apiKey,
          name: null,
          description: null,
          is_active: true,
          is_internal: false,
          rate_limit_points: config.pointsFree,
        });
        await rateLimitCollection.updateOne(
          { key: counterKey },
          {
            $set: {
              key: counterKey,
              points: config.pointsFree,
              expire: new Date(Date.now() + config.dailyDuration * 1000),
            },
          },
          { upsert: true },
        );

        const response = await axios.get(apiCall, {
          params: { api_key: apiKey },
          validateStatus: (status) => status <= 500,
        });

        expect(response.status).toBe(429);
        expect(response.data).toEqual({
          code: 429,
          message: `Too many requests (${config.pointsFree} req/day limit). Become a $1/month sponsor for a higher limit: ${config.contactURL}`,
        });
        expect(response.headers).toHaveProperty("retry-after");
        expect(Number(response.headers["retry-after"])).toBeGreaterThan(
          config.duration,
        );
      } finally {
        await rateLimitCollection.deleteOne({ key: counterKey });
        await collectionApiKey.deleteOne({ value: apiKey });
      }
    },
    120000,
  );

  describe.each([
    [
      "anonymous",
      undefined,
      200,
      40,
      `Request a free API key for a higher limit: ${config.contactURL}`,
    ],
    [
      "free",
      1000,
      1000,
      200,
      `Become a $1/month sponsor for a higher limit: ${config.contactURL}`,
    ],
    [
      "$1/month sponsor",
      10000,
      10000,
      null,
      `Contact me for a custom limit: ${config.contactURL}`,
    ],
    [
      "custom sponsor",
      40000,
      40000,
      null,
      `Contact me to adjust your custom limit: ${config.contactURL}`,
    ],
  ])("%s tier", (tier, points, dailyLimit, hourlyLimit, upgradeMessage) => {
    const apiKey = tier === "anonymous" ? undefined : `rate-limit-${points}`;

    beforeEach(() => {
      jest.spyOn(collectionApiKey, "findOne").mockResolvedValue({
        value: apiKey,
        is_active: true,
        is_internal: false,
        rate_limit_points: points,
      });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    test("applies the configured limits", async () => {
      const consumeMemory = jest.spyOn(RateLimiterMemory.prototype, "consume");
      const consumeDaily = jest
        .spyOn(RateLimiterMongo.prototype, "consume")
        .mockResolvedValue({});

      const response = await requestLimit(generateRandomIp(), apiKey);

      expect(response.status).toBe(200);
      expect(response.next).toHaveBeenCalledTimes(1);
      expect(response.headers["x-ratelimit-limit"]).toBe(200);
      expect(consumeMemory.mock.contexts[0].points).toBe(200);
      expect(consumeMemory.mock.contexts[0].duration).toBe(60);
      expect(consumeMemory.mock.contexts[0].blockDuration).toBe(60);
      expect(consumeMemory).toHaveBeenCalledTimes(hourlyLimit === null ? 1 : 2);
      if (hourlyLimit !== null) {
        expect(consumeMemory.mock.contexts[1].points).toBe(hourlyLimit);
        expect(consumeMemory.mock.contexts[1].duration).toBe(3600);
        expect(consumeMemory.mock.contexts[1].blockDuration).toBe(3600);
      }
      expect(consumeDaily).toHaveBeenCalledTimes(1);
      expect(consumeDaily.mock.contexts[0].points).toBe(dailyLimit);
      expect(consumeDaily.mock.contexts[0].inMemoryBlockOnConsumed).toBe(
        dailyLimit,
      );
    });

    test.each(hourlyLimit === null ? ["minute"] : ["minute", "hourly"])(
      "rejects requests beyond the %s limit",
      async (window) => {
        const duration = window === "minute" ? 60 : 3600;
        const consumeMemory = jest
          .spyOn(RateLimiterMemory.prototype, "consume")
          .mockRejectedValue({
            msBeforeNext: duration * 1000,
          });
        if (window === "hourly") consumeMemory.mockResolvedValueOnce({});
        const consumeDaily = jest
          .spyOn(RateLimiterMongo.prototype, "consume")
          .mockResolvedValue({});

        const response = await requestLimit(generateRandomIp(), apiKey);

        expect(response.status).toBe(429);
        expect(response.data).toEqual({
          code: 429,
          message:
            window === "minute"
              ? "Too many requests (200 req/min limit)."
              : `Too many requests (${hourlyLimit} req/hour limit). ${upgradeMessage}`,
        });
        expect(response.headers["retry-after"]).toBe(duration);
        expect(response.next).not.toHaveBeenCalled();
        expect(consumeDaily).not.toHaveBeenCalled();
      },
    );

    test("rejects requests beyond the daily allowance", async () => {
      const consumeDaily = jest
        .spyOn(RateLimiterMongo.prototype, "consume")
        .mockRejectedValue({ msBeforeNext: config.dailyDuration * 1000 });

      const response = await requestLimit(generateRandomIp(), apiKey);

      expect(response.status).toBe(429);
      expect(response.data).toEqual({
        code: 429,
        message: `Too many requests (${dailyLimit} req/day limit). ${upgradeMessage}`,
      });
      expect(response.headers["retry-after"]).toBe(config.dailyDuration);
      expect(response.next).not.toHaveBeenCalled();
      expect(consumeDaily).toHaveBeenCalledTimes(1);
      expect(consumeDaily.mock.contexts[0].points).toBe(dailyLimit);
    });
  });

  describe("Rate limiter key resolution", () => {
    beforeEach(() => {
      jest.replaceProperty(process, "env", { ...process.env, RENDER: "true" });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    test("rejects anonymous requests when the client address is unavailable", async () => {
      const response = await requestLimit(undefined);
      expect(response.status).toBe(503);
    });

    test("returns 503 instead of using anonymous limits when key lookup fails", async () => {
      jest
        .spyOn(collectionApiKey, "findOne")
        .mockRejectedValue(new Error("private error details"));
      jest.spyOn(console, "error").mockImplementation(() => {});
      const res = {
        locals: {},
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };

      await requestLimit("203.0.113.7", "lookup-failure").catch((error) =>
        handleRequestError(error, {}, res, jest.fn()),
      );
      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({
        code: 503,
        message: config.apiKeyLookupFailedMessage,
      });
    });

    test.each(["sponsor", "internal"])(
      "accepts a valid %s key when the client address is unavailable",
      async (tier) => {
        const value = `test-no-address-${tier}`;
        jest.spyOn(collectionApiKey, "findOne").mockResolvedValue({
          value,
          is_active: true,
          is_internal: tier === "internal",
          rate_limit_points: config.pointsSponsor,
        });

        const response = await requestLimit(undefined, value);

        expect(response.status).toBe(200);
        expect(response.data).toBeNull();
        expect(response.next).toHaveBeenCalledTimes(1);
      },
    );

    test("rejects an invalid key when the client address is unavailable", async () => {
      jest.spyOn(collectionApiKey, "findOne").mockResolvedValue(null);

      const response = await requestLimit(undefined, "test-no-address-invalid");

      expect(response.status).toBe(503);
      expect(response.data).toEqual({
        code: 503,
        message: `We could not process your request due to a connection issue. Please retry or contact me at ${config.contactURL} if it persists.`,
      });
      expect(response.next).not.toHaveBeenCalled();
    });

    test.each(["203.0.113.7", "203.0.113.8", "2001:db8::7"])(
      "uses the edge address regardless of forwarded headers: %s",
      (ip) => {
        for (const forwardedFor of ["198.51.100.1", "198.51.100.2, 10.0.0.1"]) {
          expect(
            getRateLimiterKey({
              headers: {
                "cf-connecting-ip": ip,
                "x-forwarded-for": forwardedFor,
              },
              socket: { remoteAddress: "10.0.0.1" },
            }),
          ).toBe(ip);
        }
      },
    );

    test.each([
      [undefined],
      [""],
      ["invalid"],
      ["203.0.113.7, 203.0.113.8"],
      [["203.0.113.7"]],
    ])("does not fall back when the edge address is invalid: %j", (ip) => {
      expect(
        getRateLimiterKey({
          headers: { "cf-connecting-ip": ip, "x-forwarded-for": "203.0.113.9" },
          socket: { remoteAddress: "10.0.0.1" },
        }),
      ).toBeNull();
    });

    test("uses the socket address in local mode regardless of forwarded headers", () => {
      jest.replaceProperty(process, "env", { ...process.env, RENDER: "false" });
      expect(
        getRateLimiterKey({
          headers: {
            "cf-connecting-ip": "203.0.113.7",
            "x-forwarded-for": "203.0.113.8",
          },
          socket: { remoteAddress: "127.0.0.1" },
        }),
      ).toBe("127.0.0.1");
    });
  });

  describe("Limit resolution", () => {
    test("defaults when unset and clamps to the configured bounds", () => {
      expect(resolveLimit(undefined)).toBe(config.limit);
      expect(resolveLimit(50)).toBe(50);
      expect(resolveLimit(config.maxLimit + 100)).toBe(config.maxLimit);
      expect(resolveLimit(-1)).toBe(1);
      expect(resolveLimit(0)).toBe(config.limit);
    });
  });

  afterAll(async () => {
    const results = await Promise.allSettled(mockIndexCreations);
    if (client) {
      await client.close();
    }
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  }, config.timeout);
});
