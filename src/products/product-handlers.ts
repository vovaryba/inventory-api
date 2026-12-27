import type { Request, Response } from "express";
import type { Database } from "../db/database.ts";
import { sendNotFound } from "../errors.ts";
import { parseId } from "../ids.ts";
import {
  isJsonObject,
  jsonBodyHandlers,
  sendInvalidBody,
} from "../json-body.ts";
import {
  changeProduct,
  createProduct,
  findProduct,
  listProducts,
} from "./products.ts";

/** Creates the handlers of the `/products` endpoints. */
export function createProductHandlers(db: Database) {
  return {
    create: [
      ...jsonBodyHandlers,
      (req: Request, res: Response) => {
        const body: unknown = req.body;
        if (!isJsonObject(body)) {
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

    change: [
      ...jsonBodyHandlers,
      (req: Request<{ id: string }>, res: Response) => {
        const body: unknown = req.body;
        if (!isJsonObject(body)) {
          sendInvalidBody(res);
          return;
        }
        const id = parseId(req.params.id);
        const product =
          id === undefined ? undefined : changeProduct(db, id, body);
        if (product === undefined) {
          sendNotFound(res);
          return;
        }
        res.json(product);
      },
    ],
  };
}
