import request from "supertest";
import { expect, onTestFinished, test } from "vitest";
import { createApp } from "../app.ts";
import { openDatabase, type Database } from "../db/database.ts";
import { createEmployee, deactivateEmployee } from "../employees/employees.ts";

interface TestApp {
  app: ReturnType<typeof createApp>;
  db: Database;
  authorization: string;
}

/** Creates an app with a logged-in employee and a product, which has the id 1. */
async function createTestApp(): Promise<TestApp> {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });
  const app = createApp({ db });
  const testApp = { app, db, authorization: await logIn({ app, db }, "anna") };
  expect(await addProduct(testApp, "F-1")).toBe(1);
  return testApp;
}

/** Creates an employee and returns the `Authorization` header with their token. */
async function logIn({ app, db }: Pick<TestApp, "app" | "db">, name: string) {
  const credentials = { username: name, password: "correct horse battery" };
  await createEmployee(db, credentials);
  const login = await request(app).post("/auth/login").send(credentials);
  expect(login.status).toBe(200);
  return `Bearer ${login.body.token}`;
}

/** Creates a product and returns its id. */
async function addProduct({ app, authorization }: TestApp, sku: string) {
  const response = await request(app)
    .post("/products")
    .set("Authorization", authorization)
    .send({ name: "Flour", sku, unit: "kilogram" });
  expect(response.status).toBe(201);
  return response.body.id as number;
}

/** Records a movement and returns it as in the response. */
async function record(
  { app, authorization }: TestApp,
  path: string,
  body: object,
) {
  const response = await request(app)
    .post(path)
    .set("Authorization", authorization)
    .send(body);
  expect(response.status).toBe(201);
  return response.body.movement as { id: number };
}

function get({ app, authorization }: TestApp, path: string) {
  return request(app).get(path).set("Authorization", authorization);
}

test("the history has the movements as they were recorded, newest first", async () => {
  const testApp = await createTestApp();
  const receipt = await record(testApp, "/products/1/receipts", {
    quantity: 12.5,
    comment: "First delivery",
  });
  const issue = await record(testApp, "/products/1/issues", {
    quantity: 0.125,
  });

  const response = await get(testApp, "/products/1/movements");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ movements: [issue, receipt] });
});

test("the history has only the movements of its own product", async () => {
  const testApp = await createTestApp();
  const other = `/products/${await addProduct(testApp, "F-2")}`;
  const unused = `/products/${await addProduct(testApp, "F-3")}`;
  const first = await record(testApp, "/products/1/receipts", { quantity: 1 });
  const second = await record(testApp, `${other}/receipts`, { quantity: 1 });
  const third = await record(testApp, "/products/1/receipts", { quantity: 1 });

  const responses = [
    await get(testApp, "/products/1/movements"),
    await get(testApp, `${other}/movements`),
    await get(testApp, `${unused}/movements`),
  ];

  expect(responses.map((response) => response.body)).toEqual([
    { movements: [third, first] },
    { movements: [second] },
    { movements: [] },
  ]);
  expect(responses[2]?.status).toBe(200);
});

test.each(["999", "abc", "01", "%zz"])(
  "the history of an unknown product %s responds with 404",
  async (id) => {
    const testApp = await createTestApp();

    const response = await get(testApp, `/products/${id}/movements`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Not found" });
  },
);

test("following `before` from portion to portion gives every movement once", async () => {
  const testApp = await createTestApp();
  const other = `/products/${await addProduct(testApp, "F-2")}`;
  const newestFirst: { id: number }[] = [];
  for (let quantity = 1; quantity <= 201; quantity++) {
    newestFirst.unshift(
      await record(testApp, "/products/1/receipts", { quantity }),
    );
    // Leaves gaps between the ids of the first product.
    if (quantity % 50 === 0) {
      await record(testApp, `${other}/receipts`, { quantity });
    }
  }

  const portions: { id: number }[][] = [];
  let path = "/products/1/movements";
  // One more request than needed, so that a wrong `before` cannot loop forever.
  for (let i = 0; i < 4; i++) {
    const response = await get(testApp, path);
    expect(response.status).toBe(200);
    const portion = response.body.movements as { id: number }[];
    portions.push(portion);
    path = `/products/1/movements?before=${portion.at(-1)?.id ?? 1}`;
  }

  expect(portions.map((portion) => portion.length)).toEqual([100, 100, 1, 0]);
  expect(portions.flat()).toEqual(newestFirst);
});

test.each([
  "before=",
  "before=0",
  "before=-1",
  "before=1.5",
  "before=01",
  "before=abc",
  "before=9007199254740993",
  "before=1&before=2",
])("the history with %s responds with 400", async (query) => {
  const testApp = await createTestApp();
  await record(testApp, "/products/1/receipts", { quantity: 1 });

  const response = await get(testApp, `/products/1/movements?${query}`);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: "before must be a valid movement id",
  });
});

test("each movement keeps its author, even after they are deactivated", async () => {
  const testApp = await createTestApp();
  const boris = { ...testApp, authorization: await logIn(testApp, "boris") };
  await record(testApp, "/products/1/receipts", { quantity: 2 });
  await record(boris, "/products/1/issues", { quantity: 1 });
  deactivateEmployee(testApp.db, "boris");

  const response = await get(testApp, "/products/1/movements");

  expect(response.body.movements).toMatchObject([
    { kind: "issue", recordedBy: "boris" },
    { kind: "receipt", recordedBy: "anna" },
  ]);
});

test("the history has a mistake and its correction, but not a refused issue", async () => {
  const testApp = await createTestApp();
  const mistake = await record(testApp, "/products/1/receipts", {
    quantity: 50,
  });
  const refused = await request(testApp.app)
    .post("/products/1/issues")
    .set("Authorization", testApp.authorization)
    .send({ quantity: 51 });
  expect(refused.status).toBe(409);
  const correction = await record(testApp, "/products/1/issues", {
    quantity: 50,
  });

  const response = await get(testApp, "/products/1/movements");

  expect(response.body).toEqual({ movements: [correction, mistake] });
});

test.each([
  ["no token", undefined],
  ["an unknown token", "Bearer unknown"],
])("the history with %s responds with 401", async (_case, authorization) => {
  const { app } = await createTestApp();
  const history = request(app).get("/products/1/movements");

  const response = await (authorization === undefined
    ? history
    : history.set("Authorization", authorization));

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Unauthorized" });
});
