import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "../app.ts";
import { openDatabase } from "../db/database.ts";
import { createEmployee } from "../employees/employees.ts";

const bolt = { name: "Bolt M6", sku: "AB-1", unit: "piece" };

/** Creates an app with a logged-in employee. */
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
  return { app, authorization: `Bearer ${login.body.token}` };
}

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

function get({ app, authorization }: TestApp, path: string) {
  return request(app).get(path).set("Authorization", authorization);
}

function postProduct({ app, authorization }: TestApp, body: string | object) {
  return request(app)
    .post("/products")
    .set("Authorization", authorization)
    .type("json")
    .send(body);
}

async function createProduct(testApp: TestApp, body: object) {
  const response = await postProduct(testApp, body);
  expect(response.status).toBe(201);
  return response.body;
}

test("creating a product responds with 201 and the product with a stock of 0", async () => {
  const testApp = await createTestApp();

  const response = await postProduct(testApp, bolt);

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number),
    name: "Bolt M6",
    sku: "AB-1",
    unit: "piece",
    stock: 0,
    archived: false,
  });
});

test("a created product can be viewed by its id", async () => {
  const testApp = await createTestApp();
  await createProduct(testApp, { ...bolt, sku: "other" });
  const product = await createProduct(testApp, bolt);

  const response = await get(testApp, `/products/${product.id}`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...bolt,
    id: product.id,
    stock: 0,
    archived: false,
  });
});

test("unknown fields are ignored, so a new product still has a stock of 0", async () => {
  const testApp = await createTestApp();

  const product = await createProduct(testApp, {
    ...bolt,
    id: 77,
    stock: 5,
    color: "red",
  });

  expect(product).toEqual({
    ...bolt,
    id: product.id,
    stock: 0,
    archived: false,
  });
  expect(product.id).not.toBe(77);
});

test.each([
  ["an unknown id", "999"],
  ["zero", "0"],
  ["a negative id", "-1"],
  ["a fraction", "1.5"],
  ["text", "abc"],
  ["a number with extra text", "1abc"],
  ["another notation of an existing id", "1e0"],
  ["a leading zero", "01"],
  ["an encoded space", "1%20"],
  ["a malformed encoding", "%zz"],
  ["a huge number", "9".repeat(400)],
])("viewing a product by %s responds with 404", async (_case, id) => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => consoleError.mockRestore());
  const testApp = await createTestApp();
  const product = await createProduct(testApp, bolt);
  // The cases above rely on this id.
  expect(product.id).toBe(1);

  const response = await get(testApp, `/products/${id}`);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Not found" });
  expect(consoleError).not.toHaveBeenCalled();
});

const nameRule = "Name must have 1 to 200 characters";
const skuRule =
  "SKU must have 1 to 64 characters: Latin letters, digits, spaces, '.', '_', '-' and '/'";
const unitRule = "Unit must be one of: piece, kilogram, metre, litre";

test.each<[string, object, string]>([
  ["no name", { name: undefined }, nameRule],
  ["a null name", { name: null }, nameRule],
  ["a name that is not text", { name: 5 }, nameRule],
  ["an empty name", { name: "" }, nameRule],
  ["a name of only spaces", { name: "   " }, nameRule],
  ["a name of 201 characters", { name: "я".repeat(201) }, nameRule],
  ["no SKU", { sku: undefined }, skuRule],
  ["a SKU that is not text", { sku: 123 }, skuRule],
  ["an empty SKU", { sku: "" }, skuRule],
  ["a SKU of only spaces", { sku: "   " }, skuRule],
  ["a SKU of 65 characters", { sku: "A".repeat(65) }, skuRule],
  ["a SKU with a Cyrillic letter", { sku: "АB-1" }, skuRule],
  ["a SKU with another symbol", { sku: "AB#1" }, skuRule],
  ["a SKU with a line break inside", { sku: "AB\n1" }, skuRule],
  ["no unit", { unit: undefined }, unitRule],
  ["an unknown unit", { unit: "box" }, unitRule],
  ["a unit in another case", { unit: "Piece" }, unitRule],
  ["a unit in a list", { unit: ["piece"] }, unitRule],
])(
  "creating a product with %s responds with 400",
  async (_case, change, error) => {
    const testApp = await createTestApp();

    const response = await postProduct(testApp, { ...bolt, ...change });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
  },
);

test.each([
  ["malformed JSON", '{"name": "Bolt'],
  ["a list", "[]"],
])("creating a product with %s responds with 400", async (_case, body) => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => consoleError.mockRestore());
  const testApp = await createTestApp();

  const response = await postProduct(testApp, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "Invalid request body" });
  expect(consoleError).not.toHaveBeenCalled();
});

test("an empty body responds with 400 and names a broken rule", async () => {
  const testApp = await createTestApp();

  const response = await postProduct(testApp, "");

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: nameRule });
});

test("a body that is not JSON responds with 400", async () => {
  const testApp = await createTestApp();

  const response = await postProduct(testApp, bolt).type("form");

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "Invalid request body" });
});

test.each([
  ["a name of 1 character", { name: "я" }],
  // Each emoji is one character, but two UTF-16 units.
  ["a name of 200 emoji", { name: "🔩".repeat(200) }],
  ["a SKU of 1 character", { sku: "7" }],
  ["a SKU of 64 characters", { sku: "A".repeat(64) }],
  ["a SKU with every kind of character", { sku: "aZ 09._-/" }],
  ["the unit piece", { unit: "piece" }],
  ["the unit kilogram", { unit: "kilogram" }],
  ["the unit metre", { unit: "metre" }],
  ["the unit litre", { unit: "litre" }],
])("a product can have %s", async (_case, change) => {
  const testApp = await createTestApp();

  const product = await createProduct(testApp, { ...bolt, ...change });

  expect(product).toEqual({
    ...bolt,
    ...change,
    id: product.id,
    stock: 0,
    archived: false,
  });
});

test("extra spaces are removed from the name and the SKU", async () => {
  const testApp = await createTestApp();

  const product = await createProduct(testApp, {
    ...bolt,
    name: "  Bolt  M6 ",
    sku: "  Ab   1  x ",
  });

  // Only a SKU has its inner spaces changed.
  expect(product.name).toBe("Bolt  M6");
  expect(product.sku).toBe("Ab 1 x");
});

test("spaces that are removed do not count towards the length", async () => {
  const testApp = await createTestApp();
  const name = "n".repeat(200);
  const sku = `${"A".repeat(31)} ${"B".repeat(32)}`;

  const product = await createProduct(testApp, {
    ...bolt,
    name: `  ${name}  `,
    sku: `  ${sku.replace(" ", "     ")}  `,
  });

  expect(product).toMatchObject({ name, sku });
});

test.each([
  ["the same SKU", "Ab 1"],
  ["a SKU in another case", "aB 1"],
  ["a SKU with extra spaces", "  Ab   1 "],
])("creating a product with %s responds with 409", async (_case, sku) => {
  const testApp = await createTestApp();
  const product = await createProduct(testApp, { ...bolt, sku: "Ab 1" });

  const response = await postProduct(testApp, { ...bolt, name: "Nut", sku });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: expect.stringMatching(/^SKU ".+" is already taken$/),
  });
  // The existing product keeps its name and the case of its SKU.
  const existing = await get(testApp, `/products/${product.id}`);
  expect(existing.body).toEqual(product);
});

test("SKUs that differ in a space are different", async () => {
  const testApp = await createTestApp();

  await createProduct(testApp, { ...bolt, sku: "AB 1" });
  await createProduct(testApp, { ...bolt, sku: "AB1" });
});

test("the list is empty before any product is created", async () => {
  const testApp = await createTestApp();

  const response = await get(testApp, "/products");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ products: [] });
});

test("the list has all products with their stock", async () => {
  const testApp = await createTestApp();
  const first = await createProduct(testApp, bolt);
  const second = await createProduct(testApp, {
    name: "Cable",
    sku: "C-1",
    unit: "metre",
  });

  const response = await get(testApp, "/products");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ products: [first, second] });
  expect(first.stock).toBe(0);
});

test("the list is sorted by name without regard to case, then by SKU", async () => {
  const testApp = await createTestApp();
  // In the order of character codes, capitals come first and "Ё" comes before "А".
  const sorted = [
    ["anchor", "S-9"],
    ["Bolt", "S-1"],
    ["bolt", "s-2"],
    ["BOLT", "S-3"],
    ["cable", "S-8"],
    ["ацетон", "S-7"],
    ["Гайка", "S-4"],
    ["гайка", "s-5"],
    ["ГАЙКА", "S-6"],
    ["Ёрш", "S-11"],
    ["жгут", "S-10"],
    ["Клей", "S-12"],
  ];
  for (const index of [7, 2, 10, 0, 5, 11, 3, 8, 1, 9, 6, 4]) {
    const [name, sku] = sorted[index]!;
    await createProduct(testApp, { name, sku, unit: "piece" });
  }

  const response = await get(testApp, "/products");

  const products: { name: string; sku: string }[] = response.body.products;
  expect(products.map(({ name, sku }) => [name, sku])).toEqual(sorted);
});

test("two products can have the same name", async () => {
  const testApp = await createTestApp();
  const second = await createProduct(testApp, { ...bolt, sku: "AB-2" });
  const first = await createProduct(testApp, { ...bolt, sku: "AB-1" });

  const response = await get(testApp, "/products");

  expect(response.body).toEqual({ products: [first, second] });
});

test.each([
  ["creating a product", "post", "/products"],
  ["listing products", "get", "/products"],
  ["viewing a product", "get", "/products/1"],
] as const)(
  "%s without a token responds with 401",
  async (_case, method, path) => {
    const testApp = await createTestApp();
    await createProduct(testApp, bolt);

    const response = await request(testApp.app)[method](path);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Unauthorized" });
  },
);

test("creating a product checks the token before it parses the body", async () => {
  const { app } = await createTestApp();

  const response = await request(app)
    .post("/products")
    .type("json")
    .send("{malformed");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Unauthorized" });
});
