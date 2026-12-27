import request from "supertest";
import { expect, onTestFinished, test } from "vitest";
import { createApp } from "../app.ts";
import { openDatabase, type Database } from "../db/database.ts";
import { createEmployee } from "../employees/employees.ts";

interface TestApp {
  app: ReturnType<typeof createApp>;
  db: Database;
  authorization: string;
}

/** Creates an app with a logged-in employee and a product, which has the id 1. */
async function createTestApp({ unit = "kilogram" } = {}): Promise<TestApp> {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });
  const app = createApp({ db });
  const testApp = { app, db, authorization: await logIn({ app, db }, "anna") };
  const product = await request(app)
    .post("/products")
    .set("Authorization", testApp.authorization)
    .send({ name: "Flour", sku: "F-1", unit });
  expect(product.status).toBe(201);
  expect(product.body.id).toBe(1);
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

function post(
  { app, authorization }: Pick<TestApp, "app" | "authorization">,
  path: string,
  body: string | object,
) {
  return request(app)
    .post(path)
    .set("Authorization", authorization)
    .type("json")
    .send(body);
}

async function receive(testApp: TestApp, quantity: number) {
  const response = await post(testApp, "/products/1/receipts", { quantity });
  expect(response.status).toBe(201);
}

/** Returns the stock, which must be the same for the product and in the list. */
async function getStock({ app, authorization }: TestApp) {
  const product = await request(app)
    .get("/products/1")
    .set("Authorization", authorization);
  const list = await request(app)
    .get("/products")
    .set("Authorization", authorization);
  expect(list.body.products).toEqual([product.body]);
  return product.body.stock as number;
}

test("a receipt responds with 201, the movement and the new stock", async () => {
  const testApp = await createTestApp();
  const before = Date.now();

  const response = await post(testApp, "/products/1/receipts", {
    quantity: 12.5,
    comment: "First delivery",
  });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    movement: {
      id: expect.any(Number),
      kind: "receipt",
      quantity: 12.5,
      comment: "First delivery",
      recordedBy: "anna",
      recordedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
    },
    stock: 12.5,
  });
  const recordedAt = Date.parse(response.body.movement.recordedAt);
  expect(recordedAt).toBeGreaterThanOrEqual(before);
  expect(recordedAt).toBeLessThanOrEqual(Date.now());
  expect(await getStock(testApp)).toBe(12.5);
});

test("an issue responds with 201, the movement and the new stock", async () => {
  const testApp = await createTestApp();
  await receive(testApp, 12.5);

  const response = await post(testApp, "/products/1/issues", {
    quantity: 2.125,
    comment: "Sale",
  });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    movement: {
      id: expect.any(Number),
      kind: "issue",
      quantity: 2.125,
      comment: "Sale",
      recordedBy: "anna",
      recordedAt: expect.any(String),
    },
    stock: 10.375,
  });
  expect(await getStock(testApp)).toBe(10.375);
});

test("sums are exact, and an issue of exactly the stock leaves 0", async () => {
  const testApp = await createTestApp();
  await receive(testApp, 0.1);
  await receive(testApp, 0.2);
  expect(await getStock(testApp)).toBe(0.3);

  const response = await post(testApp, "/products/1/issues", { quantity: 0.3 });

  expect(response.status).toBe(201);
  expect(response.body.stock).toBe(0);
  expect(await getStock(testApp)).toBe(0);
});

test("an issue larger than the stock responds with 409 and leaves the stock unchanged", async () => {
  const testApp = await createTestApp();
  await receive(testApp, 2.5);

  const response = await post(testApp, "/products/1/issues", {
    quantity: 2.501,
  });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: "Quantity is larger than the stock",
    available: 2.5,
  });
  expect(await getStock(testApp)).toBe(2.5);
});

test("an issue from an empty stock responds with 409 and 0 available", async () => {
  const testApp = await createTestApp();

  const response = await post(testApp, "/products/1/issues", { quantity: 1 });

  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ available: 0 });
});

test("issues sent in parallel cannot together exceed the stock", async () => {
  const testApp = await createTestApp();
  await receive(testApp, 10);

  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      post(testApp, "/products/1/issues", { quantity: 3 }),
    ),
  );

  const statuses = responses.map((response) => response.status);
  expect(statuses.sort()).toEqual([201, 201, 201, 409, 409]);
  expect(await getStock(testApp)).toBe(1);
});

const pieceRule =
  "Quantity must be a whole number greater than 0 and at most 1000000";
const fractionRule =
  "Quantity must be a number greater than 0 and at most 1000000, with at most 3 decimal places";

test.each<[string, string, unknown, string]>([
  ["no quantity", "kilogram", undefined, fractionRule],
  ["a null quantity", "kilogram", null, fractionRule],
  ["a quantity sent as text", "kilogram", "5", fractionRule],
  ["a quantity in a list", "kilogram", [5], fractionRule],
  ["a quantity of 0", "kilogram", 0, fractionRule],
  ["a negative quantity", "kilogram", -1, fractionRule],
  ["a quantity above the limit", "kilogram", 1_000_000.001, fractionRule],
  ["4 decimal places", "kilogram", 1.0005, fractionRule],
  ["4 decimal places", "metre", 0.0001, fractionRule],
  ["4 decimal places", "litre", 999_999.9999, fractionRule],
  ["a quantity sent as text", "piece", "5", pieceRule],
  ["a fraction", "piece", 1.5, pieceRule],
  ["a quantity of 0", "piece", 0, pieceRule],
  ["a quantity above the limit", "piece", 1_000_001, pieceRule],
])(
  "a movement with %s responds with 400 for the unit %s",
  async (_case, unit, quantity, error) => {
    const testApp = await createTestApp({ unit });
    await receive(testApp, 1);

    for (const path of ["/products/1/receipts", "/products/1/issues"]) {
      const response = await post(testApp, path, { quantity });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error });
    }
    expect(await getStock(testApp)).toBe(1);
  },
);

test("a quantity too large to be a number responds with 400", async () => {
  const testApp = await createTestApp();

  const response = await post(
    testApp,
    "/products/1/receipts",
    '{"quantity":1e999}',
  );

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: fractionRule });
});

test.each([
  ["piece", 1],
  ["piece", 1_000_000],
  ["kilogram", 0.001],
  ["kilogram", 1_000_000],
  // In binary, 1000 times these numbers is not whole.
  ["kilogram", 1.005],
  ["metre", 4.035],
  ["litre", 999_999.999],
])(
  "a movement in the unit %s can have the quantity %d",
  async (unit, quantity) => {
    const testApp = await createTestApp({ unit });

    const receipt = await post(testApp, "/products/1/receipts", { quantity });

    expect(receipt.status).toBe(201);
    expect(receipt.body.movement.quantity).toBe(quantity);
    expect(receipt.body.stock).toBe(quantity);
    const issue = await post(testApp, "/products/1/issues", { quantity });
    expect(issue.status).toBe(201);
    expect(issue.body.movement.quantity).toBe(quantity);
    expect(issue.body.stock).toBe(0);
  },
);

test.each([
  ["missing", undefined],
  ["null", null],
  ["empty", ""],
  ["only spaces", "   "],
  ["more than 500 spaces", " ".repeat(501)],
])("a comment that is %s is returned as null", async (_case, comment) => {
  const testApp = await createTestApp();

  const response = await post(testApp, "/products/1/receipts", {
    quantity: 1,
    comment,
  });

  expect(response.status).toBe(201);
  expect(response.body.movement.comment).toBeNull();
});

test("a comment can have 500 characters", async () => {
  const testApp = await createTestApp();
  // Each emoji is one character, but two UTF-16 units.
  const comment = "🔩".repeat(500);

  const response = await post(testApp, "/products/1/receipts", {
    quantity: 1,
    comment,
  });

  expect(response.status).toBe(201);
  expect(response.body.movement.comment).toBe(comment);
});

test.each<[string, unknown]>([
  ["of 501 characters", "я".repeat(501)],
  ["that is a number", 5],
  ["that is false", false],
])("a comment %s responds with 400", async (_case, comment) => {
  const testApp = await createTestApp();

  const response = await post(testApp, "/products/1/receipts", {
    quantity: 1,
    comment,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: "Comment must be text of at most 500 characters",
  });
  expect(await getStock(testApp)).toBe(0);
});

const endpoints = [["receipts"], ["issues"]];

test.each(endpoints)(
  "the author and the time of %s cannot be set in the body",
  async (endpoint) => {
    const testApp = await createTestApp();
    await receive(testApp, 5);
    await logIn(testApp, "boris");
    const before = Date.now();

    const response = await post(testApp, `/products/1/${endpoint}`, {
      quantity: 1,
      id: 77,
      kind: "other",
      recordedBy: "boris",
      employeeId: 2,
      recordedAt: "2020-01-01T00:00:00.000Z",
      stock: 100,
    });

    expect(response.status).toBe(201);
    const { movement, stock } = response.body;
    expect(movement.id).not.toBe(77);
    expect(movement.kind).toBe(endpoint === "receipts" ? "receipt" : "issue");
    expect(movement.recordedBy).toBe("anna");
    expect(Date.parse(movement.recordedAt)).toBeGreaterThanOrEqual(before);
    expect(stock).toBe(endpoint === "receipts" ? 6 : 4);
  },
);

test("each movement has the employee who recorded it as its author", async () => {
  const testApp = await createTestApp();
  const boris = {
    ...testApp,
    authorization: await logIn(testApp, "boris"),
  };

  const first = await post(testApp, "/products/1/receipts", { quantity: 1 });
  const second = await post(boris, "/products/1/issues", { quantity: 1 });

  expect(first.body.movement.recordedBy).toBe("anna");
  expect(second.body.movement.recordedBy).toBe("boris");
  expect(second.body.movement.id).toBeGreaterThan(first.body.movement.id);
});

test("a movement changes the stock of its own product only", async () => {
  const testApp = await createTestApp();
  await receive(testApp, 5);
  const other = await post(testApp, "/products", {
    name: "Sugar",
    sku: "S-1",
    unit: "kilogram",
  });
  const path = `/products/${other.body.id}`;

  const issue = await post(testApp, `${path}/issues`, { quantity: 1 });
  const receipt = await post(testApp, `${path}/receipts`, { quantity: 2 });

  expect(issue.status).toBe(409);
  expect(issue.body.available).toBe(0);
  expect(receipt.body.stock).toBe(2);
  const product = await request(testApp.app)
    .get("/products/1")
    .set("Authorization", testApp.authorization);
  expect(product.body.stock).toBe(5);
});

test.each([
  ["receipts", "999"],
  ["issues", "999"],
  ["receipts", "abc"],
  ["issues", "abc"],
  ["receipts", "01"],
  ["issues", "01"],
])("%s of an unknown product %s respond with 404", async (endpoint, id) => {
  const testApp = await createTestApp();

  const response = await post(testApp, `/products/${id}/${endpoint}`, {
    quantity: 1,
  });

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Not found" });
});

test.each([
  ["receipts", "{malformed"],
  ["issues", "{malformed"],
  ["receipts", "[]"],
  ["issues", "[]"],
])("%s with the body %s respond with 400", async (endpoint, body) => {
  const testApp = await createTestApp();

  const response = await post(testApp, `/products/1/${endpoint}`, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "Invalid request body" });
});

test.each(endpoints)(
  "%s with a body that is not JSON respond with 400",
  async (endpoint) => {
    const testApp = await createTestApp();

    const response = await post(testApp, `/products/1/${endpoint}`, {
      quantity: 1,
    }).type("form");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid request body" });
  },
);

test.each(endpoints)(
  "%s without a valid token respond with 401 before the body is parsed",
  async (endpoint) => {
    const testApp = await createTestApp();
    await receive(testApp, 5);

    for (const body of ['{"quantity":1}', "{malformed"]) {
      const response = await post(
        { ...testApp, authorization: "Bearer unknown" },
        `/products/1/${endpoint}`,
        body,
      );

      expect(response.status).toBe(401);
      expect(response.body).toEqual({ error: "Unauthorized" });
    }
    expect(await getStock(testApp)).toBe(5);
  },
);

test.each(endpoints)(
  "%s without a token respond with 401",
  async (endpoint) => {
    const testApp = await createTestApp();

    const response = await request(testApp.app)
      .post(`/products/1/${endpoint}`)
      .send({ quantity: 1 });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Unauthorized" });
    expect(await getStock(testApp)).toBe(0);
  },
);

test("spaces at the ends of a comment are removed and do not count towards the length", async () => {
  const testApp = await createTestApp();
  const comment = `a  ${"b".repeat(497)}`;

  const response = await post(testApp, "/products/1/receipts", {
    quantity: 1,
    comment: `  ${comment}  `,
  });

  expect(response.status).toBe(201);
  expect(response.body.movement.comment).toBe(comment);
});
