import { logger } from "@stela/logger";
import createError from "http-errors";
import { db } from "../../database.js";
import type { GetMilestonesResponse, Milestone } from "../models.js";

const buildMilestonesNextPageUrl = (
	archiveId: string,
	cursor: string,
	pageSize: number,
): string => {
	const params = new URLSearchParams();
	params.set("cursor", cursor);
	params.set("pageSize", String(pageSize));
	return `https://${process.env["SITE_URL"] ?? ""}/api/v2/archives/${archiveId}/milestones?${params.toString()}`;
};

export const getMilestones = async (
	archiveId: string,
	email: string | undefined,
	pagination: {
		pageSize: number;
		cursor: string | undefined;
	},
): Promise<GetMilestonesResponse> => {
	const result = await db
		.sql<Milestone & { totalPages: number }>("archive.queries.get_milestones", {
			archiveId,
			email,
			pageSize: pagination.pageSize,
			cursor: pagination.cursor,
		})
		.catch((err: unknown) => {
			logger.error(err);
			throw new createError.InternalServerError("Failed to get milestones");
		});

	const items = result.rows.map((row) => {
		const { totalPages: _totalPages, ...milestoneRow } = row;
		return milestoneRow;
	});
	const nextCursor = items[items.length - 1]?.id;

	return {
		items,
		pagination: {
			nextCursor,
			nextPage:
				nextCursor === undefined
					? undefined
					: buildMilestonesNextPageUrl(
							archiveId,
							nextCursor,
							pagination.pageSize,
						),
			totalPages: result.rows[0]?.totalPages ?? 0,
		},
	};
};
