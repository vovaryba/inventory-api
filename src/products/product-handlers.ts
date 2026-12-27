import type { Request, Response } from "express";
import type { Database } from "../db/database.ts";
import { sendNotFound } from "../errors.ts";
import { jsonBodyHandlers, sendInvalidBody } from "../json-body.ts";
import { createProduct, findProduct, listProducts } from "./products.ts";

/** Creates the handlers of the `/products` endpoints. */
export function createProductHandlers(db: Database) {
  return {
    create: [
      ...jsonBodyHandlers,
      (req: Request, res: Response) => {
        const body: unknown = req.body;
        if (typeof body !== "object" || body === null || Array.isArray(body)) {
          sendInvalidBody(res);
          return;
        }
        res.status(201).json(createProduct(db, body));
      },
    ],

    list(_req: Request, res: Response) {
      res.json({ products: listProducts(db) });
    },

    view(req: Request<{ id: string }>, res: Response) {
      const id = parseId(req.params.id);
      const product = id === undefined ? undefined : findProduct(db, id);
      if (product === undefined) {
        sendNotFound(res);
        return;
      }
      res.json(product);
    },
  };
}

function parseId(text: string): number | undefined {
  const id = /^[1-9]\d*$/.test(text) ? Number(text) : NaN;
  return Number.isSafeInteger(id) ? id : undefined;
}
