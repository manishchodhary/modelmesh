import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { GatewayError } from "../gateway/errors/gateway.error.ts";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, userMessage: string) {
    super(userMessage);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function formatZodMessage(
  error: z.ZodError,
  fallback = "Please check your details and try again.",
): string {
  const first = error.issues[0];
  if (!first) return fallback;
  if (first.message && !first.message.startsWith("Invalid input")) {
    return first.message;
  }
  const field = first.path.join(".");
  return field ? `Please enter a valid ${field}.` : fallback;
}

export function parseWithSchema<T extends z.ZodTypeAny>(
  schema: T,
  data: unknown,
  fallbackMessage?: string,
): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      formatZodMessage(result.error, fallbackMessage),
    );
  }
  return result.data;
}

export function apiHandler(
  fn: (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => Promise<unknown> | unknown,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function validateRequest(schemas: {
  body?: z.ZodTypeAny;
  params?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
}): RequestHandler {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        req.params = parseWithSchema(
          schemas.params,
          req.params,
        ) as Request["params"];
      }
      if (schemas.query) {
        req.query = parseWithSchema(
          schemas.query,
          req.query,
        ) as Request["query"];
      }
      if (schemas.body) {
        req.body = parseWithSchema(schemas.body, req.body);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

interface PrismaLikeError {
  code?: unknown;
  name?: unknown;
}

function mapPrismaError(
  err: unknown,
): { statusCode: number; code: string; message: string } | null {
  if (!err || typeof err !== "object") return null;
  const prismaErr = err as PrismaLikeError;
  const errCode = typeof prismaErr.code === "string" ? prismaErr.code : null;
  const errName = typeof prismaErr.name === "string" ? prismaErr.name : "";

  if (errCode === "P2002") {
    return {
      statusCode: 409,
      code: "ALREADY_EXISTS",
      message: "That record already exists.",
    };
  }
  if (errCode === "P2025") {
    return {
      statusCode: 404,
      code: "NOT_FOUND",
      message: "We couldn't find what you were looking for.",
    };
  }

  if (
    errCode === "P1001" ||
    errCode === "P1002" ||
    errCode === "P1008" ||
    errCode === "P2021" ||
    errCode === "P2022" ||
    errName === "PrismaClientInitializationError" ||
    errName === "PrismaClientKnownRequestError" ||
    errName === "PrismaClientUnknownRequestError" ||
    errName === "PrismaClientValidationError"
  ) {
    return {
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
    };
  }
  return null;
}

export function sanitizeUserMessage(message: string): string {
  const lower = message.toLowerCase();
  if (
    !message.trim() ||
    lower.includes("database_url") ||
    lower.includes("prisma") ||
    lower.includes("migration") ||
    lower.includes("table") ||
    lower.includes("stack") ||
    lower.includes("sql")
  ) {
    return "Internal server error";
  }
  return message;
}

export function apiNotFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "That requested action isn't available.",
    },
  });
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: sanitizeUserMessage(err.message),
      },
    });
    return;
  }

  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: formatZodMessage(err),
      },
    });
    return;
  }

  if (err instanceof GatewayError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: sanitizeUserMessage(err.message),
      },
    });
    return;
  }

  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: unknown }).status === 400
  ) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message:
          "We couldn't read that request. Please check your input and try again.",
      },
    });
    return;
  }

  if (
    err &&
    typeof err === "object" &&
    "type" in err &&
    (err as { type?: unknown }).type === "entity.too.large"
  ) {
    res.status(413).json({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message:
          "Your message or payload is too large. Please shorten it and try again.",
      },
    });
    return;
  }

  const mappedPrisma = mapPrismaError(err);
  if (mappedPrisma) {
    console.error(
      "Database issue:",
      (err as PrismaLikeError).code ?? (err as PrismaLikeError).name,
    );
    res.status(mappedPrisma.statusCode).json({
      error: {
        code: mappedPrisma.code,
        message: mappedPrisma.message,
      },
    });
    return;
  }

  console.error(
    "Unhandled API issue:",
    err instanceof Error ? err.name : "unknown",
  );
  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
    },
  });
}
