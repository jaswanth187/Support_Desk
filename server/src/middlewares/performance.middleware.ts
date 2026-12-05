import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { Request, Response, NextFunction } from "express";
import { runWithRequestId } from "../utils/request-context.js";

export const performanceMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const startedAt = performance.now();
  const requestId = randomUUID();

  res.setHeader("X-Request-Id", requestId);
  res.on("finish", () => {
    console.log({
      requestId,
      timestamp: new Date().toISOString(),
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
    });
  });

  runWithRequestId(requestId, () => next());
};
