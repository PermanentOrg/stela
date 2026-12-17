import createError from "http-errors";
import type { TinyPg } from "tinypg";
import type { Archive } from "../models.js";
import { getArchives } from "./get_archives.js";

export const getArchive = async (
	archiveId: string,
	accountEmail: string | undefined,
	database?: TinyPg,
): Promise<Archive> => {
	const { items } = await getArchives(
		{
			archiveIds: [archiveId],
			accountEmail,
			pageSize: 1,
			cursor: undefined,
		},
		database,
	);

	const [archive] = items;
	if (archive === undefined) {
		throw new createError.NotFound("Archive not found");
	}
	return archive;
};
