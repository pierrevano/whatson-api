const compression = require("compression");
const cors = require("cors");
const express = require("express");
const { constants } = require("node:zlib");

const { config } = require("../config");
const { reportErrorResponses } = require("../utils/sendToNewRelic");

/**
 * Applies the shared application-level middleware to an Express app.
 *
 * @param {import("express").Express} app - Express application to configure.
 * @param {{ staticDir: string }} options - Configuration options.
 * @param {string} options.staticDir - Absolute path to the directory served as static assets.
 * @returns {import("express").Express} The same app, for chaining.
 */
const applyBaseMiddleware = (app, { staticDir }) => {
  /* Use the "extended" query string parser. */
  app.set("query parser", "extended");

  app.use(reportErrorResponses);

  /* Expose req.query as a writable object. */
  app.use((req, _res, next) => {
    Object.defineProperty(req, "query", {
      value: req.query,
      writable: true,
      configurable: true,
    });
    next();
  });

  /* Use compression middleware. */
  app.use(
    compression({
      brotli: {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: config.responseBrotliQuality,
        },
      },
      filter(req, res) {
        const contentLength = Number(res.getHeader("Content-Length"));
        const encoding = res.getHeader("Content-Encoding") || "identity";
        if (encoding === "identity" && Number.isFinite(contentLength)) {
          res.locals.responseBytesUncompressed = contentLength;
        }
        return compression.filter(req, res);
      },
    }),
  );

  /* Use CORS middleware. */
  app.use(
    cors({
      exposedHeaders: [
        "Retry-After",
        "X-RateLimit-Limit",
        "X-RateLimit-Remaining",
        "X-RateLimit-Reset",
      ],
    }),
  );

  /* Handle CORS pre-flight requests. */
  app.options("/{*splat}", cors());

  app.use(express.static(staticDir));

  app.use(express.json());

  return app;
};

module.exports = { applyBaseMiddleware };
