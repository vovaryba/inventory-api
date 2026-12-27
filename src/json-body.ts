import express, { type ErrorRequestHandler, type Response } from "express";

// Handles only errors from the body parser, which runs just before it. They are
// not logged because they contain the body, and so possibly a password.
const bodyErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (error.status >= 400 && error.status < 500) {
    sendInvalidBody(res);
    return;
  }
  next(error);
};

/**
 * Handlers that parse a JSON body and respond with 400 to a malformed one. Put
 * them before the handler of an endpoint that takes a body.
 */
export const jsonBodyHandlers = [express.json(), bodyErrorHandler];

/** Tells whether a parsed body is a JSON object, and so can have fields. */
export function isJsonObject(body: unknown): body is object {
  return typeof body === "object" && body !== null && !Array.isArray(body);
}

export function sendInvalidBody(res: Response) {
  res.status(400).json({ error: "Invalid request body" });
}
