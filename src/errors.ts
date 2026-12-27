import type { ErrorRequestHandler, RequestHandler, Response } from "express";

/** A value breaks its rule. The message names the rule and is sent to the client. */
export class InvalidValueError extends Error {}

/** The current state forbids a valid request. The message is sent to the client. */
export class ConflictError extends Error {}

/** The product is archived, so it cannot be changed or have new movements. */
export class ArchivedProductError extends ConflictError {
  constructor() {
    super("Product is archived");
  }
}

/** An issue is larger than the stock. The available stock is sent to the client. */
export class InsufficientStockError extends ConflictError {
  readonly available: number;

  constructor(available: number) {
    super("Quantity is larger than the stock");
    this.available = available;
  }
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  sendNotFound(res);
};

export function sendNotFound(res: Response) {
  res.status(404).json({ error: "Not found" });
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof URIError && "status" in error) {
    // Express could not decode an id in the address, such as "%zz".
    sendNotFound(res);
    return;
  }
  if (error instanceof InvalidValueError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof InsufficientStockError) {
    res.status(409).json({ error: error.message, available: error.available });
    return;
  }
  if (error instanceof ConflictError) {
    res.status(409).json({ error: error.message });
    return;
  }
  console.error(error);
  if (res.headersSent) {
    // The response has already started, so let Express close the connection.
    next(error);
    return;
  }
  res.status(500).json({ error: "Internal server error" });
};
