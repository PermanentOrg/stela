import request, { type Response } from "supertest";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from "vitest";
import { logger } from "@stela/logger";
import { app } from "../../app.js";
import { db } from "../../database.js";
import { runFixtures } from "../../../test/run_fixtures.js";
import { mockExtractUserEmailFromAuthToken } from "../../../test/middleware_mocks.js";
import type { GetMilestonesResponse } from "../models.js";

vi.mock("../../database");
vi.mock("../../middleware");
vi.mock("@stela/logger");

const loadFixtures = async (): Promise<void> => {
	await runFixtures(db, [
		"archive.fixtures.create_test_accounts",
		"archive.fixtures.create_test_archives",
		"archive.fixtures.create_test_account_archives",
		"archive.fixtures.create_test_milestones",
	]);
};

const clearDatabase = async (): Promise<void> => {
	await db.query(
		"TRUNCATE account, archive, account_archive, profile_item, locn CASCADE",
	);
};

const getBody = (response: Response): GetMilestonesResponse =>
	(response as { body: GetMilestonesResponse }).body;

const titles = (response: Response): Array<string | null> =>
	getBody(response).items.map((item) => item.title);

describe("GET /archives/{id}/milestones", () => {
	const agent = request(app);

	beforeEach(async () => {
		mockExtractUserEmailFromAuthToken();
		await clearDatabase();
		await loadFixtures();
	});

	afterEach(() => {
		vi.clearAllMocks();
	});

	afterAll(async () => {
		await clearDatabase();
	});

	test("returns only public milestones to an unauthenticated caller, newest first", async () => {
		const response = await agent
			.get("/api/v2/archives/1/milestones?pageSize=10")
			.expect(200);
		expect(titles(response)).toEqual(["Moved to Paris", "Born"]);
	});

	test("returns private milestones to an archive member", async () => {
		mockExtractUserEmailFromAuthToken("test+1@permanent.org");
		const response = await agent
			.get("/api/v2/archives/1/milestones?pageSize=10")
			.expect(200);
		expect(titles(response)).toEqual([
			"Moved to London",
			"Moved to Paris",
			"Born",
		]);
	});

	test("does not return private milestones to a non-member", async () => {
		mockExtractUserEmailFromAuthToken("test+2@permanent.org");
		const response = await agent
			.get("/api/v2/archives/1/milestones?pageSize=10")
			.expect(200);
		expect(titles(response)).toEqual(["Moved to Paris", "Born"]);
	});

	test("returns an empty list of items to an unauthenticated caller when no milestones are public", async () => {
		const response = await agent
			.get("/api/v2/archives/2/milestones?pageSize=10")
			.expect(200);
		expect(getBody(response).items.length).toBe(0);
	});

	test("returns milestones of an archive with no public milestones to a member", async () => {
		mockExtractUserEmailFromAuthToken("test+1@permanent.org");
		const response = await agent
			.get("/api/v2/archives/2/milestones?pageSize=10")
			.expect(200);
		expect(titles(response)).toEqual(["Private archive milestone"]);
	});

	test("returns an empty list to a non-member when the only public milestone is deleted", async () => {
		mockExtractUserEmailFromAuthToken("test+2@permanent.org");
		const response = await agent
			.get("/api/v2/archives/3/milestones?pageSize=10")
			.expect(200);
		expect(getBody(response).items.length).toBe(0);
	});

	test("orders milestones chronologically when the archive asks for it", async () => {
		await db.query(
			"UPDATE archive SET milestonesortorder = 'chronological' WHERE archiveid = 1",
		);
		const response = await agent
			.get("/api/v2/archives/1/milestones?pageSize=10")
			.expect(200);
		expect(titles(response)).toEqual(["Born", "Moved to Paris"]);
	});

	test("returns milestone fields and location", async () => {
		const response = await agent
			.get("/api/v2/archives/1/milestones?pageSize=1")
			.expect(200);
		expect(getBody(response).items[0]).toMatchObject({
			id: "101",
			title: "Moved to Paris",
			description: "A fresh start",
			startDate: "2000-01-01",
			endDate: "2000-06-30",
			createdAt: "2021-02-03T04:05:06.000Z",
			updatedAt: "2022-03-04T05:06:07.000Z",
			location: {
				id: "1",
				name: "Jean Valjean's House",
				city: "Paris",
				country: "France",
				latitude: 48.8386,
				longitude: 2.3069,
				precision: "approximate",
			},
		});
		expect(getBody(response).items[0]).not.toHaveProperty("rank");
	});

	test("returns an all-null location for a milestone without one", async () => {
		const response = await agent
			.get("/api/v2/archives/1/milestones?pageSize=1&cursor=101")
			.expect(200);
		const {
			items: [milestone],
		} = getBody(response);
		expect(milestone?.title).toEqual("Born");
		expect(milestone?.location.id).toBeNull();
		expect(milestone?.location.precision).toBeNull();
	});

	test("paginates", async () => {
		const firstPage = await agent
			.get("/api/v2/archives/1/milestones?pageSize=1")
			.expect(200);
		const firstBody = getBody(firstPage);
		expect(firstBody.pagination.nextCursor).toEqual("101");
		expect(firstBody.pagination.totalPages).toEqual(2);
		expect(firstBody.pagination.nextPage).toContain(
			"/api/v2/archives/1/milestones?cursor=101&pageSize=1",
		);

		const secondPage = await agent
			.get("/api/v2/archives/1/milestones?pageSize=1&cursor=101")
			.expect(200);
		expect(titles(secondPage)).toEqual(["Born"]);

		const lastPage = await agent
			.get("/api/v2/archives/1/milestones?pageSize=1&cursor=103")
			.expect(200);
		const lastBody = getBody(lastPage);
		expect(lastBody.items).toEqual([]);
		expect(lastBody.pagination.nextCursor).toBeUndefined();
	});

	test("returns an empty list for an accessible archive with no milestones", async () => {
		mockExtractUserEmailFromAuthToken("test@permanent.org");
		const response = await agent
			.get("/api/v2/archives/5/milestones?pageSize=10")
			.expect(200);
		expect(response.body).toEqual({
			items: [],
			pagination: { totalPages: 0 },
		});
	});

	test("returns an empty list for a nonexistent archive", async () => {
		const response = await agent
			.get("/api/v2/archives/1000/milestones?pageSize=10")
			.expect(200);
		expect(getBody(response).items.length).toBe(0);
	});

	test("returns an empty list for a deleted archive", async () => {
		mockExtractUserEmailFromAuthToken("test@permanent.org");
		const response = await agent
			.get("/api/v2/archives/4/milestones?pageSize=10")
			.expect(200);
		expect(getBody(response).items.length).toBe(0);
	});

	test("returns 400 if pageSize is missing", async () => {
		await agent.get("/api/v2/archives/1/milestones").expect(400);
	});

	test("returns 500 if the database query fails", async () => {
		const testError = new Error("out of cheese - redo from start");
		vi.spyOn(db, "sql").mockRejectedValueOnce(testError);
		await agent.get("/api/v2/archives/1/milestones?pageSize=10").expect(500);
		expect(logger.error).toHaveBeenCalledWith(testError);
	});
});
