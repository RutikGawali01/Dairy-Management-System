import assert from "node:assert/strict";
import { parsePaginationQuery, buildPaginationMeta } from "../utils/pagination.js";

console.log("Running pagination helper tests...");

// 1. No query params -> unpaginated (backward compatible)
assert.deepEqual(parsePaginationQuery({}), { isPaginated: false, skip: 0 });
assert.deepEqual(parsePaginationQuery({ page: "", limit: "" }), { isPaginated: false, skip: 0 });

// 2. Valid page & limit
assert.deepEqual(parsePaginationQuery({ page: "2", limit: "10" }), {
  isPaginated: true,
  page: 2,
  limit: 10,
  skip: 10,
});

// 3. Clamp negative/zero page & enforce maxLimit
assert.deepEqual(parsePaginationQuery({ page: "-3", limit: "500" }, 20, 100), {
  isPaginated: true,
  page: 1,
  limit: 100,
  skip: 0,
});

// 4. buildPaginationMeta
assert.deepEqual(buildPaginationMeta(25, 2, 10), {
  page: 2,
  limit: 10,
  total: 25,
  totalPages: 3,
});
assert.deepEqual(buildPaginationMeta(0, 1, 10), {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 1,
});

console.log("✅ All pagination helper tests passed!");

