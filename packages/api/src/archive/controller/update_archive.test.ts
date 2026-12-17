import request from "supertest";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { logger } from "@stela/logger";
import { app } from "../../app.js";
import { db } from "../../database.js";
import {
	mockExtractIp,
	mockVerifyUserAuthentication,
} from "../../../test/middleware_mocks.js";
import { mockSqlCall } from "../../../test/mock_sql.js";
import type { Archive } from "../models.js";
import { runFixtures } from "../../../test/run_fixtures.js";
import { s3Service } from "../../s3.js";

vi.mock("../../database");
vi.mock("../../middleware");
vi.mock("@stela/logger");
vi.mock("@stela/s3-utils", () => ({
	constructSignedCdnUrl: (key: string): string =>
		`https://cdn.permanent.org/${key}?signed`,
}));

interface ArchiveRow {
	allowPublicDownload: boolean;
	type: string;
	payerAccountId: string | null;
	thumbArchiveNbr: string | null;
	imageRatio: string | null;
	thumbStatus: string | null;
	thumbnail200: string | null;
	thumbnail256: string | null;
	thumbnail256CloudPath: string | null;
	thumbnail500: string | null;
	thumbnail1000: string | null;
	thumbnail2000: string | null;
}

const getArchiveRow = async (archiveId: string): Promise<ArchiveRow> => {
	const {
		rows: [row],
	} = await db.query<ArchiveRow>(
		`SELECT
			allowpublicdownload AS "allowPublicDownload",
			type,
			payeraccountid AS "payerAccountId",
			thumbarchivenbr AS "thumbArchiveNbr",
			imageratio AS "imageRatio",
			thumbstatus AS "thumbStatus",
			thumburl200 AS "thumbnail200",
			thumbnail256,
			thumbnail256cloudpath AS "thumbnail256CloudPath",
			thumburl500 AS "thumbnail500",
			thumburl1000 AS "thumbnail1000",
			thumburl2000 AS "thumbnail2000"
		FROM archive WHERE archiveid = :archiveId`,
		{ archiveId },
	);
	if (row === undefined) {
		throw new Error("archive not found");
	}
	return row;
};

const loadFixtures = async (): Promise<void> => {
	await runFixtures(db, [
		"archive.fixtures.create_test_accounts",
		"archive.fixtures.create_test_archives",
		"archive.fixtures.create_test_account_archives",
		"archive.fixtures.create_test_profile_items",
		"archive.fixtures.create_test_text_data",
		"archive.fixtures.create_test_folders",
		"archive.fixtures.create_test_update_archive_data",
	]);
};

const clearDatabase = async (): Promise<void> => {
	await db.query(
		"TRUNCATE account, archive, account_archive, profile_item, text_data, folder, record, event CASCADE",
	);
};

describe("PATCH /archive/:archiveId", () => {
	const agent = request(app);
	beforeEach(async () => {
		mockVerifyUserAuthentication(
			"test@permanent.org",
			"82bd483e-914b-4bfe-abf9-92ffe86d7803",
		);
		mockExtractIp("127.0.0.1");
		vi.stubEnv("S3_BUCKET", "permanent-test");
		vi.spyOn(s3Service, "copyObject").mockResolvedValue();
		await loadFixtures();
	});

	afterEach(async () => {
		await clearDatabase();
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
		vi.clearAllMocks();
	});

	test("should update archive with chronological milestone sort order", async () => {
		const archiveId = "1";

		const response = await agent
			.patch(`/api/v2/archive/${archiveId}`)
			.send({ milestoneSortOrder: "chronological" })
			.expect(200);

		const {
			body: { data: archive },
		} = response as { body: { data: Archive } };
		expect(archive).toBeDefined();
		expect(archive.archiveId).toBe(archiveId);
		expect(archive.milestoneSortOrder).toBe("chronological");
	});

	test("should update archive with reverse_chronological milestone sort order", async () => {
		const archiveId = "1";

		const response = await agent
			.patch(`/api/v2/archive/${archiveId}`)
			.send({ milestoneSortOrder: "reverse_chronological" })
			.expect(200);

		const {
			body: { data: archive },
		} = response as { body: { data: Archive } };
		expect(archive).toBeDefined();
		expect(archive.archiveId).toBe(archiveId);
		expect(archive.milestoneSortOrder).toBe("reverse_chronological");
	});

	test("should return 400 if milestoneSortOrder is missing", async () => {
		const archiveId = "1";

		await agent.patch(`/api/v2/archive/${archiveId}`).send({}).expect(400);
	});

	test("should return 400 if milestoneSortOrder has invalid value", async () => {
		const archiveId = "1";

		await agent
			.patch(`/api/v2/archive/${archiveId}`)
			.send({ milestoneSortOrder: "invalid_value" })
			.expect(400);
	});

	test("should return 404 if archive doesn't exist", async () => {
		const archiveId = "1000000";

		await agent
			.patch(`/api/v2/archive/${archiveId}`)
			.send({ milestoneSortOrder: "chronological" })
			.expect(404);
	});

	test("should return 404 if user does not have permission to update archive", async () => {
		mockVerifyUserAuthentication(
			"unauthorized@example.com",
			"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
		);
		const archiveId = "1";

		await agent
			.patch(`/api/v2/archive/${archiveId}`)
			.send({ milestoneSortOrder: "chronological" })
			.expect(404);
	});

	test("should throw an InternalServerError if database query fails", async () => {
		const archiveId = "1";
		const testError = new Error("error: out of cheese - redo from start");
		vi.spyOn(db, "sql").mockRejectedValueOnce(testError);

		await agent
			.patch(`/api/v2/archive/${archiveId}`)
			.send({ milestoneSortOrder: "chronological" })
			.expect(500);

		expect(logger.error).toHaveBeenCalledWith(testError);
	});

	test("should update allowPublicDownload", async () => {
		await agent
			.patch("/api/v2/archive/1")
			.send({ allowPublicDownload: false })
			.expect(200);

		expect((await getArchiveRow("1")).allowPublicDownload).toBe(false);
	});

	test("should update type and return the API type", async () => {
		const response = await agent
			.patch("/api/v2/archive/1")
			.send({ type: "group" })
			.expect(200);

		const {
			body: { data: archive },
		} = response as { body: { data: Archive } };
		expect(archive.type).toBe("group");
		expect((await getArchiveRow("1")).type).toBe("type.archive.family");
	});

	test("should return 400 if type has invalid value", async () => {
		await agent
			.patch("/api/v2/archive/1")
			.send({ type: "nonprofit" })
			.expect(400);
	});

	test("should leave unspecified fields unchanged", async () => {
		await agent
			.patch("/api/v2/archive/1")
			.send({ milestoneSortOrder: "chronological" })
			.expect(200);

		const row = await getArchiveRow("1");
		expect(row.allowPublicDownload).toBe(true);
		expect(row.type).toBe("type.archive.person");
		expect(row.payerAccountId).toBe("2");
		expect(row.thumbnail200).toBe("https://test-archive-thumbnail");
	});

	test("should set payerAccountId to the caller's own account", async () => {
		mockVerifyUserAuthentication(
			"test+2@permanent.org",
			"82bd483e-914b-4bfe-abf9-92ffe86d7804",
		);
		await agent
			.patch("/api/v2/archive/1")
			.send({ payerAccountId: "4" })
			.expect(200);

		expect((await getArchiveRow("1")).payerAccountId).toBe("4");
	});

	test("should return 400 if payerAccountId is not the caller's account", async () => {
		await agent
			.patch("/api/v2/archive/1")
			.send({ payerAccountId: "3" })
			.expect(400);

		expect((await getArchiveRow("1")).payerAccountId).toBe("2");
	});

	test("should copy the record's thumbnails to the archive", async () => {
		const response = await agent
			.patch("/api/v2/archive/1")
			.send({ thumbnailRecordId: "100" })
			.expect(200);

		expect(s3Service.copyObject).toHaveBeenCalledTimes(3);
		expect(s3Service.copyObject).toHaveBeenCalledWith(
			"thumbnails/100/256.jpg",
			"0001-0001.thumb.w256",
		);
		expect(s3Service.copyObject).toHaveBeenCalledWith(
			"0001-00aa.thumb.w200",
			"0001-0001.thumb.w200",
		);
		expect(s3Service.copyObject).toHaveBeenCalledWith(
			"0001-00aa.thumb.w500",
			"0001-0001.thumb.w500",
		);
		const {
			body: { data: archive },
		} = response as { body: { data: Archive } };
		expect(archive.thumbnailUrls).toEqual({
			width200: "https://cdn.permanent.org/0001-0001.thumb.w200?signed",
			width256: "https://cdn.permanent.org/0001-0001.thumb.w256?signed",
			width500: "https://cdn.permanent.org/0001-0001.thumb.w500?signed",
			width1000: null,
			width2000: null,
		});
		const row = await getArchiveRow("1");
		expect(row.thumbArchiveNbr).toBe("0001-00aa");
		expect(row.imageRatio).toBe("1.50");
		expect(row.thumbStatus).toBe("status.generic.ok");
		expect(row.thumbnail256CloudPath).toBe("0001-0001.thumb.w256");
	});

	test("should use a record that only has a 256 thumbnail", async () => {
		const response = await agent
			.patch("/api/v2/archive/1")
			.send({ thumbnailRecordId: "103" })
			.expect(200);

		expect(s3Service.copyObject).toHaveBeenCalledTimes(1);
		expect(s3Service.copyObject).toHaveBeenCalledWith(
			"thumbnails/103/256.jpg",
			"0001-0001.thumb.w256",
		);
		const {
			body: { data: archive },
		} = response as { body: { data: Archive } };
		expect(archive.thumbnailUrls).toEqual({
			width200: null,
			width256: "https://cdn.permanent.org/0001-0001.thumb.w256?signed",
			width500: null,
			width1000: null,
			width2000: null,
		});
		expect((await getArchiveRow("1")).thumbArchiveNbr).toBe("0001-00ad");
	});

	test("should allow a manager to update the archive", async () => {
		mockVerifyUserAuthentication(
			"test+2@permanent.org",
			"82bd483e-914b-4bfe-abf9-92ffe86d7804",
		);
		await agent
			.patch("/api/v2/archive/1")
			.send({ thumbnailRecordId: "100", allowPublicDownload: false })
			.expect(200);

		const row = await getArchiveRow("1");
		expect(row.allowPublicDownload).toBe(false);
		expect(row.thumbArchiveNbr).toBe("0001-00aa");
	});

	test("should return 404 and copy nothing if a viewer sets the thumbnail", async () => {
		mockVerifyUserAuthentication(
			"test+1@permanent.org",
			"553f3cb8-b753-43ce-83af-4443a404741b",
		);
		await agent
			.patch("/api/v2/archive/1")
			.send({ thumbnailRecordId: "100" })
			.expect(404);

		expect(s3Service.copyObject).not.toHaveBeenCalled();
	});

	test("should return 400 if the thumbnail record is in another archive", async () => {
		await agent
			.patch("/api/v2/archive/1")
			.send({ thumbnailRecordId: "102" })
			.expect(400);

		expect(s3Service.copyObject).not.toHaveBeenCalled();
	});

	test("should return 400 if the thumbnail record has no thumbnails", async () => {
		await agent
			.patch("/api/v2/archive/1")
			.send({ thumbnailRecordId: "101" })
			.expect(400);

		expect(s3Service.copyObject).not.toHaveBeenCalled();
	});

	test("should return 500 and leave the archive unchanged if the S3 copy fails", async () => {
		const testError = new Error("S3 is down");
		vi.spyOn(s3Service, "copyObject").mockRejectedValue(testError);

		await agent
			.patch("/api/v2/archive/1")
			.send({ thumbnailRecordId: "100" })
			.expect(500);

		expect(logger.error).toHaveBeenCalledWith(testError);
		expect((await getArchiveRow("1")).thumbArchiveNbr).toBeNull();
	});

	test("should prefix S3 keys with the capitalized developer name in the local bucket", async () => {
		vi.stubEnv("S3_BUCKET", "permanent-local");
		vi.stubEnv("DEV_NAME", "liam");

		await agent
			.patch("/api/v2/archive/1")
			.send({ thumbnailRecordId: "100" })
			.expect(200);

		expect(s3Service.copyObject).toHaveBeenCalledWith(
			"_Liam/0001-00aa.thumb.w200",
			"_Liam/0001-0001.thumb.w200",
		);
		// The record's 256 cloud path is stored with its prefix already
		expect(s3Service.copyObject).toHaveBeenCalledWith(
			"thumbnails/100/256.jpg",
			"_Liam/0001-0001.thumb.w256",
		);
		const row = await getArchiveRow("1");
		expect(row.thumbnail256CloudPath).toBe("_Liam/0001-0001.thumb.w256");
		expect(row.thumbnail500).toBe(
			"https://cdn.permanent.org/_Liam/0001-0001.thumb.w500?signed",
		);
	});

	test("should write an archive.update event", async () => {
		await agent
			.patch("/api/v2/archive/1")
			.send({ allowPublicDownload: false, type: "group" })
			.expect(200);

		const { rows } = await db.query<{
			entity: string;
			action: string;
			actorId: string;
			body: {
				request: unknown;
				archiveBefore: Archive;
				archiveAfter: Archive;
			};
		}>(
			`SELECT entity, action, actor_id AS "actorId", body
			FROM event WHERE entity_id = '1'`,
		);
		expect(rows).toHaveLength(1);
		const [event] = rows;
		expect(event?.entity).toBe("archive");
		expect(event?.action).toBe("update");
		expect(event?.actorId).toBe("82bd483e-914b-4bfe-abf9-92ffe86d7803");
		expect(event?.body.request).toEqual({
			allowPublicDownload: false,
			type: "group",
		});
		expect(event?.body.archiveBefore).toMatchObject({
			archiveId: "1",
			allowPublicDownload: true,
			type: "person",
		});
		expect(event?.body.archiveAfter).toMatchObject({
			archiveId: "1",
			allowPublicDownload: false,
			type: "group",
		});
	});

	test("should not write an event if the update is rejected", async () => {
		await agent
			.patch("/api/v2/archive/1")
			.send({ payerAccountId: "3" })
			.expect(400);

		const result = await db.query("SELECT * FROM event");
		expect(result.rows).toHaveLength(0);
	});

	test("should return 500 and roll back the update if the event insert fails", async () => {
		mockSqlCall(
			db,
			"event.queries.create_event",
			{
				entity: "archive",
				action: "update",
				version: 1,
				actorType: "user",
				actorId: "82bd483e-914b-4bfe-abf9-92ffe86d7803",
				entityId: "1",
				ip: "127.0.0.1",
				userAgent: undefined,
				body: expect.objectContaining({
					request: { allowPublicDownload: false },
				}) as unknown,
			},
			{ reject: new Error("test error") },
		);

		await agent
			.patch("/api/v2/archive/1")
			.send({ allowPublicDownload: false })
			.expect(500);

		expect((await getArchiveRow("1")).allowPublicDownload).toBe(true);
	});

	test("should return 500 if the update fails", async () => {
		mockSqlCall(
			db,
			"archive.queries.update_archive",
			{
				archiveId: "1",
				email: "test@permanent.org",
				milestoneSortOrder: undefined,
				allowPublicDownload: false,
				type: undefined,
				payerAccountId: undefined,
				setThumbnail: false,
				thumbnails: "{}",
				thumbnail256CloudPath: undefined,
				thumbArchiveNbr: null,
				imageRatio: null,
			},
			{ reject: new Error("test error") },
		);

		await agent
			.patch("/api/v2/archive/1")
			.send({ allowPublicDownload: false })
			.expect(500);

		expect((await getArchiveRow("1")).allowPublicDownload).toBe(true);
	});

	test("should return 404 if the update returns 0 rows", async () => {
		mockSqlCall(
			db,
			"archive.queries.update_archive",
			{
				archiveId: "1",
				email: "test@permanent.org",
				milestoneSortOrder: undefined,
				allowPublicDownload: false,
				type: undefined,
				payerAccountId: undefined,
				setThumbnail: false,
				thumbnails: "{}",
				thumbnail256CloudPath: undefined,
				thumbArchiveNbr: null,
				imageRatio: null,
			},
			{ resolve: { rows: [] } },
		);

		await agent
			.patch("/api/v2/archive/1")
			.send({ allowPublicDownload: false })
			.expect(404);

		expect((await getArchiveRow("1")).allowPublicDownload).toBe(true);
	});
});
