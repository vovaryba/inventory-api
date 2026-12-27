import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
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

/** Creates a product or records a movement, and returns the response body. */
async function create(
  { app, authorization }: TestApp,
  path: string,
  body: object,
) {
  const response = await request(app)
    .post(path)
    .set("Authorization", authorization)
    .send(body);
  expect(response.status).toBe(201);
  return response.body;
}

function patch(
  { app, authorization }: TestApp,
  path: string,
  body: string | object,
) {
  return request(app)
    .patch(path)
    .set("Authorization", authorization)
    .type("json")
    .send(body);
}

async function getProduct({ app, authorization }: TestApp, id = 1) {
  const response = await request(app)
    .get(`/products/${id}`)
    .set("Authorization", authorization);
  expect(response.status).toBe(200);
  return response.body;
}

test.each([
  ["the name", { name: "Bolt M8" }],
  ["the SKU", { sku: "AB-2" }],
  ["the unit", { unit: "kilogram" }],
  ["all fields", { name: "Cable", sku: "C-1", unit: "metre" }],
  ["no fields", {}],
])(
  "changing %s responds with 200 and leaves the other fields as they are",
  async (_case, change) => {
    const testApp = await createTestApp();
    const other = await create(testApp, "/products", { ...bolt, sku: "other" });

    const response = await patch(testApp, "/products/1", change);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      ...bolt,
      ...change,
      id: 1,
      stock: 0,
      archived: false,
    });
    expect(await getProduct(testApp)).toEqual(response.body);
    expect(await getProduct(testApp, other.id)).toEqual(other);
  },
);

test("unknown fields are ignored, so the stock cannot be changed", async () => {
  const testApp = await createTestApp();
  await create(testApp, "/products/1/receipts", { quantity: 5 });

  const response = await patch(testApp, "/products/1", {
    name: "Bolt M8",
    id: 77,
    stock: 100,
    color: "red",
  });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...bolt,
    name: "Bolt M8",
    id: 1,
    stock: 5,
    archived: false,
  });
  expect(await getProduct(testApp)).toEqual(response.body);
});

test.each([
  ["an unknown id", "999"],
  ["an id that is not valid", "1abc"],
])("changing a product by %s responds with 404", async (_case, id) => {
  const testApp = await createTestApp();

  const response = await patch(testApp, `/products/${id}`, { name: "Nut" });

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Not found" });
  expect(await getProduct(testApp)).toMatchObject(bolt);
});

test("changing a product without a token responds with 401, even if the body is malformed", async () => {
  const testApp = await createTestApp();

  for (const body of ['{"name":"Nut"}', "{malformed"]) {
    const response = await request(testApp.app)
      .patch("/products/1")
      .type("json")
      .send(body);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Unauthorized" });
  }
  expect(await getProduct(testApp)).toMatchObject(bolt);
});

const nameRule = "Name must have 1 to 200 characters";
const skuRule =
  "SKU must have 1 to 64 characters: Latin letters, digits, spaces, '.', '_', '-' and '/'";
const unitRule = "Unit must be one of: piece, kilogram, metre, litre";

test.each<[string, object, string]>([
  ["a null name", { name: null, sku: "AB-2" }, nameRule],
  ["a name of only spaces", { name: "   ", sku: "AB-2" }, nameRule],
  ["a name of 201 characters", { name: "я".repeat(201) }, nameRule],
  ["a null SKU", { name: "Nut", sku: null }, skuRule],
  ["an empty SKU", { name: "Nut", sku: "" }, skuRule],
  ["a SKU with another symbol", { name: "Nut", sku: "AB#1" }, skuRule],
  ["a null unit", { name: "Nut", unit: null }, unitRule],
  ["an unknown unit", { name: "Nut", sku: "AB-2", unit: "box" }, unitRule],
])(
  "changing a product to %s responds with 400 and changes nothing",
  async (_case, change, error) => {
    const testApp = await createTestApp();

    const response = await patch(testApp, "/products/1", change);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
    expect(await getProduct(testApp)).toEqual({
      ...bolt,
      id: 1,
      stock: 0,
      archived: false,
    });
  },
);

test.each([
  ["malformed JSON", '{"name": "Nut'],
  ["a list", "[]"],
])("changing a product with %s responds with 400", async (_case, body) => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => consoleError.mockRestore());
  const testApp = await createTestApp();

  const response = await patch(testApp, "/products/1", body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "Invalid request body" });
  expect(consoleError).not.toHaveBeenCalled();
});

test("extra spaces are removed from a new name and SKU", async () => {
  const testApp = await createTestApp();

  const response = await patch(testApp, "/products/1", {
    name: "  Bolt  M8 ",
    sku: "  Ab   2 ",
  });

  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ name: "Bolt  M8", sku: "Ab 2" });
});

test.each([
  ["the SKU of another product", "Cd 1"],
  ["the SKU of another product in another case", "cD 1"],
  ["the SKU of another product with extra spaces", "  Cd   1 "],
])(
  "changing a product to %s responds with 409 and changes nothing",
  async (_case, sku) => {
    const testApp = await createTestApp();
    const other = await create(testApp, "/products", { ...bolt, sku: "Cd 1" });

    const response = await patch(testApp, "/products/1", {
      name: "Nut",
      sku,
      unit: "metre",
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: expect.stringMatching(/^SKU "cd 1" is already taken$/i),
    });
    expect(await getProduct(testApp)).toEqual({
      ...bolt,
      id: 1,
      stock: 0,
      archived: false,
    });
    expect(await getProduct(testApp, other.id)).toEqual(other);
  },
);

test.each([
  ["the same", "AB-1"],
  ["in another case", "ab-1"],
])("a product's own SKU, %s, is not a conflict", async (_case, sku) => {
  const testApp = await createTestApp();

  const response = await patch(testApp, "/products/1", { sku });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...bolt,
    sku,
    id: 1,
    stock: 0,
    archived: false,
  });
  expect(await getProduct(testApp)).toEqual(response.body);
});

test("the old SKU can be used again after it is changed", async () => {
  const testApp = await createTestApp();
  expect((await patch(testApp, "/products/1", { sku: "AB-2" })).status).toBe(
    200,
  );

  await create(testApp, "/products", bolt);
});

test.each([
  ["in stock", []],
  ["with a stock of 0", [{ quantity: 5 }]],
])(
  "changing the unit of a product with movements, %s, responds with 409 and changes nothing",
  async (_case, issues) => {
    const testApp = await createTestApp();
    await create(testApp, "/products/1/receipts", { quantity: 5 });
    for (const issue of issues) {
      await create(testApp, "/products/1/issues", issue);
    }
    const before = await getProduct(testApp);

    const response = await patch(testApp, "/products/1", {
      name: "Nut",
      sku: "AB-2",
      unit: "kilogram",
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: "Unit cannot be changed because the product has movements",
    });
    expect(await getProduct(testApp)).toEqual(before);
  },
);

test("the name and SKU of a product with movements can be changed, also when its own unit is sent", async () => {
  const testApp = await createTestApp();
  await create(testApp, "/products/1/receipts", { quantity: 5 });
  const change = { name: "Nut", sku: "N-1", unit: "piece" };

  const response = await patch(testApp, "/products/1", change);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...change,
    id: 1,
    stock: 5,
    archived: false,
  });
});

test("movements of another product do not fix the unit", async () => {
  const testApp = await createTestApp();
  const other = await create(testApp, "/products", { ...bolt, sku: "other" });
  await create(testApp, `/products/${other.id}/receipts`, { quantity: 5 });

  const response = await patch(testApp, "/products/1", { unit: "metre" });

  expect(response.status).toBe(200);
  expect(response.body.unit).toBe("metre");
});
