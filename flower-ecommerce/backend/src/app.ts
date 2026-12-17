import "./common/express-augment";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env";
import { openApiDocument } from "./config/swagger";
import { sendSuccess } from "./common/response";
import { Errors } from "./common/errors";
import { requestIdMiddleware } from "./middleware/request-id";
import { requestLoggerMiddleware } from "./middleware/request-logger";
import { globalRateLimiter } from "./middleware/rate-limit";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { authRouter } from "./modules/auth/auth.routes";
import { usersRouter } from "./modules/users/users.routes";
import { addressesRouter } from "./modules/addresses/addresses.routes";
import { publicCategoriesRouter } from "./modules/categories/categories.routes";
import { publicProductsRouter } from "./modules/products/products.routes";
import { adminRouter } from "./modules/admin/admin.routes";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");

  if (env.TRUST_PROXY > 0) {
    app.set("trust proxy", env.TRUST_PROXY);
  }

  app.use(requestIdMiddleware);
  app.use(requestLoggerMiddleware);
  app.use(helmet());

  const allowedOrigins = env.CORS_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(Errors.forbidden("Origin not allowed by CORS", "CORS_ORIGIN_DENIED"));
      },
      credentials: true,
    }),
  );

  app.use(compression());
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());

  // OpenAPI / Swagger UI
  app.get("/api/docs.json", (_req, res) => res.json(openApiDocument));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));

  // Rate-limited v1 API
  app.use("/api/v1", globalRateLimiter);

  app.get("/api/v1/health", (_req, res) =>
    sendSuccess(res, { status: "ok", app: env.APP_NAME }),
  );

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/users", usersRouter);
  app.use("/api/v1/addresses", addressesRouter);
  app.use("/api/v1/categories", publicCategoriesRouter);
  app.use("/api/v1/products", publicProductsRouter);
  app.use("/api/v1/admin", adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
