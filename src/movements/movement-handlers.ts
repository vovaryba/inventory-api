import type { Request, Response } from "express";
import { getAuthentication } from "../auth/authentication.ts";
import type { Database } from "../db/database.ts";
import type { MovementKind } from "../db/schema.ts";
import { sendNotFound } from "../errors.ts";
import { parseId } from "../ids.ts";
import {
  isJsonObject,
  jsonBodyHandlers,
  sendInvalidBody,
} from "../json-body.ts";
import { listMovements, recordMovement } from "./movements.ts";

/** Creates the handlers of the endpoints that record and list movements. */
export function createMovementHandlers(db: Database) {
  return {
    recordReceipt: createRecordHandlers(db, "receipt"),
    recordIssue: createRecordHandlers(db, "issue"),

    list(req: Request<{ id: string }>, res: Response) {
      const productId = parseId(req.params.id);
      const movements =
        productId === undefined
          ? undefined
          : listMovements(db, productId, req.query.before);
      if (movements === undefined) {
        sendNotFound(res);
        return;
      }
      res.json({ movements });
    },
  };
}

function createRecordHandlers(db: Database, kind: MovementKind) {
  return [
    ...jsonBodyHandlers,
    (req: Request<{ id: string }>, res: Response) => {
      const body: unknown = req.body;
      if (!isJsonObject(body)) {
        sendInvalidBody(res);
        return;
      }
      const productId = parseId(req.params.id);
      const { employee } = getAuthentication(req);
      const result =
        productId === undefined
          ? undefined
          : recordMovement(db, { kind, productId, employee }, body);
      if (result === undefined) {
        sendNotFound(res);
        return;
      }
      res.status(201).json(result);
    },
  ];
}
