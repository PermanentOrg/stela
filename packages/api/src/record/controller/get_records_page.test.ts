import { logger } from "@stela/logger";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from "vitest";
import request from "supertest";
import { app } from "../../app.js";
import { db } from "../../database.js";
import {
	AccessCopyStatus,
	Thumbnail256Status,
	type ArchiveRecord,
	type GetRecordsResponse,
} from "../models.js";
import { runFixtures } from "../../../test/run_fixtures.js";
import {
	mockExtractShareTokenFromHeaders,
	mockExtractUserEmailFromAuthToken,
} from "../../../test/middleware_mocks.js";

vi.mock("../../database");
vi.mock("../../middleware");
vi.mock("@stela/logger");

const setupDatabase = async (): Promise<void> => {
	await runFixtures(db, [
		"record.fixtures.create_test_accounts",
		"record.fixtures.create_test_archives",
		"record.fixtures.create_test_account_archives",
		"record.fixtures.create_test_locations",
		"record.fixtures.create_test_records",
		"record.fixtures.create_complete_test_record",
		"record.fixtures.create_test_folders",
		"record.fixtures.create_test_folder_links",
		"record.fixtures.create_test_accesses",
		"record.fixtures.create_test_files",
		"record.fixtures.create_complete_test_files",
		"record.fixtures.create_test_record_files",
		"record.fixtures.create_test_tags",
		"record.fixtures.create_test_tag_links",
		"record.fixtures.create_test_shares",
		"record.fixtures.create_test_profile_items",
		"record.fixtures.create_complete_test_folder_links",
		"record.fixtures.create_test_shareby_urls",
		"record.fixtures.create_test_invite_shares",
		"record.fixtures.create_test_account_space",
		"record.fixtures.create_test_archive_nbr",
	]);
};

const setupStatusFieldDatabase = async (): Promise<void> => {
	await runFixtures(db, [
		"record.fixtures.create_test_accounts",
		"record.fixtures.create_test_archives",
		"record.fixtures.create_test_account_archives",
		"record.fixtures.create_test_status_field_archives",
		"record.fixtures.create_test_status_field_account_archives",
		"record.fixtures.create_test_status_field_folders",
		"record.fixtures.create_test_status_field_records",
		"record.fixtures.create_test_status_field_files",
		"record.fixtures.create_test_status_field_record_files",
		"record.fixtures.create_test_status_field_folder_links",
	]);
};

const clearDatabase = async (): Promise<void> => {
	await db.query(
		`TRUNCATE
			account,
			archive,
			account_archive,
			record,
			folder,
			folder_link,
			locn,
			access,
			tag,
			tag_link,
			share,
			shareby_url,
			profile_item,
			invite,
			invite_share,
			archive_nbr,
			event,
			file CASCADE`,
	);
};

describe("GET /records", () => {
	beforeEach(async () => {
		mockExtractUserEmailFromAuthToken("test@permanent.org");
		mockExtractShareTokenFromHeaders();
		await clearDatabase();
		await setupDatabase();
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		vi.clearAllMocks();
	});

	afterAll(async () => {
		await clearDatabase();
	});

	const agent = request(app);

	test("expect a missing pageSize to cause a 400 error", async () => {
		await agent.get("/api/v2/records?archiveId=1").expect(400);
	});

	test("expect a query with neither recordIds nor archiveId to cause a 400 error", async () => {
		await agent.get("/api/v2/records?pageSize=100").expect(400);
	});

	test("expect a response with an items array and pagination metadata", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=10001&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.recordId).toEqual("10001");
		expect(body.pagination).toBeDefined();
	});

	test("expect no more than pageSize items to be returned", async () => {
		const response = await agent
			.get("/api/v2/records?archiveId=1&pageSize=2")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(2);
	});

	test("expect to page through all matching records via cursor, in ascending folderLinkId order", async () => {
		const firstResponse = await agent
			.get("/api/v2/records?archiveId=1&pageSize=2")
			.expect(200);
		const { body: firstPage } = firstResponse as { body: GetRecordsResponse };
		expect(firstPage.items.map((record) => record.recordId)).toEqual([
			"10001",
			"10002",
		]);
		expect(firstPage.pagination.totalPages).toEqual(3);
		expect(firstPage.pagination.nextCursor).toBeDefined();

		const secondResponse = await agent
			.get(
				`/api/v2/records?archiveId=1&pageSize=2&cursor=${firstPage.pagination.nextCursor}`,
			)
			.expect(200);
		const { body: secondPage } = secondResponse as { body: GetRecordsResponse };
		expect(secondPage.items.map((record) => record.recordId)).toEqual([
			"10003",
			"10008",
		]);
		expect(secondPage.pagination.totalPages).toEqual(3);

		const thirdResponse = await agent
			.get(
				`/api/v2/records?archiveId=1&pageSize=2&cursor=${secondPage.pagination.nextCursor}`,
			)
			.expect(200);
		const { body: thirdPage } = thirdResponse as { body: GetRecordsResponse };
		expect(thirdPage.items.map((record) => record.recordId)).toEqual(["10009"]);
		expect(thirdPage.pagination.totalPages).toEqual(3);
	});

	test("expect pagination.nextPage to link to the next page with the same filters", async () => {
		const response = await agent
			.get("/api/v2/records?archiveId=1&pageSize=2")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.pagination.nextPage).toEqual(
			`https://${process.env["SITE_URL"] ?? ""}/api/v2/records?archiveId=1&pageSize=2&cursor=${
				body.pagination.nextCursor ?? ""
			}`,
		);
	});

	test("expect no items when querying with a cursor past the last item", async () => {
		const response = await agent
			.get("/api/v2/records?archiveId=1&pageSize=100")
			.expect(200);
		const {
			body,
			body: {
				pagination: { nextCursor },
			},
		} = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(5);
		expect(nextCursor).toBeDefined();

		const nextResponse = await agent
			.get(`/api/v2/records?archiveId=1&pageSize=100&cursor=${nextCursor}`)
			.expect(200);
		const { body: nextBody } = nextResponse as { body: GetRecordsResponse };
		expect(nextBody.items).toHaveLength(0);
	});

	test("expect archiveId and recordIds to act as an AND filter", async () => {
		const response = await agent
			.get("/api/v2/records?archiveId=1&recordIds[]=10001&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.recordId).toEqual("10001");
	});

	test("expect archiveId with no matching records to return an empty items array", async () => {
		const response = await agent
			.get("/api/v2/records?archiveId=9999&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(0);
		expect(body.pagination.totalPages).toEqual(0);
	});

	test("expect return a public record when not logged in", async () => {
		mockExtractUserEmailFromAuthToken();
		const response = await agent
			.get("/api/v2/records?recordIds[]=10001&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.recordId).toEqual("10001");
		expect(body.items[0]?.accessRole).toEqual("viewer");
	});

	test("expect accessRole to reflect the caller's own archive membership even when a lesser share role also applies", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.accessRole).toEqual("owner");
	});

	test("expect not to return a private record when not logged in", async () => {
		mockExtractUserEmailFromAuthToken();
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(0);
	});

	test("expect return a private record when not logged in but providing a valid unlisted share token", async () => {
		mockExtractUserEmailFromAuthToken();
		mockExtractShareTokenFromHeaders("2849c711-e72e-41b5-bb49-b0b86a052668");
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.set("X-Permanent-Share-Token", "2849c711-e72e-41b5-bb49-b0b86a052668")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.recordId).toEqual("10002");
		expect(body.items[0]?.accessRole).toEqual("viewer");
	});

	test("expect not to return a private record when share token provided is not unlisted", async () => {
		mockExtractUserEmailFromAuthToken();
		mockExtractShareTokenFromHeaders("17e86544-30b3-4039-9f50-56681bcf3085");
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.set("X-Permanent-Share-Token", "17e86544-30b3-4039-9f50-56681bcf3085")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(0);
	});

	test("expect not to return a private record when share token provided is expired", async () => {
		mockExtractUserEmailFromAuthToken();
		mockExtractShareTokenFromHeaders("1753eb10-ca46-4964-890b-0d4cdca1a783");
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.set("X-Permanent-Share-Token", "1753eb10-ca46-4964-890b-0d4cdca1a783")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(0);
	});

	test("expect return a private record when not logged in but providing a valid share token for an ancestor folder", async () => {
		mockExtractUserEmailFromAuthToken();
		mockExtractShareTokenFromHeaders("5b23ec69-3e37-4b83-9147-acf55d4654b5");
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.set("X-Permanent-Share-Token", "5b23ec69-3e37-4b83-9147-acf55d4654b5")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.recordId).toEqual("10002");
		expect(body.items[0]?.accessRole).toEqual("viewer");
	});

	test("expect to return a private record shared with the logged in account", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=10006&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.recordId).toEqual("10006");
		expect(body.items[0]?.accessRole).toEqual("viewer");
	});

	test("expect to not return a record in a deleted archive", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=10010&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(0);
	});

	test("expect to not return a record with a deleted folder_link", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=10012&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(0);
	});

	test("expect to not return a record with deleted access", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=10013&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(0);
	});

	test("expect to return records filtered by archiveId for a public record when not logged in", async () => {
		mockExtractUserEmailFromAuthToken();
		const response = await agent
			.get("/api/v2/records?archiveId=1&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		const recordIds = body.items.map(
			(record: ArchiveRecord) => record.recordId,
		);
		expect(recordIds).toHaveLength(2);
		expect(recordIds).toEqual(expect.arrayContaining(["10001", "10008"]));
		body.items.forEach((record: ArchiveRecord) => {
			expect(record.accessRole).toEqual("viewer");
		});
	});

	test("expect the shares field to include pending shares for a caller with manager or owner access", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.accessRole).toEqual("owner");
		expect(body.items[0]?.shares).toHaveLength(2);
		expect(body.items[0]?.shares?.map((share) => share.status).sort()).toEqual([
			"status.generic.ok",
			"status.generic.pending",
		]);
	});

	test("expect the shares field to include pending shares for a caller with manager access", async () => {
		mockExtractUserEmailFromAuthToken("TEST+4@permanent.org");
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.accessRole).toEqual("manager");
		expect(body.items[0]?.shares).toHaveLength(2);
		expect(body.items[0]?.shares?.map((share) => share.status).sort()).toEqual([
			"status.generic.ok",
			"status.generic.pending",
		]);
	});

	test("expect the shares field to exclude pending shares for a caller without manager or owner access", async () => {
		mockExtractUserEmailFromAuthToken("test+5@permanent.org");
		const response = await agent
			.get("/api/v2/records?recordIds[]=10002&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.accessRole).toEqual("curator");
		expect(body.items[0]?.shares).toHaveLength(1);
		expect(body.items[0]?.shares?.[0]?.status).toEqual("status.generic.ok");
	});

	test("expect to log error and return 500 if database lookup fails", async () => {
		const testError = new Error("test error");
		vi.spyOn(db, "sql").mockImplementation(async () => {
			throw testError;
		});

		await agent
			.get("/api/v2/records?recordIds[]=10001&pageSize=100")
			.expect(500);
		expect(logger.error).toHaveBeenCalledWith(testError);
	});

	describe("with an account whose stored email has uppercase letters", () => {
		beforeEach(async () => {
			await runFixtures(db, ["record.fixtures.create_test_mixed_case_account"]);
			mockExtractUserEmailFromAuthToken("mixed.case@permanent.org");
		});

		test("expect to return a private record in an archive the account is a member of", async () => {
			const response = await agent
				.get("/api/v2/records?recordIds[]=10002&pageSize=100")
				.expect(200);
			const { body } = response as { body: GetRecordsResponse };
			expect(body.items).toHaveLength(1);
			expect(body.items[0]?.recordId).toEqual("10002");
			expect(body.items[0]?.accessRole).toEqual("viewer");
		});

		test("expect to return a private record shared with an archive the account is a member of", async () => {
			const response = await agent
				.get("/api/v2/records?recordIds[]=10006&pageSize=100")
				.expect(200);
			const { body } = response as { body: GetRecordsResponse };
			expect(body.items).toHaveLength(1);
			expect(body.items[0]?.recordId).toEqual("10006");
			expect(body.items[0]?.accessRole).toEqual("viewer");
		});
	});

	describe("with an inactive account that has the caller's email in a different case", () => {
		beforeEach(async () => {
			await runFixtures(db, [
				"record.fixtures.create_test_inactive_duplicate_account",
			]);
			mockExtractUserEmailFromAuthToken("duplicate@permanent.org");
		});

		test("expect not to return a private record through the inactive account's archive membership", async () => {
			const response = await agent
				.get("/api/v2/records?recordIds[]=10002&pageSize=100")
				.expect(200);
			const { body } = response as { body: GetRecordsResponse };
			expect(body.items).toHaveLength(0);
		});

		test("expect not to return a private record through a share with the inactive account's archive", async () => {
			const response = await agent
				.get("/api/v2/records?recordIds[]=10006&pageSize=100")
				.expect(200);
			const { body } = response as { body: GetRecordsResponse };
			expect(body.items).toHaveLength(0);
		});
	});
});

describe("GET /records accessCopyStatus, supportedFileType and thumbnailUrls.width256Status", () => {
	beforeEach(async () => {
		mockExtractUserEmailFromAuthToken("test@permanent.org");
		mockExtractShareTokenFromHeaders();
		await clearDatabase();
		await setupStatusFieldDatabase();
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		vi.clearAllMocks();
	});

	afterAll(async () => {
		await clearDatabase();
	});

	const agent = request(app);

	test("expect accessCopyStatus to be ok when an archivematica access copy file exists", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=20001&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.accessCopyStatus).toEqual(AccessCopyStatus.Ok);
		expect(body.items[0]?.thumbnailUrls.width256Status).toBeNull();
	});

	test("expect accessCopyStatus and thumbnailUrls.width256Status to be processing for a recent record with only an original image file", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=20002&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.thumbnailUrls.supported).toBe(true);
		expect(body.items[0]?.supportedFileType).toBe(true);
		expect(body.items[0]?.accessCopyStatus).toEqual(
			AccessCopyStatus.Processing,
		);
		expect(body.items[0]?.thumbnailUrls.width256Status).toEqual(
			Thumbnail256Status.Processing,
		);
	});

	test("expect thumbnailUrls.width256Status and accessCopyStatus to be failed for an old record with only an original image file and no 256px thumbnail", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=20003&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.thumbnailUrls.width256Status).toEqual(
			Thumbnail256Status.Failed,
		);
		expect(body.items[0]?.accessCopyStatus).toBe(AccessCopyStatus.Failed);
	});

	test("expect thumbnailUrls.width256Status to be ok and the URL fields to pass through record thumbnail columns when a 256px thumbnail already exists", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=20004&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.thumbnailUrls).toEqual({
			// Fixture has no original file, so no thumbnail would be expected
			supported: false,
			width256Status: Thumbnail256Status.Ok,
			"200": "https://localcdn.permanent.org/20004/thumb200.jpg",
			"500": "https://localcdn.permanent.org/20004/thumb500.jpg",
			"1000": "https://localcdn.permanent.org/20004/thumb1000.jpg",
			"2000": "https://localcdn.permanent.org/20004/thumb2000.jpg",
			"256": "https://localcdn.permanent.org/20004/thumb256.jpg",
		});
	});

	test("expect accessCopyStatus and thumbnailUrls.width256Status to both be null for a record whose only file is an unsupported type", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=20005&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.thumbnailUrls.supported).toBe(false);
		expect(body.items[0]?.supportedFileType).toBe(false);
		expect(body.items[0]?.accessCopyStatus).toBeNull();
		expect(body.items[0]?.thumbnailUrls.width256Status).toBeNull();
	});

	test("expect accessCopyStatus to be processing for video files while thumbnailUrls.width256Status stays null, since 256px thumbnails aren't generated for video", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=20006&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.thumbnailUrls.supported).toBe(false);
		expect(body.items[0]?.supportedFileType).toBe(true);
		expect(body.items[0]?.accessCopyStatus).toEqual(
			AccessCopyStatus.Processing,
		);
		expect(body.items[0]?.thumbnailUrls.width256Status).toBeNull();
	});

	test("expect accessCopyStatus to be ok and thumbnailUrls.width256Status to be null for old file that hasn't been processed by Archivematica", async () => {
		const response = await agent
			.get("/api/v2/records?recordIds[]=20007&pageSize=100")
			.expect(200);
		const { body } = response as { body: GetRecordsResponse };
		expect(body.items).toHaveLength(1);
		expect(body.items[0]?.supportedFileType).toBe(false);
		expect(body.items[0]?.accessCopyStatus).toEqual(AccessCopyStatus.Ok);
		expect(body.items[0]?.thumbnailUrls.width256Status).toBeNull();
	});

	describe("when processing has been retried", () => {
		const insertReprocessEvent = async (
			recordId: string,
			createdAt: string,
		): Promise<void> => {
			await db.query(
				`INSERT INTO event (entity, action, version, actor_type, actor_id, entity_id, body, created_at)
				VALUES ('record', 'request_reprocess', 1, 'user', '553f3cb8-b753-43ce-83af-4443a404741b', :recordId, '{}', ${createdAt})`,
				{ recordId },
			);
		};

		test("expect accessCopyStatus and thumbnailUrls.width256Status to be processing for an old record retried within the last day", async () => {
			await insertReprocessEvent(
				"20003",
				"CURRENT_TIMESTAMP - '2 days'::INTERVAL",
			);
			await insertReprocessEvent(
				"20003",
				"CURRENT_TIMESTAMP - '1 hour'::INTERVAL",
			);
			const response = await agent
				.get("/api/v2/records?recordIds[]=20003&pageSize=100")
				.expect(200);
			const { body } = response as { body: GetRecordsResponse };
			expect(body.items).toHaveLength(1);
			expect(body.items[0]?.accessCopyStatus).toEqual(
				AccessCopyStatus.Processing,
			);
			expect(body.items[0]?.thumbnailUrls.width256Status).toEqual(
				Thumbnail256Status.Processing,
			);
		});

		test("expect accessCopyStatus and thumbnailUrls.width256Status to be failed for an old record last retried more than a day ago", async () => {
			await insertReprocessEvent(
				"20003",
				"CURRENT_TIMESTAMP - '2 days'::INTERVAL",
			);
			const response = await agent
				.get("/api/v2/records?recordIds[]=20003&pageSize=100")
				.expect(200);
			const { body } = response as { body: GetRecordsResponse };
			expect(body.items).toHaveLength(1);
			expect(body.items[0]?.accessCopyStatus).toEqual(AccessCopyStatus.Failed);
			expect(body.items[0]?.thumbnailUrls.width256Status).toEqual(
				Thumbnail256Status.Failed,
			);
		});

		test("expect accessCopyStatus to stay ok when an access copy exists, despite a recent retry", async () => {
			await insertReprocessEvent("20001", "CURRENT_TIMESTAMP");
			const response = await agent
				.get("/api/v2/records?recordIds[]=20001&pageSize=100")
				.expect(200);
			const { body } = response as { body: GetRecordsResponse };
			expect(body.items).toHaveLength(1);
			expect(body.items[0]?.accessCopyStatus).toEqual(AccessCopyStatus.Ok);
		});

		test("expect thumbnailUrls.width256Status to stay ok when a 256px thumbnail exists, despite a recent retry", async () => {
			await insertReprocessEvent("20004", "CURRENT_TIMESTAMP");
			const response = await agent
				.get("/api/v2/records?recordIds[]=20004&pageSize=100")
				.expect(200);
			const { body } = response as { body: GetRecordsResponse };
			expect(body.items).toHaveLength(1);
			expect(body.items[0]?.thumbnailUrls.width256Status).toEqual(
				Thumbnail256Status.Ok,
			);
		});
	});
});
