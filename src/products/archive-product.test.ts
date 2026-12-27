import request from "supertest";
import { expect, onTestFinished, test } from "vitest";
import { createApp } from "../app.ts";
import { openDatabase } from "../db/database.ts";
import { createEmployee } from "../employees/employees.ts";

const bolt = { name: "Bolt M6", sku: "AB-1", unit: "piece" };

/** Creates an app with a logged-in employee and the product `bolt`, which has the id 1. */
async function createTestApp() {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });
  const credentials = { username: "anna", password: "correct horse battery" };
  await createEmployee(db, credentials);
  const app = createApp({ db });
  const login = await request(app).post("/auth/login").send(credentials);
  expect(login.status).toBe(200);
  const testApp = { app, authorization: `Bearer ${login.body.token}` };
  const product = await create(testApp, "/products", bolt);
  expect(product.id).toBe(1);
  return testApp;
}

interface TestApp {
  app: ReturnType<typeof createApp>;
  authorization: string;
}

function send(
  { app, authorization }: TestApp,
  method: "get" | "post" | "patch",
  path: string,
  body?: object,
) {
  return request(app)
    [method](path)
    .set("Authorization", authorization)
    .send(body);
}

/** Creates a product or records a movement, and returns the response body. */
async function create(testApp: TestApp, path: string, body: object) {
  const response = await send(testApp, "post", path, body);
  expect(response.status).toBe(201);
  return response.body;
}

/** Sends a request that must respond with 200, and returns the response body. */
async function succeed(
  testApp: TestApp,
  method: "get" | "post" | "patch",
  path: string,
  body?: object,
) {
  const response = await send(testApp, method, path, body);
  expect(response.status).toBe(200);
  return response.body;
}

test("archiving and unarchiving a product respond with 200 and the product", async () => {
  const testApp = await createTestApp();
  const other = await create(testApp, "/products", { ...bolt, sku: "other" });
  const product = { ...bolt, id: 1, stock: 0 };

  const archived = await succeed(testApp, "post", "/products/1/archive");

  expect(archived).toEqual({ ...product, archived: true });
  expect(await succeed(testApp, "get", "/products/1")).toEqual(archived);
  expect(await succeed(testApp, "get", `/products/${other.id}`)).toEqual(other);

  const unarchived = await succeed(testApp, "post", "/products/1/unarchive");

  expect(unarchived).toEqual({ ...product, archived: false });
  expect(await succeed(testApp, "get", "/products/1")).toEqual(unarchived);
});

test("archiving an archived product succeeds and changes nothing", async () => {
  const testApp = await createTestApp();
  const archived = await succeed(testApp, "post", "/products/1/archive");

  expect(await succeed(testApp, "post", "/products/1/archive")).toEqual(
    archived,
  );
  expect(await succeed(testApp, "get", "/products/1")).toEqual(archived);
});

test("unarchiving a product that is not archived succeeds and changes nothing, even if it has stock", async () => {
  const testApp = await createTestApp();
  await create(testApp, "/products/1/receipts", { quantity: 5 });
  const product = await succeed(testApp, "get", "/products/1");

  expect(await succeed(testApp, "post", "/products/1/unarchive")).toEqual(
    product,
  );
  expect(await succeed(testApp, "get", "/products/1")).toEqual(product);
});

test("archiving a product with stock responds with 409 and changes nothing, until the stock is 0", async () => {
  const testApp = await createTestApp();
  await create(testApp, "/products/1/receipts", { quantity: 5 });

  const response = await send(testApp, "post", "/products/1/archive");

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: "Product cannot be archived because it has stock",
  });
  expect(await succeed(testApp, "get", "/products/1")).toEqual({
    ...bolt,
    id: 1,
    stock: 5,
    archived: false,
  });

  await create(testApp, "/products/1/issues", { quantity: 5 });
  const archived = await succeed(testApp, "post", "/products/1/archive");
  expect(archived).toMatchObject({ stock: 0, archived: true });
});

test.each([
  ["archiving", "an unknown id", "/products/999/archive"],
  ["archiving", "an id that is not valid", "/products/1abc/archive"],
  ["unarchiving", "an unknown id", "/products/999/unarchive"],
  ["unarchiving", "an id that is not valid", "/products/1abc/unarchive"],
])("%s a product by %s responds with 404", async (_action, _case, path) => {
  const testApp = await createTestApp();

  const response = await send(testApp, "post", path);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Not found" });
});

test("archiving and unarchiving without a token respond with 401 and change nothing", async () => {
  const testApp = await createTestApp();
  const { app } = testApp;

  const archive = await request(app).post("/products/1/archive");

  expect(archive.status).toBe(401);
  expect(archive.body).toEqual({ error: "Unauthorized" });
  expect(await succeed(testApp, "get", "/products/1")).toMatchObject({
    archived: false,
  });

  await succeed(testApp, "post", "/products/1/archive");
  const unarchive = await request(app).post("/products/1/unarchive");

  expect(unarchive.status).toBe(401);
  expect(unarchive.body).toEqual({ error: "Unauthorized" });
  expect(await succeed(testApp, "get", "/products/1")).toMatchObject({
    archived: true,
  });
});

test("the list leaves archived products out, and ?archived=true returns only them, in the same order", async () => {
  const testApp = await createTestApp();
  const products = [];
  for (const [name, sku] of [
    ["cable", "C-1"],
    ["Гайка", "G-1"],
    ["bolt m6", "AB-0"],
    ["Anchor", "A-1"],
  ]) {
    products.push(
      await create(testApp, "/products", { name, sku, unit: "piece" }),
    );
  }
  const [cable, nut, smallBolt, anchor] = products;
  for (const { id } of [nut, cable, smallBolt]) {
    await succeed(testApp, "post", `/products/${id}/archive`);
  }
  await succeed(testApp, "post", "/products/1/archive");
  const current = { products: [anchor] };

  expect(await succeed(testApp, "get", "/products")).toEqual(current);
  expect(await succeed(testApp, "get", "/products?archived=false")).toEqual(
    current,
  );
  expect(await succeed(testApp, "get", "/products?archived=true")).toEqual({
    products: [smallBolt, { ...bolt, id: 1, stock: 0 }, cable, nut].map(
      (product) => ({ ...product, archived: true }),
    ),
  });

  await succeed(testApp, "post", `/products/${cable.id}/unarchive`);

  expect(await succeed(testApp, "get", "/products")).toEqual({
    products: [anchor, cable],
  });
});

test.each([
  ["empty", "archived="],
  ["a number", "archived=1"],
  ["in another case", "archived=True"],
  ["given twice", "archived=true&archived=true"],
])(
  "listing products with archived %s responds with 400",
  async (_case, query) => {
    const testApp = await createTestApp();

    const response = await send(testApp, "get", `/products?${query}`);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "archived must be true or false" });
  },
);

test.each([
  ["a receipt", "post", "/products/1/receipts", { quantity: 5 }],
  ["an issue", "post", "/products/1/issues", { quantity: 5 }],
  ["a change", "patch", "/products/1", { name: "Nut", sku: "N-1" }],
  ["a change of no fields", "patch", "/products/1", {}],
] as const)(
  "%s for an archived product responds with 409 and changes nothing",
  async (_case, method, path, body) => {
    const testApp = await createTestApp();
    await create(testApp, "/products/1/receipts", { quantity: 5 });
    await create(testApp, "/products/1/issues", { quantity: 5 });
    const history = await succeed(testApp, "get", "/products/1/movements");
    expect(history.movements).toHaveLength(2);
    const archived = await succeed(testApp, "post", "/products/1/archive");

    const response = await send(testApp, method, path, body);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Product is archived" });
    expect(await succeed(testApp, "get", "/products/1")).toEqual(archived);
    expect(await succeed(testApp, "get", "/products/1/movements")).toEqual(
      history,
    );
  },
);

test.each([
  ["a receipt", "post", "/products/1/receipts", { quantity: 0 }],
  ["an issue", "post", "/products/1/issues", { quantity: 0 }],
  ["a change", "patch", "/products/1", { name: "" }],
] as const)(
  "%s with an invalid value for an archived product responds with 400",
  async (_case, method, path, body) => {
    const testApp = await createTestApp();
    await succeed(testApp, "post", "/products/1/archive");

    const response = await send(testApp, method, path, body);

    expect(response.status).toBe(400);
  },
);

test("receipts, issues and changes work again after unarchiving", async () => {
  const testApp = await createTestApp();
  await succeed(testApp, "post", "/products/1/archive");
  await succeed(testApp, "post", "/products/1/unarchive");
  const change = { name: "Nut", sku: "N-1", unit: "metre" };

  expect(await succeed(testApp, "patch", "/products/1", change)).toEqual({
    ...change,
    id: 1,
    stock: 0,
    archived: false,
  });
  const receipt = await create(testApp, "/products/1/receipts", {
    quantity: 5,
  });
  expect(receipt.stock).toBe(5);
  const issue = await create(testApp, "/products/1/issues", { quantity: 2 });
  expect(issue.stock).toBe(3);
});

test("the SKU of an archived product stays taken when creating and when changing another product", async () => {
  const testApp = await createTestApp();
  const other = await create(testApp, "/products", { ...bolt, sku: "other" });
  await succeed(testApp, "post", "/products/1/archive");
  const conflict = { error: 'SKU "ab-1" is already taken' };

  const creation = await send(testApp, "post", "/products", {
    ...bolt,
    sku: "ab-1",
  });
  const change = await send(testApp, "patch", `/products/${other.id}`, {
    sku: "ab-1",
  });

  expect(creation.status).toBe(409);
  expect(creation.body).toEqual(conflict);
  expect(change.status).toBe(409);
  expect(change.body).toEqual(conflict);
  expect(await succeed(testApp, "get", "/products")).toEqual({
    products: [other],
  });
});
