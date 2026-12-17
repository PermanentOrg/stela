import createError from "http-errors";
import { logger } from "@stela/logger";
import { constructSignedCdnUrl } from "@stela/s3-utils";
import { db } from "../../database.js";
import { s3Service } from "../../s3.js";
import { ARCHIVE_TYPE_TO_DB_VALUE } from "../models.js";
import type { Archive, PatchArchiveRequest } from "../models.js";
import { transactionWithEvents } from "../../event/service.js";
import type { Caller } from "../../models.js";
import { getArchive } from "./get_archive.js";

interface UpdateContext {
	archiveNbr: string;
	callerAccountId: string;
	thumbnailRecordArchiveNbr: string | null;
	thumbnailRecordImageRatio: string | null;
	thumbnailRecordSourceKeys: Record<string, string> | null;
}

const getKeyPrefix = (): string => {
	if (process.env["S3_BUCKET"] !== "permanent-local") {
		return "";
	}
	const devName = process.env["DEV_NAME"] ?? "";
	return `_${devName.charAt(0).toUpperCase()}${devName.slice(1)}/`;
};

const getThumbnailKey = (archiveNbr: string, width: string): string =>
	`${getKeyPrefix()}${archiveNbr}.thumb.w${width}`;

const notFoundError = new createError.NotFound(
	"archive not found or you do not have permission to update it",
);

const copyRecordThumbnails = async ({
	archiveNbr,
	thumbnailRecordSourceKeys,
}: UpdateContext): Promise<Record<string, string>> => {
	const sources = Object.entries(thumbnailRecordSourceKeys ?? {});
	if (sources.length === 0) {
		throw new createError.BadRequest("thumbnail record has no thumbnails");
	}
	await Promise.all(
		sources.map(async ([width, sourceKey]) => {
			await s3Service.copyObject(sourceKey, getThumbnailKey(archiveNbr, width));
		}),
	).catch((err: unknown) => {
		logger.error(err);
		throw new createError.InternalServerError("failed to copy thumbnails");
	});
	return Object.fromEntries(
		sources.map(([width]) => [
			width,
			constructSignedCdnUrl(getThumbnailKey(archiveNbr, width)),
		]),
	);
};

export const updateArchive = async (
	archiveId: string,
	request: PatchArchiveRequest,
	caller: Caller,
): Promise<Archive> => {
	const { email } = caller;
	const {
		rows: [context],
	} = await db
		.sql<UpdateContext>("archive.queries.get_archive_update_context", {
			archiveId,
			email,
			thumbnailRecordId: request.thumbnailRecordId,
			keyPrefix: getKeyPrefix(),
		})
		.catch((err: unknown) => {
			logger.error(err);
			throw new createError.InternalServerError("failed to update archive");
		});
	if (context === undefined) {
		throw notFoundError;
	}
	if (
		request.payerAccountId !== undefined &&
		request.payerAccountId !== context.callerAccountId
	) {
		throw new createError.BadRequest(
			"payerAccountId can only be set to your own account ID",
		);
	}

	const thumbnails =
		request.thumbnailRecordId === undefined
			? undefined
			: await copyRecordThumbnails(context);

	return await transactionWithEvents(async (transactionDb, recordEvent) => {
		const archiveBefore = await getArchive(archiveId, email, transactionDb);
		const sqlArgs = {
			archiveId,
			email,
			milestoneSortOrder: request.milestoneSortOrder,
			allowPublicDownload: request.allowPublicDownload,
			type:
				request.type === undefined
					? undefined
					: ARCHIVE_TYPE_TO_DB_VALUE[request.type],
			payerAccountId: request.payerAccountId,
			setThumbnail: thumbnails !== undefined,
			thumbnails: JSON.stringify(thumbnails ?? {}),
			thumbnail256CloudPath:
				thumbnails?.["256"] === undefined
					? undefined
					: getThumbnailKey(context.archiveNbr, "256"),
			thumbArchiveNbr: context.thumbnailRecordArchiveNbr,
			imageRatio: context.thumbnailRecordImageRatio,
		};
		const updateResult = await transactionDb
			.sql("archive.queries.update_archive", sqlArgs)
			.catch((err: unknown) => {
				logger.error(err);
				throw new createError.InternalServerError("failed to update archive");
			});
		if (updateResult.rows[0] === undefined) {
			throw notFoundError;
		}
		const archiveAfter = await getArchive(archiveId, email, transactionDb);

		await recordEvent({
			userSubjectFromAuthToken: caller.subject,
			userEmailFromAuthToken: email,
			entity: "archive",
			action: "update",
			version: 1,
			entityId: archiveId,
			ip: caller.ip,
			userAgent: caller.userAgent,
			body: { request, archiveBefore, archiveAfter },
		});
		return archiveAfter;
	});
};
